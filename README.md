# StudySync

StudySync is a shared semester course catalog with private study tracking. Classmates join the same catalog, so course and chapter edits are shared. Each student's completion status, notes, and note images remain private.

## Local setup

1. Install Node.js and npm, clone the repository, then run `npm install`.
2. In Supabase, create a project and run [`supabase/schema.sql`](supabase/schema.sql) for a brand new database. Skip this when upgrading the existing StudySync database.
3. For an existing StudySync database, create a **private** Storage bucket named `note-images` in Supabase → Storage. Set its file limit to 5 MB and allowed MIME types to `image/png`, `image/jpeg`, and `image/webp`.
4. In Supabase → SQL Editor, run [`supabase/migrations/20261216_shared_semester_catalog.sql`](supabase/migrations/20261216_shared_semester_catalog.sql) once. It creates the shared catalog and private progress/notes tables, then migrates existing courses into private owner groups while preserving their chapter IDs and completion state.
5. To enable custom class codes, safe deletion of unused courses, and daily streaks, run [`supabase/migrations/20261216_admin_study_flow.sql`](supabase/migrations/20261216_admin_study_flow.sql) after the shared catalog migration.
6. To enable private exam dates and chapter-per-day plans, run [`supabase/migrations/20261216_course_exam_plans.sql`](supabase/migrations/20261216_course_exam_plans.sql) after the admin study flow migration.
7. To enable safe deletion of accidental, unused semesters, run [`supabase/migrations/20261216_delete_empty_semester.sql`](supabase/migrations/20261216_delete_empty_semester.sql).
8. To enable anonymous class progress totals, run [`supabase/migrations/20261216_class_progress.sql`](supabase/migrations/20261216_class_progress.sql). This adds per-semester opt-in and only returns totals after at least three classmates opt in.
9. Create `.env.local` beside `package.json` with your Supabase project URL and **publishable** key:

   ```text
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
   ```

   Never put a Supabase secret or `service_role` key in the browser app or GitHub. `.env.local` is ignored by Git.

10. Run `npm run dev` and open the local URL Vite prints. A new user can enter a class invite code or create a semester. The first existing account gets a private migrated semester; the admin can set a memorable code in Admin tools.

## Sharing and privacy

- Share the semester invite code with classmates. Joining only adds a membership link; it does not copy course data or progress.
- You can create multiple semesters and switch between them from the semester selector. Each semester has its own shared catalog and invite code; your progress, exam dates, and notes stay tied to your account.
- The semester owner can permanently delete an accidental semester only when no classmates have joined and there is no student progress or notes. Deleting also removes that semester's course catalog, invite code, and exam dates.
- Catalog admins can add and edit courses and chapters, set Drive folder URLs, and restore archived items. A course can be permanently deleted only while it has no progress or notes; otherwise archive it to keep student work safe.
- Students can open resource links and mark chapters complete. Progress rows are created only when a student marks a chapter, so a new member starts at 0%.
- The home view recommends the next unfinished chapter from the least-complete course. Completing a chapter records a private study day for the streak.
- Exam dates are private per student. Each course shows the countdown, unfinished chapter count, and a daily target based on the days remaining.
- Class progress is optional. Each student opts in separately for each semester; only anonymous chapter totals appear and only when at least three people opt in.
- After one successful online visit, the app shell and last saved course outline are available offline on that device. Chapter completion changes made offline queue per signed-in account and sync when internet returns. Notes, class totals, and admin edits require a connection.
- Chapter notes and uploaded images are private to their author. The `note-images` bucket must stay private; signed URLs are used to display images.
- Google Drive controls access to the linked documents. Set the shared folders to “Anyone with the link can view” if every class member should be able to open them.

## Build and hosting

- `npm run build` creates the production site in `dist/`.
- For Netlify, use build command `npm run build` and publish directory `dist`.
- Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the host environment. Add the deployed domain to Supabase Authentication's allowed redirect URLs.
- Test with two accounts: join using the invite code, verify catalog updates are shared, and verify progress and notes stay private.

## Stack

React, TypeScript, Vite, and Supabase.
