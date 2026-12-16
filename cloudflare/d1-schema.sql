-- DocKernel Transactional D1 Schema (Idempotent)

CREATE TABLE IF NOT EXISTS workspace_threads (
  id TEXT PRIMARY KEY,
  ws_slug TEXT NOT NULL,
  scope TEXT NOT NULL,
  intent TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL,
  guide_slug TEXT NOT NULL,
  section_ref TEXT DEFAULT '',
  version_ref TEXT DEFAULT '',
  asset_slug TEXT DEFAULT '',
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_threads_ws_scope ON workspace_threads (ws_slug, scope, created_at DESC);

CREATE TABLE IF NOT EXISTS workspace_thread_snapshots (
  ws_slug TEXT NOT NULL,
  scope TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (ws_slug, scope)
);

CREATE TABLE IF NOT EXISTS workspace_automation_log (
  id TEXT PRIMARY KEY,
  ws_slug TEXT NOT NULL,
  proposal_id TEXT NOT NULL,
  proposal_type TEXT NOT NULL,
  target_guide TEXT NOT NULL,
  status TEXT NOT NULL,
  applied_by_role TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auto_ws ON workspace_automation_log (ws_slug, created_at DESC);

CREATE TABLE IF NOT EXISTS workspace_audit_ledger (
  id TEXT PRIMARY KEY,
  ws_slug TEXT NOT NULL,
  category TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  details_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_ws ON workspace_audit_ledger (ws_slug, created_at DESC);
