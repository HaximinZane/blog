import asyncpg
from fastapi import Depends
from ..repositories.user_repository import *
from ..core.domain_error import *
from ..models.input.post import *
from typing import Annotated
from fastapi import File, UploadFile
from ..core.database import get_conn

async def author_validation(author_id:int,conn:asyncpg.Connection = Depends(get_conn)):
    """
    验证用户是否是作者
    """
    user = await select_user_by_id(conn, author_id)
    if user.role == "reader":
        raise UserPermissionDenied(author_id)
    if user.is_active == False:
        raise UserInactive(author_id)  

async def file_handler(file: Annotated[UploadFile, File()]) -> FileCleaned:
    """
    处理文件上传，限制大小并解码
    """
    MAX_SIZE = 5 * 1024 * 1024  # 5MB
    if file.size is not None and file.size > MAX_SIZE:
        raise UploadFileTooLarge(file.filename, MAX_SIZE)
    if file.filename is None:
        raise FileNameMissing()
    raw = await file.read(MAX_SIZE)
    try:
        return FileCleaned(filename=file.filename, content=raw.decode("utf-8"))
    except UnicodeDecodeError:
        raise FileDecodeFailed(file.filename)