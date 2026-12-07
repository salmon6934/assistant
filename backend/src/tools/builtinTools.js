export const getCurrentDatetimeTool = {
  name: 'get_current_datetime',
  description:
    'Returns the current local date, time, and timezone. Use this when the user asks for the current time or date.',
  permissionLevel: 'read',
  requiresConfirmation: false,
  parameters: {
    type: 'object',
    properties: {},
    required: [],
    additionalProperties: false,
  },
  async execute() {
    const now = new Date();
    return {
      iso: now.toISOString(),
      localDate: now.toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      localTime: now.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  },
};

export function registerBuiltinTools(registry) {
  registry.register(getCurrentDatetimeTool);
}
