import asyncpg
from ..repositories.tag_repository import *



async def list_tags(conn: asyncpg.Connection):
    return await select_tags(conn)

async def list_tag_counts(conn: asyncpg.Connection):
    return await select_tag_counts(conn)


