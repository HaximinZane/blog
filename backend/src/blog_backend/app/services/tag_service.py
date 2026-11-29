from ..repositories.post_repository import select_tags

async def list_tags(conn):
    return await select_tags(conn)
