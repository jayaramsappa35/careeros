// Secret detection, sensitive path exclusion, and redaction utilities for CareerOS 2.0.
// Used before persisting development events, code diffs, or sending snippets to Gemini.

const SENSITIVE_PATH_PATTERNS: RegExp[] = [
  /(^|\/)\.env($|\.)/i,
  /(^|\/)\.env\.[^/]+$/i,
  /(^|\/)id_rsa($|\.)/i,
  /(^|\/)id_ed25519($|\.)/i,
  /(^|\/)\.ssh\//i,
  /(^|\/)\.aws\/credentials/i,
  /(^|\/)\.npmrc$/i,
  /(^|\/)\.pypirc$/i,
  /\.(pem|key|p12|pfx|jks|keystore|kdbx)$/i,
  /service[-_]?account.*\.json$/i,
  /credentials\.json$/i,
  /secrets?\.(json|yaml|yml|toml|ini|txt)$/i,
];

const SECRET_VALUE_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'PRIVATE_KEY', regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g },
  { name: 'GOOGLE_API_KEY', regex: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { name: 'OPENAI_KEY', regex: /\bsk-(?:proj-)?[0-9A-Za-z_-]{20,}\b/g },
  { name: 'GITHUB_TOKEN', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{25,}\b/g },
  { name: 'GITHUB_PAT', regex: /\bgithub_pat_[0-9A-Za-z_]{30,}\b/g },
  { name: 'AWS_ACCESS_KEY', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'SLACK_TOKEN', regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g },
  { name: 'STRIPE_KEY', regex: /\b(?:sk|rk)_live_[0-9A-Za-z]{20,}\b/g },
  { name: 'BEARER_JWT', regex: /\bBearer\s+[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/gi },
  { name: 'DB_URL_CRED', regex: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s/]+:[^@\s]+@/gi },
  {
    name: 'ENV_ASSIGNMENT',
    regex: /(\b(?:API_KEY|SECRET_KEY|ACCESS_TOKEN|PRIVATE_KEY|PASSWORD|DB_PASSWORD|CLIENT_SECRET|WEBHOOK_SECRET|AUTH_TOKEN|SECURITY_ENCRYPTION_KEY|GEMINI_API_KEY)\b\s*[:=]\s*['"]?)([^'"\s\n]{6,})(['"]?)/gi,
  },
];

const IGNORED_NOISE_DIRS = [
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)\.git(\/|$)/,
  /(^|\/)\.next(\/|$)/,
  /(^|\/)dist(\/|$)/,
  /(^|\/)build(\/|$)/,
  /(^|\/)__pycache__(\/|$)/,
  /(^|\/)\.venv(\/|$)/,
  /(^|\/)venv(\/|$)/,
  /(^|\/)target(\/|$)/,
  /(^|\/)coverage(\/|$)/,
];

export function isSensitiveFilePath(rawPath: string): boolean {
  const normalized = (rawPath || '').replace(/\\/g, '/').trim();
  if (!normalized) return false;
  return SENSITIVE_PATH_PATTERNS.some((re) => re.test(normalized));
}

export function isIgnoredNoisePath(rawPath: string): boolean {
  const normalized = (rawPath || '').replace(/\\/g, '/').trim();
  if (!normalized) return true;
  if (isSensitiveFilePath(normalized)) return true;
  return IGNORED_NOISE_DIRS.some((re) => re.test(normalized));
}

export function redactSecrets(input: string): { sanitized: string; redactedCount: number } {
  if (!input) return { sanitized: '', redactedCount: 0 };
  let sanitized = input;
  let redactedCount = 0;

  for (const rule of SECRET_VALUE_PATTERNS) {
    if (rule.name === 'ENV_ASSIGNMENT') {
      sanitized = sanitized.replace(rule.regex, (_m, prefix: string, _val: string, suffix: string) => {
        redactedCount += 1;
        return `${prefix}[REDACTED_${rule.name}]${suffix}`;
      });
    } else if (rule.name === 'DB_URL_CRED') {
      sanitized = sanitized.replace(rule.regex, (match) => {
        redactedCount += 1;
        const proto = match.split('://')[0] || 'db';
        return `${proto}://[REDACTED]:[REDACTED]@`;
      });
    } else {
      sanitized = sanitized.replace(rule.regex, () => {
        redactedCount += 1;
        return `[REDACTED_${rule.name}]`;
      });
    }
  }

  return { sanitized, redactedCount };
}
