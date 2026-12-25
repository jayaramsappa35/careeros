import type { LmsTrack } from '../../types/lms.ts';

export const TRACK_MERN_FULLSTACK: LmsTrack = {
  slug: 'mern-fullstack',
  title: 'Full-Stack Development and MERN',
  shortTitle: 'MERN / FS',
  description:
    'Modern React + TypeScript frontends, Node.js/Express REST APIs, MongoDB & PostgreSQL data modeling, security, testing, system architecture, and cloud deployment.',
  levelLabel: 'Frontend to Distributed Full-Stack',
  sortOrder: 2,
  stages: [
    {
      slug: 'mern-stage-1-frontend',
      stageNumber: 1,
      levelLabel: 'Frontend',
      title: 'Modern Frontend, TypeScript & React',
      summary: 'Master accessible semantic HTML, responsive CSS, strict TypeScript, React state/effects, and streaming UI resilience.',
      modules: [
        {
          slug: 'mern-mod-react',
          code: 'FS-1.1',
          title: 'React 19, TypeScript & State Architecture',
          summary: 'Component design, hooks discipline, data fetching, cancellation, and error boundaries.',
          topics: [
            {
              slug: 'mern-top-react-ts',
              trackSlug: 'mern-fullstack',
              stageSlug: 'mern-stage-1-frontend',
              moduleSlug: 'mern-mod-react',
              code: 'FS-1.1.1',
              title: 'React Hooks, TypeScript Contracts & Accessible UI',
              description: 'Build fast, type-safe React applications with predictable state, keyboard accessibility, and clean server-state caching.',
              difficulty: 'Foundation',
              objectives: [
                'Model discriminated unions for loading/error/success UI states.',
                'Prevent stale closures and memory leaks in useEffect using AbortController.',
                'Design responsive, accessible components using semantic elements and ARIA.',
              ],
              prerequisites: [],
              subtopics: [
                { slug: 'mern-sub-ts-unions', code: '1.1.1a', title: 'Discriminated Unions & Generics', description: 'Eliminate impossible UI states at compile time.', estimatedMinutes: 40 },
                { slug: 'mern-sub-abort', code: '1.1.1b', title: 'Effects Cleanup & AbortController', description: 'Cancel race-condition fetches cleanly.', estimatedMinutes: 35 },
              ],
              lessons: [
                { slug: 'mern-les-r-1', code: 'L1', title: 'Derived State vs Redundant Effects', summary: 'Compute values during render instead of syncing duplicate state.', estimatedMinutes: 30 },
                { slug: 'mern-les-r-2', code: 'L2', title: 'Streaming Fetch & Optimistic Mutations', summary: 'Handle token streams, retries, and offline drafts gracefully.', estimatedMinutes: 35 },
              ],
              conceptExplanation:
                'Great React apps keep minimal canonical state and derive everything else cleanly during render. Pair async fetches with AbortController so fast navigation never overwrites newer data with a slow response. Use discriminated unions (`{ status: "idle" } | { status: "loading" } | { status: "error"; error: string } | { status: "ready"; data: T }`) so the TypeScript compiler forces every edge case to be rendered.',
              syntaxExamples: [
                {
                  label: 'Safe Fetch Effect with AbortController',
                  language: 'tsx',
                  code: `useEffect(() => {
  const ctrl = new AbortController();
  fetch('/api/v1/items', { signal: ctrl.signal })
    .then((r) => r.json())
    .then(setItems)
    .catch((err) => {
      if (err.name !== 'AbortError') setError(err.message);
    });
  return () => ctrl.abort();
}, []);`,
                },
              ],
              practiceExercises: [
                { key: 'mern-ex-search-ui', title: 'Debounced Search + Abort UI', prompt: 'Build a reusable searchable list with 250ms debounce, abort cleanup, and keyboard navigation.', difficulty: 'Easy', estimatedMinutes: 50, deliverable: 'Component repo + demo' },
              ],
              codingAssignments: [
                { key: 'mern-asg-form', title: 'Type-Safe Multi-Step Form', prompt: 'Build a validated multi-step React form with error focus management and draft persistence.', language: 'tsx', expectedOutcome: 'Working form + unit tests' },
              ],
              questions: [
                {
                  id: 'mern-q-r-1',
                  prompt: 'Which Web API cancels an outdated fetch request inside a React useEffect cleanup?',
                  options: ['clearTimeout', 'AbortController', 'window.stop', 'localStorage.removeItem'],
                  correctIndex: 1,
                  explanation: 'Passing controller.signal lets React abort in-flight requests on unmount or dependency change.',
                },
              ],
              assessmentType: 'concept_quiz',
              miniProject: {
                title: 'Accessible Task Workspace Frontend',
                description: 'Build a responsive keyboard-friendly dashboard with optimistic updates and offline empty states.',
                deliverables: ['GitHub repo', 'Deployed URL'],
                estimatedMinutes: 180,
              },
              completionCriteria: ['Complete both lessons', 'Submit debounced search component'],
              masteryCriteria: ['Score >= 70% on quiz', 'Attach deployed demo or repo'],
              resources: [
                { title: 'React Official Docs', url: 'https://react.dev/learn', kind: 'Docs' },
                { title: 'TypeScript Handbook', url: 'https://www.typescriptlang.org/docs/handbook/intro.html', kind: 'Docs' },
              ],
              commonMistakes: ['Putting non-stable objects in useEffect dependency arrays', 'Using array index as key on reorderable lists'],
              revisionQuestions: ['When does React re-render a child component?', 'Why prefer uncontrolled refs or derived values over syncing state in effects?'],
              estimatedMinutes: 165,
            },
          ],
        },
      ],
    },
    {
      slug: 'mern-stage-2-backend-db',
      stageNumber: 2,
      levelLabel: 'Backend & Data',
      title: 'Node.js, Express APIs, MongoDB & PostgreSQL',
      summary: 'Design validated REST APIs, normalized SQL and document schemas, transactions, and pagination.',
      modules: [
        {
          slug: 'mern-mod-api-db',
          code: 'FS-2.1',
          title: 'REST Architecture & Hybrid Persistence',
          summary: 'Express middleware pipelines, MongoDB aggregation pipelines, and PostgreSQL indexing.',
          topics: [
            {
              slug: 'mern-top-node-express',
              trackSlug: 'mern-fullstack',
              stageSlug: 'mern-stage-2-backend-db',
              moduleSlug: 'mern-mod-api-db',
              code: 'FS-2.1.1',
              title: 'Express REST APIs, Validation & Error Handling',
              description: 'Ship consistent REST resources with Zod boundary validation, structured errors, rate limiting, and cursor pagination.',
              difficulty: 'Intermediate',
              objectives: [
                'Design resource-oriented endpoints with idempotent PATCH/PUT semantics.',
                'Validate every request body, query, and param with Zod before touching DB.',
                'Centralize error handling without leaking stack traces in production.',
              ],
              prerequisites: ['mern-top-react-ts'],
              subtopics: [
                { slug: 'mern-sub-zod', code: '2.1.1a', title: 'Boundary Validation & Typed Errors', description: 'Reject malformed payloads early.', estimatedMinutes: 35 },
                { slug: 'mern-sub-cursor', code: '2.1.1b', title: 'Cursor vs Offset Pagination', description: 'Avoid slow deep OFFSET scans.', estimatedMinutes: 35 },
              ],
              lessons: [
                { slug: 'mern-les-ex-1', code: 'L1', title: 'Middleware Ordering & Async Error Safety', summary: 'Catch rejected promises cleanly in Express routes.', estimatedMinutes: 30 },
                { slug: 'mern-les-ex-2', code: 'L2', title: 'MongoDB Aggregation vs PostgreSQL Joins', summary: 'Choose document embedding vs relational normalization intentionally.', estimatedMinutes: 40 },
              ],
              conceptExplanation:
                'Every backend route is a trust boundary. Parse inputs with Zod, attach userId strictly from verified auth middleware (never from req.body), and use parameterized queries / ORM bindings exclusively. For large feeds, prefer keyset/cursor pagination (`WHERE created_at < $cursor LIMIT 25`) over `OFFSET 50000`. Use MongoDB when nested aggregates evolve rapidly; use PostgreSQL when strict ACID joins and constraints matter.',
              syntaxExamples: [
                {
                  label: 'Scoped Express Route with Zod',
                  language: 'ts',
                  code: `app.post('/api/v1/tasks', requireAuth, async (req: AuthReq, res) => {
  const parsed = taskSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const row = await db.insert(tasks).values({ ...parsed.data, userId: req.dbUserId! }).returning();
  return res.status(201).json({ item: row[0] });
});`,
                },
              ],
              practiceExercises: [
                { key: 'mern-ex-crud', title: 'CRUD API + Integration Tests', prompt: 'Implement authenticated CRUD endpoints with Zod validation and Supertest specs.', difficulty: 'Medium', estimatedMinutes: 75, deliverable: 'API repo + test output' },
              ],
              codingAssignments: [
                { key: 'mern-asg-agg', title: 'MongoDB Analytics Pipeline', prompt: 'Write an aggregation grouping monthly spend by category with compound index.', language: 'ts', expectedOutcome: 'Query + explain output' },
              ],
              questions: [
                {
                  id: 'mern-q-ex-1',
                  prompt: 'Where should userId be sourced when scoping a database query in a protected API route?',
                  options: ['req.body.userId', 'req.query.userId', 'Verified auth token / session populated by server middleware', 'A browser cookie without verification'],
                  correctIndex: 2,
                  explanation: 'Trusting client-supplied userId enables IDOR attacks where callers impersonate other users.',
                },
              ],
              assessmentType: 'practical_assignment',
              miniProject: {
                title: 'Production Multi-Tenant REST API',
                description: 'Build an Express + TypeScript backend with auth middleware, rate limiting, and cursor pagination.',
                deliverables: ['GitHub repo', 'API docs / OpenAPI spec'],
                estimatedMinutes: 200,
              },
              completionCriteria: ['Complete both lessons', 'Pass Supertest CRUD suite'],
              masteryCriteria: ['Score >= 70% on assessment', 'Attach repo + test evidence'],
              resources: [
                { title: 'Express Security Best Practices', url: 'https://expressjs.com/en/advanced/best-practice-security.html', kind: 'Docs' },
                { title: 'MongoDB Aggregation Manual', url: 'https://www.mongodb.com/docs/manual/aggregation/', kind: 'Docs' },
              ],
              commonMistakes: ['Forgetting compound indexes for sort+filter queries', 'Accepting raw req.body directly into ORM updates (mass assignment)'],
              revisionQuestions: ['When does MongoDB embedding break down?', 'Why is keyset pagination O(log n) while OFFSET degrades linearly?'],
              estimatedMinutes: 190,
            },
          ],
        },
      ],
    },
    {
      slug: 'mern-stage-3-sec-deploy',
      stageNumber: 3,
      levelLabel: 'Security & Production',
      title: 'Security, Testing, Architecture & Cloud Deployment',
      summary: 'Harden auth/CORS/CSRF, automate CI testing, design caching & queues, and deploy resilient full-stack apps.',
      modules: [
        {
          slug: 'mern-mod-sec-arch',
          code: 'FS-3.1',
          title: 'Security, Testing & Deployment Architecture',
          summary: 'OWASP defenses, Vitest/Playwright testing, Redis caching, CI/CD, and reverse-proxy deployments.',
          topics: [
            {
              slug: 'mern-top-security-deploy',
              trackSlug: 'mern-fullstack',
              stageSlug: 'mern-stage-3-sec-deploy',
              moduleSlug: 'mern-mod-sec-arch',
              code: 'FS-3.1.1',
              title: 'Auth Security, Testing Pyramid & Cloud Deployment',
              description: 'Protect sessions/APIs against XSS, CSRF, SSRF, and IDOR while shipping repeatable CI-verified production builds.',
              difficulty: 'Production',
              objectives: [
                'Implement secure cookie/token handling, CORS allowlists, and Helmet headers.',
                'Balance unit, integration, and end-to-end tests cleanly in CI.',
                'Configure health checks, graceful shutdowns, and zero-downtime migrations.',
              ],
              prerequisites: ['mern-top-node-express'],
              subtopics: [
                { slug: 'mern-sub-owasp', code: '3.1.1a', title: 'XSS, CSRF, IDOR & Rate Limiting', description: 'Close common web attack vectors.', estimatedMinutes: 40 },
                { slug: 'mern-sub-cicd', code: '3.1.1b', title: 'Docker, Reverse Proxy & Graceful Shutdown', description: 'Ship zero-surprise deployments.', estimatedMinutes: 45 },
              ],
              lessons: [
                { slug: 'mern-les-sd-1', code: 'L1', title: 'Authentication vs Authorization & Secrets', summary: 'Keep secrets server-side and verify ownership on every record.', estimatedMinutes: 35 },
                { slug: 'mern-les-sd-2', code: 'L2', title: 'Caching Strategies, Queues & Observability', summary: 'Use Redis/CDN caching and background workers cleanly.', estimatedMinutes: 35 },
              ],
              conceptExplanation:
                'Production full-stack resilience rests on three pillars: defense-in-depth security (least privilege, parameterized SQL, escaped HTML, server-side env secrets), automated CI gates (typecheck + lint + integration tests before deploy), and operational readiness (SIGTERM drain, `/api/health`, structured logs, rollback plan).',
              syntaxExamples: [
                {
                  label: 'Graceful Express SIGTERM Drain',
                  language: 'ts',
                  code: `process.on('SIGTERM', () => {
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
});`,
                },
              ],
              practiceExercises: [
                { key: 'mern-ex-audit', title: 'Full-Stack Security Audit', prompt: 'Audit a MERN repository for OWASP Top 10 gaps and fix the top 3 issues.', difficulty: 'Medium', estimatedMinutes: 60, deliverable: 'Audit PR + checklist' },
              ],
              codingAssignments: [
                { key: 'mern-asg-ci', title: 'GitHub Actions CI Pipeline', prompt: 'Add typecheck, lint, test, and build workflow blocking broken merges.', language: 'yaml', expectedOutcome: 'Green CI workflow log' },
              ],
              questions: [
                {
                  id: 'mern-q-sd-1',
                  prompt: 'Which HTTP cookie flags protect session cookies against XSS reading and cross-site forgery?',
                  options: ['Max-Age only', 'HttpOnly, Secure, and SameSite', 'Domain=* only', 'None'],
                  correctIndex: 1,
                  explanation: 'HttpOnly hides cookies from JS, Secure restricts to HTTPS, and SameSite constrains cross-site transmission.',
                },
              ],
              assessmentType: 'stage_assessment',
              miniProject: {
                title: 'End-to-End Deployed Full-Stack Platform',
                description: 'Ship a full MERN/TypeScript app with auth, automated tests, health monitoring, and custom domain HTTPS.',
                deliverables: ['Live URL', 'GitHub repo', 'Security checklist'],
                estimatedMinutes: 240,
              },
              completionCriteria: ['Complete lessons', 'Run OWASP audit checklist'],
              masteryCriteria: ['Score >= 70% on stage assessment', 'Attach live URL or CI log'],
              resources: [{ title: 'OWASP Cheat Sheet Series', url: 'https://cheatsheetseries.owasp.org/', kind: 'Docs' }],
              commonMistakes: ['Committing .env files or hardcoding JWT secrets', 'Using dangerouslySetInnerHTML on untrusted user strings'],
              revisionQuestions: ['What is the difference between cache-aside and write-through?', 'Why validate redirects against an allowlist?'],
              estimatedMinutes: 200,
            },
          ],
        },
      ],
    },
  ],
};
