import os
import asyncpg
from fastapi import Request
from .server_error import PoolConnectionFailed
from ..core.config import get_settings,Settings

settings = get_settings()
dsn = settings.database_url.get_secret_value()
async def create_app_pool() -> asyncpg.pool.Pool:
    try:
        pool = await asyncpg.create_pool(dsn=dsn)
    except Exception as e:
        raise PoolConnectionFailed() from e
    return pool

async def get_conn(request:Request):
    pool = request.app.state.pool
    async with pool.acquire() as conn:
        yield conn

async def get_pool(request:Request):
    return request.app.state.pool