from pydantic import BaseModel, Field,EmailStr
from enum import Enum

class UserRegister(BaseModel):
    username: str = Field(..., max_length=100)
    email: EmailStr = Field(..., max_length=100)
    password: str = Field(..., min_length=8,max_length=128)
    model_config = {"extra": "forbid"}

class UserLogin(BaseModel):
    username: str = Field(..., max_length=100)
    password: str = Field(..., min_length=8,max_length=128)
    model_config = {"extra": "forbid"}

class UserQuery(BaseModel):
    username : str = Field(...,max_length=100)
    skip : int = Field(0,ge=0)
    limit : int = Field(10,gt=0,lt=20)

class UserResetPassword(BaseModel):
    username: str = Field(..., max_length=100)
    email: EmailStr = Field(..., max_length=100)
    new_password: str = Field(..., min_length=8,max_length=128)
    model_config = {"extra": "forbid"}

class UserUpdate(str,Enum):
    username = "username"
    email = "email"
    hash_password = "hash_password"