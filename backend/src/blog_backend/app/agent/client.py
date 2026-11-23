import asyncio
import os
from dotenv import load_dotenv
from openai import AsyncOpenAI

load_dotenv()
MODEL = os.environ["LLM_MODEL"]
APIKEY = os.getenv("LLM_API_KEY")
BASEURL = os.getenv("LLM_BASEURL")

class client:
    def __init__(self,model : str | None = None,apikey : str | None = None,baseurl : str | None = None):
        self.model = model or MODEL
        apikey = apikey or APIKEY
        baseurl = baseurl or BASEURL

        if not self.model or not apikey or not baseurl:
            raise RuntimeError("lack the message of model")
        self._client = AsyncOpenAI(
            api_key=apikey,
            base_url=baseurl,
            timeout=60
        )

    async def think(self,prompts : list,tools,effort="high"):
        if not self.model :
            raise ValueError("model can't be NULL")
        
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
        