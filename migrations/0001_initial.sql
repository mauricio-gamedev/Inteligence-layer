CREATE TABLE IF NOT EXISTS technical_lessons (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  lesson TEXT NOT NULL,
  trigger_context TEXT NOT NULL,
  preventive_action TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_technical_lessons_category
  ON technical_lessons(category);

CREATE INDEX IF NOT EXISTS idx_technical_lessons_created_at
  ON technical_lessons(created_at DESC);