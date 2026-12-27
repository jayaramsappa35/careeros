import type { ConceptTemplate, StageTemplate } from '../../types/personalGoals.ts';
import { aiConcept } from './aiRoadmapHelper.ts';

/**
 * Additional topics and hands-on checkpoints sourced from the roadmap.sh
 * Full Stack diagram (full-stack.pdf). Existing stages 1–12 keep their numbers
 * and concept keys intact; two DevOps stages (13 & 14) are cleanly appended.
 */
export const FS_PDF_CONCEPT_ADDITIONS: Record<string, ConceptTemplate[]> = {
  'fs-s03-css': [
    aiConcept({
      key: 'fs-cp-static-webpages',
      title: 'Checkpoint — Static Webpages',
      explain:
        'A hands-on HTML & CSS milestone where you build responsive, accessible static webpages from scratch—applying semantic markup, Flexbox/Grid layouts, fluid typography, and mobile breakpoints before touching JavaScript.',
      why: 'Solid static layout skills make every future React or Tailwind screen drastically faster and cleaner to build.',
      prereqs: ['Semantic Elements, Forms & Accessibility', 'Box Model, Flexbox, Grid & Responsive Design'],
      learn: [
        'Structuring semantic headers, nav, main, sections, articles & footers',
        'Mobile-first CSS layouts with Flexbox & CSS Grid',
        'Responsive images, fluid spacing & accessible color contrast',
        'Publishing a static site preview and checking mobile/desktop viewports',
      ],
      examples: [
        'Build a personal portfolio landing page or a clean 2-column changelog/docs page that adapts from 360px phone to 1440px desktop.',
      ],
      task: [
        'Milestone 1: Build semantic HTML skeleton with landmarks, alt text, and accessible form labels.',
        'Milestone 2: Style responsive mobile-first layout using CSS custom properties, Flexbox, and Grid.',
        'Milestone 3: Verify keyboard tab order, contrast ratios, and zero horizontal overflow on 375px width.',
        'Milestone 4: Push clean repository to GitHub and attach the live link or repo URL.',
      ],
      mistakes: [
        'Using fixed pixel widths that cause horizontal scrolling on phones',
        'Wrapping clickable actions in divs instead of semantic buttons/anchors',
      ],
      outcome:
        'Ship a polished, accessible, responsive static webpage using pure HTML and CSS.',
      checklist: [
        'Semantic HTML structure passes keyboard navigation cleanly',
        'Responsive layout works cleanly on mobile (375px) and desktop',
        'Code and preview pushed to GitHub',
      ],
      quiz: [
        'What is the biggest benefit of a mobile-first CSS approach?',
        [
          'It removes the need for HTML tags',
          'Base styles handle constrained narrow screens cleanly, and larger viewports progressively add columns/spacing',
          'It prevents images from loading on desktop',
          'It replaces Flexbox and Grid',
        ],
        1,
        'Starting from simple stacked single-column rules avoids brittle overrides and keeps mobile performance fast.',
      ],
      mins: 90,
    }),
  ],

  'fs-s04-js': [
    aiConcept({
      key: 'fs-cp-interactivity',
      title: 'Checkpoint — Interactivity',
      explain:
        'A hands-on JavaScript milestone adding real DOM interactivity—event delegation, client-side state updates, form validation, filters/search, and localStorage persistence—without any framework.',
      why: 'Building interactive DOM state directly clarifies exactly what React automates under the hood.',
      prereqs: ['Closures, Promises, Async/Await & Event Loop', 'Events, Delegation, Debounce & AbortController'],
      learn: [
        'Selecting & updating DOM safely with textContent / template helpers',
        'Handling clicks, input, submit & Escape keyboard events via delegation',
        'Persisting UI state cleanly in localStorage with JSON try/catch',
        'Live filtering, sorting & accessible empty/error states',
      ],
      examples: [
        'Build an interactive expense tracker, quiz app, or filterable task board using vanilla JS + localStorage.',
      ],
      task: [
        'Milestone 1: Implement create/edit/delete state updates in plain JS modules.',
        'Milestone 2: Wire event delegation, live search/filter, and inline form validation.',
        'Milestone 3: Persist and reload state from localStorage safely on page refresh.',
        'Milestone 4: Commit clean code to GitHub with screenshots or live demo link.',
      ],
      mistakes: [
        'Injecting unsanitized user strings into innerHTML (XSS risk)',
        'Attaching duplicate event listeners inside re-render loops',
      ],
      outcome:
        'Build a stateful, interactive vanilla JavaScript web app with safe DOM rendering and localStorage persistence.',
      checklist: [
        'Zero innerHTML injection from untrusted inputs',
        'Clean state re-rendering and keyboard-accessible controls',
        'State survives browser reload via localStorage',
      ],
      quiz: [
        'Which DOM property safely inserts plain user text without executing embedded HTML or scripts?',
        ['innerHTML', 'outerHTML', 'textContent', 'document.write'],
        2,
        'textContent escapes characters automatically so user input is rendered strictly as text, preventing XSS.',
      ],
      mins: 90,
    }),
    aiConcept({
      key: 'fs-c-npm',
      title: 'npm (Package Management, Scripts & Lockfiles)',
      explain:
        'npm installs and manages JavaScript libraries, runs build/lint/test scripts, tracks semantic versions in package.json, and guarantees reproducible installs across machines using package-lock.json.',
      why: 'Every modern frontend and Node.js project depends on npm workflows, lockfiles, and safe dependency hygiene.',
      prereqs: ['JavaScript Modules & Node.js basics'],
      learn: [
        'dependencies vs devDependencies & npx one-off commands',
        'Semantic versioning (^, ~, exact pins) & package-lock.json + npm ci',
        'Custom npm scripts (dev, build, lint, test)',
        'Dependency audits (npm audit) & removing unused bloat',
      ],
      examples: [
        'Use `npm ci` in CI pipelines so installs match the committed package-lock.json identically every run.',
      ],
      task: [
        'Initialize a fresh npm project, install 1 runtime dependency and 1 devDependency, add build/lint scripts, and inspect the dependency tree.',
      ],
      mistakes: [
        'Deleting or gitignoring package-lock.json in application repositories',
        'Installing unmaintained or mistyped packages blindly',
      ],
      outcome:
        'Manage JS dependencies, npm scripts, semantic versioning, and reproducible lockfile installs confidently.',
      checklist: [
        'Separate dependencies and devDependencies accurately',
        'Commit package-lock.json and use npm ci in CI',
        'Read semantic version ranges (^ vs ~) accurately',
      ],
      quiz: [
        'Why should CI build pipelines prefer `npm ci` over `npm install`?',
        [
          'npm ci installs packages without internet access',
          'npm ci performs a clean, deterministic install strictly honoring package-lock.json',
          'npm ci ignores devDependencies automatically',
          'npm ci skips syntax errors',
        ],
        1,
        'npm ci guarantees identical dependency versions across developer machines, CI, and production builds.',
      ],
      mins: 35,
    }),
    aiConcept({
      key: 'fs-cp-external-packages',
      title: 'Checkpoint — External Packages',
      explain:
        'A hands-on milestone where you initialize a project with npm, integrate well-maintained external packages (e.g., date formatting, icons, validation, or a charting lib), bundle cleanly, and verify package scripts.',
      why: 'Real apps combine your own domain code with carefully chosen libraries instead of reinventing date math or validation.',
      prereqs: ['npm (Package Management, Scripts & Lockfiles)'],
      learn: [
        'Evaluating package health: downloads, types, maintenance & bundle size',
        'Using Zod/dayjs/lucide-style packages cleanly via ES imports',
        'Configuring package.json scripts & verifying clean npm ci build',
      ],
      examples: [
        'Build a CLI or mini web app that parses CSV/JSON, formats dates with dayjs/date-fns, and validates records with Zod.',
      ],
      task: [
        'Milestone 1: Evaluate and install 2–3 small typed external packages with clear justification.',
        'Milestone 2: Integrate them into a working mini-app with proper error handling.',
        'Milestone 3: Run `npm audit` and verify clean install from scratch via `npm ci`.',
      ],
      mistakes: [
        'Installing a 200 KB library for a 3-line helper function',
        'Forgetting to check TypeScript type definitions before adopting a package',
      ],
      outcome:
        'Select, integrate, audit, and build projects using external npm packages cleanly and reproducibly.',
      checklist: [
        'Evaluate bundle size, maintenance, and types before installing',
        'Wire clean npm scripts and lockfile',
        'Audit dependencies and verify reproducible build',
      ],
      quiz: [
        'What should you check before adding a new npm package to production?',
        [
          'Only whether it has a catchy logo',
          'Maintenance activity, license, security/audit status, TypeScript support, and bundle size',
          'Whether it installs more than 500 sub-dependencies',
          'Whether it disables strict mode',
        ],
        1,
        'Small, actively maintained, well-typed packages minimize security risk and keep builds fast.',
      ],
      mins: 60,
    }),
    aiConcept({
      key: 'fs-c-git',
      title: 'Git (Version Control, Branching & Rebasing)',
      explain:
        'Git tracks every change in your codebase as commits across isolated branches—letting you experiment safely, inspect history, revert mistakes cleanly, and collaborate without overwriting teammates’ work.',
      why: 'Git is non-negotiable infrastructure for every software engineer, portfolio project, and CI/CD pipeline.',
      prereqs: ['Basic terminal navigation'],
      learn: [
        'Working tree, staging area, commit graph & .gitignore hygiene',
        'Branches, fast-forward/merge commits & resolving merge conflicts',
        'Stashing, interactive rebase (squashing/cleaning) & safe revert vs reset',
        'Writing clear, scoped commit messages',
      ],
      examples: [
        'git checkout -b feat/auth -> focused commits -> git status/diff -> resolve conflicts -> merge via PR.',
      ],
      task: [
        'Create a practice repo, make commits on two branches touching the same line, resolve the merge conflict cleanly, and revert one commit safely.',
      ],
      mistakes: [
        'Committing .env secrets, node_modules, or build artifacts',
        'Force-pushing over shared main branches and erasing teammate history',
      ],
      outcome:
        'Use Git daily for branching, diffing, conflict resolution, clean commits, and safe rollbacks.',
      checklist: [
        'Configure .gitignore so secrets and node_modules are never tracked',
        'Resolve merge conflicts confidently without losing code',
        'Use revert safely on shared branches',
      ],
      quiz: [
        'Which command safely undoes a commit that has already been pushed to a shared main branch?',
        ['git reset --hard HEAD~1 && git push -f', 'git revert <commit-hash>', 'rm -rf .git', 'git clean -fd'],
        1,
        'git revert creates a new inverse commit that preserves shared history instead of rewriting it.',
      ],
      mins: 45,
    }),
    aiConcept({
      key: 'fs-c-github',
      title: 'GitHub (Pull Requests, Code Reviews & Workflows)',
      explain:
        'GitHub hosts remote Git repositories with Pull Requests, code reviews, Issues, branch protection rules, status checks, and release management—turning local commits into team-ready engineering workflows.',
      why: 'Professional teams review, verify, and ship code through PRs, issues, and automated checks on GitHub.',
      prereqs: ['Git (Version Control, Branching & Rebasing)'],
      learn: [
        'Forks, remotes, SSH/token auth & pushing feature branches',
        'Opening concise PRs with context, screenshots & linked issues',
        'Reviewing diffs constructively & addressing review comments',
        'Branch protection, required checks, tags & GitHub Releases',
      ],
      examples: [
        'Enable branch protection on `main` requiring CI lint/build checks and 1 review before merging any PR.',
      ],
      task: [
        'Push a practice project to GitHub, open a Pull Request from a feature branch with a clear description, self-review the diff, and merge cleanly.',
      ],
      mistakes: [
        'Opening massive 2,000-line PRs mixing refactors with unrelated features',
        'Hardcoding API keys in public repo commits (even if deleted later, history exposes them)',
      ],
      outcome:
        'Collaborate cleanly on GitHub using feature-branch PRs, diff reviews, issues, and protected main branches.',
      checklist: [
        'Write concise PR descriptions explaining why and how tested',
        'Keep PRs small and single-purpose',
        'Protect main branch and rotate any accidentally leaked key immediately',
      ],
      quiz: [
        'If you accidentally commit an API key to a public GitHub repo and delete it in the next commit, what is still true?',
        [
          'The key is completely safe forever',
          'The key remains readable in Git commit history and must be revoked/rotated immediately',
          'GitHub automatically rotates the key for you',
          'Nobody can view past commits',
        ],
        1,
        'Deleting a secret in a newer commit does not erase it from Git history or automated scrapers—always revoke and rotate.',
      ],
      mins: 40,
    }),
    aiConcept({
      key: 'fs-cp-collaborative-work',
      title: 'Checkpoint — Collaborative Work',
      explain:
        'A hands-on Git & GitHub milestone practicing real team collaboration: creating issues, branching per task, opening Pull Requests, handling code review feedback, resolving a merge conflict, and tagging a release.',
      why: 'Simulating full PR collaboration makes contributing to real teams and open-source repositories natural.',
      prereqs: ['Git (Version Control, Branching & Rebasing)', 'GitHub (Pull Requests, Code Reviews & Workflows)'],
      learn: [
        'Issue -> branch -> PR -> review -> squash/merge workflow',
        'Clean README documentation with setup steps',
        'Tagging semantic releases (v1.0.0) & changelog notes',
      ],
      examples: [
        'Add 2 independent features via separate PRs, intentionally trigger and resolve a conflict on the second PR, then tag v1.0.0.',
      ],
      task: [
        'Milestone 1: Write a clean README with install/run instructions and create 2 GitHub Issues.',
        'Milestone 2: Ship each issue in its own feature branch and PR with clear descriptions.',
        'Milestone 3: Resolve at least one real merge conflict and tag release v1.0.0.',
      ],
      mistakes: [
        'Leaving broken README setup instructions after renaming scripts or env vars',
        'Skipping diff review on your own PR before requesting merge',
      ],
      outcome:
        'Demonstrate end-to-end collaborative Git & GitHub fluency with clean PR history, documentation, and conflict resolution.',
      checklist: [
        'Complete issue -> branch -> PR -> merge cycle cleanly',
        'Resolve merge conflict without losing changes',
        'Publish clear README + release tag',
      ],
      quiz: [
        'Why do teams keep PRs focused on a single issue or feature?',
        [
          'GitHub rejects PRs over 10 lines',
          'Small PRs are faster to review thoroughly, easier to test, and safer to revert if a bug appears',
          'It disables merge conflicts completely',
          'It removes the need for commit messages',
        ],
        1,
        'Scoped PRs speed up reviews and let teams roll back one change cleanly without breaking unrelated work.',
      ],
      mins: 60,
    }),
  ],

  'fs-s06-react': [
    aiConcept({
      key: 'fs-c-tailwind-css',
      title: 'Tailwind CSS (Utility-First Responsive Styling)',
      explain:
        'Tailwind CSS builds UI directly with composable utility classes (flex, grid, gap, text, responsive prefixes like sm:/md:/lg:, dark mode, and design tokens)—shipping tiny purged production CSS with zero naming sprawl.',
      why: 'Tailwind speeds up responsive UI iteration dramatically while enforcing consistent spacing, typography, and color scales.',
      prereqs: ['Box Model, Flexbox, Grid & Responsive Design', 'Custom Properties, Themes & Contrast'],
      learn: [
        'Utility classes for layout, spacing, typography, borders & states (hover/focus/disabled)',
        'Responsive mobile-first breakpoints (sm:, md:, lg:, xl:) & dark: mode',
        'Design tokens via @theme / CSS variables',
        'Extracting repeated JSX components instead of sprawling @apply rules',
      ],
      examples: [
        '<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">...</div>',
      ],
      task: [
        'Rebuild one responsive card grid + sticky mobile bottom nav using Tailwind utilities supporting both light and dark modes with crisp contrast.',
      ],
      mistakes: [
        'Building class names dynamically via string interpolation (`bg-${color}-500`) so Tailwind purges them',
        'Copy-pasting 40-class buttons everywhere instead of extracting one reusable component',
      ],
      outcome:
        'Build responsive, accessible, dark-mode-ready UIs rapidly with Tailwind CSS and clean component extraction.',
      checklist: [
        'Use mobile-first breakpoints consistently',
        'Avoid dynamic template class names that fail static scanning',
        'Reuse clean React components for repeated styled patterns',
      ],
      quiz: [
        'Why can `bg-${statusColor}-500` break in production Tailwind builds?',
        [
          'Tailwind forbids color utilities',
          'Static class scanning only emits complete literal class names found in source files',
          'Template literals disable CSS Grid',
          'It triggers a Node.js syntax error',
        ],
        1,
        'Map states to full literal strings (e.g., `{ ok: "bg-emerald-500", err: "bg-rose-500" }`) so Tailwind always includes them.',
      ],
      mins: 45,
    }),
    aiConcept({
      key: 'fs-cp-frontend-apps',
      title: 'Checkpoint — Frontend Apps',
      explain:
        'A hands-on React + Tailwind milestone where you build a multi-view client application with reusable components, form validation, async loading/error/empty states, responsive mobile layout, and clean state architecture.',
      why: 'Shipping a complete frontend project cements React hooks, routing, Tailwind styling, and resilient UX before tackling backend systems.',
      prereqs: ['Components, State, Effects & Lifting State', 'Tailwind CSS (Utility-First Responsive Styling)'],
      learn: [
        'Component composition, custom hooks & clean folder structure',
        'Handling loading, empty, error & retry states gracefully',
        'Responsive desktop + mobile UX with accessible keyboard focus',
        'Deploying live preview & tracking issues on GitHub',
      ],
      examples: [
        'Build a multi-view recipe explorer, issue board, or weather/transit dashboard consuming a public REST API.',
      ],
      task: [
        'Milestone 1: Build layout shell, routing/views, and responsive Tailwind design tokens.',
        'Milestone 2: Wire stateful CRUD or API fetch with loading, empty, and error states.',
        'Milestone 3: Polish mobile tap targets, dark mode contrast, and form validation.',
        'Milestone 4: Push to GitHub and deploy preview link.',
      ],
      mistakes: [
        'Rendering blank white screens when API requests fail or return empty arrays',
        'Putting all state, fetch logic, and JSX into one 900-line App.tsx file',
      ],
      outcome:
        'Build, style, verify, and deploy a polished responsive React + Tailwind frontend application.',
      checklist: [
        'Clean modular components and typed state/API models',
        'Loading, empty, and error states implemented on every view',
        'Live preview deployed and linked from GitHub README',
      ],
      quiz: [
        'Which 4 UI states should every async data view handle explicitly?',
        [
          'Only success',
          'Loading, success (populated), empty, and error (with recovery/retry)',
          'Debug, console, alert, and crash',
          'Hover, active, visited, and hidden',
        ],
        1,
        'Explicit loading, empty, and error states eliminate blank screens and make apps feel solid under real network conditions.',
      ],
      mins: 120,
    }),
  ],

  'fs-s08-node': [
    aiConcept({
      key: 'fs-cp-cli-apps',
      title: 'Checkpoint — CLI Apps',
      explain:
        'A hands-on Node.js milestone building a practical command-line tool that parses arguments, reads/writes JSON or CSV files, handles errors with proper exit codes, and formats readable terminal output.',
      why: 'CLI tools teach pure Node.js fundamentals (fs, path, process.argv, env vars, exit codes) without HTTP boilerplate.',
      prereqs: ['Node Event Loop, Modules & Env Config', 'Streams, Buffers, Files & Process Signals'],
      learn: [
        'Parsing CLI flags/subcommands cleanly (process.argv / commander)',
        'Safe async fs/promises I/O & path handling',
        'Exit codes (0 success, non-zero errors) & helpful --help output',
        'Packaging bin entry in package.json',
      ],
      examples: [
        'Build a task-tracker CLI (`tasks add/list/done`), GitHub activity fetcher, or JSON-to-CSV converter.',
      ],
      task: [
        'Milestone 1: Design subcommands, flags, and `--help` output.',
        'Milestone 2: Implement safe file persistence (`fs/promises`) and input validation.',
        'Milestone 3: Return clean error messages on stderr with non-zero exit codes.',
        'Milestone 4: Publish code on GitHub with usage examples in README.',
      ],
      mistakes: [
        'Hardcoding `/` path separators instead of `path.join()`',
        'Exitting with code 0 after catching a fatal error so scripts think it succeeded',
      ],
      outcome:
        'Build a clean, cross-platform Node.js CLI application with file I/O, flags, validation, and proper exit codes.',
      checklist: [
        'Subcommands, flags, and --help work cleanly',
        'Uses path.join and async fs/promises safely',
        'Writes errors to stderr and exits non-zero on failure',
      ],
      quiz: [
        'Which exit code signals to shells and CI pipelines that a Node.js CLI command succeeded?',
        ['1', '-1', '0', '200'],
        2,
        'POSIX shells interpret exit code 0 as success and any non-zero code (1, 2, etc.) as failure.',
      ],
      mins: 90,
    }),
  ],

  'fs-s09-express': [
    aiConcept({
      key: 'fs-c-jwt-auth',
      title: 'JWT Auth (Tokens, Refresh Rotation & Expiry)',
      explain:
        'JSON Web Tokens (JWTs) carry signed, verifiable identity claims (sub, exp, role) across stateless API requests. Safe setups use short-lived access tokens, HttpOnly Secure refresh cookies with rotation, and strict server-side signature/expiry verification.',
      why: 'Almost every modern REST API uses JWTs or session cookies—getting expiry, storage, and revocation right prevents critical auth vulnerabilities.',
      prereqs: ['Authentication Middleware & Role/Owner Checks', 'Password Hashing, Sessions, CSRF & Rate Limiting'],
      learn: [
        'JWT structure: Base64URL Header.Payload.Signature (signed, NOT encrypted)',
        'Short-lived access token + rotating refresh token flow',
        'Storage tradeoffs: HttpOnly Secure SameSite cookies vs localStorage (XSS)',
        'Server checks: verify algorithm, issuer, audience & expiry; enforce owner/role checks',
      ],
      examples: [
        'Access token TTL: 15m; Refresh token TTL: 7d stored hashed in DB and rotated on every `/auth/refresh` call.',
      ],
      task: [
        'Implement login -> issue short-lived JWT -> protect route with verify middleware -> reject expired/tampered tokens -> rotate refresh token on logout/refresh.',
      ],
      mistakes: [
        'Putting passwords or secrets inside the JWT payload (anyone can Base64-decode it)',
        'Accepting unsigned or `alg: "none"` tokens or never expiring long-lived tokens',
      ],
      outcome:
        'Design and implement secure JWT authentication with short expiry, refresh rotation, and strict server-side verification.',
      checklist: [
        'Never store secrets or passwords inside JWT payloads',
        'Verify signature, algorithm allowlist, and expiry on every protected route',
        'Prefer HttpOnly Secure cookies and refresh rotation over permanent tokens',
      ],
      quiz: [
        'Why should you never store sensitive secrets like a user’s password hash inside a JWT payload?',
        [
          'JWT payloads are only Base64URL-encoded, so anyone possessing the token can decode and read them',
          'JWTs only accept numbers',
          'Base64 automatically deletes strings',
          'Passwords cannot be signed',
        ],
        0,
        'Standard JWS JWTs are signed for integrity, not encrypted for secrecy—keep sensitive fields out of the payload.',
      ],
      mins: 45,
    }),
    aiConcept({
      key: 'fs-c-redis',
      title: 'Redis (In-Memory Caching, Sessions & Rate Limiting)',
      explain:
        'Redis is an ultra-fast in-memory key-value and data-structure store used for caching hot DB queries, shared rate limiting across server instances, sessions, distributed locks, and lightweight queues/pub-sub.',
      why: 'Adding targeted Redis caching and rate limiting slashes API latency and protects databases from traffic spikes.',
      prereqs: ['REST Routes, Middleware & Input Validation'],
      learn: [
        'Core data types: Strings, Hashes, Sets, Sorted Sets & TTL expiration',
        'Cache-aside pattern (read Redis -> miss -> query DB -> set with TTL)',
        'Cache invalidation strategies & preventing stale data bugs',
        'Sliding-window rate limiting & session revocation lists',
      ],
      examples: [
        'const cached = await redis.get(key); if (cached) return JSON.parse(cached); const data = await dbQuery(); await redis.set(key, JSON.stringify(data), { EX: 60 });',
      ],
      task: [
        'Outline a cache-aside Redis layer + per-IP/user rate limiter for a read-heavy API endpoint, including explicit TTL and invalidation on writes.',
      ],
      mistakes: [
        'Caching keys without a TTL and silently exhausting Redis RAM',
        'Caching user-private responses under a shared global key (data leak)',
      ],
      outcome:
        'Apply Redis safely for cache-aside query acceleration, shared rate limiting, and short-lived session state.',
      checklist: [
        'Set explicit TTL on every cache key',
        'Include tenant/user scope in private cache keys',
        'Invalidate or version keys cleanly on mutations',
      ],
      quiz: [
        'What is the biggest security bug when caching authenticated API responses in Redis?',
        [
          'Using JSON strings',
          'Omitting the user/tenant ID from the cache key, serving one user’s private data to another',
          'Setting a 60-second TTL',
          'Using GET instead of SET',
        ],
        1,
        'Always namespace private cached entries by user/tenant ID so cache hits never leak data across accounts.',
      ],
      mins: 45,
    }),
  ],

  'fs-s10-mongodb': [
    aiConcept({
      key: 'fs-c-postgresql',
      title: 'PostgreSQL (Relational SQL, Joins, Indexes & Migrations)',
      explain:
        'PostgreSQL is the industry-standard relational database—enforcing strict schemas, foreign keys, ACID transactions, powerful JOINs, JSONB flexibility, B-tree/GIN indexes, and versioned schema migrations.',
      why: 'Relational modeling eliminates duplicate/inconsistent records and powers reliable SaaS, fintech, and full-stack applications.',
      prereqs: ['Document Modeling, Indexes & Aggregation', 'MongoDB vs PostgreSQL Tradeoffs & Transactions'],
      learn: [
        'Relational schema design, primary/foreign keys, normalization & constraints',
        'SQL fundamentals: SELECT, WHERE, JOIN, GROUP BY, CTEs & parameterized queries',
        'B-tree/partial/composite indexes & reading EXPLAIN ANALYZE',
        'ACID transactions & safe forward schema migrations (Drizzle / Prisma / SQL)',
      ],
      examples: [
        'SELECT u.name, COUNT(o.id) FROM users u LEFT JOIN orders o ON o.user_id = u.id GROUP BY u.id;',
      ],
      task: [
        'Design a 3-table PostgreSQL schema (users, projects, tasks) with foreign keys, composite index on `(user_id, created_at)`, and write 3 parameterized JOIN queries.',
      ],
      mistakes: [
        'Concatenating user input directly into SQL strings (SQL injection)',
        'Missing indexes on foreign keys and frequently filtered columns',
      ],
      outcome:
        'Model relational schemas, write parameterized SQL joins, add targeted indexes, and run versioned PostgreSQL migrations.',
      checklist: [
        'Always use parameterized queries / ORM builders',
        'Enforce foreign keys and NOT NULL/UNIQUE constraints in the DB',
        'Index foreign keys and verify slow queries with EXPLAIN ANALYZE',
      ],
      quiz: [
        'What is the single most effective defense against SQL injection?',
        [
          'Stripping vowels from user input',
          'Using parameterized queries / prepared statements instead of string concatenation',
          'Renaming SQL tables to random strings',
          'Disabling HTTPS',
        ],
        1,
        'Parameterized queries separate SQL syntax from data values so user input can never alter query structure.',
      ],
      mins: 60,
    }),
    aiConcept({
      key: 'fs-cp-crud-apps',
      title: 'Checkpoint — Simple CRUD Apps',
      explain:
        'A hands-on backend milestone building a clean RESTful CRUD API backed by a real database (PostgreSQL or MongoDB) with input validation, pagination, proper HTTP status codes, and automated integration checks.',
      why: 'Every production backend builds on reliable, validated, owner-scoped CRUD operations.',
      prereqs: ['REST Routes, Middleware & Input Validation', 'PostgreSQL (Relational SQL, Joins, Indexes & Migrations)'],
      learn: [
        'POST/GET/PATCH/DELETE route contracts & consistent error payloads',
        'Zod/schema validation & safe pagination/sorting',
        'Database migrations/seeds & clean parameterized queries',
        'Testing endpoints via curl/Postman or integration tests',
      ],
      examples: [
        'Build a Notes, Bookmarks, or Expense CRUD API persisted in PostgreSQL with validation, pagination, and clean 400/404 responses.',
      ],
      task: [
        'Milestone 1: Define DB schema + migration for 1–2 related entities.',
        'Milestone 2: Implement validated POST, GET (list + detail), PATCH, and DELETE endpoints.',
        'Milestone 3: Handle invalid IDs, duplicate conflicts (409), and missing records (404) cleanly.',
        'Milestone 4: Document endpoints in README and push to GitHub.',
      ],
      mistakes: [
        'Returning HTTP 200 OK with `{ error: "not found" }` instead of proper 404/400 status codes',
        'Returning raw stack traces or database internal errors to clients',
      ],
      outcome:
        'Build, validate, persist, and document a clean database-backed RESTful CRUD API.',
      checklist: [
        'All CRUD endpoints validate inputs and return accurate HTTP statuses',
        'Data persists in a real database via migrations/parameterized queries',
        'Errors return clean JSON without leaking internals',
      ],
      quiz: [
        'Which HTTP status code is most appropriate when creating a brand-new resource via POST succeeds?',
        ['200 OK', '201 Created', '304 Not Modified', '409 Conflict'],
        1,
        '201 Created signals that the request succeeded and resulted in one or more new server resources.',
      ],
      mins: 90,
    }),
  ],

  'fs-s12-testing-deploy': [
    aiConcept({
      key: 'fs-cp-complete-app',
      title: 'Checkpoint — Complete Full-Stack App',
      explain:
        'The capstone milestone before DevOps: combining your React/Tailwind frontend, Node/Express REST API, PostgreSQL database, JWT auth, optional Redis caching, input validation, and tests into one cohesive shipped product.',
      why: 'Integrating every layer end-to-end uncovers real auth, CORS, migration, error-handling, and UX bugs that isolated exercises hide.',
      prereqs: ['Checkpoint — Frontend Apps', 'Checkpoint — Simple CRUD Apps', 'JWT Auth (Tokens, Refresh Rotation & Expiry)'],
      learn: [
        'Full request lifecycle: UI -> API -> Auth -> Cache -> DB -> Response',
        'Environment configuration separation (dev vs prod) & CORS allowlists',
        'Owner-level authorization across every read/update/delete route',
        'Smoke testing core user journeys end-to-end',
      ],
      examples: [
        'Build a multi-user Project/Task Tracker, Habit Analytics App, or Expense Splitter with auth, DB persistence, caching, and clean mobile UX.',
      ],
      task: [
        'Milestone 1: Connect React/Tailwind frontend to authenticated Express + PostgreSQL API.',
        'Milestone 2: Enforce owner/role authorization on every mutating and private read endpoint.',
        'Milestone 3: Add Redis caching or rate limiting on at least one hot endpoint.',
        'Milestone 4: Verify mobile responsiveness, error states, tests, and publish clean README on GitHub.',
      ],
      mistakes: [
        'Using wildcard CORS (`*`) alongside credentialed cookies/auth',
        'Checking auth on the frontend UI only while leaving backend API endpoints unprotected',
      ],
      outcome:
        'Deliver a complete, authenticated, tested full-stack web application ready for real cloud deployment.',
      checklist: [
        'Auth + owner authorization enforced server-side on every private route',
        'Strict CORS and validated environment configuration',
        'Clean mobile/desktop UX with core end-to-end tests passing',
      ],
      quiz: [
        'Why is hiding an "Admin Delete" button in React NOT sufficient authorization?',
        [
          'Users can call the backend API directly with curl or DevTools, so authorization must be enforced on the server',
          'CSS hides buttons only on Safari',
          'React automatically turns hidden buttons back on',
          'Browsers ignore conditional rendering',
        ],
        0,
        'Frontend checks are strictly UX hints; every permission and ownership rule must be verified inside the backend route.',
      ],
      mins: 180,
    }),
  ],
};

