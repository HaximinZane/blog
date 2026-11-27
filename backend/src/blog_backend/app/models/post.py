from pydantic import BaseModel,Field
from enum import Enum
from datetime import datetime

class Status(str,Enum):
    DRAFT = "draft"
    PUBLISHED = "published"
    ARCHIVED = "archived"

class ListPost(BaseModel):
    """
        规范主页面中展示的帖子信息
    """
    id : int
    author_id : int
    title : str
    summary : str | None = None
    published_at : datetime

class DetailedPost(ListPost):
    content : str

class PostCreate(BaseModel):
    author_id : int
    title : str = Field(...,max_length=100)
    summary : str | None = None
    content : str = ""
    status : Status = Status.DRAFT
    tags : list[str] = Field([],max_length=10)
    