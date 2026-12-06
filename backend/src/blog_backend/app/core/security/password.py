from pwdlib import PasswordHash

password_hasher = PasswordHash.recommended()
DUMMY_HASH = password_hasher.hash("DUMMY_PASSWORD")

def hash_password(password: str) -> str:
    """
    用 argon2 算法对密码进行哈希,
    返回哈希值
    """
    return password_hasher.hash(password)

def verify_password(password: str, hash_password: str) -> bool:
    """
    验证密码是否与哈希值匹配
    """
    return password_hasher.verify(password, hash_password)