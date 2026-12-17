@echo off
start "Meeting Prep AI Backend" cmd /k "cd backend && python -m venv .venv && .venv\Scripts\activate && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000"
start "Meeting Prep AI Frontend" cmd /k "cd frontend && npm install && npm run dev"
echo Backend: http://localhost:8000
 echo Frontend: http://localhost:5173
