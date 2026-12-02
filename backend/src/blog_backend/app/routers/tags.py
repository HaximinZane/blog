from fastapi import APIRouter,Depends
from ..core.database import get_conn
from ..services import tag_service
from ..models.output.tag import *


router = APIRouter(prefix="/api/v1/tags",tags=["tags"])

@router.get("/",
            operation_id="listTags",
            response_model=list[TagRecord])
async def tags(conn = Depends(get_conn)):
    return await tag_service.list_tags(conn=conn)

@router.get("/counts",
            operation_id="listTagCounts",
            response_model=list[TagCountRecord])
async def tag_counts(conn = Depends(get_conn)):
    return await tag_service.list_tag_counts(conn=conn)