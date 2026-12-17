import os, uuid, shutil, asyncio
from pathlib import Path
from datetime import datetime, timedelta, timezone
from bson import ObjectId
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Form, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from .config import settings
from .db import db, client, ensure_indexes
from .schemas import RegisterIn, LoginIn, TeamIn, InviteIn, MeetingIn, CommitmentUpdate, AskIn
from .security import hash_password, verify_password, create_token, current_user, oid
from .processing import process_meeting
from .ai import transcribe_file, answer_question
from .memory import recall, reflect

app = FastAPI(title=settings.app_name, version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=[x.strip() for x in settings.frontend_origins.split(",")], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
scheduler = AsyncIOScheduler()

def clean(doc):
    if isinstance(doc, list): return [clean(x) for x in doc]
    if isinstance(doc, dict): return {("id" if k == "_id" else k): clean(v) for k,v in doc.items() if k != "_id" or (doc.get("_id") is not None)}
    if isinstance(doc, ObjectId): return str(doc)
    if isinstance(doc, datetime): return doc.isoformat()
    return doc

async def require_team(team_id: str, user=Depends(current_user)):
    tid = oid(team_id)
    member = await db.team_members.find_one({"team_id":tid,"user_id":user["_id"]})
    if not member: raise HTTPException(403,"You are not a member of this team")
    return tid

@app.on_event("startup")
async def startup():
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    await ensure_indexes()
    scheduler.add_job(send_due_reminders, "interval", seconds=30, id="reminders", replace_existing=True)
    scheduler.start()

@app.on_event("shutdown")
async def shutdown():
    scheduler.shutdown(wait=False)
    client.close()

@app.get("/api/health")
async def health():
    result={"status":"ok","database":"unknown","groq_configured":bool(settings.groq_api_key),"hindsight_configured":bool(settings.hindsight_api_key and settings.hindsight_enabled)}
    try: await db.command("ping"); result["database"]="connected"
    except Exception: result["database"]="disconnected"
    return result

@app.post("/api/auth/register")
async def register(data:RegisterIn):
    email=data.email.lower()
    if await db.users.find_one({"email":email}): raise HTTPException(409,"An account with this email already exists")
    doc={"name":data.name,"email":email,"password_hash":hash_password(data.password),"created_at":datetime.now(timezone.utc)}
    res=await db.users.insert_one(doc); doc["_id"]=res.inserted_id
    return {"token":create_token(str(res.inserted_id)),"user":clean({k:v for k,v in doc.items() if k!="password_hash"})}

@app.post("/api/auth/login")
async def login(data:LoginIn):
    user=await db.users.find_one({"email":data.email.lower()})
    if not user or not verify_password(data.password,user["password_hash"]): raise HTTPException(401,"Incorrect email or password")
    return {"token":create_token(str(user["_id"])),"user":clean({k:v for k,v in user.items() if k!="password_hash"})}

@app.get("/api/auth/me")
async def me(user=Depends(current_user)): return clean({k:v for k,v in user.items() if k!="password_hash"})

@app.get("/api/dashboard")
async def dashboard(user=Depends(current_user)):
    memberships=await db.team_members.find({"user_id":user["_id"]}).to_list(100)
    tids=[m["team_id"] for m in memberships]
    teams=await db.teams.find({"_id":{"$in":tids}}).to_list(100)
    pending=await db.commitments.find({"team_id":{"$in":tids},"status":{"$in":["pending","in_progress","overdue","blocked"]}}).sort("updated_at",-1).limit(12).to_list(12)
    upcoming=await db.meetings.find({"team_id":{"$in":tids},"scheduled_at":{"$gte":datetime.now(timezone.utc)}}).sort("scheduled_at",1).limit(8).to_list(8)
    return {"teams":clean(teams),"pending":clean(pending),"upcoming":clean(upcoming)}

@app.post("/api/teams")
async def create_team(data:TeamIn,user=Depends(current_user)):
    now=datetime.now(timezone.utc); team={"name":data.name,"description":data.description,"owner_id":user["_id"],"created_at":now}
    res=await db.teams.insert_one(team); team["_id"]=res.inserted_id
    await db.team_members.insert_one({"team_id":res.inserted_id,"user_id":user["_id"],"email":user["email"],"name":user["name"],"role":"owner","joined_at":now})
    return clean(team)

@app.get("/api/teams")
async def list_teams(user=Depends(current_user)):
    memberships=await db.team_members.find({"user_id":user["_id"]}).to_list(100)
    ids=[m["team_id"] for m in memberships]
    teams=await db.teams.find({"_id":{"$in":ids}}).to_list(100)
    for t in teams:
        t["member_count"]=await db.team_members.count_documents({"team_id":t["_id"]})
        t["meeting_count"]=await db.meetings.count_documents({"team_id":t["_id"]})
    return clean(teams)

@app.get("/api/teams/{team_id}")
async def team_detail(team_id:str, tid=Depends(require_team)):
    team=await db.teams.find_one({"_id":tid}); members=await db.team_members.find({"team_id":tid}).to_list(200)
    return {"team":clean(team),"members":clean(members)}

@app.post("/api/teams/{team_id}/members")
async def invite_member(team_id:str,data:InviteIn,tid=Depends(require_team),user=Depends(current_user)):
    my=await db.team_members.find_one({"team_id":tid,"user_id":user["_id"]})
    if my["role"] not in ("owner","admin"): raise HTTPException(403,"Only owners and admins can invite members")
    invited=await db.users.find_one({"email":data.email.lower()})
    if not invited: raise HTTPException(404,"This person must create an account before being added")
    if await db.team_members.find_one({"team_id":tid,"user_id":invited["_id"]}): raise HTTPException(409,"Already a team member")
    role=data.role if data.role in ("admin","member") else "member"
    await db.team_members.insert_one({"team_id":tid,"user_id":invited["_id"],"email":invited["email"],"name":invited["name"],"role":role,"joined_at":datetime.now(timezone.utc)})
    return {"message":f"{invited['name']} added to the team"}

@app.get("/api/teams/{team_id}/meetings")
async def list_meetings(team_id:str,tid=Depends(require_team)):
    items=await db.meetings.find({"team_id":tid}).sort("created_at",-1).to_list(200)
    return clean(items)

@app.post("/api/teams/{team_id}/meetings")
async def create_meeting(team_id:str,data:MeetingIn,background:BackgroundTasks,tid=Depends(require_team),user=Depends(current_user)):
    now=datetime.now(timezone.utc)
    doc={"team_id":tid,"title":data.title,"scheduled_at":data.scheduled_at,"attendees":data.attendees,"created_by":user["_id"],"created_at":now,"status":"draft","meeting_summary":"","transcript":data.transcript or ""}
    res=await db.meetings.insert_one(doc); doc["_id"]=res.inserted_id
    if data.scheduled_at: await schedule_reminder(res.inserted_id,tid,data.scheduled_at,user["_id"])
    if data.transcript and len(data.transcript.strip())>20: background.add_task(process_meeting,res.inserted_id,tid,data.transcript)
    return clean(doc)

@app.post("/api/teams/{team_id}/meetings/upload")
async def upload_meeting(team_id:str, background:BackgroundTasks, title:str=Form(...), scheduled_at:str=Form(""), transcript:str=Form(""), file:UploadFile|None=File(None), tid=Depends(require_team), user=Depends(current_user)):
    if not transcript.strip() and not file: raise HTTPException(400,"Provide a transcript or upload an audio/video/document file")
    now=datetime.now(timezone.utc); content=transcript.strip(); stored=None
    if file:
        ext=Path(file.filename or "").suffix.lower()
        allowed={".txt",".md",".pdf",".docx",".mp3",".wav",".m4a",".mp4",".mpeg",".mpga",".ogg",".webm",".flac"}
        if ext not in allowed: raise HTTPException(415,"Supported files: TXT, MD, PDF, DOCX, MP3, WAV, M4A, MP4, OGG, WEBM, FLAC")
        data=await file.read()
        if len(data)>settings.max_upload_mb*1024*1024: raise HTTPException(413,f"File exceeds {settings.max_upload_mb} MB")
        filename=f"{uuid.uuid4().hex}{ext}"; path=Path(settings.upload_dir)/filename; path.write_bytes(data); stored=str(path)
        if ext in (".txt",".md"): content=data.decode("utf-8",errors="replace")
        elif ext==".pdf":
            from pypdf import PdfReader
            content="\n".join(p.extract_text() or "" for p in PdfReader(str(path)).pages)
        elif ext==".docx":
            from docx import Document
            content="\n".join(p.text for p in Document(str(path)).paragraphs)
        else:
            try: content=await asyncio.to_thread(transcribe_file,stored)
            except Exception as e: raise HTTPException(502,f"Transcription failed: {e}")
    if len(content.strip())<20: raise HTTPException(422,"Could not extract enough transcript text from this file")
    scheduled=None
    if scheduled_at:
        try: scheduled=datetime.fromisoformat(scheduled_at.replace("Z","+00:00"))
        except ValueError: raise HTTPException(400,"Invalid scheduled date")
    doc={"team_id":tid,"title":title,"scheduled_at":scheduled,"created_by":user["_id"],"created_at":now,"status":"processing","transcript":content,"source_file":file.filename if file else None,"stored_file":stored}
    res=await db.meetings.insert_one(doc)
    if scheduled: await schedule_reminder(res.inserted_id,tid,scheduled,user["_id"])
    background.add_task(process_meeting,res.inserted_id,tid,content)
    return {"id":str(res.inserted_id),"status":"processing","message":"Meeting uploaded. AI analysis is running; refresh the meeting in a moment."}

@app.get("/api/meetings/{meeting_id}")
async def meeting_detail(meeting_id:str,user=Depends(current_user)):
    m=await db.meetings.find_one({"_id":oid(meeting_id)})
    if not m: raise HTTPException(404,"Meeting not found")
    await _check_membership(m["team_id"],user)
    commits=await db.commitments.find({"meeting_ids":m["_id"]}).to_list(100)
    insights=await db.insights.find({"meeting_id":m["_id"]}).to_list(100)
    return {"meeting":clean(m),"commitments":clean(commits),"insights":clean(insights)}

async def _check_membership(tid,user):
    if not await db.team_members.find_one({"team_id":tid,"user_id":user["_id"]}): raise HTTPException(403,"Not authorized")

@app.get("/api/teams/{team_id}/commitments")
async def commitments(team_id:str,status:str="",tid=Depends(require_team)):
    q={"team_id":tid}
    if status: q["status"]=status
    return clean(await db.commitments.find(q).sort("updated_at",-1).to_list(300))

@app.patch("/api/commitments/{commitment_id}")
async def update_commitment(commitment_id:str,data:CommitmentUpdate,user=Depends(current_user)):
    cid=oid(commitment_id); item=await db.commitments.find_one({"_id":cid})
    if not item: raise HTTPException(404,"Commitment not found")
    await _check_membership(item["team_id"],user)
    changes={k:v for k,v in data.model_dump(exclude_none=True).items()}
    if "status" in changes and changes["status"] not in ("pending","in_progress","completed","blocked","cancelled"): raise HTTPException(400,"Invalid status")
    changes["updated_at"]=datetime.now(timezone.utc)
    if "owner_id" in changes: changes["owner_id"]=oid(changes["owner_id"])
    await db.commitments.update_one({"_id":cid},{"$set":changes})
    if "status" in changes: await db.commitment_history.insert_one({"commitment_id":cid,"meeting_id":item.get("last_seen_meeting_id"),"previous_status":item.get("status"),"new_status":changes["status"],"evidence":"User-confirmed status update","created_at":datetime.now(timezone.utc),"updated_by":user["_id"]})
    return clean(await db.commitments.find_one({"_id":cid}))

@app.get("/api/teams/{team_id}/insights")
async def team_insights(team_id:str,tid=Depends(require_team),user=Depends(current_user)):
    items=await db.insights.find({"team_id":tid}).sort("created_at",-1).limit(100).to_list(100)
    own=[x for x in items if x.get("person_name","").lower()==user["name"].lower()]
    return {"mine":clean(own),"team":clean(items)}

@app.post("/api/teams/{team_id}/ask")
async def ask_history(team_id:str,data:AskIn,tid=Depends(require_team)):
    memories=await recall(str(tid),data.question)
    meetings=await db.meetings.find({"team_id":tid,"status":"processed"},{"title":1,"meeting_summary":1,"scheduled_at":1}).sort("created_at",-1).limit(30).to_list(30)
    tasks=await db.commitments.find({"team_id":tid}).to_list(200)
    context="MEETINGS:\n"+"\n".join(f"{m.get('title')} ({m.get('scheduled_at')}): {m.get('meeting_summary')}" for m in meetings)+"\nCOMMITMENTS:\n"+"\n".join(f"{t.get('description')} | {t.get('status')} | owner {t.get('owner_name')}" for t in tasks)+"\nHINDSIGHT MEMORIES:\n"+memories
    import asyncio
    answer=await asyncio.to_thread(answer_question,data.question,context)
    return {"answer":answer,"memory_context_used":bool(memories)}

@app.get("/api/teams/{team_id}/briefing")
async def briefing(team_id:str,tid=Depends(require_team),user=Depends(current_user)):
    pending=await db.commitments.find({"team_id":tid,"status":{"$in":["pending","in_progress","overdue","blocked"]},"$or":[{"owner_id":user["_id"]},{"owner_id":None},{"owner_id":{"$exists":False}}]}).to_list(200)
    meetings=await db.meetings.find({"team_id":tid,"status":"processed"}).sort("created_at",-1).limit(5).to_list(5)
    historical=await recall(str(tid),f"What should {user['name']} prepare for the next meeting? Their commitments, decisions, blockers and recent progress.")
    personal=await db.insights.find({"team_id":tid,"person_name":{"$regex":f"^{user['name']}$","$options":"i"}}).sort("created_at",-1).limit(5).to_list(5)
    context="Recent meetings: "+"\n".join(f"{m.get('title')}: {m.get('meeting_summary','')}" for m in meetings)+"\nYour active commitments: "+"\n".join(f"{x.get('description')} ({x.get('status')}, owner {x.get('owner_name')})" for x in pending)+"\nYour previous personal insights: "+str([x.get('data') for x in personal])+"\nRelevant Hindsight memory: "+historical
    response=await reflect(str(tid),f"Prepare a concise, personalized pre-meeting briefing for {user['name']}. Include pending tasks, important decisions, risks, changes, and questions to ask.",context)
    if not response:
        import asyncio
        response=await asyncio.to_thread(answer_question,f"Prepare my next meeting briefing. My name is {user['name']}. Include my pending tasks, key decisions and suggested questions.",context)
    return {"briefing":response,"pending":clean(pending),"recent_meetings":clean(meetings)}

async def schedule_reminder(meeting_id,team_id,when,user_id):
    fire=when-timedelta(minutes=settings.reminder_minutes)
    members=await db.team_members.find({"team_id":team_id}).to_list(200)
    recipients={m["user_id"] for m in members}
    recipients.add(user_id)
    for recipient in recipients:
        await db.reminders.update_one({"meeting_id":meeting_id,"user_id":recipient},{"$setOnInsert":{"meeting_id":meeting_id,"team_id":team_id,"user_id":recipient,"fire_at":fire,"sent":False,"created_at":datetime.now(timezone.utc)}},upsert=True)

async def send_due_reminders():
    now=datetime.now(timezone.utc)
    # A missed deadline remains visible as overdue until a person resolves it.
    await db.commitments.update_many({"status":{"$in":["pending","in_progress"]},"deadline":{"$lt":now}},{"$set":{"status":"overdue","updated_at":now}})
    due=await db.reminders.find({"sent":False,"fire_at":{"$lte":now}}).to_list(100)
    for r in due:
        meeting=await db.meetings.find_one({"_id":r["meeting_id"]}); user=await db.users.find_one({"_id":r["user_id"]})
        if meeting and user:
            await db.notifications.insert_one({"user_id":user["_id"],"team_id":r["team_id"],"meeting_id":meeting["_id"],"title":"Your meeting starts in 15 minutes","body":f"{meeting.get('title')} is starting soon. Open Meeting Prep AI for your briefing.","created_at":now,"read":False})
        await db.reminders.update_one({"_id":r["_id"]},{"$set":{"sent":True,"sent_at":now}})

@app.get("/api/notifications")
async def notifications(user=Depends(current_user)):
    return clean(await db.notifications.find({"user_id":user["_id"]}).sort("created_at",-1).limit(50).to_list(50))

@app.post("/api/notifications/{notification_id}/read")
async def read_notification(notification_id:str,user=Depends(current_user)):
    await db.notifications.update_one({"_id":oid(notification_id),"user_id":user["_id"]},{"$set":{"read":True}})
    return {"ok":True}

@app.get("/api/meetings/{meeting_id}/history")
async def commitment_history(meeting_id:str,user=Depends(current_user)):
    mid=oid(meeting_id); meeting=await db.meetings.find_one({"_id":mid})
    if not meeting: raise HTTPException(404,"Meeting not found")
    await _check_membership(meeting["team_id"],user)
    ids=[x["_id"] for x in await db.commitments.find({"meeting_ids":mid},{"_id":1}).to_list(100)]
    return clean(await db.commitment_history.find({"commitment_id":{"$in":ids}}).sort("created_at",1).to_list(500))

@app.exception_handler(Exception)
async def unhandled(request,exc):
    print("Unhandled error:",repr(exc))
    return JSONResponse(status_code=500,content={"detail":"An unexpected server error occurred. Check backend logs."})
