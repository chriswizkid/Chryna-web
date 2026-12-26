-- Chryna Website Staff Permissions (extends 009_staff_chat.sql)
-- Stores owner-controlled permissions and custom staff badge/role names shown in Website Staff Chat.

CREATE TABLE IF NOT EXISTS website_staff_permissions (
  user_id TEXT PRIMARY KEY,
  display_name TEXT,
  role_label TEXT NOT NULL DEFAULT 'Staff',
  role_tier TEXT NOT NULL DEFAULT 'staff' CHECK (role_tier IN ('owner', 'admin', 'manager', 'staff', 'viewer')),
  can_staff_chat BOOLEAN NOT NULL DEFAULT FALSE,
  can_announcements BOOLEAN NOT NULL DEFAULT FALSE,
  can_manage_bot BOOLEAN NOT NULL DEFAULT FALSE,
  can_manage_hosting BOOLEAN NOT NULL DEFAULT FALSE,
  granted_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS website_staff_permissions_chat_idx
  ON website_staff_permissions (can_staff_chat)
  WHERE can_staff_chat = TRUE;
