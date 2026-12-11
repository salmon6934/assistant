import { validateToolArgs } from './validator.js';

const MAX_LOG_ENTRIES = 100;

export class ToolRegistry {
  constructor({ logger = console } = {}) {
    this.tools = new Map();
    this.executionLogs = [];
    this.logger = logger;
  }

  register(definition) {
    if (!definition || typeof definition.name !== 'string' || !definition.name.trim()) {
      throw new Error('Tool definition must include a non-empty "name".');
    }
    if (typeof definition.description !== 'string' || !definition.description.trim()) {
      throw new Error(`Tool "${definition.name}" must include a "description".`);
    }
    if (typeof definition.execute !== 'function') {
      throw new Error(`Tool "${definition.name}" must provide an "execute" function.`);
    }

    const name = definition.name.trim();
    const parameters = definition.parameters || {
      type: 'object',
      properties: {},
      required: [],
      additionalProperties: false,
    };

    this.tools.set(name, {
      name,
      description: definition.description.trim(),
      permissionLevel: definition.permissionLevel || 'read',
      requiresConfirmation: Boolean(definition.requiresConfirmation),
      parameters,
      execute: definition.execute,
    });
  }

  has(name) {
    return this.tools.has(name);
  }

  getDefinitions() {
    return Array.from(this.tools.values()).map((tool) => ({
      name: tool.name,
      description: tool.description,
      permissionLevel: tool.permissionLevel,
      requiresConfirmation: tool.requiresConfirmation,
      parameters: tool.parameters,
    }));
  }

  _recordLog(entry) {
    this.executionLogs.push(entry);
    if (this.executionLogs.length > MAX_LOG_ENTRIES) {
      this.executionLogs.shift();
    }
  }

  getLogs(limit = 25) {
    return this.executionLogs.slice(-limit);
  }

  async execute(name, rawArgs = {}, context = {}) {
    const start = Date.now();
    const timestamp = new Date().toISOString();

    if (typeof name !== 'string' || !this.tools.has(name)) {
      const error = {
        code: 'UNKNOWN_TOOL',
        message: `Tool "${String(name)}" is not registered and was rejected.`,
      };
      this.logger.warn(`[ToolRegistry] Rejected unknown tool "${String(name)}"`);
      this._recordLog({ timestamp, tool: String(name), ok: false, error, durationMs: 0 });
      return { ok: false, tool: String(name), error, durationMs: 0 };
    }

    const tool = this.tools.get(name);
    const validation = validateToolArgs(tool.parameters, rawArgs);

    if (!validation.valid) {
      const error = {
        code: 'INVALID_TOOL_ARGUMENTS',
        message: validation.errors.join(' '),
      };
      this.logger.warn(`[ToolRegistry] Invalid args for "${name}": ${error.message}`);
      this._recordLog({ timestamp, tool: name, ok: false, error, durationMs: Date.now() - start });
      return { ok: false, tool: name, error, durationMs: Date.now() - start };
    }

    if (tool.requiresConfirmation && context?.confirmed !== true && validation.value?.confirmed !== true) {
      const error = {
        code: 'CONFIRMATION_REQUIRED',
        message: `Tool "${name}" requires explicit user confirmation before executing.`,
      };
      this.logger.warn(`[ToolRegistry] Blocked unconfirmed "${name}"`);
      this._recordLog({ timestamp, tool: name, ok: false, error, durationMs: Date.now() - start });
      return { ok: false, tool: name, error, durationMs: Date.now() - start };
    }

    try {
      const result = await tool.execute(validation.value, context);
      const durationMs = Date.now() - start;
      this.logger.info(`[ToolRegistry] Executed "${name}" in ${durationMs}ms`);
      this._recordLog({ timestamp, tool: name, ok: true, durationMs });
      return { ok: true, tool: name, result, durationMs };
    } catch (err) {
      const durationMs = Date.now() - start;
      const error = {
        code: err?.code || 'TOOL_EXECUTION_ERROR',
        message: err?.message || `Tool "${name}" failed during execution.`,
      };
      this.logger.error(`[ToolRegistry] Tool "${name}" failed: ${error.message}`);
      this._recordLog({ timestamp, tool: name, ok: false, error, durationMs });
      return { ok: false, tool: name, error, durationMs };
    }
  }
}

export const toolRegistry = new ToolRegistry();
