from ..models.input.post import *
from ..core.domain_error import *
import asyncpg
import re
from ..repositories.post_repository import *
from ..repositories.user_repository import *

async def list_public_posts(conn: asyncpg.Connection,
                            query: PostQuery
                            ) -> PostPageRecord: 
    """
    有分页地批量获取已发布的帖子的粗略信息,
    分页是 skip + limit,
    获取的内容由 ListPost pydantic 类规范
    """
    return await select_public_page(conn,
                                    query.skip,query.limit,
                                    keyword=query.keyword,tag=query.tag)

async def get_post_by_id(conn:asyncpg.Connection, 
                         post_id : int) -> PostDetailRecord:
    """
    通过 post_id 来获取某个帖子的详细信息
    """
    return await select_post_by_id(conn, post_id, for_update=False)


async def list_posts_by_author(conn: asyncpg.Connection, 
                               author_id:int, 
                               query: PostQuery,
                               status: list[Status] = [Status.PUBLISHED]
                               ) -> PostPageRecord: 
    """
    有分页地批量获取某个作者的已发布的帖子的粗略信息,
    分页是 skip + limit,
    获取的内容由 ListPost pydantic 类规范
    """
    status_str = [s.value for s in status]
    return await select_posts_by_author(conn,author_id,
                                        query.skip,query.limit,
                                        keyword=query.keyword,tag=query.tag,
                                        status=status_str
                                        )


async def clean_tags(tags:list):
    """
    清洗用户要新建的tag,
    并制作 slug (url友好型tag)
    """
    slugs = []
    tags = [t.strip() for t in tags]
    for tag in tags:
        slug = re.sub(r"\s+", "_", tag.lower())   
        slug = re.sub(r"-+", "-", slug).strip("-")
        slugs.append(slug)
    return tags,slugs


async def create_post(conn : asyncpg.Connection,
                      author_id : int,post : PostCreate
                      ) -> int:
    """
    新建 post,
    同时 tags 也批量新建
    """    
    tags,slugs = await clean_tags(post.tags)

    async with conn.transaction():
        new_id = await insert_post(conn,author_id,**post.model_dump(exclude={"tags"}))
        # 先往tags库里插入，如果已有tag，就不插入，没有就插入
        tag_ids = await insert_tags(conn, tags, slugs)
        await replace_post_tags(conn, tag_ids, new_id)
    return new_id

async def list_latest_posts(conn: asyncpg.Connection,
                            limit:int = 10) -> list[PostRecord]:
    """
    获取最新的已发布的帖子
    """
    return await select_latest_posts(conn, limit)

async def list_related_posts(conn: asyncpg.Connection,
                              post_id:int, limit:int = 5
                              ) -> list[PostRecord]:
    """
    获取与某个帖子相关的帖子,
    相关的定义是: 有相同的tag
    """
    return await select_related_posts(conn, post_id, limit)

async def patch_post(conn: asyncpg.Connection, 
                     author_id: int, post_id:int,
                     post: PostUpdate) -> PostDetailRecord:
    """
    更新某个帖子,
    只能更新自己的帖子
    """

    async with conn.transaction():
        record = await select_post_by_id(conn, post_id, for_update=True)
        if record.author_id != author_id:
            raise PostAccessDenied(post_id)
        if record.updated_at != post.expected_version:
            raise PostVersionConflict(post_id)

        content : dict = post.model_dump(exclude_unset=True,
                                         exclude={"tags","expected_version"})
        # 先判断状态的改变
        if record.status == PostStatus.published and post.status != PostStatus.published:
            content["published_at"] = None
        elif record.status != PostStatus.published and post.status == PostStatus.published:
            content["published_at"] = datetime.now()
        # 更新帖子内容
        new_id = await update_post(conn, post_id, content)
        if post.tags is not None:
            tags,slugs = await clean_tags(post.tags)
            tag_ids = await insert_tags(conn, tags, slugs)
            await replace_post_tags(conn, tag_ids, post_id)
        return await select_post_by_id(conn, new_id)

async def remove_post(conn: asyncpg.Connection, 
                      author_id: int, post_id:int) -> None:
    """
    删除某个帖子,
    只能删除自己的帖子
    """

    async with conn.transaction():
        record = await select_post_by_id(conn, post_id, for_update=True)
        if record.author_id != author_id:
            raise PostAccessDenied(post_id)
        await delete_post(conn, post_id)