from pydantic import BaseModel,Field
from enum import Enum
from datetime import datetime

class Status(str,Enum):
    DRAFT = "draft"
    PUBLISHED = "published"
    ARCHIVED = "archived"

class PostQuery(BaseModel):
    skip : int = 0
    limit : int = Field(10,le=50,gt=0)
    keyword : str | None = Field(None,max_length=100)
    tag : str | None = None


class PostCreate(BaseModel):
    title : str = Field(...,max_length=100)
    summary : str | None = None
    content : str 
    status : Status = Status.PUBLISHED
    tags : list[str] = Field([],max_length=30)

class PostUpdate(BaseModel):
    title : str | None = Field(None,max_length=100)
    summary : str | None = None
    content : str | None = None
    status : Status | None = None
    tags : list[str] | None = Field(None,max_length=30)
    expected_version : datetime

class PostImport(BaseModel):
    title : str = Field(...,max_length=100)
    summary : str | None = None
    status : Status = Status.PUBLISHED
    tags : list[str] = Field([],max_length=30)

class FileCleaned(BaseModel):
    filename : str
    content : str

class PostExport(BaseModel):
    filename : str
    content : str