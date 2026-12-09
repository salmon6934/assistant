import { productivityService } from './productivityService.js';

export function createProductivityTools(service = productivityService) {
  const createNoteTool = {
    name: 'create_note',
    description:
      'Creates and saves a persistent personal note in SQLite with a title, content, and optional tags.',
    permissionLevel: 'write',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          minLength: 1,
          maxLength: 200,
          description: 'Short title for the note.',
        },
        content: {
          type: 'string',
          minLength: 1,
          maxLength: 10000,
          description: 'Body text of the note.',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of short tag strings.',
        },
      },
      required: ['title', 'content'],
      additionalProperties: false,
    },
    async execute(args) {
      return service.createNote(args);
    },
  };

  const getNotesTool = {
    name: 'get_notes',
    description:
      'Retrieves saved notes from SQLite, optionally filtered by a search keyword across title, content, or tags.',
    permissionLevel: 'read',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          maxLength: 200,
          description: 'Optional search keyword to filter notes.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Maximum number of notes to return (default 20).',
        },
      },
      required: [],
      additionalProperties: false,
    },
    async execute(args) {
      const notes = service.getNotes(args);
      return { count: notes.length, notes };
    },
  };

  const createTaskTool = {
    name: 'create_task',
    description:
      'Creates a persistent to-do task in SQLite with a title, optional description, and optional due date/time.',
    permissionLevel: 'write',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          minLength: 1,
          maxLength: 200,
          description: 'Short title for the task.',
        },
        description: {
          type: 'string',
          maxLength: 2000,
          description: 'Optional task details.',
        },
        dueAt: {
          type: 'string',
          maxLength: 64,
          description: 'Optional ISO date/time string for when the task is due.',
        },
      },
      required: ['title'],
      additionalProperties: false,
    },
    async execute(args) {
      return service.createTask(args);
    },
  };

  const listTasksTool = {
    name: 'list_tasks',
    description:
      'Lists persistent tasks from SQLite, optionally filtered by status ("all", "pending", or "completed").',
    permissionLevel: 'read',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['all', 'pending', 'completed'],
          description: 'Filter tasks by status (default "all").',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Maximum number of tasks to return (default 50).',
        },
      },
      required: [],
      additionalProperties: false,
    },
    async execute(args) {
      const tasks = service.listTasks(args);
      return { count: tasks.length, tasks };
    },
  };

  const completeTaskTool = {
    name: 'complete_task',
    description:
      'Marks a persistent task as completed by its numeric id or matching title.',
    permissionLevel: 'write',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        id: {
          type: 'integer',
          minimum: 1,
          description: 'Numeric ID of the task to complete.',
        },
        title: {
          type: 'string',
          minLength: 1,
          maxLength: 200,
          description: 'Title (or partial title) of the task to complete if ID is not known.',
        },
      },
      required: [],
      additionalProperties: false,
    },
    async execute(args) {
      return service.completeTask(args);
    },
  };

  return {
    createNoteTool,
    getNotesTool,
    createTaskTool,
    listTasksTool,
    completeTaskTool,
  };
}

export const {
  createNoteTool,
  getNotesTool,
  createTaskTool,
  listTasksTool,
  completeTaskTool,
} = createProductivityTools();