export const FS_PDF_DEVOPS_STAGES: StageTemplate[] = [
  {
    stageKey: 'fs-s13-devops',
    stageNumber: 13,
    title: 'DevOps, Linux & AWS Basics',
    summary:
      'Operate Linux servers safely, understand core AWS building blocks (EC2, VPC, S3, Route53, SES), and deploy a real full-stack application to the cloud.',
    concepts: [
      aiConcept({
        key: 'fs-c-linux-basics',
        title: 'Linux Basics (Shell, Permissions, Processes & SSH)',
        explain:
          'Most production servers and containers run Linux. Knowing shell navigation, file permissions, users, systemd processes, logs, networking checks, and key-based SSH lets you debug and deploy services directly without guesswork.',
        why: 'Every cloud VM, Docker container, and CI runner uses Linux commands under the hood.',
        prereqs: ['Node.js runtime basics', 'Git'],
        learn: [
          'Shell navigation, pipes, grep, sed/awk basics & env vars',
          'File ownership & permissions (chmod, chown, least privilege)',
          'Processes, ports & logs (ps, top/htop, ss/lsof, systemctl, journalctl)',
          'SSH key authentication, firewall rules (ufw) & disabling root password login',
        ],
        examples: [
          'Check why port 3000 fails to bind: `ss -tulpn | grep 3000` and inspect service logs with `journalctl -u api -n 100`.',
        ],
        task: [
          'Practice inspecting running processes, creating a restricted non-root user, generating an SSH key pair, and checking open listening ports safely.',
        ],
        mistakes: [
          'Running web apps as `root` or blindly applying `chmod 777`',
          'Leaving SSH password login open to the entire public internet',
        ],
        outcome:
          'Navigate Linux servers, manage processes/logs/permissions securely, and connect over key-based SSH.',
        checklist: [
          'Manage processes and service logs via systemctl/journalctl',
          'Apply least-privilege file permissions and non-root execution',
          'Use SSH keys instead of password login',
        ],
        quiz: [
          'Why is running `chmod 777` on application files considered bad practice?',
          [
            'It deletes file contents',
            'It grants read, write, and execute permission to every user/process on the machine, violating least privilege',
            'It slows down SSD reads',
            'Linux ignores chmod 777',
          ],
          1,
          'World-writable permissions allow compromised processes to tamper with application code or steal configs.',
        ],
        mins: 50,
      }),
      aiConcept({
        key: 'fs-c-aws-basics',
        title: 'Basic AWS Services (EC2, VPC, S3, Route53 & SES)',
        explain:
          'Five foundational AWS services cover most production full-stack deployments: EC2 (virtual servers), VPC (private networking & security groups), S3 (durable object storage), Route53 (DNS & domains), and SES (transactional email).',
        why: 'Understanding how compute, networking, storage, DNS, and email connect translates directly to every other cloud provider.',
        prereqs: ['Linux Basics (Shell, Permissions, Processes & SSH)', 'HTTP, DNS & Client-Server Lifecycle'],
        learn: [
          'EC2 instances, sizing, AMIs & IAM roles (avoiding hardcoded access keys)',
          'VPC basics: public vs private subnets, route tables & security groups',
          'S3 buckets: private defaults, lifecycle rules & presigned upload URLs',
          'Route53 DNS records (A/CNAME/TXT) & SES verified transactional email',
        ],
        examples: [
          'Architecture: Route53 domain -> HTTPS load balancer/Nginx -> EC2 app in VPC -> S3 private bucket for uploads -> SES for password-reset emails.',
        ],
        task: [
          'Draw the AWS wiring diagram for your full-stack app specifying exact security group ports (80/443 public, 5432 private only), S3 privacy policy, and Route53 records.',
        ],
        mistakes: [
          'Making an S3 bucket public or committing AWS IAM secret keys to Git',
          'Exposing PostgreSQL port 5432 to `0.0.0.0/0` in a security group',
        ],
        outcome:
          'Map a full-stack app onto EC2, VPC, S3, Route53, and SES securely using least-privilege networking and IAM.',
        checklist: [
          'Keep database ports private inside the VPC security group',
          'Keep S3 buckets private and serve uploads via presigned URLs/CDN',
          'Use IAM roles and billing alerts from day one',
        ],
        quiz: [
          'Which AWS service should store user-uploaded PDFs and images instead of saving them onto an EC2 local disk?',
          ['Route53', 'SES', 'S3', 'VPC'],
          2,
          'S3 is durable, scalable object storage independent of any single server lifecycle or disk replacement.',
        ],
        mins: 60,
      }),
      aiConcept({
        key: 'fs-cp-deployment',
        title: 'Checkpoint — Deployment',
        explain:
          'A hands-on DevOps milestone deploying your full-stack app onto a real Linux cloud server (EC2 or equivalent VPS) behind HTTPS/reverse proxy, connected to managed/private storage, custom DNS, and clean environment variables.',
        why: 'Deploying once end-to-end demystifies DNS, TLS certificates, reverse proxies, firewalls, and production env config forever.',
        prereqs: ['Checkpoint — Complete Full-Stack App', 'Basic AWS Services (EC2, VPC, S3, Route53 & SES)'],
        learn: [
          'Configuring Nginx/Caddy reverse proxy + automated TLS (HTTPS)',
          'Setting production environment vars, health endpoint & firewall rules',
          'Pointing DNS records cleanly and verifying live end-to-end flows',
          'Setting cloud billing alerts & basic log access',
        ],
        examples: [
          'Deploy app behind Caddy/Nginx with HTTPS, run DB migrations, confirm `/api/health` returns 200, and verify login/CRUD live.',
        ],
        task: [
          'Milestone 1: Provision Linux server/host with SSH key auth and locked-down firewall (only 22/80/443).',
          'Milestone 2: Configure production env vars, run DB migrations, and start app behind HTTPS reverse proxy.',
          'Milestone 3: Point DNS record, test full user flow live, and record deployment runbook in README.',
        ],
        mistakes: [
          'Running Node.js with `npm run dev` in production instead of built output + process supervisor',
          'Deploying without setting billing alerts or HTTPS termination',
        ],
        outcome:
          'Deploy a production-ready full-stack app live with HTTPS, firewall hygiene, DNS, and a reproducible runbook.',
        checklist: [
          'HTTPS working cleanly with valid certificate',
          'Firewall exposes only necessary ports (no public DB port)',
          'App restarts cleanly and serves health checks',
        ],
        quiz: [
          'Why do production deployments typically place Nginx or Caddy in front of a Node.js app?',
          [
            'Node.js cannot respond to JSON requests',
            'A reverse proxy handles TLS/HTTPS termination, compression, security headers, static caching, and safe routing',
            'It replaces PostgreSQL',
            'It removes the need for environment variables',
          ],
          1,
          'Reverse proxies offload TLS, routing, headers, and connection buffering cleanly in front of application servers.',
        ],
        mins: 120,
      }),
    ],
  },
  {
    stageKey: 'fs-s14-cicd-iac',
    stageNumber: 14,
    title: 'Monitoring, CI/CD & Infrastructure as Code',
    summary:
      'Keep deployed systems alive with Monit, automate builds and deployments with GitHub Actions, manage server configuration with Ansible, and codify cloud resources with Terraform.',
    concepts: [
      aiConcept({
        key: 'fs-c-monit',
        title: 'Monit (Process Monitoring & Auto-Restart)',
        explain:
          'Monit is a lightweight Linux daemon that monitors processes, ports, HTTP health checks, CPU/memory, and disk usage—automatically restarting crashed services and alerting you when thresholds trip.',
        why: 'Crashes happen at 3 AM; automated health-based restarts and disk alerts turn outages into self-healing blips.',
        prereqs: ['Linux Basics (Shell, Permissions, Processes & SSH)'],
        learn: [
          'Writing clean Monit config rules for Node/Nginx/DB processes',
          'HTTP health-check probes (`if failed port 3000 protocol http request /api/health`)',
          'CPU, memory & disk-full thresholds with alert notifications',
          'Avoiding infinite crash-restart loops with timeout rules',
        ],
        examples: [
          'check process api matching "node dist/server.js" -> if failed http /api/health then restart; if 5 restarts within 5 cycles then alert.',
        ],
        task: [
          'Write a Monit configuration monitoring your web server process, HTTP health endpoint, and root disk usage > 85%, including crash-loop protection.',
        ],
        mistakes: [
          'Monitoring only process PID existence instead of an actual HTTP `/health` check (misses hung event loops)',
          'Omitting disk-space checks until logs fill 100% and crash the database',
        ],
        outcome:
          'Configure lightweight process, HTTP health, and resource monitoring with automatic recovery and alerts using Monit.',
        checklist: [
          'Monitor real HTTP health endpoints, not only PIDs',
          'Alert on high disk/CPU/memory usage before outage',
          'Guard against infinite restart loops',
        ],
        quiz: [
          'Why is checking an HTTP `/api/health` endpoint stronger than only checking whether a PID file exists?',
          [
            'PID files are always wrong on Linux',
            'A hung process can still keep its PID alive while completely failing to serve requests',
            'HTTP checks skip firewalls',
            'PID checks require Terraform',
          ],
          1,
          'Active health probes detect deadlocks, stalled event loops, or lost DB connectivity—not just exited processes.',
        ],
        mins: 35,
      }),
      aiConcept({
        key: 'fs-cp-monitoring',
        title: 'Checkpoint — Monitoring',
        explain:
          'A hands-on milestone wiring process auto-restart (Monit/systemd), disk & memory alerts, and a simulated crash test on your deployed app to prove recovery works before real users hit an outage.',
        why: 'Untested monitoring fails silently; deliberately killing a process confirms your alerts and auto-restart actually fire.',
        prereqs: ['Monit (Process Monitoring & Auto-Restart)', 'Checkpoint — Deployment'],
        learn: [
          'Testing auto-restart behavior safely on staging/service',
          'Verifying structured logs capture crash reason + timestamps',
          'Adding simple uptime + disk-threshold alerting',
        ],
        examples: [
          'Simulate `kill -9 <pid>` -> confirm Monit restarts API within 30s -> confirm alert notification arrives.',
        ],
        task: [
          'Milestone 1: Enable process + HTTP `/api/health` monitoring via Monit or systemd.',
          'Milestone 2: Add disk/memory threshold checks and alert destination.',
          'Milestone 3: Simulate a service crash and verify automatic restart + alert delivery.',
        ],
        mistakes: [
          'Enabling monitoring without ever testing that an alert actually delivers',
        ],
        outcome:
          'Prove self-healing service recovery and actionable alerts on a deployed app through a real crash drill.',
        checklist: [
          'Crash drill triggers automatic service restart cleanly',
          'Alert notification verified end-to-end',
          'Logs preserved across restarts for post-incident debugging',
        ],
        quiz: [
          'What proves a monitoring & auto-restart setup actually works?',
          [
            'Saving the config file without reloading',
            'Running a controlled crash/failure drill and confirming both restart and alert fire',
            'Assuming zero bugs will ever occur',
            'Printing OK in a README',
          ],
          1,
          'Game-day crash drills reveal typos, permission errors, and silent alert misconfigurations before real incidents.',
        ],
        mins: 60,
      }),
      aiConcept({
        key: 'fs-c-github-actions',
        title: 'GitHub Actions (Automated CI/CD Workflows)',
        explain:
          'GitHub Actions runs automated YAML workflows triggered by pushes, Pull Requests, tags, or schedules—executing installs (`npm ci`), type checks, linting, tests, builds, and deployments using encrypted GitHub Secrets.',
        why: 'Automating checks and releases eliminates manual "forgot to run build before push" regressions.',
        prereqs: ['GitHub (Pull Requests, Code Reviews & Workflows)', 'npm (Package Management, Scripts & Lockfiles)'],
        learn: [
          'Workflow YAML anatomy: triggers (`on`), jobs, runners, steps & actions',
          'Caching node_modules via `setup-node` + reproducible `npm ci`',
          'Managing encrypted Secrets & least-privilege `permissions`',
          'Concurrency guards, build artifacts & release/deploy steps',
        ],
        examples: [
          'on: [pull_request] -> checkout -> setup-node -> npm ci -> npm run lint -> npm test -> npm run build',
        ],
        task: [
          'Write a `.github/workflows/ci.yml` that caches npm, runs type-check/lint/tests/build on every PR, and blocks broken merges.',
        ],
        mistakes: [
          'Granting overly broad write permissions on untrusted PR workflows',
          'Using unpinned floating scripts or echoing secrets inside workflow logs',
        ],
        outcome:
          'Author clean, fast, secure GitHub Actions CI/CD workflows with caching, encrypted secrets, and least-privilege permissions.',
        checklist: [
          'Use `npm ci` + node caching for fast deterministic runs',
          'Set minimal `permissions:` block per workflow',
          'Store tokens strictly in encrypted GitHub Secrets',
        ],
        quiz: [
          'Where should deployment tokens and SSH keys live for GitHub Actions workflows?',
          [
            'Plain text inside .github/workflows/deploy.yml',
            'Inside GitHub Actions encrypted repository/environment Secrets',
            'Inside package.json scripts',
            'Inside README.md',
          ],
          1,
          'GitHub Secrets encrypt credentials at rest and redact them automatically from workflow logs.',
        ],
        mins: 45,
      }),
      aiConcept({
        key: 'fs-cp-cicd',
        title: 'Checkpoint — CI / CD',
        explain:
          'A hands-on milestone wiring end-to-end Continuous Integration (automated lint/test/build on every PR) and Continuous Deployment (auto-deploying passing commits on `main` to your live server or host).',
        why: 'Push-to-deploy pipelines turn shipping updates from a stressful ritual into a boring, safe 2-minute habit.',
        prereqs: ['GitHub Actions (Automated CI/CD Workflows)', 'Checkpoint — Deployment'],
        learn: [
          'CI gate: PR fails fast if lint, types, tests, or build break',
          'CD gate: only green `main` builds deploy automatically',
          'Post-deploy smoke health check & rollback plan',
        ],
        examples: [
          'Merge PR to `main` -> Actions runs checks -> builds artifact -> deploys -> curls `/api/health` -> marks workflow green.',
        ],
        task: [
          'Milestone 1: Enable PR CI workflow (install, lint, test, build) and mark it required.',
          'Milestone 2: Wire CD deployment step on push to `main` using scoped Secrets.',
          'Milestone 3: Add post-deploy `/api/health` verification step and document rollback.',
        ],
        mistakes: [
          'Deploying straight to production even when tests/build steps are skipped or failing',
        ],
        outcome:
          'Ship every tested merge to `main` automatically through a gated GitHub Actions CI/CD pipeline.',
        checklist: [
          'PR checks block broken merges automatically',
          'CD runs only after green CI on protected branch',
          'Post-deploy health check verifies live app',
        ],
        quiz: [
          'Why should CD deployment jobs depend (`needs:`) on CI test and build jobs?',
          [
            'It doubles cloud bills',
            'To guarantee broken or untested code never overwrites the running production app',
            'GitHub deletes workflows without needs',
            'It skips git checkout',
          ],
          1,
          'Gating deploys behind passing build/test/lint jobs catches regressions before they ever reach users.',
        ],
        mins: 90,
      }),
      aiConcept({
        key: 'fs-c-ansible',
        title: 'Ansible (Configuration Management & Automation)',
        explain:
          'Ansible configures remote servers declaratively over SSH using agentless YAML playbooks—installing packages, syncing Nginx/Monit configs, managing users, and applying updates idempotently across one or many hosts.',
        why: 'Manual SSH tweaks drift over time; repeatable playbooks let you rebuild an identical configured server in minutes.',
        prereqs: ['Linux Basics (Shell, Permissions, Processes & SSH)'],
        learn: [
          'Agentless architecture: inventory, playbooks, tasks, modules & roles',
          'Idempotency: running the same playbook twice yields zero unintended changes',
          'Handlers (restart Nginx only when config changes) & Jinja2 templates',
          'Protecting secrets with Ansible Vault',
        ],
        examples: [
          'Playbook ensures `nginx`, `ufw`, Node.js runtime, non-root app user, and Monit config exist identically on every host.',
        ],
        task: [
          'Write a clean Ansible playbook with 4 idempotent tasks (packages, user, template config + handler restart, firewall rules) plus `--check` dry-run notes.',
        ],
        mistakes: [
          'Using raw `shell:` commands everywhere instead of idempotent built-in modules (`apt`, `copy`, `template`, `service`)',
          'Committing plaintext server passwords into inventory or group_vars',
        ],
        outcome:
          'Automate repeatable, idempotent Linux server setup and configuration changes using Ansible playbooks.',
        checklist: [
          'Prefer built-in idempotent modules over raw shell commands',
          'Trigger restarts via handlers only when configs change',
          'Test playbooks safely with `--check --diff`',
        ],
        quiz: [
          'What does idempotency mean in an Ansible playbook?',
          [
            'A playbook can only run once in a company’s lifetime',
            'Running the playbook repeatedly converges the server to the same desired state without unintended duplicate changes',
            'It disables SSH verification',
            'It deletes databases on every run',
          ],
          1,
          'Idempotent tasks check current state first and only apply changes when the server drifts from desired configuration.',
        ],
        mins: 45,
      }),
      aiConcept({
        key: 'fs-cp-automation',
        title: 'Checkpoint — Automation',
        explain:
          'A hands-on milestone converting manual server setup steps into an idempotent Ansible playbook so a brand-new Linux VM becomes ready to host your app with one reproducible command.',
        why: 'If your production server disappears today, scripted automation lets you recreate it calmly in minutes instead of hours.',
        prereqs: ['Ansible (Configuration Management & Automation)'],
        learn: [
          'Inventory + vars separation (staging vs production)',
          'Running dry-run (`--check`) then real apply twice to confirm idempotency',
          'Verifying `changed=0` on second run',
        ],
        examples: [
          'Run `ansible-playbook -i inventory.ini site.yml` on a fresh server -> verify Nginx + runtime + firewall + Monit active -> re-run and confirm `changed=0`.',
        ],
        task: [
          'Milestone 1: List every manual setup command from your deployment runbook.',
          'Milestone 2: Convert them into idempotent Ansible tasks, templates, and handlers.',
          'Milestone 3: Execute twice and confirm zero unexpected changes on the second run.',
        ],
        mistakes: [
          'Storing unencrypted secrets inside committed Ansible vars files',
        ],
        outcome:
          'Replace brittle manual server setup with a tested, idempotent Ansible automation playbook.',
        checklist: [
          'Playbook recreates full server runtime, firewall, and proxy config',
          'Secrets protected via Vault or external env injection',
          'Second run reports clean idempotency (`changed=0`)',
        ],
        quiz: [
          'How can you verify an Ansible playbook is genuinely idempotent?',
          [
            'Run it twice in a row against the same host and confirm the second run reports `changed=0`',
            'Delete the inventory file',
            'Count the number of YAML lines',
            'Skip running it in staging',
          ],
          0,
          'A second consecutive run making zero changes confirms every task accurately detects desired state.',
        ],
        mins: 75,
      }),
      aiConcept({
        key: 'fs-c-terraform',
        title: 'Terraform (Infrastructure as Code)',
        explain:
          'Terraform declares cloud infrastructure (VPCs, security groups, EC2 instances, S3 buckets, DNS records) as versioned HCL code—previewing diffs with `plan`, provisioning with `apply`, and tracking state safely.',
        why: 'Click-ops in cloud consoles creates undocumented mystery infrastructure; IaC makes cloud environments reviewable, reproducible, and easy to tear down.',
        prereqs: ['Basic AWS Services (EC2, VPC, S3, Route53 & SES)'],
        learn: [
          'Core HCL workflow: `init`, `plan`, `apply`, `destroy`',
          'Providers, resources, data sources, variables & outputs',
          'Remote state backend (S3 + locking) & never committing `.tfstate` secrets',
          'Modules for reusable staging/production environments',
        ],
        examples: [
          'Declare S3 bucket + versioning + public-access-block in HCL -> review `terraform plan` in PR -> `terraform apply`.',
        ],
        task: [
          'Write minimal Terraform HCL declaring a private S3 bucket, a locked-down VPC security group (ports 80/443 only), and useful outputs; review a clean plan.',
        ],
        mistakes: [
          'Committing `terraform.tfstate` containing plain secrets to Git',
          'Running `terraform apply -auto-approve` without reading the destroy/replace diff in `plan`',
        ],
        outcome:
          'Model, review, and provision cloud resources cleanly as version-controlled Terraform code.',
        checklist: [
          'Always inspect `terraform plan` for destructive replaces before applying',
          'Keep state files out of Git (use encrypted remote backend + locking)',
          'Use variables/outputs cleanly across environments',
        ],
        quiz: [
          'Which Terraform command previews every create, update, and destroy action before touching real cloud resources?',
          ['terraform fmt', 'terraform plan', 'terraform destroy', 'terraform init'],
          1,
          'terraform plan computes a safe execution diff against remote state so you catch accidental replacements early.',
        ],
        mins: 50,
      }),
      aiConcept({
        key: 'fs-cp-infrastructure',
        title: 'Checkpoint — Infrastructure',
        explain:
          'The final DevOps milestone codifying your app’s cloud resources (compute, VPC/security groups, S3 bucket, DNS) in Terraform, provisioning cleanly, verifying the running app, and practicing clean teardown (`destroy`) to prevent surprise bills.',
        why: 'Combining Terraform (cloud provisioning) + Ansible (server config) + GitHub Actions (CI/CD) completes the full-stack engineering lifecycle.',
        prereqs: ['Terraform (Infrastructure as Code)', 'Checkpoint — Automation', 'Checkpoint — CI / CD'],
        learn: [
          'Full lifecycle: Terraform provisions -> Ansible configures -> GitHub Actions deploys -> Monit watches',
          'Clean tagging, remote state protection & cost-safe `terraform destroy` practice',
          'PR-friendly `terraform fmt` / `validate` / `plan` workflow',
        ],
        examples: [
          'Provision VPC + server + S3 via Terraform -> apply Ansible playbook -> trigger GitHub Actions deploy -> confirm live HTTPS app.',
        ],
        task: [
          'Milestone 1: Codify compute, security group, and storage resources in versioned Terraform files.',
          'Milestone 2: Run `terraform validate` and review `terraform plan` before provisioning.',
          'Milestone 3: Connect Terraform outputs cleanly to Ansible/CI docs and verify teardown hygiene.',
        ],
        mistakes: [
          'Leaving orphaned cloud instances, NAT gateways, or load balancers running after testing',
        ],
        outcome:
          'Provision, configure, deploy, monitor, and cleanly tear down a complete full-stack cloud environment as code.',
        checklist: [
          'Resources codified cleanly with variables, tags, and outputs',
          'State file excluded from Git and secured safely',
          'Clean end-to-end documentation connecting Terraform, Ansible, CI/CD, and Monit',
        ],
        quiz: [
          'How do Terraform and Ansible cleanly complement each other in a full-stack deployment?',
          [
            'Terraform provisions cloud infrastructure (VPC, VMs, S3, DNS), while Ansible configures OS packages and services inside those servers',
            'They only work on Windows desktops',
            'Ansible replaces Git commits',
            'Terraform replaces React components',
          ],
          0,
          'Separating cloud provisioning (Terraform) from in-OS software configuration (Ansible) plays to each tool’s core strength.',
        ],
        mins: 120,
      }),
    ],
  },
];

