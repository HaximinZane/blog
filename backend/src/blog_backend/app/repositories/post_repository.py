import asyncpg
from pydantic import ValidationError
from ..models.internal.post import *
from ..core.domain_error import *
from ..core.server_error import *

async def select_public_page(
    conn: asyncpg.Connection,
    skip: int,
    limit: int,
    keyword: str | None = None,
    tag: str | None = None
) -> PostPageRecord:
    """
    分页获取已发布的帖子
    """
    rows = await conn.fetch("""
        SELECT id, author_id, title, summary, status, published_at, updated_at,
        ARRAY(SELECT t.name FROM tags t JOIN post_tags pt ON t.id = pt.tag_id WHERE pt.post_id = p.id) AS tags
        FROM posts p
        WHERE status = 'published'
        AND ($1::text IS NULL 
            OR title ILIKE '%' || $1 || '%' 
            OR summary ILIKE '%' || $1 || '%' 
            OR content ILIKE '%' || $1 || '%')
        AND ($2::text IS NULL 
            OR id IN 
            (SELECT pt.post_id 
            FROM post_tags pt 
            JOIN tags t ON pt.tag_id = t.id 
            WHERE t.slug = $2))
        ORDER BY id 
        OFFSET $3 LIMIT $4""",
        keyword, tag.casefold() if tag else None, skip, limit
    )
    if not rows:
        return PostPageRecord(posts=[], total=0, skip=skip, limit=limit)
    try:
        posts = [PostRecord.model_validate(dict(row)) for row in rows]
    except ValidationError as e:
        raise PostRecordInvalid() from e
    return PostPageRecord(
        posts=posts,
        total=await conn.fetchval("""
        SELECT COUNT(*) FROM posts 
        WHERE status = 'published'
                AND ($1::text IS NULL 
            OR title ILIKE '%' || $1 || '%' 
            OR summary ILIKE '%' || $1 || '%' 
            OR content ILIKE '%' || $1 || '%')
        AND ($2::text IS NULL 
            OR id IN 
            (SELECT pt.post_id 
            FROM post_tags pt 
            JOIN tags t ON pt.tag_id = t.id 
            WHERE t.slug = $2))""", keyword, tag.casefold() if tag else None),
        skip=skip,
        limit=limit
    )

async def select_post_by_id(
    conn: asyncpg.Connection,
    post_id: int,
    for_update: bool = False
) -> PostDetailRecord:
    """
    按照编号查帖子的详细信息,
    如果 for_update 为 True, 则在事务中锁定该行,
    会抛出 PostNotFound 异常，如果没有找到该帖子,
    需要自己校验 status
    """   
    lock_clause = "FOR UPDATE" if for_update else ""
    if lock_clause and not conn.is_in_transaction():
        raise RowLockWithoutTransaction()
    row = await conn.fetchrow(f"""
        SELECT id, author_id, title, content, summary, status, published_at,updated_at,
        ARRAY(SELECT t.name FROM tags t JOIN post_tags pt ON t.id = pt.tag_id WHERE pt.post_id = p.id) AS tags
        From posts p
        WHERE id = $1
        {lock_clause}
    """, post_id)

    if not row:
        raise PostNotFound(post_id)
    try :
        return PostDetailRecord.model_validate(dict(row)) # type: ignore
    except ValidationError as e:
        raise PostRecordInvalid() from e

async def select_posts_by_author(
    conn: asyncpg.Connection,
    author_id: int,
    skip: int,
    limit: int,
    keyword: str | None = None,
    tag: str | None = None
) -> PostPageRecord:
    """
    分页获取某个作者的已发布的帖子
    """
    rows = await conn.fetch("""
        SELECT id, author_id, title, summary, status, published_at, updated_at,
        ARRAY(SELECT t.name FROM tags t JOIN post_tags pt ON t.id = pt.tag_id WHERE pt.post_id = p.id) AS tags
        FROM posts p
        WHERE author_id = $1
        AND ($2::text IS NULL 
            OR title ILIKE '%' || $2 || '%' 
            OR summary ILIKE '%' || $2 || '%' 
            OR content ILIKE '%' || $2 || '%')
        AND ($3::text IS NULL 
            OR id IN 
            (SELECT pt.post_id 
            FROM post_tags pt 
            JOIN tags t ON pt.tag_id = t.id 
            WHERE t.slug = $3))
        ORDER BY id
        LIMIT $4 OFFSET $5
    """, author_id, keyword, tag, limit, skip)
    try:
        return PostPageRecord(
            posts=[PostRecord.model_validate(dict(row)) for row in rows],  
            total=await conn.fetchval("""
                SELECT COUNT(*) FROM posts
                WHERE author_id = $1
                AND ($2::text IS NULL 
                    OR title ILIKE '%' || $2 || '%' 
                    OR summary ILIKE '%' || $2 || '%' 
                    OR content ILIKE '%' || $2 || '%')
                AND ($3::text IS NULL 
                    OR id IN 
                    (SELECT pt.post_id 
                    FROM post_tags pt 
                    JOIN tags t ON pt.tag_id = t.id 
                    WHERE t.slug = $3))""",
            author_id, keyword, tag.casefold() if tag else None),
            skip=skip,
            limit=limit
        )
    except ValidationError as e:
        raise PostRecordInvalid() from e
    

