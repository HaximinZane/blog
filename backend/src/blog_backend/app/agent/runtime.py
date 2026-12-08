# 用于多轮循环的创建
from .client import client
from .setup import build_manager
from fastapi.encoders import jsonable_encoder
import json
import asyncpg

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
            "content" : """你是一个理解文本内容并回答用户问题的助手。
            你内置于一个博客系统中，用户可以向你提问关于博客内容的问题，你需要根据博客内容来回答用户的问题。
            你可以调用系统提供的函数来获取博客内容。请注意，你只能回答与博客内容相关的问题，如果用户的问题无关，请明确告知用户。
            请回答: 该问题与帖子内容无关，请换个问题。
            但是注意，不管怎么样，都要有输出！！"""
        }
    ]
    return prompt

async def run(pool:asyncpg.Pool,prompt:str):
    """
    目前是一个手动两次 think，封装成一个 run 函数
    """
    llm = client()
    manager = await build_manager()
    tools = await manager.to_tools()
    input_list = await init_prompt(user_prompt=prompt)
    # 下面是第一次 think
    res = await llm.think(prompts=input_list,tools=tools)

    # res 的结构是一个json，详细见 client.py，里面的output是一个列表
    # 这个列表里包含 推理、输出、函数调用的参数等
    input_list += res.output # type: ignore 

    # 下面开始真正函数调用
    for it in res.output : # type: ignore
        if it.type == "function_call":
            async with pool.acquire() as conn:
                tool_output = await manager.execute(conn,it.name,it.arguments) # type: ignore
            input_list.append(
                {
                "type" : "function_call_output",
                "call_id" : it.call_id,
                "output" : json.dumps(jsonable_encoder(tool_output))
                })
            # 这里是把结果加到下次的输入数组里

    # 第二次 think
    res = await llm.think(prompts=input_list,tools=tools)

    # 输出
    result = ""
    for event in res.output: # type: ignore
        if event.type == "message":
            if event.content is not None:
                for it in event.content: # type: ignore
                    if it.type == "output_text":
                        result += it.text
    return result
    