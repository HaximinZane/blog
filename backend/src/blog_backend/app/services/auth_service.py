from ..core.domain_error import *
from ..core.server_error import *
from ..models.output.user import *
from ..models.input.user import *
from ..core.config import Settings
import asyncpg
import asyncio
from ..repositories.user_repository import *
from ..repositories.auth_repository import *
from ..core.security.password import hash_password, verify_password
from ..core.security.session import generate_session_token


async def create_user(conn: asyncpg.Connection,
                      user : UserRegister,
)-> UserRecord:
        """
        创建新用户,
        先进行密码哈希,
        然后插入数据库
        """
        user.password = await asyncio.to_thread(hash_password, user.password)
        return await insert_registered_user(conn,
                                            username=user.username,
                                            email=user.email,
                                            hash_password=user.password)



async def authenticate_user(conn: asyncpg.Connection,
                            username: str,
                            password: str) -> UserRecord:
    """
    验证用户身份,
    返回不带密码的安全信息,
    不会验证用户是否启用
    """
    user = await select_user_by_username_for_password(conn, username)
    if not await asyncio.to_thread(verify_password, password, user.hash_password):
        raise AuthenticationFailed(username)
    return UserRecord(**user.model_dump())



async def create_auth_session(conn: asyncpg.Connection,
                              login : UserLogin,
                              settings: Settings,
                              old_session: str | None = None,

) -> AuthSessionRecord:
    """
    创建新的 session 记录
    """
    # 先验证用户
    user = await authenticate_user(conn, login.username, login.password)
    if user.is_active is False:
        raise UserInactive(user.id)
    # 然后创建 session 和 csrf
    csrf_token = await asyncio.to_thread(generate_session_token)
    session = await asyncio.to_thread(generate_session_token)
    async with conn.transaction():
        # 再次检查用户状态, 获得行锁
        user = await select_user_by_id(conn, user.id,for_update=True)
        if user.is_active is False:
            raise UserInactive(user.id)
        # 如果有旧的 session, 删除旧的 session
        if old_session:
            await delete_auth_session(conn, old_session)
        # 插入新的 session 记录
        return await insert_auth_session(
            conn,
            user_id=user.id,
            session=session,
            csrf_token=csrf_token,
            ttl_seconds=settings.session_ttl_seconds)

async def load_login_session(conn: asyncpg.Connection,
                             session: str) -> AuthSessionRecord:
    """
    加载登录 session
    """
    async with conn.transaction():
        record = await select_auth_session(conn, session)
        user = await select_user_by_id(conn, record.user_id)
        if user.is_active is False:
            raise UserInactive(user.id)
        return record

async def delete_login_session(conn: asyncpg.Connection,
                               session: str) -> None:
    """
    删除登录 session
    """
    # 首先计算 session 的哈希值
    await delete_auth_session(conn, session)

async def reset_password(conn: asyncpg.Connection,
                         reset : UserResetPassword) -> UserRecord:
    """
    重置用户密码
    """
    # 首先验证用户身份
    user = await select_user_by_username_for_password(conn, reset.username)
    if user.email != reset.email:
        raise AuthenticationFailed(reset.username)
    # 然后进行密码哈希
    new_hash_password = await asyncio.to_thread(hash_password, reset.new_password)
    # 最后更新数据库
    return await update_user(conn, user.id, UserUpdate.hash_password,new_hash_password)