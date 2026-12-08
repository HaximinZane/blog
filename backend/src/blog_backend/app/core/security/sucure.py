from fastapi import Request,Depends
from typing import Annotated
from email.message import Message

from ..config import Settings, get_settings
from ...services.auth_service import load_login_session
from ..database import get_conn, get_pool

from ..domain_error import *
from ...models.output.auth import *
from ...models.output.user import *
from ...repositories.user_repository import *


async def require_trusted_origin(request: Request,
                                 settings:Annotated[Settings, Depends(get_settings)]) -> Request:
    """
    检查请求的 origin 是否在可信列表中
    """
    if request.method == "OPTIONS" or request.method == "GET":
        return request
    origin = request.headers.get("Origin")
    if origin not in settings.trusted_origins:
        raise OriginNotTrusted(origin)
    return request  

async def get_current_session(request: Annotated[Request, Depends(require_trusted_origin)],
                              settings: Annotated[Settings, Depends(get_settings)]) -> AuthSessionRecord:
    """
    获取当前请求的 AuthSessionRecord
    """
    session = request.cookies.get(settings.session_cookie_name)
    if not session:
        raise SessionNotFound()
    pool = request.app.state.pool
    async with pool.acquire() as conn:
        return await load_login_session(conn, session)

async def require_csrf_token(request: Annotated[Request, Depends(require_trusted_origin)], 
                             auth: Annotated[AuthSessionRecord, Depends(get_current_session)]) -> AuthSessionRecord:
    """
    先进行 origin 检查,
    然后进行 session 检查,
    最后检查请求的 csrf_token 是否与数据库中的 csrf_token 匹配
    """

    csrf_token = request.headers.get("X-CSRF-Token")
    if not csrf_token or csrf_token != auth.csrf_token:
        raise CsrfRejected()
    return auth

async def get_current_user(
                           auth: Annotated[AuthSessionRecord, Depends(get_current_session)],
                           pool = Depends(get_pool)
) -> UserRecord:
    """
    获取当前请求的用户
    """
    async with pool.acquire() as conn:
        user =  await select_user_by_id(conn,auth.user_id)
    if not user.is_active:
        raise UserInactive(user.id)
    return user


async def require_json_content_type(request: Annotated[Request, Depends(require_trusted_origin)]) -> None:
    """
    基于 origin 的检查,
    检查请求的 Content-Type 是否为 application/json
    """
    message = Message()
    message["Content-Type"] = request.headers.get("Content-Type", "")
    if not message.get_content_type() == "application/json":
        raise InvalidContentType(message.get_content_type())
