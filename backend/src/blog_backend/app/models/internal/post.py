from pydantic import BaseModel,Field
from datetime import datetime


class TagRecord(BaseModel):
    id : int
    name : str
    slug : str


class PostRecord(BaseModel):
    id : int
    author_id : int
    title : str
    tags : list[str] = []
    summary : str | None = None
    published_at : datetime | None = None

class PostDetailRecord(PostRecord):
    content : str
    updated_at : datetime

class PostStatusRecord(PostDetailRecord):
    status : str


class PostPageRecord(BaseModel):
    posts : list[PostRecord]
    total : int
    skip : int
    limit : int

class UserRecord(BaseModel):
    id : int
    username : str
    email : str
    hash_password : str
    role : str
    is_active : bool

