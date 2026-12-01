class DomainError(Exception):
    CODE = "DOMAIN_ERROR"
    def __init__(self,message:str,details:dict):
        super().__init__(message)
        self.message = message
        self.details = details

# 下面将会定义一些细致的业务错误

class UserNotFound(DomainError):
    CODE = "USER_NOT_FOUND"
    def __init__(self, id : int):
        super().__init__(message=f"user {id} not found",
                         details={"user id" : id})

class PostNotFound(DomainError):
    CODE = "POST_NOT_FOUND"
    def __init__(self,id:int):
        super().__init__(message=f"post {id} not found",
                         details={"post id" : id})

class TagNotFound(DomainError):
    CODE = "TAG_NOT_FOUND"
    def __init__(self,tag:str):
        super().__init__(message=f"tag {tag} not found",
                         details={"tag" : tag})

class PostAccessDenied(DomainError):
    CODE = "POST_ACCESS_DENIED"
    def __init__(self,post_id : int):
        super().__init__(message=f"access to post {post_id} is forbidden",
                         details={"post id" : post_id})


class UserPermissionDenied(DomainError):
    CODE = "USER_PERMISSION_DENIED"
    def __init__(self, user_id: int):
        super().__init__(message=f"user {user_id} permission is denied",
                         details={"user id": user_id})
class UserInactive(DomainError):
    CODE = "USER_INACTIVE"
    def __init__(self, user_id: int):
        super().__init__(
            message=f"user {user_id} is not active",
            details={"user id": user_id},
        )


class PostVersionConflict(DomainError):
    CODE = "POST_VERSION_CONFLICT"
    def __init__(self, post_id: int):
        super().__init__(
            message=f"post {post_id} version conflict",
            details={"post id": post_id},
        )

class FileTypeError(DomainError):
    CODE = "FILE_TYPE_ERROR"
    def __init__(self, filename: str):
        super().__init__(
            message=f"file {filename} is not a markdown file",
            details={"filename": filename},
        )

class FileNameMissing(DomainError):
    CODE = "FILE_NAME_MISSING"
    def __init__(self):
        super().__init__(
            message="file name is missing",
            details={},
        )

class UploadFileTooLarge(DomainError):
    CODE = "UPLOAD_FILE_TOO_LARGE"
    def __init__(self, filename: str | None,max_size:int = 5*1024*1024):
        message = f"file {filename} is too large, max size is {max_size} bytes"
        super().__init__(
            message=message,
            details={"filename": filename, "max_size": max_size},
        )

class FileDecodeFailed(DomainError):
    CODE = "FILE_DECODE_FAILED"
    def __init__(self, filename: str | None):
        message = f"file {filename} decode failed, please check the file encoding"
        super().__init__(
            message=message,
            details={"filename": filename},
        )

class ExportPermissionDenied(DomainError):
    CODE = "EXPORT_PERMISSION_DENIED"
    def __init__(self, post_id: int):
        super().__init__(
            message=f"export post {post_id} is forbidden, the post status must be 'published'",
            details={"post id": post_id},
        )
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

STATUS_TABLE : dict[str,int] = {
    UserNotFound.CODE : 404,
    PostNotFound.CODE : 404,
    PostAccessDenied.CODE : 403,
    UserPermissionDenied.CODE : 403,
    UserInactive.CODE : 403,
    PostVersionConflict.CODE : 409,
    FileTypeError.CODE : 422,

    ModelConfigMissing.CODE : 400,
    ModelAuthFailed.CODE : 400,
    ModelTransientFailed.CODE : 400,
    AgentRuntimeError.CODE : 400
}