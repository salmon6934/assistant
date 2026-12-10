import { openApplicationTool } from './apps/openApplication.js';
import {
  listSpotifyPlaylistsTool,
  mediaControlTool,
  playSpotifyPlaylistTool,
  playSpotifySongTool,
  playYoutubeVideoTool,
} from './media/mediaTools.js';
import { openWebsiteTool } from './web/openWebsite.js';
import { searchBookmarksTool } from './web/searchBookmarks.js';
import { searchWebTool } from './web/searchWeb.js';
import { searchFilesTool } from './files/searchFiles.js';
import { summarizeDocumentTool } from './documents/summarizeDocument.js';
import {
  browserNavigateTool,
  browserGetTitleTool,
  browserExtractTextTool,
  browserSubmitFormTool,
} from './browser/browserTools.js';
import {
  createNoteTool,
  getNotesTool,
  createTaskTool,
  listTasksTool,
  completeTaskTool,
} from './productivity/productivityTools.js';
import {
  saveMemoryTool,
  recallMemoriesTool,
  deleteMemoryTool,
} from '../memory/memoryTools.js';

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

export const setPrivacyModeTool = {
  name: 'set_privacy_mode',
  description:
    'Enables or disables Quixi Privacy Mode (mutes background wake-word listening and microphone capture).',
  permissionLevel: 'action',
  requiresConfirmation: false,
  parameters: {
    type: 'object',
    properties: {
      enabled: {
        type: 'boolean',
        description: 'True to enable privacy mode (mute mic), false to disable it.',
      },
    },
    required: ['enabled'],
    additionalProperties: false,
  },
  async execute({ enabled }) {
    const next = Boolean(enabled);
    return {
      ok: true,
      privacyMode: next,
      clientAction: { privacyMode: next },
      message: next
        ? 'Privacy mode enabled. Microphone muted.'
        : 'Privacy mode disabled. Microphone active.',
    };
  },
};

export function registerBuiltinTools(registry) {
  registry.register(getCurrentDatetimeTool);
  registry.register(setPrivacyModeTool);
  registry.register(openApplicationTool);
  registry.register(playYoutubeVideoTool);
  registry.register(playSpotifySongTool);
  registry.register(listSpotifyPlaylistsTool);
  registry.register(playSpotifyPlaylistTool);
  registry.register(mediaControlTool);
  registry.register(openWebsiteTool);
  registry.register(searchBookmarksTool);
  registry.register(searchWebTool);
  registry.register(searchFilesTool);
  registry.register(summarizeDocumentTool);
  registry.register(browserNavigateTool);
  registry.register(browserGetTitleTool);
  registry.register(browserExtractTextTool);
  registry.register(browserSubmitFormTool);
  registry.register(createNoteTool);
  registry.register(getNotesTool);
  registry.register(createTaskTool);
  registry.register(listTasksTool);
  registry.register(completeTaskTool);
  registry.register(saveMemoryTool);
  registry.register(recallMemoriesTool);
  registry.register(deleteMemoryTool);
}
