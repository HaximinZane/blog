from fastapi import Request
from fastapi.responses import JSONResponse
from .domain_error import DomainError,STATUS_TABLE
from .server_error import ServerError,SERVER_STATUS_TABLE



async def domain_handler(request:Request,exc:DomainError):
    status_code = STATUS_TABLE[exc.CODE]
    content = {"detail" : exc.message, "code" : exc.CODE, "details" : exc.details}
    return JSONResponse(status_code=status_code,content=content)

async def server_error_handler(request:Request,exc:ServerError):
    status_code = SERVER_STATUS_TABLE[exc.CODE]
    content = {"detail" : exc.message, "code" : exc.CODE, "details" : exc.details}
    return JSONResponse(status_code=status_code,content=content)

async def unexpected_error_handler(request:Request,exc:Exception):
    status_code = 500
    content = {"detail" : "unexpected server error", "code" : "UNEXPECTED_ERROR", "details" : {"error" : str(exc)}}
    # 上生产的时候记得关掉 str(exc) 的输出，避免泄露敏感信息
    return JSONResponse(status_code=status_code,content=content)