# CareerOS

**Every Skill. Every Project. Every Achievement. One Journey.**

CareerOS is a private, single-owner personal career development operating system built with React, TypeScript, Vite, Tailwind CSS, Express, Drizzle ORM, Cloud SQL for PostgreSQL, Firebase Authentication (Google Sign-In), and server-side Google Gemini AI (`@google/genai`).

## Included Modules

1. **Career Dashboard** — Real-time KPIs, weekly goal progress, 7-day stacked effort chart, active goals, upcoming targets, and clearly separated recent activities vs. achievements.
2. **Career Timeline** — Filterable chronological record across all career events.
3. **Insights & Analytics** — Weekly, monthly, quarterly, and annual reports derived strictly from persisted PostgreSQL records.
4. **Learning Tracker** — Courses, books, workshops, status tracking, and study session logs.
5. **Skills Intelligence** — Competency stages, assessment history, evidence links, and linked projects.
6. **Project Portfolio** — Tech stack, GitHub/live URLs, milestones, progress updates, testing notes, challenges, and outcomes.
7. **Daily Activity Journal** — Daily work logs with offline draft queuing and idempotent server sync.
8. **Achievement Journal** — Certificates, hackathons, awards, workshops, recognitions, and credential IDs.
9. **Career Opportunities** — Internships, jobs, eligibility, deadlines, applications, interview dates, and outcomes.
10. **Communication Development** — English speaking, GD, JAM, seminars, presentations, mock interviews, confidence ratings, and feedback.
11. **Networking Manager** — Mentors, peers, recruiters, outreach records, and follow-up scheduling.
12. **Knowledge Vault** — Notes, PDF references, source URLs, tags, pinning, and search.
13. **Career Goals & Roadmaps** — Priorities, target dates, and milestones that auto-calculate completion percentages.
14. **Resume & Document Manager** — Versioned resumes with real DOCX download and print-ready PDF export.
15. **AI Career Assistant** — Grounded progress summaries, skill-gap analysis, project documentation drafts, resume bullet drafts, and job-description comparisons via secure server-side Gemini API endpoints.
16. **Profile, Privacy & Audit** — Bio, education CRUD, light/dark themes, full JSON data export, audit log viewer, and permanent account deletion.

## Data Integrity

- No fabricated dashboard statistics, fake streaks, or sample achievements are preloaded.
- Activities remain strictly separate from verified achievements, and learning completion remains separate from demonstrated skill proficiency.
- AI outputs are stored as drafts and never modify user records automatically.

## REST API

All endpoints live under `/api/v1` and require a valid Firebase ID token (`Authorization: Bearer <token>`). An OpenAPI 3.1 summary is available at `GET /api/v1/openapi.json`.

## Running Locally

```bash
npm install
cp .env.example .env   # fill in SQL_* and GEMINI_API_KEY
npx drizzle-kit push --config=src/db/drizzle.config.ts
npm run dev
```

## Installing as Mobile App (PWA)

CareerOS ships with `public/manifest.webmanifest` and `public/sw.js`. On Android Chrome, tap **Install App** in the header (or browser menu > Add to Home screen). On iOS Safari, tap **Share > Add to Home Screen**.

## Building an Installable Android APK with Capacitor

Because Android Gradle compilation requires the Android SDK & JDK, build the APK on your local workstation using `capacitor.config.ts`:

```bash
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap sync android
npx cap open android
```

In Android Studio:
1. Wait for Gradle sync to finish.
2. Add your app icon/splash assets and verify `android/app/src/main/res`.
3. Select **Build > Build Bundle(s) / APK(s) > Build APK(s)** for a debug APK, or **Generate Signed Bundle / APK** for a release APK.
4. For production API calls from the APK, point requests to your deployed HTTPS backend URL.
