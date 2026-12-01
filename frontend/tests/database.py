import asyncio
import json
import os
import sys
from pathlib import Path

import asyncpg
from dotenv import load_dotenv


async def main():
    root = Path(__file__).resolve().parents[2]
    load_dotenv(root / "backend/src/blog_backend/app/core/.env")
    args = json.load(sys.stdin)
    conn = await asyncpg.connect(os.environ["DSN"])
    try:
        if args["action"] == "inspect":
            records = await conn.fetch(
                "SELECT id, title, summary, status, updated_at FROM posts WHERE id = ANY($1::bigint[]) ORDER BY id",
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
                remaining = await conn.fetchval(
                    "SELECT COUNT(*) FROM posts WHERE id = ANY($1::bigint[])", args["ids"],
                )
                assert remaining == 0, "测试文章清理没有完成"
            print(json.dumps({"cleaned": len(removed)}))
        else:
            raise ValueError("未知的数据库验收操作")
    finally:
        await conn.close()


asyncio.run(main())
