import { validateWebsiteUrl } from './urlValidator.js';

const DUCKDUCKGO_LITE_URL = 'https://lite.duckduckgo.com/lite/';
const SEARCH_TIMEOUT_MS = 10_000;

function decodeHtmlEntities(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html) {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' '));
}

function resolveResultUrl(rawHref) {
  const decoded = decodeHtmlEntities(rawHref);
  let candidate = decoded;

  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  }

  try {
    const parsed = new URL(candidate, DUCKDUCKGO_LITE_URL);
    const uddg = parsed.searchParams.get('uddg');
    if (uddg) {
      candidate = uddg;
    }
  } catch {
    // Fall through to validateWebsiteUrl
  }

  const check = validateWebsiteUrl(candidate);
  return check.valid ? check.url : null;
}

export function parseDuckDuckGoLiteResults(html, maxResults = 5) {
  const linkMatches = [
    ...html.matchAll(
      /<a\b[^>]*class=["'][^"']*result-link[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>|<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*result-link[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi
    ),
  ];
  const snippetMatches = [
    ...html.matchAll(
      /<td\b[^>]*class=["'][^"']*result-snippet[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi
    ),
  ];

  const results = [];
  for (let i = 0; i < linkMatches.length && results.length < maxResults; i += 1) {
    const match = linkMatches[i];
    const rawHref = match[1] || match[3];
    const rawTitle = match[2] || match[4];

    const url = resolveResultUrl(rawHref);
    if (!url) continue;

    const title = stripTags(rawTitle);
    const snippet = snippetMatches[i] ? stripTags(snippetMatches[i][1]) : '';
    if (!title) continue;

    results.push({ title, url, snippet });
  }

  return results;
}

export async function searchWeb(query, { maxResults = 5, fetchFn = fetch } = {}) {
  const trimmed = String(query || '').trim();
  if (!trimmed) {
    const err = new Error('Search query must be a non-empty string.');
    err.code = 'INVALID_QUERY';
    throw err;
  }

  const limit = Math.min(Math.max(Number(maxResults) || 5, 1), 10);
  const searchUrl = `${DUCKDUCKGO_LITE_URL}?q=${encodeURIComponent(trimmed)}`;

  const response = await fetchFn(searchUrl, {
    method: 'GET',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    const err = new Error(`Web search failed with status ${response.status}.`);
    err.code = 'WEB_SEARCH_FAILED';
    throw err;
  }

  const html = await response.text();
  const results = parseDuckDuckGoLiteResults(html, limit);

  return {
    query: trimmed,
    resultCount: results.length,
    results,
  };
}

export const searchWebTool = {
  name: 'search_web',
  description:
    'Searches the live web for up-to-date information, news, sports scores, documentation, and links. Use this for any question requiring current web facts before guessing URLs.',
  permissionLevel: 'read',
  requiresConfirmation: false,
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        minLength: 1,
        maxLength: 256,
        description: 'Search query string.',
      },
      maxResults: {
        type: 'integer',
        minimum: 1,
        maximum: 10,
        description: 'Maximum number of search results to return (default 5).',
      },
    },
    required: ['query'],
    additionalProperties: false,
  },
  async execute({ query, maxResults = 5 }) {
    return searchWeb(query, { maxResults });
  },
};
