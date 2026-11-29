from pydantic import BaseModel

class AuthorRecord(BaseModel):
    id : int
    username : str
    role : str
    is_active : bool