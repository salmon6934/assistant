import { browserService } from './browserService.js';

export function createBrowserTools(service = browserService) {
  const browserNavigateTool = {
    name: 'browser_navigate',
    description:
      'Navigates the headless Playwright browser to a validated http:// or https:// URL and returns the final URL and page title.',
    permissionLevel: 'action',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          minLength: 1,
          maxLength: 2048,
          description: 'The http:// or https:// URL to navigate to.',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 500,
          maximum: 60000,
          description: 'Optional navigation timeout in milliseconds (default 15000).',
        },
      },
      required: ['url'],
      additionalProperties: false,
    },
    async execute({ url, timeoutMs }) {
      return service.navigate(url, { timeoutMs });
    },
  };

  const browserGetTitleTool = {
    name: 'browser_get_title',
    description:
      'Retrieves the title of the current browser page, or navigates to an optional URL first and returns its title.',
    permissionLevel: 'read',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          maxLength: 2048,
          description: 'Optional URL to open before reading the title.',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 500,
          maximum: 60000,
          description: 'Optional timeout in milliseconds.',
        },
      },
      required: [],
      additionalProperties: false,
    },
    async execute({ url, timeoutMs }) {
      return service.getPageTitle({ url, timeoutMs });
    },
  };

  const browserExtractTextTool = {
    name: 'browser_extract_text',
    description:
      'Extracts visible text from the current browser page (or an optional URL) using an optional CSS selector, capped to a safe character limit.',
    permissionLevel: 'read',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          maxLength: 2048,
          description: 'Optional URL to navigate to before extracting text.',
        },
        selector: {
          type: 'string',
          maxLength: 256,
          description: 'Optional CSS selector to extract text from (default "body").',
        },
        maxChars: {
          type: 'integer',
          minimum: 200,
          maximum: 20000,
          description: 'Maximum characters to return (default 6000).',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 500,
          maximum: 60000,
          description: 'Optional timeout in milliseconds.',
        },
      },
      required: [],
      additionalProperties: false,
    },
    async execute({ url, selector, maxChars, timeoutMs }) {
      return service.extractText({ url, selector, maxChars, timeoutMs });
    },
  };

  const browserSubmitFormTool = {
    name: 'browser_submit_form',
    description:
      'Fills and submits a web form in Playwright ONLY after explicit user approval (confirmed must be true). If confirmed is false or omitted, returns CONFIRMATION_REQUIRED without submitting.',
    permissionLevel: 'confirm',
    requiresConfirmation: true,
    parameters: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          maxLength: 2048,
          description: 'Optional URL of the page containing the form.',
        },
        fields: {
          type: 'object',
          description: 'Map of CSS selector -> value to fill into the form.',
        },
        submitSelector: {
          type: 'string',
          maxLength: 256,
          description: 'CSS selector for the submit button.',
        },
        confirmed: {
          type: 'boolean',
          description: 'Must be true only after the user explicitly approves form submission.',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 500,
          maximum: 60000,
          description: 'Optional timeout in milliseconds.',
        },
      },
      required: ['fields'],
      additionalProperties: false,
    },
    async execute(args) {
      return service.submitForm(args);
    },
  };

  return {
    browserNavigateTool,
    browserGetTitleTool,
    browserExtractTextTool,
    browserSubmitFormTool,
  };
}

export const {
  browserNavigateTool,
  browserGetTitleTool,
  browserExtractTextTool,
  browserSubmitFormTool,
} = createBrowserTools();
