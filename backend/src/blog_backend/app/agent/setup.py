from .core.ToolManager import Registry,ToolSpec
from .tools import ReadArgs,read_post

def ReadSpec():
    return ToolSpec(
        name="read_post",
        description="use post_id to read any published post",
        args_model=ReadArgs,
        handler=read_post,
        read_only=True
    )





def build_manager():

    manager = Registry()

    manager.register(ReadSpec())

    return manager

