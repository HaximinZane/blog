from pydantic import BaseModel

class TagsCleaned(BaseModel):
    name : list[str] | None
    slug : list[str] | None