from pydantic import BaseModel
from ..services.post_service import get_post_by_id
from asyncpg import Connection

class ReadArgs(BaseModel):
    post_id : int

async def read_post(conn: Connection,post_id : int):
    post =  await get_post_by_id(conn,post_id)
    if post.status != "published":
        return {"error":"该帖子未发布，无权读取"}
    return post
