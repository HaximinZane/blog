from dotenv import load_dotenv
import os
import asyncpg
from fastapi import Request
from .server_error import PoolConnectionFailed

load_dotenv()
dsn = os.getenv("DSN")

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