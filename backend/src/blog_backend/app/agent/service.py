from .client import client
from ..services.post_service import get_post_by_id
from openai.types.responses import Response
from pydantic import BaseModel
from ..core.domain_error import AgentRuntimeError
import asyncpg
from fastapi.encoders import jsonable_encoder
import json


class Usage(BaseModel):
    input_tokens : int
    input_cached : int
    output_tokens : int
    reasoning_tokens : int


async def parse_response(response : Response):
    reasoning = ""
    output = ""
    
    raw_usage = response.usage
    for event in response.output:
        if event.type == "reasoning":
            if event.content is not None:
                for it in event.content: # type: ignore
                    if it.type == "reasoning_text":
                        reasoning += it.text
        if event.type == "message":
            if event.content is not None:
                for it in event.content: # type: ignore
                    if it.type == "output_text":
                        output += it.text

    assert raw_usage is not None
    usage = Usage(
        input_tokens=raw_usage.input_tokens,
        input_cached=raw_usage.input_tokens_details.cached_tokens,
        output_tokens=raw_usage.output_tokens,
        reasoning_tokens=raw_usage.output_tokens_details.reasoning_tokens
    )
    return reasoning,output,usage



async def init_prompt(user_prompt):
    prompt = [
        {
            "type" : "message",
            "role" : "user",
            "content" : user_prompt
        },
        {
            "type" : "message",
            "role" : "system",
            "content" : """你是一个理解文本内容并回答用户问题的助手.
            注意，如果用户的问题无关于文本内容，请回答: 该问题与帖子内容无关，请换个问题
            """
        }
    ]
    return prompt
# async def generate_text_stream(message):
#     agent = client()
#     response = "推理过程:\n\n"

#     reasoning,output,info = await agent.think(message)
#     usage = info["usage"] 
#     for text in reasoning:
#         response += text
#         yield response

#     response += "\n\n\n正文:\n\n"
#     for text in output:
#         response += text
#         yield response

#     response += "\n\n\n元信息:\n"
#     response += f"""
# 模型：{info["model"]}\n
# 响应状态：{info["status"]}\n
# 用量：\n
# 输入token: {usage.input_tokens}\n
# 输出token: {usage.output_tokens}  (推理: {usage.output_tokens_details.reasoning_tokens} token)\n
# 缓存命中:{usage.input_tokens_details.cached_tokens}\n 
# """
#     yield response
    
async def llm_read_post(pool: asyncpg.Pool,message:str,post_id:int):

    agent = client()
    async with pool.acquire() as conn:
        post = await get_post_by_id(conn,post_id) # type: ignore
    if post.status != "published":
        raise AgentRuntimeError("该帖子未发布，无法使用AI助手")
    prompt = await init_prompt(message)
    for it in prompt:
        if it.get("role") == "user":
            it["content"] += json.dumps(jsonable_encoder(post))
    response = await agent.think(prompts=prompt)
    if not response:
        raise AgentRuntimeError(agent.model)
    await agent._client.close()
    return response.output
