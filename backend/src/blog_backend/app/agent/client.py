import os
from dotenv import load_dotenv
from openai import AsyncOpenAI
from openai.types.responses import Response
from openai import (
    APIConnectionError, APITimeoutError, AuthenticationError,
    InternalServerError, OpenAIError, PermissionDeniedError, RateLimitError,
)
from ..core.domain_error import ModelConfigMissing,ModelAuthFailed,ModelTransientFailed

load_dotenv()
MODEL = os.environ["LLM_MODEL"]
APIKEY = os.getenv("LLM_API_KEY")
BASEURL = os.getenv("LLM_BASEURL")

class client:
    def __init__(self,model : str | None = None,
                 apikey : str | None = None,
                 baseurl : str | None = None):
        """
        初始化 _client 为 OpenAI SDK 异步client
        """
        self.model = model or MODEL
        apikey = apikey or APIKEY
        baseurl = baseurl or BASEURL

        if not self.model:
            raise ModelConfigMissing("model id")
        if not apikey :
            raise ModelConfigMissing("apikey")
        if not baseurl:
            raise ModelConfigMissing("baseurl")

        self._client = AsyncOpenAI(
            api_key=apikey,
            base_url=baseurl,
        )

    async def think(self,prompts : list, tools = [], effort="high") -> Response | None:
        """产生思考输出
        现在实际上是假流式，后面会改成真流式
        """

        try:
            response = await self._client.responses.create(
                model=self.model,
                input=prompts,
                stream=True,
                reasoning={
                    "effort" : effort # type: ignore
                },
                tools=tools
                # temperature=0.5
            ) # type: ignore

            async for chunk in response:
                if chunk.type == "response.completed":
                    return chunk.response
                
        except (AuthenticationError, PermissionDeniedError):
            raise ModelAuthFailed("API key is invalid or lacks permission.")
        except (APITimeoutError, APIConnectionError, RateLimitError, InternalServerError):
            raise ModelTransientFailed("Service temporarily unavailable, please retry")
        except OpenAIError:
            raise ModelAuthFailed("Model initialization failed due to configuration issue")

""" return 的结构
                                                                                                              
{
  "id": "resp_a4b5c22a1ab3e79c",
  "object": "response",
  "created_at": 1795758195.0,
  "status": "completed",
  "model": "DeepSeek-V4.1-Flash",
  "output": 
  [
    {
      "type": "reasoning",
      "id": "rs_b23d0e0f3f6e4572",
      "summary": [],
      "content": [
        {
          "type": "reasoning_text",
          "text": "用户要求读取 post_id=3 的文章，先调用 read_post 获取内容，不要自己编造。"
        }
      ]
    },
    {
      "type": "function_call",
      "id": "fc_85a3432a1444bd16",
      "call_id": "chatcmpl-tool-b5c070115844d192",
      "name": "read_post",
      "arguments": "{\"post_id\": 3}",
      "status": "completed"
    },
    {
        "type": "message",
        "id": "msg_...",
        "role": "assistant",
        "status": "completed",
        "content": [
            {"type": "output_text", "text": "这篇文章的标题是……", "annotations": []}
        ]
    }
  ],
  "parallel_tool_calls": true,
  "tool_choice": "required",
  "reasoning": {"effort": "low"},
  "usage": {
    "input_tokens": 324,
    "input_tokens_details": {
      "cached_tokens": 0,
      "input_tokens_per_turn": [],
      "cached_tokens_per_turn": []
    },
    "output_tokens": 40,
    "output_tokens_details": {
      "reasoning_tokens": 0,
      "tool_output_tokens": 0,
      "output_tokens_per_turn": [],
      "tool_output_tokens_per_turn": []
    },
    "total_tokens": 364
  }
}
                         
"""