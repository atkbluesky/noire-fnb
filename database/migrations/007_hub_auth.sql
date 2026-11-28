-- A1 · Phân quyền xem Hub (email + mật khẩu do Owner cấp). Chỉ thêm bảng mới.
-- api/hub/_session.ts cũng tự chạy đúng các lệnh này (create … if not exists) ở lần gọi đầu,
-- nên chạy tay file này là tuỳ chọn.

create table if not exists hub_user (
  email text primary key,
  password_hash text not null,
  modules text[] not null default '{mkt}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  password_set_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists hub_session (
  token_hash text primary key,
  email text not null,
  credential_tag text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists hub_session_email on hub_session (email);
create index if not exists hub_session_expires on hub_session (expires_at);

create table if not exists hub_auth_attempt (
  client_key text primary key,
  attempts integer not null default 0,
  window_start timestamptz not null default now(),
  blocked_until timestamptz
);
