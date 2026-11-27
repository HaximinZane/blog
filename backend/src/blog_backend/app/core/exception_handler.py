from fastapi import Request
from fastapi.responses import JSONResponse
from .domain_error import DomainError,STATUS_TABLE



async def domain_handler(request:Request,exc:DomainError):
    status_code = STATUS_TABLE[type(exc)]
    content = {"detail" : exc.message, "code" : exc.CODE, "details" : exc.details}
    return JSONResponse(status_code=status_code,content=content)
