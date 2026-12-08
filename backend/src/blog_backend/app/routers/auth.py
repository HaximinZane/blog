from fastapi import APIRouter, Depends, Request,Response
from ..core.database import get_conn
from typing import Annotated
from ..models.input.user import *
from ..models.output.user import *
from ..models.output.auth import *
from ..core.security.sucure import *
from ..services import auth_service


router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

@router.post("/register",
             response_model=UserRecord,
             dependencies=[Depends(require_json_content_type)],
             status_code=201)
async def register_user(user : UserRegister,
                        response: Response,
                        conn = Depends(get_conn)
):
    """
    注册新用户
    """
    response.headers["Cache-Control"] = "no-store"
    return await auth_service.create_user(conn,user)


@router.post("/login",
             dependencies=[Depends(require_json_content_type)],
             status_code=201)
async def login_user(login : UserLogin,
                     settings: Annotated[Settings, Depends(get_settings)],
                     request: Request,
                     response : Response,
                     conn = Depends(get_conn),
) -> int:
    """
    用户登录, 前端通过状态码确定是否登录成功,
    返回 user_id, 
    并在 cookie 中设置 session 和 csrf_token
    """
    old_session = request.cookies.get(settings.session_cookie_name)
    record:AuthSessionRecord = await auth_service.create_auth_session(conn, login, settings,old_session)
    response.headers["Cache-Control"] = "no-store"
    response.set_cookie(key=settings.session_cookie_name, 
                        value=record.session, 
                        httponly=True, 
                        secure=settings.session_cookie_secure, 
                        samesite="lax", 
                        max_age=settings.session_ttl_seconds)
    response.set_cookie(key="csrf_token", 
                        value=record.csrf_token, 
                        httponly=False, 
                        secure=settings.session_cookie_secure, 
                        samesite="lax", 
                        max_age=settings.session_ttl_seconds)
    return record.user_id
   
@router.get("/me")
async def read_me(user: UserRecord = Depends(get_current_user)):
    """
    获取当前登录用户信息
    """
    return user

@router.post("/logout",
            dependencies=[Depends(require_json_content_type)],
            status_code=204)
async def logout_user(response: Response,
                      auth: Annotated[AuthSessionRecord, Depends(require_csrf_token)],
                      conn = Depends(get_conn)
):
    """
    用户登出, 删除 session 和 csrf_token
    """
    await auth_service.delete_auth_session(conn, auth.session)
    response.headers["Cache-Control"] = "no-store"
    response.delete_cookie(key="blog_session")
    response.delete_cookie(key="csrf_token")


# @router.post("/reset-password",
#             dependencies=[Depends(require_json_content_type)],
#             status_code=204)
# async def reset_password(reset: UserResetPassword,
#                          conn = Depends(get_conn)
# ):
#     """
#     重置密码, 需要提供用户名和邮箱, 验证通过后修改密码
#     """
#     await auth_service.reset_password(conn, reset)