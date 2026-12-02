from fastapi import APIRouter,Depends
from ..core.database import get_conn
from ..services import user_service

router = APIRouter(prefix="/api/v1/users",tags=["users"])

@router.get("/user/{user_id}",operation_id="getUser")
async def get_user(user_id:int,conn = Depends(get_conn)):
    return await user_service.get_user_by_id(conn,user_id)