async def insert_post(
    conn: asyncpg.Connection,
    author_id: int,
    title: str,
    summary: str | None,
    content: str,
    status: str
) -> int:
    """
    插入新帖子并返回其ID
    """
    if status != "published":
        new_id = await conn.fetchval("""
        INSERT INTO posts 
        (author_id,title,summary,status,content)
        VALUES ($1,$2,$3,$4,$5)
        RETURNING id""",
        author_id,title,summary,status,content
        )
    else:
        new_id = await conn.fetchval("""
        INSERT INTO posts
        (author_id,title,summary,status,content,published_at)
        VALUES ($1,$2,$3,$4,$5,now())
        RETURNING id""",
        author_id,title,summary,status,content
        )
    return new_id

async def replace_post_tags(conn : asyncpg.Connection,tags_id:list[int],post_id:int):
    tags_id = list(set(tags_id))
    await conn.execute("""
        DELETE FROM post_tags WHERE post_id = $1""",
        post_id
    )
    for tag_id in tags_id:
        await conn.execute("""
            INSERT INTO post_tags (post_id, tag_id)
            VALUES ($1, $2)""",
            post_id, tag_id
        )

async def insert_tags(
    conn: asyncpg.Connection,
    tags: list[str],
    slugs: list[str]
) -> list[int]:
    """
    插入标签并关联到帖子
    """
    tag_ids = []
    for tag, slug in zip(tags, slugs):
        id = await conn.fetchval("""
            INSERT INTO tags (name, slug) 
            VALUES ($1, $2) ON CONFLICT (slug) DO UPDATE SET name = tags.name
            RETURNING id""",
            tag, slug
        )
        if id is not None:
            tag_ids.append(id)
    return tag_ids



async def select_tags(conn: asyncpg.Connection) -> list[TagRecord]:
    rows = await conn.fetch("SELECT id, name, slug FROM tags")
    try :
        return [TagRecord.model_validate(dict(row)) for row in rows]
    except ValidationError as e:
        raise PostRecordInvalid() from e

async def select_post_tags(conn: asyncpg.Connection, post_id: int) -> list[TagRecord]:
    rows = await conn.fetch("""
        SELECT t.id, t.name, t.slug
        FROM tags t
        JOIN post_tags pt ON t.id = pt.tag_id
        WHERE pt.post_id = $1""",
        post_id
    )
    try :
        return [TagRecord.model_validate(dict(row)) for row in rows]
    except ValidationError as e:
        raise PostRecordInvalid() from e

async def select_latest_posts(conn: asyncpg.Connection, limit: int = 5) -> list[PostRecord]:
    rows = await conn.fetch("""
        SELECT id, author_id, title, summary, status, published_at, updated_at,
        ARRAY(SELECT t.name FROM tags t JOIN post_tags pt ON t.id = pt.tag_id WHERE pt.post_id = p.id) AS tags
        FROM posts p
        WHERE status = 'published'
        ORDER BY published_at DESC NULLS LAST, id DESC
        LIMIT $1""", limit)
    try:
        return [PostRecord.model_validate(dict(row)) for row in rows]
    except ValidationError as e:
        raise PostRecordInvalid() from e


async def select_related_posts(conn: asyncpg.Connection, 
                               post_id: int, limit: int = 5,
                               tags : list[str]=[]) -> list[PostRecord]:
        
        if not tags:
            return []
        rows = await conn.fetch("""
            SELECT id, author_id, title, summary,status, published_at,updated_at,
            ARRAY(SELECT t.name FROM tags t JOIN post_tags pt ON t.id = pt.tag_id WHERE pt.post_id = p.id) AS tags
            FROM posts p
            WHERE status = 'published' AND id != $1 AND EXISTS (
                SELECT 1 FROM post_tags pt
                JOIN tags t ON pt.tag_id = t.id
                WHERE pt.post_id = p.id AND t.slug = ANY($2::text[])
            )
            ORDER BY published_at DESC NULLS LAST, id DESC
            LIMIT $3""", post_id, tags, limit)
        try:
            return [PostRecord.model_validate(dict(row)) for row in rows]
        except ValidationError as e:
            raise PostRecordInvalid() from e

async def update_post(
    conn: asyncpg.Connection,
    post_id: int,
    values: dict
) -> int:
    sets = [f"{column} = ${i}" for i, column in enumerate(values, start=2)]
    sets.append("updated_at = GREATEST(updated_at + INTERVAL '1 microsecond', now())")
    return await conn.fetchval(f"""
        UPDATE posts
        SET {", ".join(sets)}
        WHERE id = $1
        RETURNING id""",
        post_id, *values.values()
    )



async def delete_post(conn: asyncpg.Connection, post_id: int) -> None:
    await conn.execute("""
        DELETE FROM posts WHERE id = $1""",
        post_id
    )