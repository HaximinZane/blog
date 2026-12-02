from pydantic import BaseModel

class TagRecord(BaseModel):
    id : int
    name : str
    slug : str

class TagCountRecord(BaseModel):
    id : int
    name : str
    slug : str
    post_count : int
    