class DomainError(Exception):
    CODE = "DOMAIN_ERROR"
    def __init__(self,message:str,details:dict):
        super().__init__(message)
        self.message = message
        self.details = details

# 下面将会定义一些细致的业务错误

class UserNotFound(DomainError):
    CODE = "USER_NOT_FOUND"
    def __init__(self, user : int|str):
        super().__init__(message=f"user {user} not found",
                         details={"user" : user})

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

class AuthenticationFailed(DomainError):
    CODE = "AUTHENTICATION_FAILED"
    def __init__(self, username: str):
        super().__init__(
            message=f"authentication failed for user {username}",
            details={"username": username},
        )

class SessionNotFound(DomainError):
    CODE = "SESSION_NOT_FOUND"
    def __init__(self, session: str):
        super().__init__(
            message=f"session {session} not found",
            details={"session": session},
        )

class UserAlreadyExists(DomainError):
    CODE = "USER_ALREADY_EXISTS"
    def __init__(self, username: str):
        super().__init__(
            message=f"user {username} already exists",
            details={"username": username},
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

# 下面定义一些安全错误
class CsrfRejected(DomainError):
    CODE = "CSRF_REJECTED"
    def __init__(self, csrf_token:str|None = None):
        super().__init__(
            message=f"csrf token {csrf_token} rejected",
            details={"csrf token" : csrf_token}
        )

class InvalidContentType(DomainError):
    CODE = "INVALID_CONTENT_TYPE"
    def __init__(self, content_type:str|None = None):
        super().__init__(
            message=f"content type {content_type} is invalid, must be application/json",
            details={"content type" : content_type}
        )

class OriginNotTrusted(DomainError):
    CODE = "ORIGIN_NOT_TRUSTED"
    def __init__(self, origin:str|None = None):
        super().__init__(
            message=f"origin {origin} is not trusted",
            details={"origin" : origin}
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
    UserAlreadyExists.CODE : 409,
    FileNameMissing.CODE : 422,
    UploadFileTooLarge.CODE : 413,
    SessionNotFound.CODE : 401,
    FileDecodeFailed.CODE : 422,
    ExportPermissionDenied.CODE : 403,
    AuthenticationFailed.CODE : 401,


    ModelConfigMissing.CODE : 400,
    ModelAuthFailed.CODE : 400,
    ModelTransientFailed.CODE : 400,
    AgentRuntimeError.CODE : 400,

    CsrfRejected.CODE : 403,
    InvalidContentType.CODE : 415,
    OriginNotTrusted.CODE : 403,
}