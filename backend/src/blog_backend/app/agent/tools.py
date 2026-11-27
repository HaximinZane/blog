from pydantic import BaseModel
from ..services.post_service import get_public_post
from asyncpg import Connection
from ..models.post import DetailedPost

class ReadArgs(BaseModel):
    post_id : int

async def read_post(conn: Connection,post_id : int):
    return DetailedPost.model_dump_json(await get_public_post(conn,post_id))
