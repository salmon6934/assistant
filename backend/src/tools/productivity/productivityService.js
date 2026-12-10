import { getDb } from '../../database/db.js';

function makeError(message, code, statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

function parseNoteRow(row) {
  if (!row) return null;
  let tags = [];
  try {
    tags = JSON.parse(row.tags || '[]');
  } catch {
    tags = [];
  }
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    tags,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseTaskRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    dueAt: row.due_at,
    remindedAt: row.reminded_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

export class ProductivityService {
  constructor({ dbProvider = getDb } = {}) {
    this.dbProvider = dbProvider;
  }

  createNote({ title, content, tags = [] }) {
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const cleanContent = typeof content === 'string' ? content.trim() : '';

    if (!cleanTitle) {
      throw makeError('Note title must be a non-empty string.', 'INVALID_NOTE_TITLE');
    }
    if (!cleanContent) {
      throw makeError('Note content must be a non-empty string.', 'INVALID_NOTE_CONTENT');
    }
    if (!Array.isArray(tags)) {
      throw makeError('Note tags must be an array of strings.', 'INVALID_NOTE_TAGS');
    }

    const cleanTags = tags
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, 10);

    const now = new Date().toISOString();
    const db = this.dbProvider();
    const stmt = db.prepare(`
      INSERT INTO notes (title, content, tags, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    const info = stmt.run(cleanTitle, cleanContent, JSON.stringify(cleanTags), now, now);

    const created = db.prepare('SELECT * FROM notes WHERE id = ?').get(info.lastInsertRowid);
    return parseNoteRow(created);
  }

  getNotes({ query = '', limit = 20 } = {}) {
    const db = this.dbProvider();
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const needle = typeof query === 'string' ? query.trim().toLowerCase() : '';

    if (needle) {
      const pattern = `%${needle}%`;
      const rows = db
        .prepare(
          `SELECT * FROM notes
           WHERE lower(title) LIKE ? OR lower(content) LIKE ? OR lower(tags) LIKE ?
           ORDER BY updated_at DESC, id DESC
           LIMIT ?`
        )
        .all(pattern, pattern, pattern, safeLimit);
      return rows.map(parseNoteRow);
    }

    const rows = db
      .prepare('SELECT * FROM notes ORDER BY updated_at DESC, id DESC LIMIT ?')
      .all(safeLimit);
    return rows.map(parseNoteRow);
  }

  createTask({ title, description = '', dueAt = null }) {
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    if (!cleanTitle) {
      throw makeError('Task title must be a non-empty string.', 'INVALID_TASK_TITLE');
    }

    const cleanDescription = typeof description === 'string' ? description.trim() : '';
    let normalizedDueAt = null;
    if (dueAt !== null && dueAt !== undefined && String(dueAt).trim() !== '') {
      const parsedDate = new Date(String(dueAt).trim());
      if (Number.isNaN(parsedDate.getTime())) {
        throw makeError('Field "dueAt" must be a valid date/time string.', 'INVALID_DUE_DATE');
      }
      normalizedDueAt = parsedDate.toISOString();
    }

    const now = new Date().toISOString();
    const db = this.dbProvider();
    const stmt = db.prepare(`
      INSERT INTO tasks (title, description, status, due_at, created_at, updated_at, completed_at)
      VALUES (?, ?, 'pending', ?, ?, ?, NULL)
    `);
    const info = stmt.run(cleanTitle, cleanDescription, normalizedDueAt, now, now);

    const created = db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid);
    return parseTaskRow(created);
  }

  listTasks({ status = 'all', limit = 50 } = {}) {
    const normalizedStatus = typeof status === 'string' ? status.trim().toLowerCase() : 'all';
    if (!['all', 'pending', 'completed'].includes(normalizedStatus)) {
      throw makeError(
        'Task status filter must be "all", "pending", or "completed".',
        'INVALID_TASK_STATUS'
      );
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const db = this.dbProvider();

    const rows =
      normalizedStatus === 'all'
        ? db
            .prepare(
              `SELECT * FROM tasks
               ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC, id DESC
               LIMIT ?`
            )
            .all(safeLimit)
        : db
            .prepare(
              `SELECT * FROM tasks
               WHERE status = ?
               ORDER BY created_at DESC, id DESC
               LIMIT ?`
            )
            .all(normalizedStatus, safeLimit);

    return rows.map(parseTaskRow);
  }

  completeTask({ id, title } = {}) {
    const db = this.dbProvider();
    let target = null;

    if (id !== undefined && id !== null) {
      const numericId = Number(id);
      if (!Number.isInteger(numericId) || numericId <= 0) {
        throw makeError('Task id must be a positive integer.', 'INVALID_TASK_ID');
      }
      target = db.prepare('SELECT * FROM tasks WHERE id = ?').get(numericId);
    } else if (typeof title === 'string' && title.trim()) {
      const needle = title.trim().toLowerCase();
      target =
        db
          .prepare("SELECT * FROM tasks WHERE lower(title) = ? AND status = 'pending' ORDER BY id DESC LIMIT 1")
          .get(needle) ||
        db
          .prepare("SELECT * FROM tasks WHERE lower(title) LIKE ? AND status = 'pending' ORDER BY id DESC LIMIT 1")
          .get(`%${needle}%`) ||
        db.prepare('SELECT * FROM tasks WHERE lower(title) = ? ORDER BY id DESC LIMIT 1').get(needle);
    } else {
      throw makeError('Provide either a task "id" or "title" to complete.', 'MISSING_TASK_IDENTIFIER');
    }

    if (!target) {
      throw makeError('Matching task was not found.', 'TASK_NOT_FOUND', 404);
    }

    if (target.status === 'completed') {
      return parseTaskRow(target);
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE tasks
       SET status = 'completed', completed_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(now, now, target.id);

    const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(target.id);
    return parseTaskRow(updated);
  }

  pollDueReminders(nowIso = new Date().toISOString()) {
    const db = this.dbProvider();
    db.exec('BEGIN IMMEDIATE;');
    try {
      const rows = db
        .prepare(
          `SELECT * FROM tasks
           WHERE status = 'pending'
             AND due_at IS NOT NULL
             AND reminded_at IS NULL
             AND due_at <= ?
           ORDER BY due_at ASC
           LIMIT 10`
        )
        .all(nowIso);

      if (rows.length > 0) {
        const markStmt = db.prepare(
          'UPDATE tasks SET reminded_at = ?, updated_at = ? WHERE id = ?'
        );
        for (const row of rows) {
          markStmt.run(nowIso, nowIso, row.id);
        }
      }
      db.exec('COMMIT;');
      return rows.map((r) => parseTaskRow({ ...r, reminded_at: nowIso }));
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }
}

export const productivityService = new ProductivityService();
