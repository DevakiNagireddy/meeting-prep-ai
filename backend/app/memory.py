import asyncio
from .config import settings

_client = None
_created_banks = set()

def get_client():
    global _client
    if not settings.hindsight_enabled or not settings.hindsight_api_key: return None
    if _client is None:
        try:
            from hindsight_client import Hindsight
            _client = Hindsight(base_url=settings.hindsight_base_url, api_key=settings.hindsight_api_key)
        except Exception:
            return None
    return _client

def bank_id(team_id): return "meeting-team-" + str(team_id)

async def ensure_bank(team_id: str):
    c = get_client()
    if not c: return
    bid = bank_id(team_id)
    if bid in _created_banks: return
    try:
        await asyncio.to_thread(c.create_bank, bank_id=bid, name=f"Meeting Prep team {team_id}")
    except Exception as e:
        # Existing banks commonly return a conflict; retain/recall below will surface real errors.
        print("Hindsight bank initialization:", e)
    _created_banks.add(bid)

async def retain(team_id: str, content: str):
    c = get_client()
    if not c: return False
    await ensure_bank(team_id)
    try: await asyncio.to_thread(c.retain, bank_id=bank_id(team_id), content=content)
    except Exception as e: print("Hindsight retain failed:", e); return False
    return True

async def recall(team_id: str, query: str):
    c = get_client()
    if not c: return ""
    await ensure_bank(team_id)
    try:
        result = await asyncio.to_thread(c.recall, bank_id=bank_id(team_id), query=query, budget="mid", max_tokens=3500)
        return "\n".join(getattr(x, "text", str(x)) for x in (result.results or []))
    except Exception as e: print("Hindsight recall failed:", e); return ""

async def reflect(team_id: str, query: str, context: str = ""):
    c = get_client()
    if not c: return ""
    await ensure_bank(team_id)
    try:
        result = await asyncio.to_thread(c.reflect, bank_id=bank_id(team_id), query=query, context=context)
        return getattr(result, "text", str(result))
    except Exception as e: print("Hindsight reflect failed:", e); return ""
