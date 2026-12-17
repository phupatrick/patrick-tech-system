CREATE TABLE IF NOT EXISTS ptc_workspaces (
    id uuid PRIMARY KEY,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    snapshot jsonb,
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ptc_workspace_members (
    workspace_id uuid NOT NULL REFERENCES ptc_workspaces(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    role text NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
    joined_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (workspace_id, user_id)
);

CREATE INDEX IF NOT EXISTS ptc_workspace_members_user ON ptc_workspace_members(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS ptc_workspace_single_owner
    ON ptc_workspace_members(workspace_id) WHERE role = 'owner';

CREATE TABLE IF NOT EXISTS ptc_workspace_invites (
    id uuid PRIMARY KEY,
    token_digest text NOT NULL UNIQUE,
    workspace_id uuid NOT NULL REFERENCES ptc_workspaces(id) ON DELETE CASCADE,
    role text NOT NULL CHECK (role IN ('editor', 'viewer')),
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    redeemed_at timestamptz,
    revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS ptc_workspace_invites_workspace ON ptc_workspace_invites(workspace_id);
