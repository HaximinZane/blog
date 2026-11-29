from ..models.internal.user import AuthorRecord
from ..core.domain_error import *
from ..core.server_error import *
from pydantic import ValidationError

import asyncpg

async def select_author_by_id(
    conn: asyncpg.Connection,
    author_id: int
) -> AuthorRecord:
    """
    根据作者ID获取作者信息
    """
    row = await conn.fetchrow("""
        SELECT id, username, role, is_active FROM users WHERE id = $1
    """, author_id)
    if not row:
        raise AuthorNotFound(author_id)
    try:
        return AuthorRecord.model_validate(dict(row))
    except ValidationError as e:
        raise AuthorRecordInvalid() from e