from pydantic import BaseModel

class AuthorRecord(BaseModel):
    id : int
    username : str
    role : str
    is_active : bool

class UserRecord(BaseModel):
    id : int
    username : str
    email : str
    hash_password : str
    role : str
    is_active : bool