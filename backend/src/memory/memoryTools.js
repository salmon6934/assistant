import { ALLOWED_MEMORY_CATEGORIES, memoryService } from './memoryService.js';

export function createMemoryTools(service = memoryService) {
  const saveMemoryTool = {
    name: 'save_memory',
    description:
      'Saves an explicit, user-approved persistent memory (such as a durable preference, profile detail, or project context). Only call this when the user explicitly asks you to remember something or approves saving it — never automatically store ordinary conversation messages.',
    permissionLevel: 'write',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          minLength: 1,
          maxLength: 120,
          description: 'Short label for the memory (e.g. "preferred_browser", "coding_style").',
        },
        content: {
          type: 'string',
          minLength: 1,
          maxLength: 2000,
          description: 'The durable fact or preference to remember.',
        },
        category: {
          type: 'string',
          enum: ALLOWED_MEMORY_CATEGORIES,
          description: 'Category of the memory (default "general").',
        },
        importance: {
          type: 'integer',
          minimum: 1,
          maximum: 3,
          description: 'Importance level 1 (low) to 3 (high), default 2.',
        },
      },
      required: ['key', 'content'],
      additionalProperties: false,
    },
    async execute(args) {
      return service.createMemory({ ...args, source: 'assistant_approved' });
    },
  };

  const recallMemoriesTool = {
    name: 'recall_memories',
    description:
      'Searches stored persistent memories by relevance to a query. Returns only matching memories above the relevance threshold.',
    permissionLevel: 'read',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          minLength: 1,
          maxLength: 200,
          description: 'Topic or keywords to search in personal memory.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 20,
          description: 'Maximum number of relevant memories to return (default 5).',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    async execute({ query, limit = 5 }) {
      const memories = service.retrieveRelevantMemories(query, { limit });
      return { count: memories.length, memories };
    },
  };

  const deleteMemoryTool = {
    name: 'delete_memory',
    description: 'Deletes a stored persistent memory by numeric ID or exact key.',
    permissionLevel: 'confirm',
    requiresConfirmation: true,
    parameters: {
      type: 'object',
      properties: {
        id: {
          type: 'integer',
          minimum: 1,
          description: 'Numeric ID of the memory to delete.',
        },
        key: {
          type: 'string',
          minLength: 1,
          maxLength: 120,
          description: 'Exact key of the memory to delete if ID is unknown.',
        },
      },
      required: [],
      additionalProperties: false,
    },
    async execute({ id, key }) {
      if (id !== undefined) {
        return service.deleteMemory(id);
      }
      return service.deleteMemoryByKey(key);
    },
  };

  return {
    saveMemoryTool,
    recallMemoriesTool,
    deleteMemoryTool,
  };
}

export const { saveMemoryTool, recallMemoriesTool, deleteMemoryTool } = createMemoryTools();
