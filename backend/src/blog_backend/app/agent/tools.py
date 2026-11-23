from pydantic import BaseModel
from ..services.post_service import get_public_post



class ReadArgs(BaseModel):
    post_id : int

async def read_post(ctx,post_id):
    conn = await ctx.acquire()
    try:
        return await get_public_post(conn,post_id)
    finally:
        await conn.close()
