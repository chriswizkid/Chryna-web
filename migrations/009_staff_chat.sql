-- Chryna Staff Chat Tables (extends 008_platform_tables.sql)
-- Guild-isolated staff messaging with channels, role badges, replies, pins, reactions, and read cursors.

CREATE TABLE IF NOT EXISTS staff_chat_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('general', 'incidents', 'appeals', 'ops', 'custom')),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INT NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (guild_id, slug)
);
CREATE INDEX IF NOT EXISTS staff_chat_channels_guild_idx
  ON staff_chat_channels (guild_id, sort_order ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS staff_chat_messages (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  channel_id UUID NOT NULL REFERENCES staff_chat_channels(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_avatar TEXT,
  author_role TEXT NOT NULL DEFAULT 'Staff',
  author_role_tier TEXT NOT NULL DEFAULT 'staff' CHECK (author_role_tier IN ('owner', 'admin', 'manager', 'staff', 'viewer')),
  content TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'important', 'urgent', 'resolved')),
  reply_to_id BIGINT REFERENCES staff_chat_messages(id) ON DELETE SET NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  pinned_by TEXT,
  pinned_at TIMESTAMPTZ,
  edited_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  discord_relay_status TEXT NOT NULL DEFAULT 'skipped' CHECK (discord_relay_status IN ('skipped', 'sent', 'failed', 'pending_sync')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS staff_chat_messages_channel_idx
  ON staff_chat_messages (guild_id, channel_id, id DESC);
CREATE INDEX IF NOT EXISTS staff_chat_messages_pinned_idx
  ON staff_chat_messages (guild_id, channel_id, is_pinned)
  WHERE is_pinned = TRUE AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS staff_chat_reactions (
  message_id BIGINT NOT NULL REFERENCES staff_chat_messages(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  emoji TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (message_id, user_id, emoji)
);
CREATE INDEX IF NOT EXISTS staff_chat_reactions_guild_msg_idx
  ON staff_chat_reactions (guild_id, message_id);

CREATE TABLE IF NOT EXISTS staff_chat_read_state (
  guild_id TEXT NOT NULL,
  channel_id UUID NOT NULL REFERENCES staff_chat_channels(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  last_read_message_id BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, channel_id, user_id)
);

CREATE TABLE IF NOT EXISTS staff_chat_settings (
  guild_id TEXT PRIMARY KEY,
  relay_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  relay_urgent_only BOOLEAN NOT NULL DEFAULT TRUE,
  relay_channel_id TEXT,
  relay_webhook_id UUID REFERENCES guild_webhooks(id) ON DELETE SET NULL,
  slow_mode_seconds INT NOT NULL DEFAULT 0 CHECK (slow_mode_seconds >= 0 AND slow_mode_seconds <= 300),
  allow_staff_pin BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
