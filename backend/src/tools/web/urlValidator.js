const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);
const DANGEROUS_CONTROL_RE = /[\u0000-\u001F\u007F]/;

export function validateWebsiteUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'URL must be a string.' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'URL cannot be empty.' };
  }

  if (DANGEROUS_CONTROL_RE.test(trimmed)) {
    return { valid: false, error: 'URL contains invalid control characters.' };
  }

  if (/\s/.test(trimmed)) {
    return { valid: false, error: 'URL cannot contain whitespace.' };
  }

  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = `${schemeMatch[1].toLowerCase()}:`;
    if (!ALLOWED_PROTOCOLS.has(scheme)) {
      return {
        valid: false,
        error: `Protocol "${scheme}" is not allowed. Only http:// and https:// URLs are permitted.`,
      };
    }
  }

  const candidate = schemeMatch ? trimmed : `https://${trimmed}`;

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, error: 'Malformed URL.' };
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    return {
      valid: false,
      error: `Protocol "${parsed.protocol}" is not allowed. Only http:// and https:// URLs are permitted.`,
    };
  }

  if (!parsed.hostname || parsed.hostname.startsWith('.')) {
    return { valid: false, error: 'URL must include a valid hostname.' };
  }

  return { valid: true, url: parsed.toString() };
}
