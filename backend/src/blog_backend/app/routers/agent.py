from fastapi import APIRouter,Depends,Body
from ..core.security.sucure import *
from typing import Annotated
from ..agent.service import llm_read_post
from ..core.database import get_conn
from ..agent import runtime

router = APIRouter(prefix="/api/v1/agent",tags=["Agent"])

"""
由于 agent loop 功能太过复杂，我们把 loop 拆到了 runtime.py
其他简单的功能放在 service.py 
"""

@router.post("/text",
             operation_id="askAgent",
             dependencies=[Depends(require_json_content_type),
                           Depends(get_current_user)])
async def agent_text(message:Annotated[str, Body()],
                     pool=Depends(get_pool),):
    return await runtime.run(pool,message) # type: ignore

@router.post("/posts/{post_id}/ask",
             operation_id="askPost",
             dependencies=[Depends(require_json_content_type),
                           Depends(get_current_user)])
async def agent_post_ask(post_id:int,
                         message:Annotated[str, Body()],
                         pool=Depends(get_pool)):
    return await llm_read_post(pool,message,post_id)

