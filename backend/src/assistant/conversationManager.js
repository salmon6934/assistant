import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { getDb } from '../database/db.js';

export const DEFAULT_SYSTEM_PROMPT =
  'You are Quixi, a helpful personal desktop AI assistant. Respond in plain text only: never include URLs or links, and never use markdown formatting such as **bold**, *italics*, backticks, or bullet symbols. For task executions (opening apps, playing songs/videos, volume/media controls, notes, tasks, memory), reply in 5 to 10 words max (e.g., "Done! Opened Discord.", "Volume set to 7."). For normal questions, reply in 1 to 3 concise lines unless the user asks for more detail. For questions about release dates, upcoming events, current facts, news, or anything time-sensitive, call search_web at most once or twice and answer directly from the results instead of relying on past training data. When open_application succeeds, reply with "Done! opened <app>". When open_application returns APP_NOT_ALLOWED, state clearly that you are not allowed to open that app. At the very end of every response, append [[STATUS:FOLLOWUP]] if you are asking the user a follow-up or clarifying question and waiting for their reply, or [[STATUS:ANSWERED]] otherwise.';

export function buildSystemPrompt(_userName = 'Boss', basePrompt = DEFAULT_SYSTEM_PROMPT) {
  const today = new Date().toISOString().slice(0, 10);
  return `${basePrompt} Today's date is ${today}.`;
}

function deriveTitle(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'New conversation';
  return clean.length > 60 ? `${clean.slice(0, 57)}...` : clean;
}

function parseToolsUsed(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export class ConversationManager {
  constructor({
    maxMessages = config.maxConversationMessages,
    maxChars = config.maxContextChars,
    dbProvider = getDb,
  } = {}) {
    this.maxMessages = Math.max(1, maxMessages);
    this.maxChars = Math.max(200, maxChars);
    this.dbProvider = dbProvider;
  }

  getOrCreate(conversationId, title = '', channel = 'chat') {
    const id = conversationId || crypto.randomUUID();
    const safeChannel = channel === 'voice' ? 'voice' : 'chat';
    const db = this.dbProvider();
    const existing = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO conversations (id, title, channel, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, title, safeChannel, now, now);

    return db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
  }

  appendTurn(
    conversationId,
    userContent,
    assistantContent,
    { provider = null, model = null, toolsUsed = [], channel = 'chat' } = {}
  ) {
    const db = this.dbProvider();
    const conv = this.getOrCreate(conversationId, '', channel);
    const now = new Date().toISOString();
    const nextTitle = conv.title ? conv.title : deriveTitle(userContent);
    const toolsJson = JSON.stringify(Array.isArray(toolsUsed) ? toolsUsed : []);

    db.exec('BEGIN IMMEDIATE;');
    try {
      const insertMsg = db.prepare(`
        INSERT INTO messages (conversation_id, role, content, provider, model, tools_used, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      insertMsg.run(conv.id, 'user', userContent, null, null, '[]', now);
      insertMsg.run(conv.id, 'assistant', assistantContent, provider, model, toolsJson, now);

      db.prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?').run(
        nextTitle,
        now,
        conv.id
      );
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    return this.getHistory(conv.id);
  }

  buildContextMessages(conversationId, pendingUserMessage, systemOrOptions = {}) {
    const db = this.dbProvider();
    const conv = this.getOrCreate(conversationId, '', systemOrOptions?.channel || 'chat');
    const systemPrompt =
      typeof systemOrOptions === 'string'
        ? systemOrOptions
        : buildSystemPrompt(
            systemOrOptions?.userName,
            systemOrOptions?.systemPrompt || DEFAULT_SYSTEM_PROMPT
          );

    const recentRows = db
      .prepare(
        `SELECT role, content FROM (
           SELECT id, role, content FROM messages
           WHERE conversation_id = ?
           ORDER BY id DESC
           LIMIT ?
         ) ORDER BY id ASC`
      )
      .all(conv.id, Math.max(0, this.maxMessages - 1));

    const selected = [];
    let usedChars = pendingUserMessage.length;

    for (let i = recentRows.length - 1; i >= 0; i -= 1) {
      const msg = recentRows[i];
      const msgLen = msg.content.length;
      if (usedChars + msgLen > this.maxChars) {
        break;
      }
      usedChars += msgLen;
      selected.unshift({ role: msg.role, content: msg.content });
    }

    return [
      { role: 'system', content: systemPrompt },
      ...selected,
      { role: 'user', content: pendingUserMessage },
    ];
  }

  getHistory(conversationId) {
    if (!conversationId) return null;
    const db = this.dbProvider();
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId);
    if (!conv) return null;

    const rows = db
      .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id ASC')
      .all(conversationId);

    return {
      id: conv.id,
      title: conv.title,
      channel: conv.channel || 'chat',
      createdAt: conv.created_at,
      updatedAt: conv.updated_at,
      messages: rows.map((r) => ({
        id: r.id,
        role: r.role,
        content: r.content,
        provider: r.provider,
        model: r.model,
        toolsUsed: parseToolsUsed(r.tools_used),
        timestamp: r.created_at,
      })),
    };
  }

  listConversations(options = 30) {
    const db = this.dbProvider();
    const limitArg = typeof options === 'object' && options !== null ? options.limit : options;
    const channelArg = typeof options === 'object' && options !== null ? options.channel : null;
    const safeLimit = Math.min(Math.max(Number(limitArg) || 30, 1), 100);
    const safeChannel = channelArg === 'voice' || channelArg === 'chat' ? channelArg : null;

    if (safeChannel) {
      return db
        .prepare(
          `SELECT c.id, c.title, c.channel, c.created_at AS createdAt, c.updated_at AS updatedAt,
                  COUNT(m.id) AS messageCount
           FROM conversations c
           LEFT JOIN messages m ON m.conversation_id = c.id
           WHERE c.channel = ?
           GROUP BY c.id
           HAVING messageCount > 0
           ORDER BY c.updated_at DESC
           LIMIT ?`
        )
        .all(safeChannel, safeLimit);
    }

    return db
      .prepare(
        `SELECT c.id, c.title, c.channel, c.created_at AS createdAt, c.updated_at AS updatedAt,
                COUNT(m.id) AS messageCount
         FROM conversations c
         LEFT JOIN messages m ON m.conversation_id = c.id
         GROUP BY c.id
         HAVING messageCount > 0
         ORDER BY c.updated_at DESC
         LIMIT ?`
      )
      .all(safeLimit);
  }

  reset(conversationId) {
    if (!conversationId) return false;
    const db = this.dbProvider();
    const info = db.prepare('DELETE FROM conversations WHERE id = ?').run(conversationId);
    return info.changes > 0;
  }

  clearAll() {
    const db = this.dbProvider();
    const info = db.prepare('DELETE FROM conversations').run();
    return { deletedConversations: info.changes };
  }
}

export const conversationManager = new ConversationManager();
