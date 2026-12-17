from datetime import datetime, timezone
from bson import ObjectId
from .db import db
from .ai import extract_meeting
from .memory import recall, retain, reflect

async def process_meeting(meeting_id: ObjectId, team_id: ObjectId, transcript: str):
    team_s = str(team_id)
    # Structured records are authoritative; Hindsight supplements them with semantic memory.
    tasks = await db.commitments.find({"team_id": team_id, "status": {"$in":["pending","in_progress","overdue","blocked"]}}).to_list(150)
    old_meetings = await db.meetings.find({"team_id": team_id, "status":"processed"}, {"title":1,"meeting_summary":1,"scheduled_at":1}).sort("created_at", -1).limit(12).to_list(12)
    structured = "\n".join([f"ACTIVE COMMITMENT {t['_id']}: {t.get('description')} | owner={t.get('owner_name')} | status={t.get('status')} | deadline={t.get('deadline')}" for t in tasks])
    structured += "\nPREVIOUS MEETINGS:\n" + "\n".join(f"{m.get('title')}: {m.get('meeting_summary','')}" for m in old_meetings)
    recalled = await recall(team_s, "Relevant previous discussions, decisions, commitments, task progress and blockers for this meeting: " + transcript[:2500])
    context = structured + "\nHINDSIGHT RECALL:\n" + recalled
    extracted = await __run_ai(transcript, context)
    await db.meetings.update_one({"_id":meeting_id},{"$set":{"transcript":transcript,"analysis":extracted,"meeting_summary":extracted.get("meeting_summary",""),"status":"processed","processed_at":datetime.now(timezone.utc)}})
    await _apply_commitments(meeting_id, team_id, extracted.get("commitments", []), tasks)
    for d in extracted.get("decisions", []):
        await db.decisions.insert_one({"team_id":team_id,"meeting_id":meeting_id,"text":str(d),"created_at":datetime.now(timezone.utc)})
    memory_text = f"Meeting: {extracted.get('meeting_summary','')}\nDiscussions: {extracted.get('key_discussions',[])}\nDecisions: {extracted.get('decisions',[])}\nCommitments: {extracted.get('commitments',[])}\nRisks: {extracted.get('risks',[])}"
    await retain(team_s, memory_text)
    reflection = await reflect(team_s, "What changed in the team's commitments, recurring blockers, decisions and unresolved work after this meeting?", memory_text)
    await db.meetings.update_one({"_id":meeting_id},{"$set":{"memory_reflection":reflection}})
    insights = extracted.get("personal_insights", {})
    for person, data in insights.items():
        await db.insights.insert_one({"team_id":team_id,"meeting_id":meeting_id,"person_name":person,"data":data,"created_at":datetime.now(timezone.utc)})
    # Notify every team member that the processed summary and personal insights are ready.
    members = await db.team_members.find({"team_id":team_id}).to_list(200)
    for member in members:
        await db.notifications.insert_one({"user_id":member["user_id"],"team_id":team_id,"meeting_id":meeting_id,"title":"Meeting insights are ready","body":"The meeting summary, commitments and follow-ups have been processed.","created_at":datetime.now(timezone.utc),"read":False})
    return extracted

async def __run_ai(transcript, context):
    import asyncio
    return await asyncio.to_thread(extract_meeting, transcript, context)

async def _apply_commitments(meeting_id, team_id, new_items, active_items):
    now = datetime.now(timezone.utc)
    members = await db.team_members.find({"team_id":team_id}).to_list(200)
    for item in new_items:
        desc = str(item.get("description") or "").strip()
        if not desc: continue
        hint = (item.get("previous_commitment_hint") or "").lower()
        match = None
        for old in active_items:
            old_desc = old.get("description", "").lower()
            if old_desc and (old_desc in desc.lower() or desc.lower() in old_desc or (hint and hint in old_desc)):
                match = old; break
        status = item.get("status") if item.get("status") in {"pending","in_progress","completed","blocked","cancelled"} else "pending"
        owner_name = item.get("owner_name")
        owner_id = None
        if owner_name:
            for member in members:
                if owner_name.strip().lower() in {member.get("name", "").strip().lower(), member.get("email", "").strip().lower()}:
                    owner_id = member["user_id"]
                    owner_name = member.get("name", owner_name)
                    break
        deadline = item.get("deadline")
        update = {"description":desc,"owner_name":owner_name,"owner_id":owner_id,"status":status,"updated_at":now,"last_seen_meeting_id":meeting_id,"evidence":item.get("evidence"),"confidence":item.get("confidence")}
        if deadline:
            update["deadline_text"] = deadline
            try:
                parsed = datetime.fromisoformat(str(deadline).replace("Z", "+00:00"))
                if parsed.tzinfo is None: parsed = parsed.replace(tzinfo=timezone.utc)
                update["deadline"] = parsed
            except Exception:
                pass
        if match:
            await db.commitment_history.insert_one({"commitment_id":match["_id"],"meeting_id":meeting_id,"previous_status":match.get("status"),"new_status":status,"evidence":item.get("evidence"),"created_at":now})
            await db.commitments.update_one({"_id":match["_id"]},{"$set":update,"$addToSet":{"meeting_ids":meeting_id}})
        else:
            update.update({"team_id":team_id,"created_meeting_id":meeting_id,"meeting_ids":[meeting_id],"created_at":now})
            result = await db.commitments.insert_one(update)
            await db.commitment_history.insert_one({"commitment_id":result.inserted_id,"meeting_id":meeting_id,"previous_status":None,"new_status":status,"evidence":item.get("evidence"),"created_at":now})
