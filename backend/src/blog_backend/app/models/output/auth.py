from pydantic import BaseModel
from datetime import datetime

class AuthSessionRecord(BaseModel):
    user_id: int
    session: str
    csrf_token: str
    created_at: datetime
    expires_at: datetime
