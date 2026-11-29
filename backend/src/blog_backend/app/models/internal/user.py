from pydantic import BaseModel

class AuthorRecord(BaseModel):
    id : int
    role : str
    is_active : bool