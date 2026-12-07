import { processDocumentForLLM } from './documentProcessor.js';

export const summarizeDocumentTool = {
  name: 'summarize_document',
  description:
    'Extracts text locally from a selected PDF or plain-text document inside approved folders, splits long documents into chunks, and returns only the most relevant excerpts along with the source document name. Always mention the source document name in your final answer.',
  permissionLevel: 'read',
  requiresConfirmation: false,
  parameters: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        minLength: 1,
        maxLength: 512,
        description: 'Full path to the document inside an approved folder.',
      },
      focus: {
        type: 'string',
        maxLength: 200,
        description:
          'Optional topic or question to focus on when selecting relevant chunks from a long document.',
      },
      maxChunks: {
        type: 'integer',
        minimum: 1,
        maximum: 8,
        description: 'Maximum number of relevant chunks to retrieve (default 4).',
      },
    },
    required: ['path'],
    additionalProperties: false,
  },
  async execute({ path: filePath, focus = '', maxChunks = 4 }) {
    return processDocumentForLLM(filePath, {
      query: focus,
      topK: maxChunks,
    });
  },
};
