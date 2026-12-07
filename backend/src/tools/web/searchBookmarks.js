import { searchBraveBookmarks } from './braveBookmarks.js';

export const searchBookmarksTool = {
  name: 'search_bookmarks',
  description:
    "Searches the user's local Brave Browser bookmarks by name, URL, or folder so you can find a bookmarked site and open it with open_website.",
  permissionLevel: 'read',
  requiresConfirmation: false,
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        minLength: 1,
        maxLength: 128,
        description: 'Keyword to search in bookmark titles, URLs, or folders.',
      },
      limit: {
        type: 'integer',
        minimum: 1,
        maximum: 25,
        description: 'Maximum number of matching bookmarks to return (default 10).',
      },
    },
    required: ['query'],
    additionalProperties: false,
  },
  async execute({ query, limit = 10 }) {
    const result = searchBraveBookmarks(query, limit);
    if (!result.found) {
      return {
        found: false,
        matches: [],
        message: 'Brave bookmarks file was not found on this system.',
      };
    }
    return {
      found: true,
      totalMatches: result.totalMatches,
      matches: result.matches,
    };
  },
};
