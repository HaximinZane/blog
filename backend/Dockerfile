# 分级构建
FROM python:3.12-slim-bookworm AS builder
# 把 github 托管的 uv 拷贝到 /bin 下，后续即可以执行
COPY --from=ghcr.io/astral-sh/uv:0.13.13 /uv /uvx /bin
# 指定后续的工作目录
WORKDIR /app
# 把项目的依赖清单拷贝进来
COPY uv.lock pyproject.toml .
# 设置环境变量
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PATH="/app/.venv/bin:$PATH"
# 首先设置缓存挂载，然后新开一个缓存容器，指定一个地方放缓存
# 这里具体的原理是: 缓存临时容器被提交成一个新的镜像层，容器本身随即销毁。这个镜像层由 buildx 托管
# sync表示同步
RUN --mount=type=cache,target=/root/.cache/uv \ 
    uv sync --frozen --no-dev --no-install-project

# 然后我们还需要把源码注册进去，由于源码易变，为了让缓存利用最大化，单独注册
# 先拷贝
COPY src/ ./src

# 随后跑一次全量 uv sync 
RUN --mount=type=cache,target=/root/.cache/uv \ 
    uv sync --frozen --no-dev


# 下面构建 runtime 层，runtime 层的原则是: 只包含虚拟环境，第三方库，源代码。把包管理器和构建缓存都剔除
FROM python:3.12-slim-bookworm AS runtime

WORKDIR /app

COPY --from=builder /app/.venv ./.venv
COPY --from=builder /app/src ./src

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PATH="/app/.venv/bin:$PATH"

RUN apt-get update && apt-get install -y curl
EXPOSE 8000
CMD ["uvicorn","blog_backend.app.main:app","--host","0.0.0.0","--port","8000","workers","1","--forwarded-allow-ips=*"]