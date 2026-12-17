from pydantic_settings import BaseSettings, SettingsConfigDict
from functools import lru_cache

class Settings(BaseSettings):
    app_name: str = "Meeting Prep AI"
    mongodb_uri: str = "mongodb://localhost:27017"
    database_name: str = "meeting_prep_ai"
    jwt_secret: str = "change-me-before-deploying"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 60 * 24 * 7
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    groq_transcription_model: str = "whisper-large-v3-turbo"
    hindsight_api_key: str = ""
    hindsight_base_url: str = "https://api.hindsight.ai"
    hindsight_enabled: bool = True
    frontend_origins: str = "http://localhost:5173,http://localhost:8000"
    upload_dir: str = "./uploads"
    max_upload_mb: int = 250
    reminder_minutes: int = 15
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

@lru_cache
def get_settings(): return Settings()
settings = get_settings()
