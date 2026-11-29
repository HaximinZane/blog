from pydantic import BaseModel
from ..services.post_service import get_public_post
from asyncpg import Connection

class ReadArgs(BaseModel):
    post_id : int

async def read_post(conn: Connection,post_id : int):
    return await get_public_post(conn,post_id)
