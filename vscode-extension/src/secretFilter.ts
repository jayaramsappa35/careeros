const SENSITIVE_PATHS = [
  /(^|\/)\.env($|\.)/i,
  /(^|\/)\.ssh\//i,
  /(^|\/)\.aws\/credentials/i,
  /\.(pem|key|p12|pfx|jks|keystore)$/i,
  /service[-_]?account.*\.json$/i,
  /credentials\.json$/i,
  /secrets?\.(json|yaml|yml|toml|ini|txt)$/i,
];

const IGNORED_DIRS = [
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)\.git(\/|$)/,
  /(^|\/)\.next(\/|$)/,
  /(^|\/)dist(\/|$)/,
  /(^|\/)build(\/|$)/,
  /(^|\/)__pycache__(\/|$)/,
  /(^|\/)\.venv(\/|$)/,
  /(^|\/)venv(\/|$)/,
  /(^|\/)target(\/|$)/,
];

const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\bsk-(?:proj-)?[0-9A-Za-z_-]{20,}\b/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{25,}\b/g,
  /\bgithub_pat_[0-9A-Za-z_]{30,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/gi,
  /(\b(?:API_KEY|SECRET_KEY|ACCESS_TOKEN|PRIVATE_KEY|PASSWORD|CLIENT_SECRET|WEBHOOK_SECRET|AUTH_TOKEN)\b\s*[:=]\s*['"]?)([^'"\s\n]{6,})(['"]?)/gi,
];

export function shouldIgnorePath(relativePath: string): boolean {
  const norm = relativePath.replace(/\\/g, '/').trim();
  if (!norm) return true;
  if (SENSITIVE_PATHS.some((re) => re.test(norm))) return true;
  if (IGNORED_DIRS.some((re) => re.test(norm))) return true;
  return false;
}

export function redactText(text: string): string {
  let out = text;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (match, prefix?: string, _val?: string, suffix?: string) => {
      if (prefix && suffix !== undefined && match.includes('=')) {
        return `${prefix}[REDACTED]${suffix}`;
      }
      return '[REDACTED]';
    });
  }
  return out;
}
