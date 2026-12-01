from pydantic import BaseModel

class TagRecord(BaseModel):
    id : int
    name : str
    slug : str
    