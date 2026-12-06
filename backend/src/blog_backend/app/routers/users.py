from fastapi import APIRouter,Depends,Query
from typing import Annotated
from ..core.database import get_conn
from ..services import user_service
from ..models.output.user import *
from ..models.input.user import *

router = APIRouter(prefix="/api/v1/users",tags=["users"])

@router.get("/",
            operation_id="getUserByName",
            response_model=UserPageRecord)
async def get_user_by_name(user : Annotated[UserQuery,Query(...)],
                           conn = Depends(get_conn)):
    return await user_service.get_users_by_name(conn,user)


@router.get("/{user_id}",
            operation_id="getUser",
            response_model=UserRecord)
async def get_user(user_id:int,
                   conn = Depends(get_conn)):
    return await user_service.get_user_by_id(conn,user_id)


