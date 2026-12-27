import type { DeepPracticeGuide } from '../deepPractice.ts';

/**
 * Full-Stack Developer Roadmap — Stages 8–14 (32 sub-topics)
 */
export const FS_GUIDES_PART2: Record<string, DeepPracticeGuide> = {
  // Stage 8: Node.js
  'fs-c-node-runtime': {
    keyParts: [
      { label: 'Event Loop & Non-Blocking I/O', detail: 'Single JS thread delegates disk/network I/O to libuv pool; heavy CPU loops block EVERY user request.' },
      { label: 'Config & Env Hygiene', detail: 'Validate env vars at startup (Zod); fail fast if required secrets/URLs are missing.' },
    ],
    cheatSheet: ['Never run sync fs calls (`readFileSync`) inside request handlers!'],
    codeLabel: 'Graceful Shutdown Handler',
    codeSnippet: `for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => server.close(() => process.exit(0)));
}`,
    dryRunSteps: ['Drains in-flight HTTP requests cleanly during container restarts/deploys.'],
    edgeCases: ['Unhandled promise rejection crashing modern Node processes silently without handler.'],
    interviewPoints: ['Why does a CPU-heavy loop hurt all concurrent users in Node.js?'],
    miniProjectIdea: 'Create a Node startup bootstrap validating env vars and shutting down cleanly on SIGTERM.',
  },
  'fs-c-node-streams': {
    keyParts: [
      { label: 'Streams & Buffers', detail: 'Process multi-GB files/uploads chunk-by-chunk with constant RAM using pipeline() + backpressure.' },
    ],
    cheatSheet: ['Use `stream/promises` `pipeline()` — automatically destroys streams on error!'],
    codeLabel: 'Safe File Stream Pipeline',
    codeSnippet: `import { pipeline } from 'node:stream/promises';
import fs from 'node:fs';
await pipeline(fs.createReadStream('in.log'), fs.createWriteStream('out.log'));`,
    dryRunSteps: ['Handles backpressure automatically so RAM never balloons.'],
    edgeCases: ['Loading a 500MB CSV upload completely into RAM crashes small containers with OOM.'],
    interviewPoints: ['What is backpressure in Node.js streams and why does pipeline() help?'],
    miniProjectIdea: 'Build a streaming CSV/log filter CLI processing huge files with <30MB RAM.',
  },
  'fs-c-node-logging': {
    keyParts: [
      { label: 'Structured Logs & Observability', detail: 'Emit JSON logs (pino/winston) with requestId, method, path, status, durationMs, and userId — NEVER log passwords/tokens!' },
    ],
    cheatSheet: ['Attach a correlation/request ID header so logs across services connect trivially'],
    codeLabel: 'Structured Log Event',
    codeSnippet: `log.info({ reqId, method: req.method, path: req.path, status: res.statusCode, ms }, 'request_done');`,
    dryRunSteps: ['JSON format enables instant search, alerting, and p95 latency dashboards.'],
    edgeCases: ['Logging full `req.headers` accidentally dumps Authorization Bearer tokens into logs!'],
    interviewPoints: ['Why prefer structured JSON logging over console.log strings in production?'],
    miniProjectIdea: 'Add request-ID middleware, structured error logging, and secret redaction to an Express API.',
  },
  'fs-cp-cli-apps': {
    keyParts: [{ label: 'Checkpoint Goal', detail: 'Build a clean Node/TS CLI tool using streams, async file I/O, flags, structured logs, and proper exit codes.' }],
    cheatSheet: ['Return exit code 0 on success, non-zero on error; support --help cleanly'],
    codeLabel: 'Exit Code Guard',
    codeSnippet: `main().catch((err) => { console.error(err.message); process.exit(1); });`,
    dryRunSteps: ['Allows CI scripts and cron jobs to chain the CLI safely.'],
    edgeCases: ['Relative paths failing when CLI is invoked from another directory.'],
    interviewPoints: ['How do you separate testable logic from CLI arg parsing and I/O?'],
    miniProjectIdea: 'Ship a file-processing or repo-audit CLI written in strict TypeScript.',
  },

  // Stage 9: Express.js and backend development
  'fs-c-express-rest': {
    keyParts: [
      { label: 'Middleware & Validation', detail: 'Ordered pipeline: security headers -> CORS -> body limit -> logging -> auth -> Zod validation -> handler -> central error handler.' },
    ],
    cheatSheet: ['Always set `express.json({ limit: "1mb" })` to prevent giant payload DoS!'],
    codeLabel: 'Central Express Error Middleware',
    codeSnippet: `app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});`,
    dryRunSteps: ['Never leaks raw SQL errors or stack traces to external clients.'],
    edgeCases: ['Express 4 does not catch rejected async handlers automatically without wrapper/Express 5.'],
    interviewPoints: ['Explain Express middleware execution order and how error middleware differs (4 args).'],
    miniProjectIdea: 'Build a typed CRUD REST API with Zod validation, pagination, and central error handling.',
  },
  'fs-c-express-auth': {
    keyParts: [
      { label: 'AuthN vs AuthZ', detail: 'AuthN proves WHO you are (session/JWT); AuthZ proves WHAT you can touch (role + owner check on EVERY query!).' },
    ],
    cheatSheet: ['ALWAYS scope DB queries with `AND user_id = $verifiedUserId` (blocks IDOR!)'],
    codeLabel: 'Owner-Scoped Update Query',
    codeSnippet: `const updated = await db.update(tasks).set(patch)
  .where(and(eq(tasks.id, taskId), eq(tasks.userId, req.userId))).returning();`,
    dryRunSteps: ['Even if attacker guesses another user’s UUID, 0 rows match -> return 404.'],
    edgeCases: ['Trusting `req.body.userId` or `req.body.role` lets any user hijack accounts or escalate privileges!'],
    interviewPoints: ['What is an IDOR vulnerability and how do you eliminate it systematically?'],
    miniProjectIdea: 'Add session middleware + role/owner authorization tests covering cross-user access attempts.',
  },
  'fs-c-express-async-errors': {
    keyParts: [
      { label: 'Transactions & Integrity', detail: 'Wrap multi-step writes (deduct balance + insert ledger + mark order) inside a single SQL transaction.' },
    ],
    cheatSheet: ['Pool DB connections cleanly; never open a new TCP connection per HTTP request'],
    codeLabel: 'Atomic DB Transaction Pattern',
    codeSnippet: `await db.transaction(async (tx) => {
  await tx.update(accounts).set({ balance: sql\`balance - \${amt}\` }).where(eq(accounts.id, id));
  await tx.insert(ledger).values({ accountId: id, delta: -amt });
});`,
    dryRunSteps: ['If insert throws, the balance debit rolls back automatically — zero lost money.'],
    edgeCases: ['Concurrent requests double-spending without `FOR UPDATE` row lock or atomic conditional UPDATE.'],
    interviewPoints: ['How do you prevent double-spending race conditions in a payment/wallet API?'],
    miniProjectIdea: 'Write an atomic transfer endpoint and verify rollback on forced mid-transaction error.',
  },
  'fs-c-jwt-auth': {
    keyParts: [
      { label: 'Access + Refresh Tokens', detail: 'Short-lived access JWT (5–15m) + rotating HttpOnly Secure refresh token stored/hashed server-side for instant revocation.' },
    ],
    cheatSheet: ['JWT payload is BASE64-encoded, NOT encrypted — never store secrets inside it!'],
    codeLabel: 'Cookie Security Flags',
    codeSnippet: `res.cookie('refresh', token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/auth' });`,
    dryRunSteps: ['HttpOnly blocks JS/XSS theft; Secure enforces HTTPS; SameSite mitigates CSRF.'],
    edgeCases: ['Stateless long-lived JWTs cannot be revoked instantly on logout or stolen-device events!'],
    interviewPoints: ['Compare stateful server sessions vs JWTs + refresh rotation tradeoffs.'],
    miniProjectIdea: 'Implement login, access/refresh rotation, logout revocation, and session-list management.',
  },
  'fs-c-redis': {
    keyParts: [
      { label: 'High-Speed Use Cases', detail: 'API caching (TTL), rate limiting (sliding window / token bucket), distributed locks, session store, pub/sub job queues.' },
    ],
    cheatSheet: ['Always set expiration (EX/TTL) on cache keys so Redis RAM never fills up!'],
    codeLabel: 'Fixed-Window Rate Limiter Sketch',
    codeSnippet: `const key = \`rl:\${userId}:\${minuteBucket}\`;
const count = await redis.incr(key);
if (count === 1) await redis.expire(key, 60);
if (count > 60) return res.status(429).json({ error: 'Rate limit exceeded' });`,
    dryRunSteps: ['Atomic INCR executes in sub-millisecond RAM across multiple API server replicas.'],
    edgeCases: ['If Redis goes down temporarily, decide deliberately: fail-open (UX) vs fail-closed (security).'],
    interviewPoints: ['How do you prevent cache stampede when a viral key expires in Redis?'],
    miniProjectIdea: 'Add Redis caching + per-user rate limiting to a Postgres-backed API and measure p95 lift.',
  },

  // Stage 10: Databases: MongoDB & PostgreSQL
  'fs-c-mongo-modeling': {
    keyParts: [
      { label: 'Embed vs Reference', detail: 'Embed bounded 1:few subdocuments read together; reference large/unbounded 1:many collections to respect 16MB doc limit.' },
    ],
    cheatSheet: ['Model Mongo schemas around your app’s dominant read queries!'],
    codeLabel: 'Compound Index Rule (ESR)',
    codeSnippet: `// Equality -> Sort -> Range order in compound MongoDB indexes`,
    dryRunSteps: ['Keeps hot sorted filtered queries index-backed with zero in-memory sort.'],
    edgeCases: ['Unbounded comment arrays embedded inside a post hitting the 16MB document ceiling.'],
    interviewPoints: ['Explain the ESR rule for MongoDB compound indexes.'],
    miniProjectIdea: 'Design a Mongo schema + indexes for an e-commerce catalog and verify via `.explain()`.',
  },
  'fs-c-mongo-crud-agg': {
    keyParts: [
      { label: 'Aggregation Pipelines', detail: '$match early (uses indexes!) -> $project -> $group -> $sort -> $limit; lean projections.' },
    ],
    cheatSheet: ['Put `$match` and `$sort` as early as possible in every Mongo aggregation pipeline'],
    codeLabel: 'Clean Aggregation Summary',
    codeSnippet: `db.orders.aggregate([
  { $match: { status: 'paid' } },
  { $group: { _id: '$userId', total: { $sum: '$amount' } } },
  { $sort: { total: -1 } }, { $limit: 10 },
]);`,
    dryRunSteps: ['Filters out unpaid docs first so $group processes minimal rows.'],
    edgeCases: ['Using `$lookup` excessively signals relational data that fits PostgreSQL much better!'],
    interviewPoints: ['How do you optimize a slow MongoDB aggregation pipeline?'],
    miniProjectIdea: 'Build a monthly revenue & top-customer analytics endpoint using Mongo aggregation.',
  },
  'fs-c-sql-vs-nosql': {
    keyParts: [
      { label: 'Picking the Right DB', detail: 'PostgreSQL default for relational integrity, transactions, analytics & pgvector. Mongo/NoSQL for flexible document payloads & schema-less CMS.' },
    ],
    cheatSheet: ['Postgres JSONB + pgvector + FTS handles 90% of apps without running 3 separate DBs!'],
    codeLabel: 'Decision Shortcut',
    codeSnippet: `# Joins/money/auth/relations/SQL analytics -> PostgreSQL
# Variable nested docs/events -> MongoDB or Postgres JSONB`,
    dryRunSteps: ['Minimizes operational complexity while keeping rock-solid ACID guarantees.'],
    edgeCases: ['Picking NoSQL for highly relational billing/inventory data causes painful app-side joins.'],
    interviewPoints: ['When would you choose PostgreSQL over MongoDB (and vice versa)?'],
    miniProjectIdea: 'Compare modeling a multi-tenant SaaS schema in Postgres vs MongoDB in a 1-page note.',
  },
  'fs-c-postgresql': {
    keyParts: [
      { label: 'Postgres Mastery', detail: 'Normalized tables, FK constraints, transactions, JOINs, CTEs, Window functions, B-Tree/GIN/HNSW indexes, migrations, EXPLAIN ANALYZE.' },
    ],
    cheatSheet: ['Always index foreign keys & hot WHERE/ORDER BY columns; parameterize EVERY query!'],
    codeLabel: 'Safe Upsert Pattern (Postgres)',
    codeSnippet: `INSERT INTO settings (user_id, theme) VALUES ($1, $2)
ON CONFLICT (user_id) DO UPDATE SET theme = EXCLUDED.theme, updated_at = NOW();`,
    dryRunSteps: ['Atomic idempotent write eliminates check-then-insert race conditions.'],
    edgeCases: ['String-interpolating user inputs creates critical SQL Injection vulnerabilities!'],
    interviewPoints: ['How do you read `EXPLAIN ANALYZE` output to diagnose a slow Postgres query?'],
    miniProjectIdea: 'Design a normalized Postgres schema with Drizzle migrations and indexed analytics queries.',
  },
  'fs-cp-crud-apps': {
    keyParts: [{ label: 'Checkpoint Goal', detail: 'Ship a full CRUD app with auth, owner checks, DB persistence, indexes, pagination, validation, and clean error UX.' }],
    cheatSheet: ['Test create/read/update/delete, pagination, invalid payload (400), and wrong user (404)'],
    codeLabel: 'End-to-End Flow',
    codeSnippet: `# Form -> Zod -> API -> AuthZ -> Parameterized SQL -> Toast + Optimistic/Fresh UI`,
    dryRunSteps: ['Proves complete mastery across frontend, API, auth, and database layers.'],
    edgeCases: ['Leaving dangling orphan rows when deleting parent entities (configure ON DELETE CASCADE or soft-delete).'],
    interviewPoints: ['Trace a single button click end-to-end from browser DOM to Postgres disk and back.'],
    miniProjectIdea: 'Deploy a full-stack multi-user task/habit/notes tracker with Postgres + auth.',
  },

  // Stage 11: Professional development and security
  'fs-c-web-security': {
    keyParts: [
      { label: 'OWASP Core Defenses', detail: 'SQLi (parameterized queries), XSS (auto-escaped framework rendering + CSP), IDOR (owner scoping), SSRF (block private IPs), Broken Access Control.' },
    ],
    cheatSheet: ['Never use `dangerouslySetInnerHTML` with unsanitized user content!'],
    codeLabel: 'Safe URL Protocol Guard',
    codeSnippet: `const safeUrl = /^https?:\\/\\//i.test(raw) ? raw : '#'; // blocks javascript: XSS links`,
    dryRunSteps: ['Prevents attackers from sneaking `javascript:alert(1)` inside user-supplied profile URLs.'],
    edgeCases: ['Hiding admin buttons in React UI without enforcing admin checks on the server API!'],
    interviewPoints: ['Walk through the top 5 OWASP vulnerabilities and how you prevent each in React + Node.'],
    miniProjectIdea: 'Run a security review across your own app checking auth, IDOR, XSS, CORS, and headers.',
  },
  'fs-c-sec-passwords-csrf': {
    keyParts: [
      { label: 'Auth Hardening', detail: 'Password hashing with Argon2id/bcrypt (never MD5/SHA256!), timing-safe compare, CSRF defenses (SameSite + token), brute-force rate limiting.' },
    ],
    cheatSheet: ['Use `crypto.timingSafeEqual()` when comparing HMAC signatures or webhook secrets!'],
    codeLabel: 'Constant-Time Secret Check',
    codeSnippet: `import crypto from 'node:crypto';
const ok = a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));`,
    dryRunSteps: ['Stops timing side-channel attacks when verifying webhook signatures.'],
    edgeCases: ['Returning "Email not found" vs "Wrong password" enables attacker user-enumeration.'],
    interviewPoints: ['Why Argon2id/bcrypt instead of fast SHA-256 for password storage?'],
    miniProjectIdea: 'Implement salted Argon2/scrypt auth with lockout/rate limits and generic error copy.',
  },
  'fs-c-sec-secrets-deps': {
    keyParts: [
      { label: 'Secrets & Supply Chain', detail: 'Store keys strictly in server env/secret manager, never prefix private secrets with `VITE_`, HTTPS everywhere (HSTS), automated dependency audits.' },
    ],
    cheatSheet: ['Anything starting with `VITE_` or `NEXT_PUBLIC_` is PUBLIC inside the browser bundle!'],
    codeLabel: 'Secret Hygiene Check',
    codeSnippet: `# Server-only: DATABASE_URL, API_KEYS, JWT_SECRET, ENCRYPTION_KEY
# Public client: VITE_APP_URL, VITE_PUBLIC_KEY`,
    dryRunSteps: ['Prevents accidentally shipping private DB/Stripe/AI keys inside client JS chunks.'],
    edgeCases: ['Deleting a committed key in a later commit does NOT remove it from git history — rotate it!'],
    interviewPoints: ['What steps do you take immediately if an API key is accidentally pushed to GitHub?'],
    miniProjectIdea: 'Add secret-scanning, `.env.example`, CSP/Helmet headers, and `npm audit` CI checks.',
  },

  // Stage 12: Testing, deployment and projects
  'fs-c-testing-deploy': {
    keyParts: [{ label: 'Ship Confidence', detail: 'Automated unit/integration tests, clean production build (`tsc && vite build`), environment parity, health checks, rollback plan.' }],
    cheatSheet: ['Test behavior and user contracts — not brittle internal implementation details'],
    codeLabel: 'Pre-Deploy Gate',
    codeSnippet: `tsc --noEmit && npm run test && npm run build`,
    dryRunSteps: ['Blocks broken types, logic regressions, and bundler errors before deploy.'],
    edgeCases: ['Hardcoding localhost URLs failing in deployed HTTPS staging/prod builds.'],
    interviewPoints: ['How do you verify a release is healthy immediately after deploying?'],
    miniProjectIdea: 'Deploy a tested full-stack app with automatic rollback and uptime alert.',
  },
  'fs-c-fs-testing': {
    keyParts: [
      { label: '3 Test Layers', detail: 'Unit (Vitest/Jest pure logic), Integration (Supertest + real test DB), E2E (Playwright critical signup/login/core flow).' },
    ],
    cheatSheet: ['Arrange -> Act -> Assert | Mock external paid APIs, keep DB constraints real!'],
    codeLabel: 'Vitest Unit Test Shape',
    codeSnippet: `import { describe, it, expect } from 'vitest';
describe('total', () => {
  it('sums positive items', () => expect([2, 3].reduce((a, b) => a + b, 0)).toBe(5));
});`,
    dryRunSteps: ['Fast millisecond feedback loop for refactors and edge cases.'],
    edgeCases: ['Flaky Playwright tests using hardcoded `waitForTimeout(2000)` instead of web-first assertions.'],
    interviewPoints: ['What is the Testing Pyramid and how do you eliminate flaky E2E tests?'],
    miniProjectIdea: 'Cover one critical user flow with Vitest unit + API integration + 1 Playwright E2E test.',
  },
  'fs-c-fs-cicd-deploy': {
    keyParts: [
      { label: 'Automated Delivery', detail: 'CI runs lint/types/tests/build on every PR; CD builds immutable container/artifact, runs safe migrations, deploys with zero downtime.' },
    ],
    cheatSheet: ['Separate CI secrets/environments for staging vs production'],
    codeLabel: 'Safe Release Sequence',
    codeSnippet: `# CI pass -> build artifact -> backup/migrate DB -> deploy app -> smoke check /healthz`,
    dryRunSteps: ['Ensures schema stays compatible before new container handles live traffic.'],
    edgeCases: ['Long-running deploy script failing halfway with no automated alert.'],
    interviewPoints: ['Explain how to run database migrations safely during zero-downtime deploys.'],
    miniProjectIdea: 'Configure automated PR checks + preview/prod deployment pipeline.',
  },
  'fs-cp-complete-app': {
    keyParts: [{ label: 'Flagship Full-Stack App', detail: 'End-to-end product: auth, Postgres, tests, CI/CD, HTTPS, monitoring, responsive UI, error handling, clean docs.' }],
    cheatSheet: ['Include live URL, architecture diagram, test suite, and honest tradeoffs in README'],
    codeLabel: 'Launch Checklist',
    codeSnippet: `# [ ] AuthZ tested  [ ] DB backups on  [ ] Logs clean  [ ] Mobile polish  [ ] 404/Error UI`,
    dryRunSteps: ['Demonstrates senior-ready ownership from DB schema to live customer URL.'],
    edgeCases: ['Forgetting rate limits or backup retention on public live demos.'],
    interviewPoints: ['Present your complete full-stack app architecture and one hard bug you solved.'],
    miniProjectIdea: 'Launch and maintain one real public full-stack app used daily by yourself or others.',
  },

  // Stage 13: DevOps, Linux & AWS Basics
  'fs-c-linux-basics': {
    keyParts: [
      { label: 'Server Essentials', detail: 'Navigation, chmod/chown permissions, systemd services, journalctl logs, SSH key auth (disable password login!), cron, firewall (ufw).' },
    ],
    cheatSheet: ['`chmod 600 ~/.ssh/id_ed25519` | `systemctl status/restart app` | `journalctl -u app -f`'],
    codeLabel: 'Server Quick Inspection',
    codeSnippet: `uname -a && uptime && df -h && free -h
sudo ufw status
journalctl -u nginx --since "15 min ago"`,
    dryRunSteps: ['Checks uptime, disk space (100% disk crashes DBs!), memory, firewall, and recent logs.'],
    edgeCases: ['Disk filling up silently from unrotated logs crashing Postgres overnight!'],
    interviewPoints: ['How do you harden a fresh Linux VPS before deploying a web app?'],
    miniProjectIdea: 'Configure an SSH-key-only Linux VM with ufw, non-root user, systemd service, and logrotate.',
  },
  'fs-c-aws-basics': {
    keyParts: [
      { label: 'Core AWS Building Blocks', detail: 'EC2 (compute), VPC/Subnets/Security Groups (networking), S3 (object storage), RDS (managed Postgres), Route53 (DNS), SES (email), CloudWatch (logs/billing alarms).' },
    ],
    cheatSheet: ['ALWAYS set an AWS Billing Budget alarm on day 1 before launching anything!'],
    codeLabel: 'Minimal Secure Topology',
    codeSnippet: `# Route53 -> HTTPS ALB/Nginx -> App (private subnet) -> RDS Postgres (no public IP!) + S3`,
    dryRunSteps: ['Database has zero public internet exposure — reachable only from app security group.'],
    edgeCases: ['Exposing port 5432 or 22 to `0.0.0.0/0` invites instant automated attacks.'],
    interviewPoints: ['Explain Security Groups vs NACLs and public vs private subnets in AWS VPC.'],
    miniProjectIdea: 'Sketch and provision a minimal app + S3 uploads + Route53 HTTPS + billing alarm.',
  },
  'fs-cp-deployment': {
    keyParts: [{ label: 'Checkpoint Goal', detail: 'Deploy a live HTTPS app with domain DNS, reverse proxy (Nginx/Caddy), process supervision, env secrets, and auto-backup.' }],
    cheatSheet: ['Verify HTTPS redirect, gzip/brotli, security headers, restart on reboot, and backup restore'],
    codeLabel: 'Nginx Proxy Essentials',
    codeSnippet: `proxy_pass http://127.0.0.1:3000;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;`,
    dryRunSteps: ['Lets Express know real client IP & HTTPS protocol for cookies and rate limiting.'],
    edgeCases: ['Missing `trust proxy` causes Secure cookies or rate limits to break behind Nginx!'],
    interviewPoints: ['Walk through what happens when a user hits your custom HTTPS domain on EC2.'],
    miniProjectIdea: 'Deploy a Node+Postgres app behind Caddy/Nginx with automatic Let’s Encrypt SSL.',
  },

  // Stage 14: Monitoring, CI/CD & Infrastructure as Code
  'fs-c-monit': {
    keyParts: [{ label: 'Process Monitoring', detail: 'Watch PID/HTTP health, auto-restart crashed processes, alert on high CPU/RAM/disk, prevent flapping loops.' }],
    cheatSheet: ['Pair process auto-restart with root-cause crash logs so issues don’t hide silently'],
    codeLabel: 'Monit HTTP Check Snippet',
    codeSnippet: `check host api with address 127.0.0.1
  if failed port 3000 protocol http request "/healthz" then restart`,
    dryRunSteps: ['Automatically restarts wedged app workers even if PID still appears alive.'],
    edgeCases: ['Restart loop draining CPU when DB credentials are invalid — cap retries and alert!'],
    interviewPoints: ['Difference between liveness check (is process up?) and readiness check (can it serve DB traffic?).'],
    miniProjectIdea: 'Add `/healthz` + `/readyz` and auto-restart + disk threshold alert on a VM.',
  },
  'fs-cp-monitoring': {
    keyParts: [{ label: 'Checkpoint Goal', detail: 'Verify alerts fire on simulated crash/high disk and recover automatically with clean logs.' }],
    cheatSheet: ['An untested alert is broken — trigger one deliberate test outage to verify!'],
    codeLabel: 'Drill Check',
    codeSnippet: `# kill -9 <pid> -> confirm auto-restart <30s -> confirm alert received`,
    dryRunSteps: ['Proves recovery works before real users hit an outage.'],
    edgeCases: ['Alert notifications routed to an unmonitored email folder.'],
    interviewPoints: ['How do you design actionable alerts with minimal noise?'],
    miniProjectIdea: 'Set up uptime checks, error alerting, and disk/RAM notifications for your deployed app.',
  },
  'fs-c-github-actions': {
    keyParts: [{ label: 'Workflow Mechanics', detail: 'Triggers (push/PR/tag/schedule), jobs & runners, caching (`cache: bun/npm`), matrix builds, GitHub Secrets, least-privilege `permissions:`.' }],
    cheatSheet: ['Always pin third-party Actions or use trusted official actions + minimal `permissions: contents: read`'],
    codeLabel: 'Frozen Lockfile CI Job',
    codeSnippet: `- uses: oven-sh/setup-bun@v2
- run: bun install --frozen-lockfile
- run: bun run build`,
    dryRunSteps: ['Reproducible fast installs guaranteeing CI matches local lockfile exactly.'],
    edgeCases: ['Printing `${{ secrets.* }}` inside shell debug logs (masked usually, still dangerous).'],
    interviewPoints: ['How do you speed up a slow GitHub Actions CI pipeline? Caching, parallelism, path filters.'],
    miniProjectIdea: 'Create separate PR-check and tag-release workflows with cached dependencies.',
  },
  'fs-cp-cicd': {
    keyParts: [{ label: 'Checkpoint Goal', detail: 'Push commit -> green CI checks -> automated deploy -> live health verification with zero manual SSH.' }],
    cheatSheet: ['Always keep a 1-click rollback path to the previous known-good tag/artifact'],
    codeLabel: 'Deploy Verification',
    codeSnippet: `curl -fsS https://yourapp.example/healthz || exit 1`,
    dryRunSteps: ['Fails pipeline immediately if new release fails startup health check.'],
    edgeCases: ['Race condition when two rapid pushes deploy simultaneously (add `concurrency:` group!).'],
    interviewPoints: ['Why is a `concurrency` group important on deployment workflows?'],
    miniProjectIdea: 'Ship automated CI + CD with concurrency locking and post-deploy smoke test.',
  },
  'fs-c-ansible': {
    keyParts: [{ label: 'Config Management', detail: 'Agentless SSH automation using inventories, idempotent YAML playbooks, roles, handlers (restart only on change), Vault secrets.' }],
    cheatSheet: ['Run `--check --diff` dry-run mode before applying playbooks to production!'],
    codeLabel: 'Idempotent Service Task',
    codeSnippet: `- name: Ensure nginx is running
  ansible.builtin.service:
    name: nginx
    state: started
    enabled: true`,
    dryRunSteps: ['Re-running playbook reports `changed=0` when host already matches desired state.'],
    edgeCases: ['Using raw `shell:` commands breaks idempotency — prefer native Ansible modules!'],
    interviewPoints: ['Compare Ansible (config management) vs Terraform (infrastructure provisioning).'],
    miniProjectIdea: 'Automate Nginx + firewall + Node runtime setup on a fresh VM using one Ansible playbook.',
  },
  'fs-cp-automation': {
    keyParts: [{ label: 'Checkpoint Goal', detail: 'Provision and configure a fresh server repeatably in one command with zero manual click-ops.' }],
    cheatSheet: ['Test idempotency by running your playbook twice — second run should show 0 changes!'],
    codeLabel: 'Idempotency Verification',
    codeSnippet: `ansible-playbook site.yml --check --diff`,
    dryRunSteps: ['Catches unintended overwrites or restarts before touching live servers.'],
    edgeCases: ['Hardcoding SSH passwords or IPs directly inside committed playbooks.'],
    interviewPoints: ['Why is idempotency the most important property of infrastructure automation?'],
    miniProjectIdea: 'Rebuild a disposable staging VM cleanly from scratch using Ansible.',
  },
  'fs-c-terraform': {
    keyParts: [
      { label: 'IaC Fundamentals', detail: 'Declarative HCL resources, providers, variables/outputs, remote state (S3 + locking!), plan -> review -> apply lifecycle, modules.' },
    ],
    cheatSheet: ['NEVER commit `terraform.tfstate` or `.tfvars` with secrets to Git!'],
    codeLabel: 'Safe Terraform Workflow',
    codeSnippet: `terraform init && terraform validate
terraform plan -out=tfplan
terraform apply tfplan`,
    dryRunSteps: ['Inspecting exact diff in `plan` catches accidental database deletion/replacement BEFORE apply!'],
    edgeCases: ['Manual console edits cause state drift — detect regularly via `terraform plan`.'],
    interviewPoints: ['Why is remote state locking required when multiple engineers run Terraform?'],
    miniProjectIdea: 'Define a VPC + S3 bucket + Security Group using reusable Terraform modules.',
  },
  'fs-cp-infrastructure': {
    keyParts: [{ label: 'Checkpoint Goal', detail: 'Recreate and destroy a complete clean cloud environment purely via Terraform + Ansible + CI/CD.' }],
    cheatSheet: ['Protect stateful prod DBs with `prevent_destroy = true` lifecycle rule!'],
    codeLabel: 'Safety Lifecycle Guard',
    codeSnippet: `lifecycle { prevent_destroy = true }`,
    dryRunSteps: ['Blocks accidental `terraform destroy` or forced replacement from wiping production data.'],
    edgeCases: ['Leaving orphaned cloud resources after destroying dev stacks (check AWS Cost Explorer!).'],
    interviewPoints: ['Walk through your full IaC -> Config -> CI/CD -> Monitoring lifecycle from zero to production.'],
    miniProjectIdea: 'Maintain a documented disposable dev environment template you can spin up/down in minutes.',
  },
};
