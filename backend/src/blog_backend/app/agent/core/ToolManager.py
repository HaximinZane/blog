from dataclasses import dataclass
from pydantic import BaseModel,ValidationError
from typing import Callable
import asyncpg

@dataclass
class ToolContext:
    pool : asyncpg.Pool

@dataclass
class ToolSpec:
    name : str
    description : str
    args_model : type[BaseModel]
    handler : Callable
    read_only : bool = True


class Registry:
    def __init__(self):
        self.tools : dict[str,ToolSpec] = {}

    def to_tools(self) -> list:
        """导出工具"""
        sdk_tools = []
        for tool in self.tools.values():
            sdk_tool = {
                "type" : "function",
                "name" : tool.name,
                "decription" : tool.description,
                "parameters" : tool.args_model.model_json_schema()
            }            
            sdk_tools.append(sdk_tool)
        return sdk_tools


    def register(self,tool : ToolSpec) -> dict :

        if tool.name in self.tools:
            return {"status" : "error",
                    "detail" : f"已有同名工具 {tool.name}"}
        self.tools[tool.name] = tool
        return {"status" : "ok",
                "detail" : f"成功装配工具 {tool.name}"}

    async def execute(self,name,paramters) -> dict:
        if name not in self.tools :
            return {"status" : "error",
                    "detail" : f"找不到目标工具 {name}"}
        tool = self.tools[name]
        try:
            args = tool.args_model.model_validate_json(paramters,strict=True)
        except ValidationError as e:
            return {"status" : "error",
                    "detail" : f"参数校验不通过 {e}"}
        async with asyncpg.create_pool("postgres://blog_user:zhm20070205@localhost:5433/blog_db") as ctx:
            try:
                result = await tool.handler(ctx,**args.model_dump())
            except Exception as e:
                return {"status" : "error",
                        "detail" : "backend execution failed"}
            return {"status" : "ok",
                    "detail" : result["content"]}
                                            

        