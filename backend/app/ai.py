import json, re
from groq import Groq
from .config import settings

SYSTEM = '''You are Meeting Prep AI, a precise meeting intelligence analyst. Extract only facts supported by the transcript or supplied historical context. Never invent owners, dates, commitments, decisions or completion. Distinguish proposals from explicit commitments. If speaker identity is uncertain, use null and flag uncertainty. Return valid JSON only with keys: meeting_summary, key_discussions, decisions, commitments, risks, blockers, follow_ups, next_meeting_agenda, questions_for_next_meeting, personal_insights. commitments is an array of {description, owner_name, deadline (ISO date or null), status (pending|in_progress|completed|blocked|cancelled), evidence, confidence, previous_commitment_hint}. personal_insights is an object keyed by participant name with {targets, pending_tasks, important_points, questions}. Keep outputs concise and actionable.'''

def _client():
    if not settings.groq_api_key: raise RuntimeError("GROQ_API_KEY is missing. Add it to backend/.env")
    return Groq(api_key=settings.groq_api_key)

def extract_meeting(transcript: str, historical_context: str):
    prompt = f"HISTORICAL CONTEXT FROM EARLIER MEETINGS:\n{historical_context[:18000]}\n\nCURRENT MEETING TRANSCRIPT:\n{transcript[:45000]}\n\nExtract the meeting intelligence. For a prior commitment mentioned as complete, mark completed only with explicit evidence."
    response = _client().chat.completions.create(model=settings.groq_model, temperature=0.1, response_format={"type":"json_object"}, messages=[{"role":"system","content":SYSTEM},{"role":"user","content":prompt}])
    raw = response.choices[0].message.content or "{}"
    try: return json.loads(raw)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", raw, re.S)
        if match: return json.loads(match.group())
        raise RuntimeError("AI returned invalid structured output")

def answer_question(question: str, context: str):
    response = _client().chat.completions.create(model=settings.groq_model, temperature=0.2, messages=[{"role":"system","content":"Answer only from the supplied meeting history. If the answer is not present, say so. Cite meeting titles/dates when available."},{"role":"user","content":f"MEETING HISTORY:\n{context[:24000]}\n\nQUESTION: {question}"}])
    return response.choices[0].message.content or "I couldn't find an answer in the meeting history."

def transcribe_file(path: str):
    with open(path, "rb") as f:
        result = _client().audio.transcriptions.create(file=(path.split("/")[-1], f.read()), model=settings.groq_transcription_model, response_format="verbose_json")
    return getattr(result, "text", str(result))
