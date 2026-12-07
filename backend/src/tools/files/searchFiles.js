import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_MAX_DEPTH,
  DEFAULT_MAX_FILE_SIZE_BYTES,
  DEFAULT_MAX_VISITED,
  getApprovedSearchDirs,
  isPathWithinApprovedDirs,
  isSensitiveDirName,
  isSensitiveFileName,
} from './searchConfig.js';

function normalizeExtension(ext) {
  if (!ext || typeof ext !== 'string') return null;
  const trimmed = ext.trim().toLowerCase();
  if (!trimmed) return null;
  return trimmed.startsWith('.') ? trimmed : `.${trimmed}`;
}

export function searchLocalFiles({
  query = '',
  directory,
  extension,
  page = 1,
  pageSize = 20,
  maxFileSizeBytes = DEFAULT_MAX_FILE_SIZE_BYTES,
  maxDepth = DEFAULT_MAX_DEPTH,
  maxVisited = DEFAULT_MAX_VISITED,
  approvedDirs = getApprovedSearchDirs(),
} = {}) {
  const needle = String(query || '').trim().toLowerCase();
  const normalizedExt = normalizeExtension(extension);

  let rootsToSearch = approvedDirs;
  if (directory) {
    const resolvedDir = path.resolve(directory);
    if (!isPathWithinApprovedDirs(resolvedDir, approvedDirs)) {
      const err = new Error(
        `Access denied: "${directory}" is outside approved search directories.`
      );
      err.code = 'UNAPPROVED_DIRECTORY';
      throw err;
    }
    if (!fs.existsSync(resolvedDir)) {
      const err = new Error(`Directory "${directory}" does not exist.`);
      err.code = 'DIRECTORY_NOT_FOUND';
      throw err;
    }
    rootsToSearch = [resolvedDir];
  }

  const matches = [];
  let visitedCount = 0;
  let truncatedByLimit = false;

  // Iterative BFS queue to safely handle large/deep folders
  const queue = rootsToSearch.map((dir) => ({ dir, depth: 0 }));

  while (queue.length > 0) {
    const { dir, depth } = queue.shift();
    if (depth > maxDepth) continue;

    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      visitedCount += 1;
      if (visitedCount > maxVisited) {
        truncatedByLimit = true;
        break;
      }

      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        if (!isSensitiveDirName(entry.name)) {
          queue.push({ dir: fullPath, depth: depth + 1 });
        }
        continue;
      }

      if (!entry.isFile()) continue;
      if (isSensitiveFileName(entry.name)) continue;

      const fileExt = path.extname(entry.name).toLowerCase();
      if (normalizedExt && fileExt !== normalizedExt) continue;
      if (needle && !entry.name.toLowerCase().includes(needle)) continue;

      let stat;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        continue;
      }

      if (stat.size > maxFileSizeBytes) continue;

      matches.push({
        name: entry.name,
        path: fullPath,
        extension: fileExt || null,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      });
    }

    if (truncatedByLimit) break;
  }

  const safePageSize = Math.min(Math.max(Number(pageSize) || 20, 1), 50);
  const totalMatches = matches.length;
  const totalPages = Math.max(1, Math.ceil(totalMatches / safePageSize));
  const safePage = Math.min(Math.max(Number(page) || 1, 1), totalPages);
  const startIndex = (safePage - 1) * safePageSize;

  return {
    approvedDirs: rootsToSearch,
    page: safePage,
    pageSize: safePageSize,
    totalMatches,
    totalPages,
    hasMore: safePage < totalPages,
    truncatedByLimit,
    results: matches.slice(startIndex, startIndex + safePageSize),
  };
}

export const searchFilesTool = {
  name: 'search_files',
  description:
    'Searches approved local folders (Documents, Downloads, Desktop) by filename and optional file extension. Returns file metadata only (never file contents) and excludes sensitive directories.',
  permissionLevel: 'read',
  requiresConfirmation: false,
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        maxLength: 128,
        description: 'Filename substring to search for (case-insensitive).',
      },
      directory: {
        type: 'string',
        maxLength: 512,
        description: 'Optional specific approved directory path to search within.',
      },
      extension: {
        type: 'string',
        maxLength: 16,
        description: 'Optional file extension filter (e.g., "pdf", ".txt", "md").',
      },
      page: {
        type: 'integer',
        minimum: 1,
        maximum: 1000,
        description: 'Page number for paginated results (default 1).',
      },
      pageSize: {
        type: 'integer',
        minimum: 1,
        maximum: 50,
        description: 'Number of results per page (default 20, max 50).',
      },
      maxFileSizeBytes: {
        type: 'integer',
        minimum: 1,
        description: 'Maximum file size in bytes (default 50MB).',
      },
    },
    required: ['query'],
    additionalProperties: false,
  },
  async execute(args) {
    return searchLocalFiles(args);
  },
};
