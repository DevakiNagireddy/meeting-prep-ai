# Meeting Prep AI

A full-stack meeting intelligence workspace: teams, meeting transcript/audio/video ingestion, AI summaries, decisions, commitments, cross-meeting continuity, Hindsight persistent memory, personalized preparation briefs, voice playback, and 15-minute in-app reminders.

## Stack

- React + Vite + Lucide
- FastAPI + Motor (async MongoDB)
- MongoDB Atlas or local MongoDB
- Groq chat completions for structured meeting extraction and Q&A
- Groq Whisper transcription for audio/video files
- Hindsight Cloud Python client for RETAIN / RECALL / REFLECT
- APScheduler for due reminders
- Browser speech synthesis for voice briefings

## Prerequisites

- Python 3.11+
- Node.js 20+
- MongoDB Atlas URI (or local MongoDB)
- Groq API key
- Hindsight API key and a Hindsight bank-capable account

## 1. Configure environment

Copy `backend/.env.example` to `backend/.env` and fill in:

```env
MONGODB_URI=mongodb+srv://...                 # or mongodb://localhost:27017
JWT_SECRET=use-a-long-random-secret
GROQ_API_KEY=gsk_...
HINDSIGHT_API_KEY=...
HINDSIGHT_BASE_URL=https://api.hindsight.ai
HINDSIGHT_ENABLED=true
```

Optional settings are documented in `.env.example`. Do not commit `.env` or expose API keys in frontend variables.

**Hindsight:** The backend creates a separate logical bank ID per team (`meeting-team-<team_id>`) and uses the official `hindsight-client` Python SDK. Hindsight is used as semantic memory; MongoDB remains the source of truth for commitment status, ownership, dates, and access control. Confirm the bank creation/permissions supported by your Hindsight account before production use. If your Hindsight account uses a different API base URL, set `HINDSIGHT_BASE_URL` accordingly.

## 2. Run locally (recommended)

Terminal 1 — MongoDB must be running, then backend:

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\\Scripts\\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Terminal 2 — frontend:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. API docs: http://localhost:8000/docs. Health: http://localhost:8000/api/health.

## 3. Run with Docker

1. Copy `backend/.env.example` to `backend/.env` and fill the keys.
2. In the root folder run:

```bash
docker compose up --build
```

Open http://localhost:5173. Docker Compose runs MongoDB, FastAPI and the built frontend. For Atlas, set `MONGODB_URI` to your Atlas connection string; the local Mongo service can remain unused.

## Main workflow

1. Register and sign in.
2. Create a team. Each team has an isolated Hindsight memory bank and separate MongoDB meeting history.
3. Open the team and choose **Add meeting**.
4. Paste a transcript, or upload TXT/MD/PDF/DOCX/audio/video. Audio/video is sent to Groq Whisper for transcription.
5. The backend retrieves active structured commitments and relevant Hindsight memories, asks Groq for schema-shaped extraction, reconciles commitments, stores meeting/insight/decision records, and retains the new meeting memory.
6. Open the meeting card for its summary, discussions, decisions, risks, follow-ups, next-meeting questions and transcript.
7. Use **Commitments** to explicitly confirm progress/completion. Each manual status update is recorded in the commitment history.
8. Schedule a meeting. An in-app notification is created 15 minutes before it starts. Notifications are stored server-side.
9. Use **My briefing** or **Ask team memory** to retrieve prior context. The briefing has a browser-based Listen control.

## Supported uploads

`.txt`, `.md`, `.pdf`, `.docx`, `.mp3`, `.wav`, `.m4a`, `.mp4`, `.mpeg`, `.mpga`, `.ogg`, `.webm`, `.flac`.

Video transcription relies on Groq's audio transcription endpoint accepting the uploaded media container. Very large media files may exceed provider limits; trim or compress them before upload. This MVP does not perform live meeting capture, diarization beyond what the transcription provider returns, calendar-provider sync, mobile push notifications, or email delivery.

## API overview

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET/POST /api/teams`, `GET /api/teams/{id}`, `POST /api/teams/{id}/members`
- `GET/POST /api/teams/{id}/meetings`, `POST /api/teams/{id}/meetings/upload`
- `GET /api/meetings/{id}`, `GET /api/meetings/{id}/history`
- `GET /api/teams/{id}/commitments`, `PATCH /api/commitments/{id}`
- `GET /api/teams/{id}/insights`, `GET /api/teams/{id}/briefing`, `POST /api/teams/{id}/ask`
- `GET /api/notifications`, `POST /api/notifications/{id}/read`

## Security and production checklist

- Set a strong unique `JWT_SECRET`.
- Use MongoDB Atlas network allowlists and a least-privilege database user.
- Use HTTPS and set `FRONTEND_ORIGINS` to the deployed frontend origin(s).
- Configure file storage (S3-compatible object storage) instead of local disk for multi-instance deployments.
- Add rate limiting, malware scanning, file retention/deletion controls, audit logging and backup policies.
- Add consent and recording notices before processing other people's meetings.
- Configure Hindsight team-bank isolation and retention policies; verify your account's bank lifecycle API.
- Add a durable distributed task queue (Celery/Redis or equivalent) for long media processing in production. FastAPI background tasks are suitable for a single-instance hackathon demo, not guaranteed durable execution.
- Add calendar integration and email/web-push delivery if external reminders are required.

## Notes on AI accuracy

AI extraction is evidence-based but not infallible. Treat owner/deadline matching as suggestions until reviewed. A user-confirmed status change is recorded explicitly. This starter uses conservative string matching to link similar commitments across meetings; for production, replace it with an embedding/LLM-assisted candidate match followed by user confirmation when ambiguous. Do not use an AI-generated completion assertion as the sole basis for deleting or hiding a commitment.

## Browser voice and notifications

The **Listen** controls use the browser's built-in SpeechSynthesis API. The app polls the authenticated notifications endpoint while the workspace is open. The 15-minute scheduler persists reminders and creates in-app notifications for all team members. To deliver reminders while a browser is closed, deploy the backend continuously and add an email, web-push or mobile-push provider; browser polling alone cannot display a closed-tab notification.
