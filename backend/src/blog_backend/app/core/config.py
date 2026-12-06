from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import SecretStr, Field
from enum import Enum
from pathlib import Path
from functools import lru_cache



env_path = Path(__file__).resolve().parent.parent / ".env"

class Environment(str, Enum):
    dev = "dev"
    test = "test"
    prod = "prod"

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=env_path,
        env_file_encoding="utf-8"
    )
    
    model_name: str = Field(validation_alias="LLM_MODEL")
    model_apikey: str = Field(validation_alias="LLM_API_KEY")
    model_baseurl: str = Field(validation_alias="LLM_BASEURL")
    database_url: SecretStr = Field(validation_alias="DSN")
    environment: Environment
    session_cookie_name: str = "blog_session"
    session_ttl_seconds: int = Field(default=604800,
                                     ge=60,le=604800)
    session_cookie_secure: bool
    trusted_origins: list[str]
    cors_origins: list[str]

 
@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings() # type: ignore