import type { DeepPracticeGuide } from '../deepPractice.ts';

/**
 * Full-Stack Developer Roadmap — Stages 1–7 (30 sub-topics)
 */
export const FS_GUIDES_PART1: Record<string, DeepPracticeGuide> = {
  // Stage 1: Web fundamentals
  'fs-c-http': {
    keyParts: [
      { label: 'DNS -> TCP -> TLS -> HTTP', detail: 'Domain resolves to IP, establishes encrypted TLS tunnel, exchanges request (method, path, headers, body) and response (status, headers, body).' },
      { label: 'Methods & Idempotency', detail: 'GET (safe, cacheable), POST (create), PUT (replace, idempotent), PATCH (partial update), DELETE (idempotent).' },
      { label: 'Cookies & CORS', detail: 'HttpOnly/Secure/SameSite protect session cookies; CORS enforces browser origin policies (preflight OPTIONS).' },
    ],
    cheatSheet: ['200 OK | 201 Created | 204 No Content | 400 Bad Request | 401 Unauth | 403 Forbidden | 404 Not Found | 409 Conflict | 429 Rate Limit | 500 Server Error'],
    codeLabel: 'Safe Fetch with Timeout & Error Parsing',
    codeSnippet: `const res = await fetch('/api/items', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  credentials: 'include',
  body: JSON.stringify({ title }),
});
if (!res.ok) throw new Error(\`HTTP \${res.status}\`);`,
    dryRunSteps: ['Browser attaches cookies via credentials: include, sends JSON body, handles non-2xx explicitly.'],
    edgeCases: ['CORS error `Access-Control-Allow-Origin: *` combined with `credentials: include` is rejected by browsers!'],
    interviewPoints: ['Difference between 401 Unauthorized and 403 Forbidden? Unauthenticated vs authenticated without permission.'],
    miniProjectIdea: 'Inspect and annotate a login + API request waterfall in browser DevTools Network tab.',
  },
  'fs-c-browser-render': {
    keyParts: [
      { label: 'Critical Rendering Path', detail: 'HTML -> DOM, CSS -> CSSOM, merge -> Render Tree -> Layout -> Paint -> Composite.' },
      { label: 'Caching & Storage', detail: 'Cache-Control/ETag HTTP caching, localStorage (sync, string, XSS-exposed), sessionStorage, IndexedDB (large async offline DB).' },
    ],
    cheatSheet: ['Animate transform & opacity (GPU composite only — avoids layout reflow!)'],
    codeLabel: 'Immutable Asset Cache Header',
    codeSnippet: `Cache-Control: public, max-age=31536000, immutable   # hashed JS/CSS bundles
Cache-Control: no-cache                            # index.html (always revalidate)`,
    dryRunSteps: ['Users always get the newest HTML referencing fresh hashed assets.'],
    edgeCases: ['Storing JWTs in localStorage exposes them to any XSS script.'],
    interviewPoints: ['Explain reflow vs repaint and how to prevent layout thrashing.'],
    miniProjectIdea: 'Audit a page in Lighthouse and fix render-blocking CSS/JS and layout shifts (CLS).',
  },
  'fs-c-rest-json': {
    keyParts: [
      { label: 'REST Resource Design', detail: 'Plural nouns (/api/tasks/:id), clean nesting, consistent error JSON shape, filtering/sorting query params.' },
      { label: 'Pagination', detail: 'Offset (?page=2&limit=20) for small static lists; cursor (?cursor=xyz&limit=20) for fast consistent large feeds.' },
    ],
    cheatSheet: ['Standard error body: { error: { code, message, details? } }'],
    codeLabel: 'Cursor Pagination SQL Pattern',
    codeSnippet: `SELECT id, title, created_at FROM items
WHERE created_at < $1 ORDER BY created_at DESC LIMIT $2;`,
    dryRunSteps: ['Uses index directly — stays fast even on page 10,000 with zero skipped/duplicated items.'],
    edgeCases: ['Offset pagination shifting rows when new items arrive between page loads.'],
    interviewPoints: ['Compare offset vs cursor-based pagination tradeoffs.'],
    miniProjectIdea: 'Design a clean REST API contract (OpenAPI/Zod) for a paginated notes/tasks backend.',
  },

  // Stage 2: HTML
  'fs-c-semantic-html': {
    keyParts: [
      { label: 'Landmarks & Meaning', detail: 'header, nav, main, section, article, aside, footer convey structure to screen readers and search engines.' },
      { label: 'Accessibility (a11y)', detail: 'Logical h1–h3 hierarchy, button vs anchor, aria-label on icon buttons, keyboard focus order.' },
    ],
    cheatSheet: ['Use <button> for actions, <a href> for navigation — never clickable <div>!'],
    codeLabel: 'Accessible Icon Button & Form Label',
    codeSnippet: `<label htmlFor="email">Email</label>
<input id="email" type="email" required autoComplete="email" />
<button type="button" aria-label="Close modal">×</button>`,
    dryRunSteps: ['Screen readers announce label and role; Enter/Space work natively without custom key listeners.'],
    edgeCases: ['Removing focus outlines (`outline: none`) without visible `:focus-visible` replacement.'],
    interviewPoints: ['Why is semantic HTML essential for accessibility and SEO?'],
    miniProjectIdea: 'Audit a page navigating purely by keyboard (Tab, Enter, Esc) and fix every trap.',
  },
  'fs-c-html-forms': {
    keyParts: [
      { label: 'Native Controls & Validation', detail: 'Proper input types (email, number, date, tel), required/min/max/pattern, disabled/fieldset, FormData.' },
    ],
    cheatSheet: ['Always pair client validation (UX) with server validation (security!)'],
    codeLabel: 'Clean FormData Extraction',
    codeSnippet: `const fd = new FormData(event.currentTarget);
const email = String(fd.get('email') || '').trim();`,
    dryRunSteps: ['Works with native autofill, mobile keyboards, and Enter submission automatically.'],
    edgeCases: ['Button inside <form> defaults to type="submit" — add type="button" on secondary buttons!'],
    interviewPoints: ['What attributes improve mobile UX and autofill on HTML forms?'],
    miniProjectIdea: 'Build a multi-field accessible registration form with inline validation errors.',
  },
  'fs-c-html-meta-media': {
    keyParts: [
      { label: 'Metadata & SEO', detail: 'title, meta description, canonical URL, OpenGraph/Twitter tags, viewport, JSON-LD.' },
      { label: 'Responsive Media', detail: 'loading="lazy", explicit width/height (prevents CLS!), alt text, srcset/sizes, WebP/AVIF.' },
    ],
    cheatSheet: ['Always set explicit width/height or aspect-ratio on images and embeds'],
    codeLabel: 'Responsive Image Element',
    codeSnippet: `<img src="/hero-800.webp" srcSet="/hero-800.webp 800w, /hero-1600.webp 1600w"
  sizes="(max-width: 768px) 100vw, 800px" width="800" height="450"
  alt="Dashboard preview" loading="lazy" />`,
    dryRunSteps: ['Browser downloads smallest crisp image and reserves space before pixels load.'],
    edgeCases: ['Missing alt on informative images vs empty alt="" on decorative icons.'],
    interviewPoints: ['How do you prevent Cumulative Layout Shift (CLS) caused by images and fonts?'],
    miniProjectIdea: 'Add complete OpenGraph cards and lazy responsive images to a landing page.',
  },

  // Stage 3: CSS
  'fs-c-layout-css': {
    keyParts: [
      { label: 'Box Model', detail: 'box-sizing: border-box makes width include padding + border (predictable math!).' },
      { label: 'Flexbox vs Grid', detail: 'Flexbox = 1D rows/columns (navbars, toolbars); CSS Grid = 2D page layouts & responsive auto-fit card grids.' },
    ],
    cheatSheet: ['grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)) builds fluid cards with zero media queries!'],
    codeLabel: 'Flex Overflow Safety Rule',
    codeSnippet: `.flex-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }`,
    dryRunSteps: ['min-width: 0 lets long text wrap/truncate instead of blowing out flex/grid containers.'],
    edgeCases: ['Forgetting min-width: 0 causes horizontal scrollbars on mobile.'],
    interviewPoints: ['When do you pick Flexbox over CSS Grid?'],
    miniProjectIdea: 'Build a responsive dashboard shell (sidebar + top bar + card grid) across 375px–1440px.',
  },
  'fs-c-css-tokens': {
    keyParts: [
      { label: 'Design Tokens & Themes', detail: 'CSS custom properties (--bg, --surface, --text, --accent) swapped smoothly for light/dark themes.' },
      { label: 'Contrast & Readability', detail: 'WCAG AA minimum 4.5:1 contrast for body text, 3:1 for large text/UI controls.' },
    ],
    cheatSheet: ['Define semantic tokens (--surface-muted), not raw color names (--gray-200)!'],
    codeLabel: 'Theme Token Pattern',
    codeSnippet: `:root { --bg: #ffffff; --text: #141a15; }
.dark { --bg: #0b0d0c; --text: #e8ede9; }`,
    dryRunSteps: ['Switching one class flips every surface and border instantly with zero component duplication.'],
    edgeCases: ['Low-contrast light-gray muted text failing readability on bright screens.'],
    interviewPoints: ['How do you architect a maintainable light/dark design token system?'],
    miniProjectIdea: 'Create a tokenized card/button/input kit passing WCAG AA contrast in both themes.',
  },
  'fs-c-css-responsive': {
    keyParts: [
      { label: 'Fluid Sizing & States', detail: 'clamp() fluid typography, min-h-[44px] touch targets, hover/focus-visible/active/disabled states, overflow control.' },
    ],
    cheatSheet: ['font-size: clamp(1.5rem, 3vw, 2.5rem) scales smoothly across phone to desktop'],
    codeLabel: 'Mobile-Safe Viewport Unit',
    codeSnippet: `.app-shell { min-height: 100dvh; } /* avoids iOS/Android address-bar cutoffs */`,
    dryRunSteps: ['100dvh adapts cleanly as mobile browser chrome expands/collapses.'],
    edgeCases: ['Fixed modals taller than short laptop/phone screens without overflow-y-auto.'],
    interviewPoints: ['Why prefer 100dvh over 100vh on modern mobile browsers?'],
    miniProjectIdea: 'Test and polish a multi-section layout at 360px, 768px, 1024px, and 1440px.',
  },
  'fs-cp-static-webpages': {
    keyParts: [
      { label: 'Checkpoint Goal', detail: 'Ship 2 crisp semantic, responsive, accessible static pages passing Lighthouse a11y/SEO/mobile checks.' },
    ],
    cheatSheet: ['Zero horizontal scroll at 360px | Valid semantic landmarks | Fast LCP images'],
    codeLabel: 'QA Checklist',
    codeSnippet: `# [ ] Keyboard nav works  [ ] Contrast >= 4.5:1  [ ] No CLS  [ ] Clean OG meta`,
    dryRunSteps: ['Proves HTML/CSS fundamentals before adding JS complexity.'],
    edgeCases: ['Long unbroken URLs or table cells breaking mobile width.'],
    interviewPoints: ['Walk through how you structure responsive CSS cleanly from mobile up.'],
    miniProjectIdea: 'Build and deploy a responsive portfolio + product pricing page.',
  },

  // Stage 4: JavaScript
  'fs-c-js-async': {
    keyParts: [
      { label: 'Closures & Scope', detail: 'Lexical closure captures outer variables; powers hooks, memoization, and factories.' },
      { label: 'Event Loop', detail: 'Call stack -> Microtasks (Promises/await) -> Macrotasks (setTimeout/I/O) -> Render.' },
      { label: 'Concurrency Helpers', detail: 'Promise.all (fail-fast parallel), Promise.allSettled (collect all outcomes), AbortController.' },
    ],
    cheatSheet: ['Microtasks ALWAYS drain completely before the next setTimeout macrotask runs!'],
    codeLabel: 'Parallel Fetch with Safe allSettled',
    codeSnippet: `const results = await Promise.allSettled([fetchA(), fetchB()]);
const ok = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);`,
    dryRunSteps: ['One failed secondary widget won’t crash the whole Promise batch.'],
    edgeCases: ['Stale closure capturing old state inside setInterval or event listener.'],
    interviewPoints: ['Predict execution order mixing sync logs, Promise.then, and setTimeout(0).'],
    miniProjectIdea: 'Build a retry-with-backoff async fetcher supporting cancellation via AbortController.',
  },
  'fs-c-js-arrays': {
    keyParts: [
      { label: 'Immutable Transforms', detail: 'map, filter, reduce, find, some, every, flatMap, spread/destructuring (avoid mutating state arrays with .sort/.push!).' },
      { label: 'ES Modules', detail: 'Named vs default exports, dynamic import() for lazy code splitting.' },
    ],
    cheatSheet: ['[...items].sort(...) or items.toSorted(...) avoids mutating React state in place!'],
    codeLabel: 'Immutable Grouping & Dedup',
    codeSnippet: `const unique = [...new Set(tags)];
const activeTitles = tasks.filter((t) => !t.done).map((t) => t.title);`,
    dryRunSteps: ['Pure transforms always return fresh references so UI diffing stays predictable.'],
    edgeCases: ['`[10, 2, 1].sort()` sorts lexicographically -> `[1, 10, 2]` without comparator `(a,b)=>a-b`!'],
    interviewPoints: ['Why is immutability crucial for React state updates?'],
    miniProjectIdea: 'Refactor a stateful mutating helper module into pure immutable ES module utilities.',
  },
  'fs-c-js-dom-events': {
    keyParts: [
      { label: 'Event Bubbling & Delegation', detail: 'Attach one listener on a parent container using e.target.closest() instead of 100s of listeners.' },
      { label: 'Debounce, Throttle & Abort', detail: 'Debounce waits for pause (search input); throttle caps rate (scroll); AbortController cancels stale fetches.' },
    ],
    cheatSheet: ['Always clean up event listeners and timers on teardown to prevent memory leaks'],
    codeLabel: 'Clean Debounce Helper',
    codeSnippet: `export function debounce<T extends (...a: never[]) => void>(fn: T, ms = 250) {
  let id: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => { clearTimeout(id); id = setTimeout(() => fn(...args), ms); };
}`,
    dryRunSteps: ['Rapid keystrokes reset the timer so only the final paused query triggers an API call.'],
    edgeCases: ['Race condition where slow request #1 overwrites fresh result from fast request #2!'],
    interviewPoints: ['Difference between debounce and throttle with concrete UI examples?'],
    miniProjectIdea: 'Build a live typeahead search cancelling obsolete requests with AbortController.',
  },
  'fs-cp-interactivity': {
    keyParts: [{ label: 'Checkpoint Goal', detail: 'Build interactive UI flows with state persistence, keyboard support, debounced search, and clean error states.' }],
    cheatSheet: ['Handle loading, empty, error, and success states for every async interaction'],
    codeLabel: '4 UI States Rule',
    codeSnippet: `// loading -> error (retry button) -> empty (CTA) -> data`,
    dryRunSteps: ['Eliminates blank screens and silent broken clicks.'],
    edgeCases: ['Double-clicking submit firing duplicate POST requests — disable button while busy!'],
    interviewPoints: ['How do you prevent race conditions in fast interactive search UIs?'],
    miniProjectIdea: 'Ship an interactive filterable Kanban/Task widget persisting cleanly in localStorage.',
  },
  'fs-c-npm': {
    keyParts: [
      { label: 'SemVer & Lockfiles', detail: '^1.2.3 (minor+patch), ~1.2.3 (patch only); commit lockfile (bun.lock / package-lock.json) for reproducible CI builds.' },
      { label: 'Scripts & Hygiene', detail: 'dev/build/lint/test scripts, dependencies vs devDependencies, auditing unused/vulnerable packages.' },
    ],
    cheatSheet: ['Use `npm ci` or `bun install --frozen-lockfile` in CI — never plain install!'],
    codeLabel: 'Dependency Inspection',
    codeSnippet: `npm audit --omit=dev
npm outdated`,
    dryRunSteps: ['Prevents surprise transitive dependency breaks on production builds.'],
    edgeCases: ['Missing lockfile causing "works on my machine, crashes in CI".'],
    interviewPoints: ['Difference between ^ and ~ in package.json and why lockfiles matter?'],
    miniProjectIdea: 'Audit a project’s deps, move build tools to devDependencies, and add frozen CI install.',
  },
  'fs-cp-external-packages': {
    keyParts: [{ label: 'Checkpoint Goal', detail: 'Integrate vetted external packages cleanly without bloating bundle size or breaking tree-shaking.' }],
    cheatSheet: ['Check bundle size, maintenance activity, TypeScript types, and license before installing'],
    codeLabel: 'Bundle Check',
    codeSnippet: `npx vite build # inspect largest chunks & split heavy libs with dynamic import()`,
    dryRunSteps: ['Keeps initial page load fast on 3G/4G mobile connections.'],
    edgeCases: ['Importing entire utility/icon barrel files defeating tree-shaking.'],
    interviewPoints: ['How do you evaluate whether to install a package vs write a 20-line helper?'],
    miniProjectIdea: 'Replace one heavy library or add lazy loading to drop main chunk size noticeably.',
  },
  'fs-c-git': {
    keyParts: [
      { label: 'Core Workflow', detail: 'Branches, stage/commit, diff/log, stash, merge vs rebase, cherry-pick, interactive conflict resolution.' },
    ],
    cheatSheet: ['Never force-push shared main/release branches; use `git push --force-with-lease` on feature branches'],
    codeLabel: 'Daily Safe Git Recovery',
    codeSnippet: `git status && git diff --staged
git reflog                     # recover "lost" commits safely!
git revert <bad_sha>           # safe undo on shared history`,
    dryRunSteps: ['git reflog acts as a safety net for accidental resets and rebases.'],
    edgeCases: ['Accidentally committing .env or secrets — rotate the key immediately!'],
    interviewPoints: ['Difference between git merge, git rebase, and git revert?'],
    miniProjectIdea: 'Practice creating a feature branch, resolving a deliberate merge conflict, and reverting cleanly.',
  },
  'fs-c-github': {
    keyParts: [
      { label: 'Collaborative Engineering', detail: 'Focused PRs (<300 lines), clear descriptions, code review etiquette, branch protection, status checks, Issues/Releases.' },
    ],
    cheatSheet: ['Good PR = Context + What changed + How tested + Screenshots for UI changes'],
    codeLabel: 'PR Description Template',
    codeSnippet: `## Why\n...\n## Changes\n- ...\n## Verification\n- [x] typecheck & build\n- [x] mobile tested`,
    dryRunSteps: ['Speeds up reviews and catches subtle bugs before reaching main.'],
    edgeCases: ['Mixing giant formatting diffs with logic fixes inside one unreadable PR.'],
    interviewPoints: ['What do you look for first when reviewing a teammate’s pull request?'],
    miniProjectIdea: 'Set up branch protection and required CI checks on one GitHub repository.',
  },
  'fs-cp-collaborative-work': {
    keyParts: [{ label: 'Checkpoint Goal', detail: 'Run a complete branch -> PR -> review -> CI pass -> squash merge -> tagged release workflow.' }],
    cheatSheet: ['Squash-merging keeps main history linear and revertible in 1 click'],
    codeLabel: 'Release Tag Flow',
    codeSnippet: `git tag -a v1.0.0 -m "Release v1.0.0" && git push origin v1.0.0`,
    dryRunSteps: ['Ties every deployed artifact cleanly back to an exact commit SHA.'],
    edgeCases: ['Merging untested hotfixes straight to main during incidents.'],
    interviewPoints: ['Describe how your team ships code safely without stepping on each other.'],
    miniProjectIdea: 'Tag a clean release on GitHub with changelog notes and passing CI badges.',
  },

  // Stage 5: TypeScript
  'fs-c-ts-core': {
    keyParts: [
      { label: 'Type System Power', detail: 'Strict mode, interfaces vs types, discriminated unions (exhaustive switch with `never`), generics `<T>`, `unknown` over `any`.' },
    ],
    cheatSheet: ['Discriminated unions eliminate impossible boolean flag combinations (loading + error + data)!'],
    codeLabel: 'Discriminated Union + Exhaustive Check',
    codeSnippet: `type AsyncState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; message: string };`,
    dryRunSteps: ['TypeScript guarantees `data` exists strictly inside `status === "success"` branches.'],
    edgeCases: ['Using `as SomeType` casts disables type safety and hides real runtime nulls!'],
    interviewPoints: ['Difference between `unknown` and `any`? `unknown` forces narrowing before access.'],
    miniProjectIdea: 'Convert one plain JS state module to strict TypeScript discriminated unions.',
  },
  'fs-c-ts-narrowing': {
    keyParts: [
      { label: 'Runtime Validation (Zod)', detail: 'TypeScript types vanish at runtime! Validate every API response, request body, env var, and localStorage read with Zod.' },
    ],
    cheatSheet: ['Single source of truth: `type User = z.infer<typeof UserSchema>;`'],
    codeLabel: 'Zod Safe Parse Pattern',
    codeSnippet: `import { z } from 'zod';
const TaskSchema = z.object({ id: z.string(), title: z.string().min(1), done: z.boolean() });
type Task = z.infer<typeof TaskSchema>;
const parsed = TaskSchema.safeParse(rawJson);`,
    dryRunSteps: ['Turns untrusted JSON into verified compile-time + runtime typed data without crashing.'],
    edgeCases: ['Assuming `await res.json() as Task` verifies shape — it does zero runtime checks!'],
    interviewPoints: ['Why is runtime validation like Zod still required when using TypeScript?'],
    miniProjectIdea: 'Validate environment variables and API payloads across one full-stack feature using Zod.',
  },
  'fs-c-ts-utility': {
    keyParts: [
      { label: 'Utility Types', detail: 'Partial, Required, Pick, Omit, Record, Readonly, ReturnType, Awaited, Parameters, satisfies.' },
    ],
    cheatSheet: ['Use `satisfies Config` to validate shape while keeping narrow literal types!'],
    codeLabel: 'Deriving Create/Update Payloads',
    codeSnippet: `type CreateTask = Omit<Task, 'id'>;
type PatchTask = Partial<Pick<Task, 'title' | 'done'>>;`,
    dryRunSteps: ['Keeps form/PATCH types automatically synced with the core entity model.'],
    edgeCases: ['Overly clever nested conditional types ruining IDE readability.'],
    interviewPoints: ['How do Pick, Omit, Partial, and Record prevent type drift?'],
    miniProjectIdea: 'Refactor duplicated DTO interfaces using Pick/Omit/Partial/satisfies.',
  },

  // Stage 6: React
  'fs-c-react-hooks': {
    keyParts: [
      { label: 'Core Hooks & Rules', detail: 'useState (functional updates), useEffect (external sync ONLY + cleanup), useMemo/useCallback (perf only when measured), stable list keys.' },
    ],
    cheatSheet: ['Never use array index as key on reorderable/filterable lists!', 'Compute derived state during render — don’t mirror it in useEffect!'],
    codeLabel: 'Functional Update + Effect Cleanup',
    codeSnippet: `useEffect(() => {
  const ctrl = new AbortController();
  loadData(ctrl.signal);
  return () => ctrl.abort();
}, [query]);`,
    dryRunSteps: ['Cancels outdated fetches automatically when query changes or component unmounts.'],
    edgeCases: ['Missing dependency in useEffect creates subtle stale-closure bugs.'],
    interviewPoints: ['When should you NOT use useEffect? Derived state, event handlers, transforming props.'],
    miniProjectIdea: 'Build a reusable debounced search hook + live API list with AbortController cleanup.',
  },
  'fs-c-react-forms-context': {
    keyParts: [
      { label: 'Forms, Context & Custom Hooks', detail: 'Controlled inputs, validation UX, Context for low-frequency globals (theme/auth), custom hooks to reuse stateful logic cleanly.' },
    ],
    cheatSheet: ['Avoid putting fast-changing state in a giant root Context (re-renders whole tree!)'],
    codeLabel: 'Focused Custom Hook Pattern',
    codeSnippet: `export function useToggle(initial = false) {
  const [open, setOpen] = useState(initial);
  return { open, toggle: () => setOpen((v) => !v), setOpen } as const;
}`,
    dryRunSteps: ['Encapsulates reusable state logic cleanly without wrapper component hell.'],
    edgeCases: ['Re-rendering massive forms on every keystroke instead of isolating field state or RHF.'],
    interviewPoints: ['Compare Context API vs Zustand vs Server-State caches (TanStack Query).'],
    miniProjectIdea: 'Build an accessible validated modal form backed by a clean custom hook.',
  },
  'fs-c-react-patterns': {
    keyParts: [
      { label: 'Composition & Resilience', detail: 'Component composition (children/slots), Error Boundaries (prevent white-screen crashes), Suspense lazy boundaries, accessible focus management.' },
    ],
    cheatSheet: ['Prefer `children` composition over passing 15 boolean config props!'],
    codeLabel: 'Route-Level Lazy + Suspense',
    codeSnippet: `const SettingsPage = lazy(() => import('./pages/SettingsPage'));
// <Suspense fallback={<Loader />}><SettingsPage /></Suspense>`,
    dryRunSteps: ['Splits heavy pages into separate JS chunks downloaded only when visited.'],
    edgeCases: ['Error Boundaries do NOT catch async promise rejections or event-handler throws.'],
    interviewPoints: ['How do you prevent one broken widget from crashing an entire React app?'],
    miniProjectIdea: 'Wrap app routes with an ErrorBoundary + Suspense fallback + keyboard-accessible Modal.',
  },
  'fs-c-tailwind-css': {
    keyParts: [
      { label: 'Utility-First Craft', detail: 'Consistent spacing/color scale, responsive prefixes (sm/md/lg/xl), dark mode variants, focus-visible rings, reusable Primitive components.' },
    ],
    cheatSheet: ['Extract repeated long class strings into React components (PrimaryButton, SurfaceCard) — not @apply sprawl!'],
    codeLabel: 'Reusable Responsive Layout Class',
    codeSnippet: `<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 min-w-0" />`,
    dryRunSteps: ['Mobile 1-col -> tablet 2-col -> desktop 4-col with safe truncation support.'],
    edgeCases: ['Dynamic string interpolation like ``bg-${color}-500`` breaks Tailwind purge — use static lookup maps!'],
    interviewPoints: ['Why do dynamically constructed Tailwind class names disappear in production builds?'],
    miniProjectIdea: 'Create a cohesive Primitive library (Card, Field, Button, Modal) with consistent dark mode.',
  },
  'fs-cp-frontend-apps': {
    keyParts: [{ label: 'Checkpoint Goal', detail: 'Build a complete multi-view React + TS + Tailwind SPA with forms, filters, loading/error states, and mobile polish.' }],
    cheatSheet: ['Zero TS errors | Accessible dialogs | Persisted state | Responsive 360px–1440px'],
    codeLabel: 'Release Check',
    codeSnippet: `# tsc --noEmit && vite build`,
    dryRunSteps: ['Catches strict type bugs and broken imports before deploying.'],
    edgeCases: ['Forgetting mobile viewport testing on tables, charts, and long modals.'],
    interviewPoints: ['Walk through your React component architecture and state flow for a real app.'],
    miniProjectIdea: 'Ship a multi-page productivity or AI workspace frontend with live search and dark mode.',
  },

  // Stage 7: Frontend engineering
  'fs-c-fe-architecture': {
    keyParts: [
      { label: 'SPA Architecture', detail: 'Client-side routing, route guards, code splitting, offline cache (IndexedDB), sync queue for flaky networks.' },
    ],
    cheatSheet: ['Never lose user input on offline failure — persist drafts locally & queue retries!'],
    codeLabel: 'Offline Mutation Queue Concept',
    codeSnippet: `// Optimistic UI update -> save IndexedDB -> sync API when online -> reconcile conflict`,
    dryRunSteps: ['App feels instant even on spotty mobile networks.'],
    edgeCases: ['Stale chunk hash errors after deploy (handle `vite:preloadError` reload once safely!).'],
    interviewPoints: ['How do you design a React app to stay usable offline and recover gracefully?'],
    miniProjectIdea: 'Implement optimistic updates + offline retry queue with toast status.',
  },
  'fs-c-fe-state-data': {
    keyParts: [
      { label: 'Server State vs Client State', detail: 'Keep UI toggles in React state; manage server cache (freshness, dedup, retries, invalidation, optimistic rollback) with TanStack Query or clean sync stores.' },
    ],
    cheatSheet: ['Always snapshot previous cache state before optimistic updates so errors roll back cleanly!'],
    codeLabel: 'Optimistic Update + Rollback Flow',
    codeSnippet: `// 1. Save prev  2. Patch UI immediately  3. PATCH server  4. On catch -> restore prev + show error`,
    dryRunSteps: ['Instant snappy checkboxes with guaranteed consistency if the API fails.'],
    edgeCases: ['Showing outdated cached data after user signs out or switches accounts (always clear cache on logout!).'],
    interviewPoints: ['Explain optimistic updates and how you handle failure rollback safely.'],
    miniProjectIdea: 'Add optimistic check/toggle mutations with clean rollback on simulated 500 error.',
  },
  'fs-c-fe-perf-pwa': {
    keyParts: [
      { label: 'Core Web Vitals & PWA', detail: 'LCP (<2.5s), INP (<200ms), CLS (<0.1), lazy routes, asset compression, Service Worker manifest, installability.' },
    ],
    cheatSheet: ['Lazy-load heavy charts, editors, and rarely visited routes to slash initial JS'],
    codeLabel: 'Key Web Vitals Targets',
    codeSnippet: `# LCP <= 2.5s | INP <= 200ms | CLS <= 0.10`,
    dryRunSteps: ['Focuses optimization efforts on what users actually feel.'],
    edgeCases: ['Aggressive Service Worker caching serving stale broken HTML after new deploys.'],
    interviewPoints: ['How do you diagnose and cut a React SPA’s initial bundle size by 50%?'],
    miniProjectIdea: 'Split heavy routes, optimize images, and hit 90+ Lighthouse Performance/PWA scores.',
  },
};
