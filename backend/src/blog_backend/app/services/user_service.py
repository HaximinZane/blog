import asyncpg
from ..repositories.user_repository import *

async def get_user_by_id(conn: asyncpg.Connection, user_id: int):
    """
    根据用户ID获取用户信息
    """
    return await select_user_by_id(conn, user_id)