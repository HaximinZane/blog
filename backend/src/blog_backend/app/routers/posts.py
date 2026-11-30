from fastapi import APIRouter,Query,Depends
from ..services import post_service
from typing import Annotated
from ..core.database import get_conn
from ..models.post import *
from ..models.internal.post import *

router = APIRouter(tags=["posts"],prefix="/api/v1/posts")

@router.get("/",response_model=PostPageRecord)
async def list_posts(conn = Depends(get_conn),skip:int = 0,limit: Annotated[int,Query(le=50,gt=0)] = 10,keyword: Annotated[str | None, Query(max_length=100)] = None,tag: str | None = None):
    return await post_service.list_public_posts(conn,skip,limit,keyword=keyword,tag=tag)

@router.get("/latest",response_model=list[PostRecord])
async def list_latest_posts(conn = Depends(get_conn),limit: Annotated[int,Query(le=20,gt=0)] = 5):
    return await post_service.list_latest_posts(conn,limit)

@router.get("/{post_id}")
async def get_post(post_id : int,conn = Depends(get_conn)):
    return await post_service.get_public_post(conn,post_id)

@router.get("/author/{author_id}",response_model=PostPageRecord)
async def list_posts_by_author(author_id:int,conn = Depends(get_conn),skip:int = 0,limit: Annotated[int,Query(le=50,gt=0)] = 10,keyword: Annotated[str | None, Query(max_length=100)] = None,tag: str | None = None):
    return await post_service.list_posts_by_author(conn,author_id,skip,limit,keyword=keyword,tag=tag)

@router.get("/author/{author_id}/{post_id}")
async def get_post_by_author(author_id:int,post_id:int,conn = Depends(get_conn)):
    return await post_service.get_post_by_author(conn,author_id,post_id)

@router.post("/",status_code=201)
async def create_post(author_id : int, post : PostCreate,conn = Depends(get_conn)):
    return await post_service.create_post(conn,author_id,post)

@router.get("/{post_id}/related",response_model=list[PostRecord])
async def list_related_posts(post_id:int,conn = Depends(get_conn),limit: Annotated[int,Query(le=20,gt=0)] = 5):
    return await post_service.list_related_posts(conn,post_id,limit)

@router.patch("/{post_id}")
async def update_post(post_id:int,author_id:int,post:PostUpdate,conn = Depends(get_conn)):
    return await post_service.patch_post(conn,author_id,post_id,post)

@router.delete("/{post_id}",status_code=204)
async def delete_post(post_id:int,author_id:int,conn = Depends(get_conn)):
    await post_service.remove_post(conn,author_id,post_id)