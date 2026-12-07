import fs from 'node:fs';
import path from 'node:path';
import { validateWebsiteUrl } from './urlValidator.js';

export function getDefaultBraveBookmarksPath() {
  if (process.env.BRAVE_BOOKMARKS_PATH) {
    return process.env.BRAVE_BOOKMARKS_PATH;
  }
  const localAppData =
    process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');
  return path.join(
    localAppData,
    'BraveSoftware',
    'Brave-Browser',
    'User Data',
    'Default',
    'Bookmarks'
  );
}

function collectNodes(node, folderPath, results) {
  if (!node || typeof node !== 'object') return;

  if (node.type === 'url' && typeof node.url === 'string') {
    const check = validateWebsiteUrl(node.url);
    if (check.valid) {
      results.push({
        name: node.name || check.url,
        url: check.url,
        folder: folderPath || 'Bookmarks',
      });
    }
    return;
  }

  if (Array.isArray(node.children)) {
    const nextFolder = node.name ? (folderPath ? `${folderPath}/${node.name}` : node.name) : folderPath;
    for (const child of node.children) {
      collectNodes(child, nextFolder, results);
    }
  }
}

export function loadBraveBookmarks(bookmarksPath = getDefaultBraveBookmarksPath()) {
  if (!fs.existsSync(bookmarksPath)) {
    return { found: false, bookmarksPath, bookmarks: [] };
  }

  const raw = fs.readFileSync(bookmarksPath, 'utf8');
  const parsed = JSON.parse(raw);
  const roots = parsed?.roots || {};
  const results = [];

  for (const rootNode of Object.values(roots)) {
    collectNodes(rootNode, '', results);
  }

  return { found: true, bookmarksPath, bookmarks: results };
}

export function searchBraveBookmarks(query, limit = 10, bookmarksPath = getDefaultBraveBookmarksPath()) {
  const { found, bookmarks } = loadBraveBookmarks(bookmarksPath);
  if (!found) {
    return { found: false, matches: [] };
  }

  const needle = (query || '').trim().toLowerCase();
  const filtered = needle
    ? bookmarks.filter(
        (b) =>
          b.name.toLowerCase().includes(needle) ||
          b.url.toLowerCase().includes(needle) ||
          b.folder.toLowerCase().includes(needle)
      )
    : bookmarks;

  return {
    found: true,
    totalMatches: filtered.length,
    matches: filtered.slice(0, limit),
  };
}
