import fs from 'node:fs';
import path from 'node:path';
import { PDFParse } from 'pdf-parse';
import {
  getApprovedSearchDirs,
  isPathWithinApprovedDirs,
  isSensitiveFileName,
} from '../files/searchConfig.js';

export const DEFAULT_MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB
export const DEFAULT_CHUNK_SIZE = 1500;
export const DEFAULT_CHUNK_OVERLAP = 150;
export const DEFAULT_MAX_LLM_CHARS = 6000;

const PLAIN_TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.json',
  '.log',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.py',
  '.html',
  '.css',
  '.yml',
  '.yaml',
  '.xml',
]);

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'is', 'are', 'was', 'were', 'be', 'this', 'that', 'it', 'as',
  'from', 'what', 'how', 'why', 'when', 'where', 'who', 'which', 'about',
]);

export async function extractDocumentText(
  filePath,
  {
    approvedDirs = getApprovedSearchDirs(),
    maxDocumentBytes = DEFAULT_MAX_DOCUMENT_BYTES,
  } = {}
) {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    const err = new Error('Document path must be a non-empty string.');
    err.code = 'INVALID_DOCUMENT_PATH';
    throw err;
  }

  const resolvedPath = path.resolve(filePath);
  if (!isPathWithinApprovedDirs(resolvedPath, approvedDirs)) {
    const err = new Error(
      `Access denied: "${filePath}" is outside approved directories.`
    );
    err.code = 'UNAPPROVED_DIRECTORY';
    throw err;
  }

  const fileName = path.basename(resolvedPath);
  if (isSensitiveFileName(fileName)) {
    const err = new Error(`Access denied: "${fileName}" is a protected file.`);
    err.code = 'SENSITIVE_FILE_BLOCKED';
    throw err;
  }

  if (!fs.existsSync(resolvedPath)) {
    const err = new Error(`Document "${filePath}" was not found.`);
    err.code = 'DOCUMENT_NOT_FOUND';
    throw err;
  }

  const stat = fs.statSync(resolvedPath);
  if (!stat.isFile()) {
    const err = new Error(`"${filePath}" is not a regular file.`);
    err.code = 'NOT_A_FILE';
    throw err;
  }

  if (stat.size > maxDocumentBytes) {
    const err = new Error(
      `Document "${fileName}" (${stat.size} bytes) exceeds the ${maxDocumentBytes} byte limit.`
    );
    err.code = 'DOCUMENT_TOO_LARGE';
    throw err;
  }

  const ext = path.extname(fileName).toLowerCase();
  let rawText = '';

  if (ext === '.pdf') {
    const buffer = fs.readFileSync(resolvedPath);
    const parser = new PDFParse({ data: buffer });
    try {
      const parsed = await parser.getText();
      rawText = parsed?.text || '';
    } finally {
      await parser.destroy();
    }
  } else if (PLAIN_TEXT_EXTENSIONS.has(ext)) {
    rawText = fs.readFileSync(resolvedPath, 'utf8');
  } else {
    const err = new Error(
      `Unsupported document format "${ext || 'unknown'}". Supported formats: .pdf and plain-text files (.txt, .md, .json, .csv, .log, code files).`
    );
    err.code = 'UNSUPPORTED_DOCUMENT_FORMAT';
    throw err;
  }

  const normalizedText = rawText.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  return {
    sourceName: fileName,
    sourcePath: resolvedPath,
    extension: ext,
    sizeBytes: stat.size,
    text: normalizedText,
  };
}

export function chunkText(
  text,
  { chunkSize = DEFAULT_CHUNK_SIZE, overlap = DEFAULT_CHUNK_OVERLAP } = {}
) {
  if (!text || !text.trim()) return [];

  const safeSize = Math.max(200, chunkSize);
  const safeOverlap = Math.min(Math.max(0, overlap), Math.floor(safeSize / 2));
  const chunks = [];

  let start = 0;
  let index = 0;

  while (start < text.length) {
    let end = Math.min(start + safeSize, text.length);

    // Prefer splitting cleanly on a paragraph or newline boundary when not at EOF
    if (end < text.length) {
      const slice = text.slice(start, end);
      const lastParagraph = slice.lastIndexOf('\n\n');
      const lastNewline = slice.lastIndexOf('\n');
      const lastSpace = slice.lastIndexOf(' ');

      if (lastParagraph > safeSize * 0.5) {
        end = start + lastParagraph;
      } else if (lastNewline > safeSize * 0.6) {
        end = start + lastNewline;
      } else if (lastSpace > safeSize * 0.7) {
        end = start + lastSpace;
      }
    }

    const content = text.slice(start, end).trim();
    if (content) {
      chunks.push({ index, content, charCount: content.length });
      index += 1;
    }

    if (end >= text.length) break;
    start = Math.max(end - safeOverlap, start + 1);
  }

  return chunks;
}

function tokenizeQuery(query) {
  return String(query || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

export function retrieveRelevantChunks(
  chunks,
  query = '',
  { topK = 4, maxTotalChars = DEFAULT_MAX_LLM_CHARS } = {}
) {
  if (!Array.isArray(chunks) || chunks.length === 0) return [];

  const terms = tokenizeQuery(query);
  const phrase = String(query || '').trim().toLowerCase();

  let candidates;
  if (terms.length > 0) {
    candidates = chunks
      .map((chunk) => {
        const lower = chunk.content.toLowerCase();
        let score = phrase && lower.includes(phrase) ? 5 : 0;
        for (const term of terms) {
          const matches = lower.split(term).length - 1;
          score += matches;
        }
        return { ...chunk, score };
      })
      .sort((a, b) => b.score - a.score || a.index - b.index);
  } else {
    // General summary: prioritize opening chunks plus distributed coverage
    candidates = chunks.map((chunk) => ({ ...chunk, score: 1 }));
  }

  const selected = [];
  let totalChars = 0;

  for (const item of candidates) {
    if (selected.length >= topK) break;
    if (selected.length > 0 && totalChars + item.charCount > maxTotalChars) continue;
    selected.push(item);
    totalChars += item.charCount;
  }

  // Return in original document order for coherent reading
  return selected
    .sort((a, b) => a.index - b.index)
    .map(({ index, content, charCount }) => ({ index, content, charCount }));
}

export async function processDocumentForLLM(
  filePath,
  {
    query = '',
    topK = 4,
    maxTotalChars = DEFAULT_MAX_LLM_CHARS,
    approvedDirs = getApprovedSearchDirs(),
    maxDocumentBytes = DEFAULT_MAX_DOCUMENT_BYTES,
  } = {}
) {
  const doc = await extractDocumentText(filePath, { approvedDirs, maxDocumentBytes });
  const allChunks = chunkText(doc.text);
  const selectedChunks = retrieveRelevantChunks(allChunks, query, { topK, maxTotalChars });

  return {
    sourceName: doc.sourceName,
    sourcePath: doc.sourcePath,
    extension: doc.extension,
    sizeBytes: doc.sizeBytes,
    totalChars: doc.text.length,
    totalChunks: allChunks.length,
    chunksSentCount: selectedChunks.length,
    chunksOmittedCount: Math.max(0, allChunks.length - selectedChunks.length),
    excerpts: selectedChunks,
  };
}
