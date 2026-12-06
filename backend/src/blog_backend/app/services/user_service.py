import asyncpg
from ..repositories.user_repository import *
from ..models.output.user import *
from ..models.input.user import *

async def get_user_by_id(conn: asyncpg.Connection, 
                         user_id: int
                         ) -> UserRecord:
    """
    根据用户ID获取用户信息
    """
    return await select_user_by_id(conn, user_id)

async def get_users_by_name(conn: asyncpg.Connection,
                           user : UserQuery
                           ) -> UserPageRecord:
    """
    根据用户名获取用户信息
    """
    return await select_users_by_name(conn, user.username, user.skip, user.limit)
