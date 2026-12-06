from fastapi import FastAPI
from .routers import health,posts,agent,tags,users,auth
from fastapi.middleware.cors import CORSMiddleware
from .core.database import create_app_pool
from contextlib import asynccontextmanager
from .core.domain_error import DomainError
from .core.server_error import ServerError
from .core.exception_handler import *
from .core.config import get_settings

@asynccontextmanager
async def lifespan(app : FastAPI):
    app.state.pool = await create_app_pool()
    try:
        yield
    finally:
        await app.state.pool.close()



app = FastAPI(lifespan=lifespan)

app.exception_handler(DomainError)(domain_handler)
app.exception_handler(ServerError)(server_error_handler)
app.exception_handler(Exception)(unexpected_error_handler)

app.include_router(health.router)
app.include_router(posts.router)
app.include_router(agent.router)
app.include_router(tags.router)
app.include_router(users.router)
app.include_router(auth.router)

settings = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET","POST","DELETE","OPTIONS","HEAD","PATCH"],
    allow_headers=["*"],
)




