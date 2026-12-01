from ..models.output.user import *
from ..core.domain_error import *
from ..core.server_error import *
from pydantic import ValidationError

import asyncpg

async def select_user_by_id(
    conn: asyncpg.Connection,
    user_id: int
) -> UserRecord:
    """
    根据用户ID获取用户信息
    """
    row = await conn.fetchrow("""
        SELECT id, username, role, is_active 
        FROM users 
        WHERE id = $1
    """, user_id)
    if not row:
        raise UserNotFound(user_id)
    try:
        return UserRecord.model_validate(dict(row))
    except ValidationError as e:
        raise UserRecordInvalid() from e