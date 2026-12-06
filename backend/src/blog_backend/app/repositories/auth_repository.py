import asyncpg
from ..core.domain_error import *
from ..core.server_error import *
from ..models.output.auth import *

async def insert_auth_session(conn: asyncpg.Connection,
                              user_id: int,
                              session: str,
                              csrf_token: str,
                              ttl_seconds: int
) -> AuthSessionRecord:
    """
    插入新的 session 记录
    """
    row = await conn.fetchrow("""
        INSERT INTO auth_sessions (user_id, session, csrf_token, expires_at)
        VALUES ($1, $2, $3, now() + interval '1 second' * $4)
        RETURNING user_id, session, csrf_token, created_at, expires_at
    """, user_id, session, csrf_token,ttl_seconds)
    if not row:
        raise AuthSessionInsertFailed(user_id)
    return AuthSessionRecord.model_validate(dict(row))

async def select_auth_session(
        conn:asyncpg.Connection,
        session: str,
        ) -> AuthSessionRecord:
    """
    根据 session 获取 AuthSessionRecord,
    如果 session 不存在或已过期, 抛出 SessionNotFound 异常
    """
    row = await conn.fetchrow("""
        SELECT user_id, session, csrf_token, created_at, expires_at
        FROM auth_sessions
        WHERE session = $1
        AND expires_at > clock_timestamp()
    """, session)
    if not row:
        raise SessionNotFound(session)
    return AuthSessionRecord.model_validate(dict(row))

async def delete_auth_session(
        conn:asyncpg.Connection,
        session: str,
        ) -> None:
    await conn.execute("""
        DELETE FROM auth_sessions
        WHERE session = $1
    """, session)