export const FS_PREREQUISITES_BY_KEY: Record<string, string[]> = {
  // Stage 1: Web fundamentals
  'fs-c-http': ['Basic computer & browser familiarity'],
  'fs-c-browser-render': ['HTTP, DNS & Client-Server Lifecycle'],
  'fs-c-rest-json': ['HTTP, DNS & Client-Server Lifecycle', 'Basic JSON syntax'],

  // Stage 2: HTML
  'fs-c-semantic-html': ['Browser Rendering, Caching & Storage'],
  'fs-c-html-forms': ['Semantic Elements, Forms & Accessibility'],
  'fs-c-html-meta-media': ['Semantic Elements, Forms & Accessibility'],

  // Stage 3: CSS
  'fs-c-layout-css': ['Semantic Elements, Forms & Accessibility'],
  'fs-c-css-tokens': ['Box Model, Flexbox, Grid & Responsive Design'],
  'fs-c-css-responsive': ['Box Model, Flexbox, Grid & Responsive Design', 'Custom Properties, Themes & Contrast'],

  // Stage 4: JavaScript
  'fs-c-js-async': ['JavaScript variables, functions & callbacks', 'REST Principles, URLs, Pagination & JSON'],
  'fs-c-js-arrays': ['JavaScript variables, objects & functions'],
  'fs-c-js-dom-events': ['Semantic Elements, Forms & Accessibility', 'Closures, Promises, Async/Await & Event Loop'],

  // Stage 5: TypeScript
  'fs-c-ts-core': ['Immutability, Array Methods & Modules', 'Closures, Promises, Async/Await & Event Loop'],
  'fs-c-ts-narrowing': ['Types, Discriminated Unions & Generics', 'REST Principles, URLs, Pagination & JSON'],
  'fs-c-ts-utility': ['Types, Discriminated Unions & Generics', 'Closures, Promises, Async/Await & Event Loop'],

  // Stage 6: React
  'fs-c-react-hooks': ['Immutability, Array Methods & Modules', 'Types, Discriminated Unions & Generics'],
  'fs-c-react-forms-context': ['Components, State, Effects & Lifting State', 'Native Form Controls & Validation'],
  'fs-c-react-patterns': ['Components, State, Effects & Lifting State', 'Controlled Forms, Context & Custom Hooks'],

  // Stage 7: Frontend engineering
  'fs-c-fe-architecture': ['Components, State, Effects & Lifting State', 'Browser Rendering, Caching & Storage'],
  'fs-c-fe-state-data': ['Routing, Caching, Performance & Offline UX', 'Closures, Promises, Async/Await & Event Loop'],
  'fs-c-fe-perf-pwa': ['Routing, Caching, Performance & Offline UX', 'Metadata, SEO Basics & Responsive Images'],

  // Stage 8: Node.js
  'fs-c-node-runtime': ['Closures, Promises, Async/Await & Event Loop', 'Immutability, Array Methods & Modules'],
  'fs-c-node-streams': ['Node Event Loop, Modules & Env Config'],
  'fs-c-node-logging': ['Node Event Loop, Modules & Env Config'],

  // Stage 9: Express.js and backend development
  'fs-c-express-rest': ['Node Event Loop, Modules & Env Config', 'REST Principles, URLs, Pagination & JSON', 'Runtime Validation (Zod) & Type Inference'],
  'fs-c-express-auth': ['REST Routes, Middleware & Input Validation', 'HTTP, DNS & Client-Server Lifecycle'],
  'fs-c-express-async-errors': ['REST Routes, Middleware & Input Validation', 'Structured Logging & Error Observability'],

  // Stage 10: Databases: MongoDB & PostgreSQL
  'fs-c-mongo-modeling': ['REST Principles, URLs, Pagination & JSON', 'Database Integration, Transactions & Error Handling'],
  'fs-c-mongo-crud-agg': ['Document Modeling, Indexes & Aggregation'],
  'fs-c-sql-vs-nosql': ['Document Modeling, Indexes & Aggregation', 'Database Integration, Transactions & Error Handling'],

  // Stage 11: Professional development and security
  'fs-c-web-security': ['Authentication Middleware & Role/Owner Checks', 'HTTP, DNS & Client-Server Lifecycle'],
  'fs-c-sec-passwords-csrf': ['Auth, Authorization (IDOR) & OWASP Essentials'],
  'fs-c-sec-secrets-deps': ['Node Event Loop, Modules & Env Config', 'Auth, Authorization (IDOR) & OWASP Essentials'],

  // Stage 12: Testing, deployment and projects
  'fs-c-testing-deploy': ['REST Routes, Middleware & Input Validation', 'Components, State, Effects & Lifting State'],
  'fs-c-fs-testing': ['Unit/Integration Tests & Production Deployment'],
  'fs-c-fs-cicd-deploy': ['Unit, Integration & End-to-End Testing', 'Secrets Management, Dependency Audits & HTTPS'],
};

