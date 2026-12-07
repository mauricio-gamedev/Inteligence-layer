CREATE TABLE IF NOT EXISTS technical_lessons (
  id TEXT PRIMARY KEY NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN (
      'requirements',
      'architecture',
      'implementation',
      'testing',
      'deployment',
      'security',
      'workflow',
      'other'
    )
  ),
  lesson TEXT NOT NULL CHECK (length(lesson) BETWEEN 5 AND 4000),
  trigger_context TEXT NOT NULL CHECK (length(trigger_context) BETWEEN 3 AND 2000),
  preventive_action TEXT NOT NULL CHECK (length(preventive_action) BETWEEN 5 AND 2000),
  tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags)),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_technical_lessons_category_created
  ON technical_lessons(category, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_technical_lessons_created
  ON technical_lessons(created_at DESC);
