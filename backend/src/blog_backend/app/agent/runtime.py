# 用于多轮循环的创建
from .client import client
from .setup import build_manager
import json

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
            "content" : "你是一个可以执行工具调用的AI,按照用户的指令返回答复"
        }
    ]
    return prompt

async def run(prompt):
    llm = client()
    manager = build_manager()
    tools = manager.to_tools()
    input_list = await init_prompt(user_prompt=prompt)
    res = await llm.think(prompts=input_list,tools=tools)
    input_list += res.output # type: ignore
    for it in res.output : # type: ignore
        if it.type == "function_call":

            tool_output = await manager.execute(it.name,it.arguments)
            input_list.append(
                {
                "type" : "function_call_output",
                "call_id" : it.call_id,
                "output" : json.dumps(tool_output)
                })
    
    res = await llm.think(prompts=input_list,tools=tools)

    result = ""
    for it in res.output: # type: ignore
        if it.type == "message":
            result += it.content[0].text
    return result
    