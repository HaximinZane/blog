from dataclasses import dataclass
from pydantic import BaseModel,ValidationError
from typing import Callable
import asyncpg
import json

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
        """
        定义 self.tools 是名称到 Spec 信息的映射
        """
        self.tools : dict[str,ToolSpec] = {}

    async def to_tools(self) -> list:
        """
        按照OpenAI Response API 的规则导出工具
        """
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


    async def register(self,tool : ToolSpec):
        """
        在程序初始时装配tools
        注意这个不是运行时动态装配，不过似乎也可以
        """
        if tool.name not in self.tools:
            self.tools[tool.name] = tool


    async def execute(self,conn : asyncpg.Connection,name: str,paramters) -> str:
        """
        强制规定这里必须返回json格式的内容！！！
        所以result里必须model_json_dump
        """
        if name not in self.tools :
            return json.dumps({"status" : "error",
                    "detail" : f"找不到目标工具 {name}"})
        tool = self.tools[name]
        try:
            args = tool.args_model.model_validate_json(paramters,strict=True)
        except ValidationError as e:
            return json.dumps({"status" : "error",
                    "detail" : f"参数校验不通过 {e}"})
        try:
            result = await tool.handler(conn,**args.model_dump())
        except Exception as e:
            return json.dumps({"status" : "error",
                    "detail" : "backend execution failed"})
        return result
                                            

        