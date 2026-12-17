from pydantic import BaseModel, EmailStr, Field
from typing import Optional
from datetime import datetime

class RegisterIn(BaseModel): name: str = Field(min_length=2, max_length=100); email: EmailStr; password: str = Field(min_length=8)
class LoginIn(BaseModel): email: EmailStr; password: str
class TeamIn(BaseModel): name: str = Field(min_length=2, max_length=100); description: str = ""
class InviteIn(BaseModel): email: EmailStr; role: str = "member"
class MeetingIn(BaseModel): title: str; scheduled_at: Optional[datetime] = None; attendees: list[str] = []; transcript: Optional[str] = None
class CommitmentUpdate(BaseModel): status: Optional[str] = None; deadline: Optional[datetime] = None; description: Optional[str] = None; owner_id: Optional[str] = None
class AskIn(BaseModel): question: str
