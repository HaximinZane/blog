from pydantic import BaseModel
from datetime import datetime
from enum import Enum

class PostStatus(str, Enum):
    draft = "draft"
    published = "published"
    archived = "archived"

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
    status : PostStatus
    published_at : datetime | None = None
    updated_at : datetime

class PostDetailRecord(PostRecord):
    content : str

class PostPageRecord(BaseModel):
    posts : list[PostRecord]
    total : int
    skip : int
    limit : int



