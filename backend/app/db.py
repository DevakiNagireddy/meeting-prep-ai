from motor.motor_asyncio import AsyncIOMotorClient
from .config import settings

client = AsyncIOMotorClient(settings.mongodb_uri)
db = client["meeting_prep_ai"]

async def ensure_indexes():
    await db.users.create_index("email", unique=True)
    await db.team_members.create_index([("team_id", 1), ("user_id", 1)], unique=True)
    await db.commitments.create_index([("team_id", 1), ("status", 1)])
    await db.meetings.create_index([("team_id", 1), ("scheduled_at", 1)])
    await db.reminders.create_index([("fire_at", 1), ("sent", 1)])
