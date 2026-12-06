import asyncio
import json
import sys

import asyncpg
from blog_backend.app.core.config import get_settings


async def main():
    args = json.load(sys.stdin)
    conn = await asyncpg.connect(get_settings().database_url.get_secret_value())
    try:
        if args["action"] == "inspect":
            records = await conn.fetch(
                "SELECT id, author_id, title, content, summary, status, updated_at FROM posts WHERE id = ANY($1::bigint[]) ORDER BY id",
                args["ids"],
            )
            print(json.dumps([dict(row) for row in records], default=str, ensure_ascii=False))
        elif args["action"] == "cleanup":
            async with conn.transaction():
                removed = await conn.fetch(
                    "DELETE FROM posts WHERE starts_with(title, $1) RETURNING id",
                    args["prefix"],
                )
                await conn.execute(
                    "DELETE FROM tags t WHERE starts_with(t.name, $1) "
                    "AND NOT EXISTS (SELECT 1 FROM post_tags pt WHERE pt.tag_id = t.id)",
                    args["prefix"],
                )
                await conn.execute(
                    "DELETE FROM users WHERE username = ANY($1::text[]) AND starts_with(username, $2)",
                    args.get("usernames", []), args["prefix"],
                )
                remaining = await conn.fetchval(
                    "SELECT COUNT(*) FROM posts WHERE id = ANY($1::bigint[])", args["ids"],
                )
                assert remaining == 0, "测试文章清理没有完成"
            print(json.dumps({"cleaned": len(removed)}))
        elif args["action"] == "expire":
            await conn.execute(
                "UPDATE auth_sessions SET created_at = clock_timestamp() - interval '2 days', "
                "expires_at = clock_timestamp() - interval '1 day' WHERE user_id IN "
                "(SELECT id FROM users WHERE username = ANY($1::text[]) AND starts_with(username, $2))",
                args["usernames"], args["prefix"],
            )
            print(json.dumps({"expired": True}))
        elif args["action"] in ("activate", "deactivate"):
            await conn.execute(
                "UPDATE users SET is_active = $1 WHERE username = ANY($2::text[]) AND starts_with(username, $3)",
                args["action"] == "activate", args["usernames"], args["prefix"],
            )
            print(json.dumps({"active": args["action"] == "activate"}))
        else:
            raise ValueError("未知的数据库验收操作")
    finally:
        await conn.close()


asyncio.run(main())
