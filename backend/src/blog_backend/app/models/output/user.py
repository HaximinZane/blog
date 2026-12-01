from pydantic import BaseModel

class UserRecord(BaseModel):
    id : int
    username : str
    role : str
    is_active : bool
