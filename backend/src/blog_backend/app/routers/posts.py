from fastapi import APIRouter,Query,Depends,UploadFile,Form
from ..services import post_service,document_service
from typing import Annotated
from ..core.database import get_conn
from ..core.deps import *
from ..models.input.post import *
from ..models.output.post import *
from ..core.domain_error import *

router = APIRouter(tags=["posts"],prefix="/api/v1/posts")


@router.get("/",
            operation_id="listPosts",
            response_model=PostPageRecord)
async def list_posts(conn = Depends(get_conn),
                     skip:int = 0,limit: Annotated[int,Query(le=50,gt=0)] = 10,
                     keyword: Annotated[str | None, Query(max_length=100)] = None,
                     tag: str | None = None):
    """获取已发布的帖子列表, 支持分页和搜索"""
    return await post_service.list_public_posts(conn,skip,limit,keyword=keyword,tag=tag)

@router.get("/latest",operation_id="listLatestPosts",response_model=list[PostRecord])
async def list_latest_posts(conn = Depends(get_conn),
                            limit: Annotated[int,Query(le=20,gt=0)] = 5):
    """获取最新的已发布的帖子列表, 支持分页和搜索"""
    return await post_service.list_latest_posts(conn,limit)

@router.get("/{post_id}",operation_id="getPost")
async def get_post(post_id : int,
                   conn = Depends(get_conn)):
    """获取某个已发布的帖子的详细信息"""
    post =  await post_service.get_post_by_id(conn,post_id)
    if post.status != "published":
        raise PostAccessDenied(post_id)
    return post



@router.get("/author/{author_id}",
            operation_id="listAuthorPosts",
            response_model=PostPageRecord,
            dependencies=[Depends(author_validation)])
async def list_posts_by_author(author_id:int,
                               skip:int = 0,limit: Annotated[int,Query(le=50,gt=0)] = 10,
                               keyword: Annotated[str | None, Query(max_length=100)] = None,
                               tag: str | None = None,
                               conn = Depends(get_conn),):
    """获取某个作者的帖子列表, 支持分页和搜索"""
    return await post_service.list_posts_by_author(conn,author_id,skip,limit,keyword=keyword,tag=tag)


@router.get("/author/{author_id}/{post_id}",
            operation_id="getAuthorPost",
            response_model=PostDetailRecord,
            dependencies=[Depends(author_validation)])
async def get_post_by_author(author_id:int,post_id:int,
                             conn = Depends(get_conn)):
    """获取某个作者的某个帖子的详细信息, 支持看草稿"""
    post = await post_service.get_post_by_id(conn,post_id)
    if post.author_id != author_id:
        raise PostAccessDenied(post_id)
    return post

@router.post("/",
             operation_id="createPost",
             status_code=201,
             dependencies=[Depends(author_validation)])
async def create_post(author_id : int, 
                      post : PostCreate,
                      conn = Depends(get_conn)):
    """新建帖子, 同时会处理 tags"""
    return await post_service.create_post(conn,author_id,post)

@router.get("/{post_id}/related",
            operation_id="listRelatedPosts",
            response_model=list[PostRecord])
async def list_related_posts(post_id:int,
                            limit: Annotated[int,Query(le=20,gt=0)] = 5,
                            conn=Depends(get_conn),):
    """通过 tags 获取某个帖子的相关帖子列表"""
    return await post_service.list_related_posts(conn,post_id,limit)

@router.patch("/{post_id}",
              operation_id="updatePost",
              dependencies=[Depends(author_validation)])
async def update_post(post_id:int,author_id:int,
                      post:PostUpdate,
                      conn = Depends(get_conn)):
    """更新某个帖子的内容, 只能更新自己的帖子"""
    return await post_service.patch_post(conn,author_id,post_id,post)

@router.delete("/{post_id}",
               operation_id="deletePost",
               status_code=204,
               dependencies=[Depends(author_validation)])
async def delete_post(post_id:int,author_id:int,
                      conn = Depends(get_conn)):
    """删除某个帖子, 只能删除自己的帖子"""
    await post_service.remove_post(conn,author_id,post_id)

@router.post("/import",
             operation_id="importMarkdown",
             status_code=201,
             dependencies=[Depends(author_validation)])
async def import_markdown(file: Annotated[FileCleaned, Depends(file_handler)],
                          author_id:int,post_info : Annotated[PostImport, Form()],
                          conn = Depends(get_conn)):
    """导入 markdown 文件, 生成帖子"""
    post = PostCreate(
        title=post_info.title,
        summary=post_info.summary,
        content=file.content,
        status=post_info.status,
        tags=post_info.tags
    )
    return await document_service.import_markdown(conn,author_id,file.filename,post)

@router.get("/{post_id}/export",
            operation_id="exportMarkdown",
            response_model=PostExport)
async def export_markdown(post_id:int,
                          conn = Depends(get_conn)):
    """导出某个帖子为 markdown 文件"""
    return await document_service.export_markdown(conn,post_id)