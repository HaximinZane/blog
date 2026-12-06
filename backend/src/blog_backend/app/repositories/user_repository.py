from ..models.output.user import *
from ..core.domain_error import *
from ..core.server_error import *
from ..models.input.user import UserUpdate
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
        SELECT id, username,email, role, is_active, created_at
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

async def select_users_by_name(
    conn: asyncpg.Connection,
    username: str ,
    skip: int,
    limit: int,
) -> UserPageRecord:
    """
    根据用户名获取用户信息,
    """
    record = await conn.fetch(f"""
        SELECT id, username,email, role, is_active, created_at,
        CASE
            WHEN lower(username) = lower($1) THEN 1
            WHEN lower(username) LIKE lower($1 || '%') THEN 2
            ELSE 3
        END AS relevance
        FROM users 
        WHERE (
            $1::TEXT IS NULL 
         OR username ILIKE '%' || $1 || '%'
        )
        ORDER BY relevance, created_at DESC, id
        offset $2 
        limit $3
    """, username,skip,limit)
    if not record:
        raise UserNotFound(username)
    try:
        return UserPageRecord(
            users=[UserRecord.model_validate(dict(row)) for row in record],
            total=await conn.fetchval("""
                SELECT count(*) FROM users
                WHERE (
                    $1::TEXT IS NULL 
                 OR username ILIKE '%' || $1 || '%'
                )
            """, username),
            skip=skip,
            limit=limit
        )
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
        SELECT id, username, hash_password, email, role, is_active, created_at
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
            RETURNING id, username,email, role, is_active, created_at
        """, username, email, hash_password, role.value)
        if row is None:
            raise UserInsertFailed(username)
        return UserRecord.model_validate(dict(row))
    except asyncpg.UniqueViolationError as e:
        raise UserAlreadyExists(username) from e
    except ValidationError as e:
        raise UserRecordInvalid() from e

async def update_user(conn,user_id, field:UserUpdate, value:str) -> UserRecord:
    """
    更新用户信息
    """
    try:
        row = await conn.fetchrow(f"""
            UPDATE users
            SET {field.value} = $1
            WHERE id = $2
            RETURNING id, username,email, role, is_active, created_at
        """, value, user_id)
        if row is None:
            raise UserNotFound(user_id)
        return UserRecord.model_validate(dict(row))
    except ValidationError as e:
        raise UserRecordInvalid() from e
