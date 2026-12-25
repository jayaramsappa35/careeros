# CareerOS — Stage-Wise 5-Track LMS Progress

This file honestly tracks what is implemented, verified, partially expanded, or not yet automated in CareerOS.

## Implemented Features

### 1. Five Permanent Learning Tracks (`/lms`)
Seeded idempotently into normalized PostgreSQL catalog tables (`career_tracks`, `career_stages`, `curriculum_modules`, `curriculum_topics`, `curriculum_subtopics`, `lessons`, `assessments`):

| Track Slug | Title | Stages | Modules | Topics | Subtopics | Lessons | Quiz Questions |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `ai-engineering` | AI Engineering | 4 | 4 | 6 | 12 | 12 | 8 |
| `mern-fullstack` | Full-Stack Development & MERN | 3 | 3 | 3 | 6 | 6 | 3 |
| `dsa-cpp` | Data Structures & Algorithms (C++) | 3 | 3 | 3 | 6 | 6 | 3 |
| `english-communication` | English Communication & Professional Development | 2 | 2 | 2 | 4 | 4 | 2 |
| `essential-ai-concepts` | Essential AI Concepts | 2 | 2 | 2 | 4 | 4 | 2 |
| **Total** | | **14** | **14** | **16** | **32** | **32** | **18** |

> **Honest scope note**: Every represented topic includes deep structured content (objectives, prerequisites, concept explanation, syntax examples, practice exercises, coding assignments, mini-project, completion & mastery criteria, resources, common mistakes, revision questions). The catalog currently ships with 16 deeply structured topics as a production seed foundation rather than an exhaustive multi-hundred-problem textbook/LeetCode bank. The existing 12-phase AI Engineer Roadmap (`/curriculum`) remains intact alongside `/lms`.

### 2. Strict 8-Status Progress Engine
Implemented identically on backend (`src/server/lmsRoutes.ts`), shared engine (`src/data/lms/index.ts`), and offline fallback (`src/lib/localLmsApi.ts`):
- `Not Started`
- `Learning`
- `Practice Pending`
- `Assessment Pending`
- `Completed`
- `Mastered`
- `Needs Revision`
- `On Hold`

Topics are **never** marked `Completed` or `Mastered` simply for opening or reading. `Mastered` requires passing assessment (>=70%) + attached practical evidence (or all lessons + practice + evidence if no quiz exists) with no pending revision.

### 3. Specialized Track Workspaces (`TopicDetailModal`)
- **DSA (C++)**: Includes algorithm pseudocode, complete C++ implementation, step-by-step dry run, time/space complexity, edge cases, and coding attempt logger (Easy/Medium/Hard, outcome, URL/code, mistake summary, duration).
- **English Communication**: Includes speaking exercise, random topic prompt cycler, vocabulary bank, grammar focus, presentation task, fluency self-rating (1–5), grammar feedback notes, and saved vocabulary log.
- **Assessment Engine**: Interactive topic quiz graded server-side (and mirrored in offline IndexedDB), tracks attempt history & mistakes, allows retakes, and automatically schedules a spaced revision task (`revision_records`) when score < 70%.
- **Evidence & Mini-Projects**: Distinguishes `Self-Reported`, `Submitted Evidence`, and `Verified Achievement`. Attachments without a proof URL are forced to `Self-Reported`.

### 4. Exact Resume Checkpoint, Daily Planner & Hourly Check-In Linking
- **Exact Resume Checkpoint**: Persisted in `user_curriculum_preferences` and surfaced in the top banner on `/lms`.
- **Configurable 5-Track Daily Plan**: Users allocate minutes across AI Engineering, MERN, DSA, Communication, Essential AI, Revision, and Project work; generates prerequisite-aware tasks persisted to `daily_plans`.
- **Hourly Check-In Integration**: Optional `linkedTrackSlug` and `linkedTopicSlug` selectors in `HourlyCheckInModal`, validated via Zod and persisted in `hourly_check_ins`.

### 5. Analytics (`LmsAnalyticsView`)
Computed exclusively from real checkpoint, exercise, assessment, evidence, and revision records (zero hardcoded completion percentages):
- Overall & per-track completion and mastery %.
- Stage-wise completion table.
- DSA difficulty distribution (`Easy` / `Medium` / `Hard`) and solved count.
- Assessment score trend chart.
- Evidence verification breakdown (`Self-Reported` / `Submitted Evidence` / `Verified Achievement`).
- Communication fluency average, vocabulary count, and speaking session count.

### 6. Relational Database & Offline Resilience
- **14 new PostgreSQL tables** pushed to Cloud SQL (alongside 36 existing CareerOS tables): `career_tracks`, `career_stages`, `curriculum_modules`, `curriculum_topics`, `curriculum_subtopics`, `lessons`, `learning_checkpoints`, `learning_tasks`, `exercise_attempts`, `assessments`, `assessment_attempts`, `revision_records`, `daily_plans`, `user_curriculum_preferences`.
- **2 additive columns** on `hourly_check_ins`: `linked_track_slug`, `linked_topic_slug`.
- **Offline IndexedDB fallback**: `src/lib/localLmsApi.ts` wired into `src/lib/localApi.ts`, using `offlineDb.localKV` with `clientMutationId` deduplication so `/lms` continues working offline, on static hosts, and inside the Android Capacitor APK without `Failed to fetch` errors.

## Known Limitations & Future Expansion
- **Catalog depth**: Expand each of the 5 tracks with additional modules, multi-difficulty coding sets (50–150+ DSA problems), and multi-question stage-level exams.
- **External verification**: `Verified Achievement` is currently user-selectable when a proof URL is provided; true third-party/mentor verification workflows (e.g., GitHub webhook or reviewer sign-off) are not yet built.
- **Code execution sandbox**: C++/JS/Python submissions are stored with outcome self-tracking and notes; live in-browser/containerized test-case execution is not yet integrated.
- **Audio recording**: Communication speaking lab captures fluency ratings, grammar notes, and vocabulary; in-app audio recording/transcription is not yet added.
- **Existing `learning_tasks` table**: Provisioned in PostgreSQL schema for granular per-task scheduling; currently topic tasks are derived from checkpoint state and `daily_plans`.
