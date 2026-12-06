from ..models.output.user import *
from ..core.domain_error import *
from ..core.server_error import *
from pydantic import ValidationError

import asyncpg

async def select_user_by_id(
    conn: asyncpg.Connection,
    user_id: int,
    for_update: bool = False
) -> UserRecord:
    """
    根据用户ID获取用户信息,
    不会判断用户是否启用,
    for_update 是行锁标志
    """
    if for_update and not conn.is_in_transaction():
        raise RowLockWithoutTransaction()
    lock = "FOR UPDATE" if for_update else ""
    row = await conn.fetchrow(f"""
        SELECT id, username,email, role, is_active 
        FROM users 
        WHERE id = $1
        {lock}
    """, user_id)
    if not row:
        raise UserNotFound(user_id)
    try:
        return UserRecord.model_validate(dict(row))
    except ValidationError as e:
        raise UserRecordInvalid() from e

async def select_user_by_name(
    conn: asyncpg.Connection,
    username: str,
) -> UserRecord:
    """
    根据用户名获取用户信息,
    """
    row = await conn.fetchrow(f"""
        SELECT id, username,email, role, is_active 
        FROM users 
        WHERE username = $1
    """, username)
    if not row:
        raise UserNotFound(username)
    try:
        return UserRecord.model_validate(dict(row))
    except ValidationError as e:
        raise UserRecordInvalid() from e



async def select_user_by_username_for_password(
        conn: asyncpg.Connection,
        username: str,
)-> UserWithPassword:
    """
    根据用户名获取含有密码的用户信息
    """
    row = await conn.fetchrow("""
        SELECT id, username, hash_password, email, role, is_active 
        FROM users 
        WHERE username = $1
    """, username)
    if not row:
        raise UserNotFound(username)
    try:
        return UserWithPassword.model_validate(dict(row))
    except ValidationError as e:
        raise UserRecordInvalid() from e

async def insert_registered_user(
    conn: asyncpg.Connection,
    username: str,
    email: str,
    hash_password: str,
    role: UserRole = UserRole.author
) -> UserRecord:
    """
    插入新注册的用户
    """
    try:
        row = await conn.fetchrow("""
            INSERT INTO users (username, email, hash_password, role)
            VALUES ($1, $2, $3, $4)
            RETURNING id, username,email, role, is_active
        """, username, email, hash_password, role.value)
        if row is None:
            raise UserInsertFailed(username)
        return UserRecord.model_validate(dict(row))
    except asyncpg.UniqueViolationError as e:
        raise UserAlreadyExists(username) from e
    except ValidationError as e:
        raise UserRecordInvalid() from e