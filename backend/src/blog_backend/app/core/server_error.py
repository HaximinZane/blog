class ServerError(Exception):
    CODE = "SERVER_ERROR"
    def __init__(self, message: str, details: dict):
        super().__init__(message)
        self.message = message
        self.details = details or {}

class PostRecordInvalid(ServerError):
    CODE = "POST_RECORD_INVALID"
    def __init__(self):
        super().__init__(message="post record selected from database is invalid",
                         details={})

class UserRecordInvalid(ServerError):
    CODE = "USER_RECORD_INVALID"
    def __init__(self):
        super().__init__(message="user record selected from database is invalid",
                         details={})

class RowLockWithoutTransaction(ServerError):
    CODE = "ROW_LOCK_WITHOUT_TRANSACTION"
    def __init__(self):
        super().__init__(
            message="row lock must be acquired inside a transaction",
            details={},
        )

class PoolConnectionFailed(ServerError):
    CODE = "POOL_CONNECTION_FAILED"
    def __init__(self):
        super().__init__(
            message="failed to acquire a connection from the pool",
            details={},
        )

class UserInsertFailed(ServerError):
    CODE = "USER_INSERT_FAILED"
    def __init__(self, username: str):
        super().__init__(message=f"failed to insert user {username}",
                         details={"username": username})

class AuthSessionInsertFailed(ServerError):
    CODE = "AUTH_SESSION_INSERT_FAILED"
    def __init__(self, user_id: int):
        super().__init__(
            message=f"failed to insert auth session for user {user_id}",
            details={"user id": user_id},
        )


SERVER_STATUS_TABLE = {
    PostRecordInvalid.CODE: 500,
    UserRecordInvalid.CODE: 500,
    RowLockWithoutTransaction.CODE: 500,
    PoolConnectionFailed.CODE: 500,
    UserInsertFailed.CODE: 500,
    AuthSessionInsertFailed.CODE: 500,
}

