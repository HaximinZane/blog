from fastapi import APIRouter,Depends
from ..agent.service import llm_read_post
from ..core.database import get_conn
from ..agent import runtime

router = APIRouter(prefix="/api/v1/agent",tags=["Agent"])

"""
由于 agent loop 功能太过复杂，我们把 loop 拆到了 runtime.py
其他简单的功能放在 service.py 
"""

@router.post("/text",operation_id="askAgent")
async def agent_text(message:str,conn=Depends(get_conn)):
    return await runtime.run(message,conn) # type: ignore

@router.post("/posts/{post_id}/ask",operation_id="askPost")
async def agent_post_ask(message:str,post_id:int,conn=Depends(get_conn)):
    return await llm_read_post(conn,message,post_id)

