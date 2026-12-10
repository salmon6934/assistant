export const MIGRATIONS = [
  {
    version: 1,
    name: 'initial_notes_and_tasks',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS notes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          content TEXT NOT NULL,
          tags TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tasks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
          due_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          completed_at TEXT
        );
      `);
    },
  },
  {
    version: 2,
    name: 'conversations_messages_and_memories',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS conversations (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          conversation_id TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
          content TEXT NOT NULL,
          provider TEXT,
          model TEXT,
          tools_used TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL,
          FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_messages_conversation_id
          ON messages(conversation_id, id);

        CREATE TABLE IF NOT EXISTS memories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category TEXT NOT NULL DEFAULT 'general',
          key TEXT NOT NULL,
          content TEXT NOT NULL,
          source TEXT NOT NULL DEFAULT 'user',
          importance INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_memories_category_key
          ON memories(category, key);
      `);
    },
  },
  {
    version: 3,
    name: 'oauth_tokens',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS oauth_tokens (
          provider TEXT PRIMARY KEY,
          access_token TEXT NOT NULL,
          refresh_token TEXT NOT NULL DEFAULT '',
          expires_at INTEGER NOT NULL,
          scope TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 4,
    name: 'app_settings',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 5,
    name: 'task_reminders',
    up(db) {
      const cols = db.prepare('PRAGMA table_info(tasks)').all();
      const hasRemindedAt = cols.some((c) => c.name === 'reminded_at');
      if (!hasRemindedAt) {
        db.exec('ALTER TABLE tasks ADD COLUMN reminded_at TEXT;');
      }
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_tasks_due_reminders
          ON tasks(status, due_at, reminded_at);
      `);
    },
  },
  {
    version: 6,
    name: 'conversation_channels',
    up(db) {
      const cols = db.prepare('PRAGMA table_info(conversations)').all();
      const hasChannel = cols.some((c) => c.name === 'channel');
      if (!hasChannel) {
        db.exec("ALTER TABLE conversations ADD COLUMN channel TEXT NOT NULL DEFAULT 'chat';");
      }
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_conversations_channel_updated
          ON conversations(channel, updated_at DESC);
      `);
    },
  },
];

export function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all();
  const appliedVersions = new Set(appliedRows.map((r) => r.version));

  const insertMigration = db.prepare(
    'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
  );

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) continue;

    db.exec('BEGIN IMMEDIATE;');
    try {
      migration.up(db);
      insertMigration.run(migration.version, migration.name, new Date().toISOString());
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }
}
