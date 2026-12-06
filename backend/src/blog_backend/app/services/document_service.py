from ..core.domain_error import *
from ..repositories.post_repository import *
from ..repositories.user_repository import *
from ..models.input.post import *
from .post_service import create_post
import asyncpg


async def import_markdown(conn:asyncpg.Connection,
                          author_id:int,filename:str | None,
                          post:PostCreate):
    # 先校验文件名
    if not filename:
        raise FileTypeError("empty filename")
    if not filename.endswith(".md"):
        raise FileTypeError(filename)
    # 插入帖子
    return await create_post(conn,author_id,post)

async def export_markdown(conn:asyncpg.Connection,
                          post_id:int) -> PostExport:
    post = await select_post_by_id(conn,post_id,for_update=False)
    if post.status != "published":
        raise ExportPermissionDenied(post_id)
    return PostExport(filename=f"{post.title}.md", content=post.content)