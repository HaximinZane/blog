CREATE TABLE users(
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username VARCHAR(100) UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    hash_password text NOT NULL,
    role VARCHAR(10) CHECK (role in ('author','admin')) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    create_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE posts(
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    author_id BIGINT NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    summary TEXT,
    status TEXT NOT NULL
        CHECK ( status in ('draft','published','archived') )
        DEFAULT 'published',
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tags(
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL,
    slug text UNIQUE NOT NULL
);

CREATE TABLE post_tags(
    post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE ,
    tag_id BIGINT NOT NULL REFERENCES tags(id) ON DELETE CASCADE ,
    PRIMARY KEY (post_id,tag_id)
);

CREATE TABLE auth_sessions(
    session text PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    csrf_token text NOT NULL CHECK (length(csrf_token) = 43),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
    CONSTRAINT expires_after_created CHECK (expires_at > created_at)
);

CREATE INDEX idx_auth_sessions_user_id ON auth_sessions(user_id);
create index idx_auth_sessions_expires_at on auth_sessions(expires_at);
CREATE INDEX idx_posts_updated_at ON posts(updated_at);