import asyncpg
from pydantic import ValidationError
from ..models.output.tag import *
from ..core.domain_error import *
from ..core.server_error import *

async def select_tags(conn: asyncpg.Connection) -> list[TagRecord]:
    rows = await conn.fetch("SELECT id, name, slug FROM tags")
    try :
        return [TagRecord.model_validate(dict(row)) for row in rows]
    except ValidationError as e:
        raise PostRecordInvalid() from e

async def select_tag_counts(conn: asyncpg.Connection) -> list[TagCountRecord]:
    rows = await conn.fetch("""
        SELECT t.id, t.name, t.slug, COUNT(pt.post_id) AS post_count
        FROM tags t
        LEFT JOIN post_tags pt ON t.id = pt.tag_id
        WHERE pt.post_id IN
        (SELECT id FROM posts WHERE status = 'published')
        GROUP BY t.id, t.name, t.slug
    """)
    try:
        return [TagCountRecord.model_validate(dict(row)) for row in rows]
    except ValidationError as e:
        raise PostRecordInvalid() from e