from pydantic import BaseModel, Field,EmailStr

class UserRegister(BaseModel):
    username: str = Field(..., max_length=100)
    email: EmailStr = Field(..., max_length=100)
    password: str = Field(..., min_length=8,max_length=128)
    model_config = {"extra": "forbid"}

class UserLogin(BaseModel):
    username: str = Field(..., max_length=100)
    password: str = Field(..., min_length=8,max_length=128)
    model_config = {"extra": "forbid"}
