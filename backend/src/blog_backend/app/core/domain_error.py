class DomainError(Exception):
    CODE = "DOMAIN_ERROR"
    def __init__(self,message:str,details:dict):
        super().__init__(message)
        self.message = message
        self.details = details

# 下面将会定义一些细致的业务错误

class AuthorNotFound(DomainError):
    CODE = "AUTHOR_NOT_FOUND"
    def __init__(self, id : int):
        super().__init__(message=f"author {id} not found",
                         details={"author id" : id})

class PostNotFound(DomainError):
    CODE = "POST_NOT_FOUND"
    def __init__(self,id:int):
        super().__init__(message=f"post {id} not found",
                         details={"post id" : id})

class PostAccessDenied(DomainError):
    CODE = "POST_ACCESS_DENIED"
    def __init__(self,post_id : int):
        super().__init__(message=f"access to post {post_id} is forbidden",
                         details={"post id" : post_id})

# 下面会定义一下 agent 错误


class ModelConfigMissing(DomainError):
    CODE = "MODEL_CONFIG_MISSING"
    def __init__(self, field: str):
        super().__init__(
            f"Missing required model config: {field}",
            {"required" : field})

class ModelAuthFailed(DomainError):
    CODE = "MODEL_AUTH_FAILED"
    def __init__(self,message:str):
        super().__init__(
            message=message,
            details={}
        )

class ModelTransientFailed(DomainError):
    CODE = "MODEL_TRANSIENT_FAILED"
    def __init__(self,message:str):
        super().__init__(
            message=message,
            details={}
        )

class AgentRuntimeError(DomainError):
    CODE = "AGENT_RUNTIME_ERROR"
    def __init__(self,model):
        super().__init__(
            message="agent running error caused by model provider",
            details={"model" : model}
        )
# 下面是错误与对应的 status_code 表，
# 这个设计便于 JSONResponse 获得参数

STATUS_TABLE : dict[type[DomainError],int] = {
    AuthorNotFound : 404,
    PostNotFound : 404,
    PostAccessDenied : 403,
    ModelConfigMissing : 400,
    ModelAuthFailed : 400,
    ModelTransientFailed : 400,
    AgentRuntimeError : 400
}