import secrets

def generate_session_token() -> str:
    """
    生成一个随机的会话令牌
    """
    return secrets.token_urlsafe(32)
