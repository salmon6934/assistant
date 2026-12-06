import crypto from 'node:crypto';
import { config } from '../config/env.js';

export const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful, concise personal desktop AI assistant. Answer clearly and accurately.';

const MAX_STORED_MULTIPLIER = 2;

export class ConversationManager {
  constructor({
    maxMessages = config.maxConversationMessages,
    maxChars = config.maxContextChars,
  } = {}) {
    this.maxMessages = Math.max(1, maxMessages);
    this.maxChars = Math.max(200, maxChars);
    this.conversations = new Map();
  }

  getOrCreate(conversationId) {
    const id = conversationId || crypto.randomUUID();
    if (!this.conversations.has(id)) {
      const now = new Date().toISOString();
      this.conversations.set(id, {
        id,
        createdAt: now,
        updatedAt: now,
        messages: [],
      });
    }
    return this.conversations.get(id);
  }

  appendTurn(conversationId, userContent, assistantContent) {
    const conv = this.getOrCreate(conversationId);
    const now = new Date().toISOString();

    conv.messages.push(
      { role: 'user', content: userContent, timestamp: now },
      { role: 'assistant', content: assistantContent, timestamp: now }
    );
    conv.updatedAt = now;

    // Prevent unbounded memory growth in long-lived sessions
    const storageCap = this.maxMessages * MAX_STORED_MULTIPLIER;
    if (conv.messages.length > storageCap) {
      conv.messages = conv.messages.slice(-storageCap);
    }

    return conv;
  }

  buildContextMessages(conversationId, pendingUserMessage, systemPrompt = DEFAULT_SYSTEM_PROMPT) {
    const conv = this.getOrCreate(conversationId);
    const recent = conv.messages.slice(-(this.maxMessages - 1));

    const selected = [];
    let usedChars = pendingUserMessage.length;

    // Walk backwards so the most recent turns are always prioritized
    for (let i = recent.length - 1; i >= 0; i -= 1) {
      const msg = recent[i];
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
    const conv = this.conversations.get(conversationId);
    if (!conv) return null;
    return {
      id: conv.id,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt,
      messages: [...conv.messages],
    };
  }

  reset(conversationId) {
    if (!conversationId) return false;
    return this.conversations.delete(conversationId);
  }
}

export const conversationManager = new ConversationManager();
