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

class AuthorRecordInvalid(ServerError):
    CODE = "AUTHOR_RECORD_INVALID"
    def __init__(self):
        super().__init__(message="author record selected from database is invalid",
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

SERVER_STATUS_TABLE = {
    PostRecordInvalid.CODE: 500,
    AuthorRecordInvalid.CODE: 500,
    RowLockWithoutTransaction.CODE: 500,
    PoolConnectionFailed.CODE: 500,
}

