from pydantic import BaseModel,EmailStr
from enum import Enum
from datetime import datetime

class UserRole(str, Enum):
    author = "author"
    admin = "admin"

class UserRecord(BaseModel):
    id : int
    username : str
    email : EmailStr
    role : UserRole
    is_active : bool
    model_config = {"extra": "ignore"}

class UserWithPassword(UserRecord):
    hash_password : str




