from ..models.post import PostCreate,ListPost,DetailedPost
import asyncpg
import re

async def list_public_posts(conn: asyncpg.Connection,limit:int,skip:int = 0) -> list[ListPost]:
    """
    有分页地批量获取已发布的帖子的粗略信息,
    分页是 skip + limit,
    获取的内容由 ListPost pydantic类规范
    """

    rows = await conn.fetch("""
    SELECT id, author_id, title, summary, published_at
    FROM posts 
    WHERE status = $1 
    ORDER BY id 
    OFFSET $2 LIMIT $3""",
    'published',skip,limit)
    results = [ ListPost.model_validate(dict(row)) for row in rows]
    return results

async def get_public_post(conn:asyncpg.Connection,post_id : int) -> DetailedPost | None:
    """
    通过 post_id 来获取某个帖子的详细信息
    """

    row = await conn.fetchrow("""
    SELECT id, author_id, title, content, summary, published_at 
    FROM posts 
    WHERE id = $1 AND status = $2""",
    post_id,'published')
    if row:
        return DetailedPost.model_validate(dict(row))
    return None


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


async def create_post(conn : asyncpg.Connection,post : PostCreate):
    """
    新建 post,
    同时 tags 也批量新建
    """

    author_id = post.author_id

    if await conn.fetchval("""SELECT author_id from posts 
                            where author_id = $1""",
                            author_id) is None:
        raise ValueError("No such author")
    
    tags,slugs = await clean_tags(post.tags)
    if post.status != "published":
        new_id = await conn.fetchval("""INSERT INTO posts 
                (author_id,title,summary,status,content)
                VALUES ($1,$2,$3,$4,$5)
                RETURNING id""",
        post.author_id,post.title,post.summary,post.status,post.content)
    else:
        new_id = await conn.fetchval("""INSERT INTO posts
            (author_id,title,summary,status,content,published_at)
            VALUES ($1,$2,$3,$4,$5,now())
            RETURNING id""",
            post.author_id,post.title,post.summary,post.status,post.content)
    # 先往tags库里插入，如果已有tag，就不插入，没有就插入
    for tag,slug in zip(tags,slugs):
        await conn.execute("""INSERT INTO tags (name,slug) 
                VALUES ($1,$2) ON CONFLICT DO NOTHING""",
                tag,slug)
        await conn.execute("""INSERT INTO post_tags (post_id,tag_id)
                VALUES ($1,(SELECT id FROM tags WHERE slug = $2))""",
                new_id,slug)
    return new_id