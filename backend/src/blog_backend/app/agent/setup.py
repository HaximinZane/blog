from .core.ToolManager import Registry,ToolSpec
from .tools import ReadArgs,read_post

ReadSpec = ToolSpec(
        name="read_post",
        description="use post_id to read a published post",
        args_model=ReadArgs,
        handler=read_post,
        read_only=True
        )

tool_specs = [ReadSpec,]

async def build_manager() -> Registry:
    manager = Registry()
    for spec in tool_specs:
        await manager.register(spec)
    return manager

