import { getDb } from '../database/db.js';

export const ALLOWED_MEMORY_CATEGORIES = [
  'general',
  'personal',
  'files',
  'app',
  'website',
  'preference',
  'profile',
  'project',
  'workflow',
];

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'is', 'are', 'was', 'were', 'be', 'this', 'that', 'it', 'as',
  'from', 'what', 'how', 'why', 'when', 'where', 'who', 'which', 'about', 'my',
  'me', 'i', 'do', 'does', 'did', 'can', 'you', 'please', 'tell',
]);

function makeError(message, code, statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

function parseMemoryRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    category: row.category,
    key: row.key,
    content: row.content,
    source: row.source,
    importance: row.importance,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

export class MemoryService {
  constructor({ dbProvider = getDb } = {}) {
    this.dbProvider = dbProvider;
  }

  createMemory({
    category = 'general',
    key,
    content,
    source = 'user',
    importance = 2,
  }) {
    const cleanCategory = String(category || 'general').trim().toLowerCase();
    if (!ALLOWED_MEMORY_CATEGORIES.includes(cleanCategory)) {
      throw makeError(
        `Invalid memory category "${cleanCategory}". Allowed: ${ALLOWED_MEMORY_CATEGORIES.join(', ')}.`,
        'INVALID_MEMORY_CATEGORY'
      );
    }

    const cleanKey = typeof key === 'string' ? key.trim() : '';
    const cleanContent = typeof content === 'string' ? content.trim() : '';
    if (!cleanKey) {
      throw makeError('Memory "key" must be a non-empty string.', 'INVALID_MEMORY_KEY');
    }
    if (!cleanContent) {
      throw makeError('Memory "content" must be a non-empty string.', 'INVALID_MEMORY_CONTENT');
    }

    const numImportance = Number(importance);
    const safeImportance =
      Number.isInteger(numImportance) && numImportance >= 1 && numImportance <= 3
        ? numImportance
        : 2;

    const now = new Date().toISOString();
    const db = this.dbProvider();
    const info = db
      .prepare(
        `INSERT INTO memories (category, key, content, source, importance, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(cleanCategory, cleanKey, cleanContent, String(source || 'user'), safeImportance, now, now);

    const row = db.prepare('SELECT * FROM memories WHERE id = ?').get(info.lastInsertRowid);
    return parseMemoryRow(row);
  }

  listMemories({ category, limit = 50 } = {}) {
    const db = this.dbProvider();
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);

    if (category) {
      const cleanCategory = String(category).trim().toLowerCase();
      const rows = db
        .prepare(
          'SELECT * FROM memories WHERE category = ? ORDER BY importance DESC, updated_at DESC, id DESC LIMIT ?'
        )
        .all(cleanCategory, safeLimit);
      return rows.map(parseMemoryRow);
    }

    const rows = db
      .prepare('SELECT * FROM memories ORDER BY importance DESC, updated_at DESC, id DESC LIMIT ?')
      .all(safeLimit);
    return rows.map(parseMemoryRow);
  }

  updateMemory(id, { category, key, content, importance } = {}) {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw makeError('Memory id must be a positive integer.', 'INVALID_MEMORY_ID');
    }

    const db = this.dbProvider();
    const existing = db.prepare('SELECT * FROM memories WHERE id = ?').get(numericId);
    if (!existing) {
      throw makeError(`Memory #${numericId} was not found.`, 'MEMORY_NOT_FOUND', 404);
    }

    const nextCategory =
      category !== undefined ? String(category).trim().toLowerCase() : existing.category;
    if (!ALLOWED_MEMORY_CATEGORIES.includes(nextCategory)) {
      throw makeError(
        `Invalid memory category "${nextCategory}". Allowed: ${ALLOWED_MEMORY_CATEGORIES.join(', ')}.`,
        'INVALID_MEMORY_CATEGORY'
      );
    }

    const nextKey = key !== undefined ? String(key).trim() : existing.key;
    const nextContent = content !== undefined ? String(content).trim() : existing.content;
    if (!nextKey) {
      throw makeError('Memory "key" must be a non-empty string.', 'INVALID_MEMORY_KEY');
    }
    if (!nextContent) {
      throw makeError('Memory "content" must be a non-empty string.', 'INVALID_MEMORY_CONTENT');
    }

    const nextImportance =
      importance !== undefined && Number.isInteger(Number(importance))
        ? Math.min(Math.max(Number(importance), 1), 3)
        : existing.importance;

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE memories
       SET category = ?, key = ?, content = ?, importance = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextCategory, nextKey, nextContent, nextImportance, now, numericId);

    const updated = db.prepare('SELECT * FROM memories WHERE id = ?').get(numericId);
    return parseMemoryRow(updated);
  }

  deleteMemory(id) {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw makeError('Memory id must be a positive integer.', 'INVALID_MEMORY_ID');
    }

    const db = this.dbProvider();
    const info = db.prepare('DELETE FROM memories WHERE id = ?').run(numericId);
    if (info.changes === 0) {
      throw makeError(`Memory #${numericId} was not found.`, 'MEMORY_NOT_FOUND', 404);
    }
    return { deleted: true, id: numericId };
  }

  deleteMemoryByKey(key) {
    const cleanKey = typeof key === 'string' ? key.trim().toLowerCase() : '';
    if (!cleanKey) {
      throw makeError('Memory "key" must be a non-empty string.', 'INVALID_MEMORY_KEY');
    }
    const db = this.dbProvider();
    const info = db.prepare('DELETE FROM memories WHERE lower(key) = ?').run(cleanKey);
    if (info.changes === 0) {
      throw makeError(`Memory with key "${key}" was not found.`, 'MEMORY_NOT_FOUND', 404);
    }
    return { deleted: true, key: key.trim(), count: info.changes };
  }

  retrieveRelevantMemories(query, { limit = 5, minScore = 0.25 } = {}) {
    const queryTokens = tokenize(query);
    if (queryTokens.length === 0) {
      return [];
    }

    const all = this.listMemories({ limit: 200 });
    const phrase = String(query || '').trim().toLowerCase();

    const scored = [];
    for (const mem of all) {
      const keyTokens = new Set(tokenize(mem.key));
      const contentTokens = new Set(tokenize(mem.content));
      const categoryToken = mem.category.toLowerCase();

      let matchedTerms = 0;
      let weightedHits = 0;

      for (const term of queryTokens) {
        let termMatched = false;
        if (keyTokens.has(term)) {
          weightedHits += 2.0;
          termMatched = true;
        }
        if (contentTokens.has(term)) {
          weightedHits += 1.0;
          termMatched = true;
        }
        if (categoryToken === term) {
          weightedHits += 0.5;
          termMatched = true;
        }
        if (termMatched) matchedTerms += 1;
      }

      if (matchedTerms === 0) continue;

      const coverage = matchedTerms / queryTokens.length;
      const phraseBonus =
        phrase.includes(mem.key.toLowerCase()) || mem.content.toLowerCase().includes(phrase)
          ? 0.25
          : 0;
      const importanceBoost = (mem.importance - 1) * 0.05;
      const score = Number((coverage * 0.65 + (weightedHits / (queryTokens.length * 2)) * 0.35 + phraseBonus + importanceBoost).toFixed(3));

      if (score >= minScore) {
        scored.push({ ...mem, relevanceScore: score });
      }
    }

    return scored
      .sort((a, b) => b.relevanceScore - a.relevanceScore || b.importance - a.importance)
      .slice(0, limit);
  }
}

export const memoryService = new MemoryService();
