# Progress

## Done
- Supabase login and per-user study tracking
- Shared semester catalog with admin and member roles; classmates join by invite code without copying course or chapter data
- Existing private course lists migrate into a group for their current owner, preserving chapter IDs and completed chapter state
- Separate progress rows keep each student's completion private and begin new group members at 0%
- Private per-chapter notes support text, links, and images in a private Supabase Storage bucket
- Course and chapter Google Drive resource links; admins can edit catalog entries and archive them without deleting progress/notes
- Responsive styling and documented Supabase, local, and deployment setup
- `npm run build`, `npm run lint`, and `git diff --check` pass
- Verified the semester invite flow with a second account; the joined account started at 0% with separate progress
- Fast-forward merged to `master`; the deployed Netlify page serves the new production asset bundle
- User confirmed the private notes/progress checks work with a second account
- Added admin controls for custom class codes, editing resources, restoring archives, and safe deletion of unused courses
- Added a Study next recommendation, personal daily streak recording, and mobile/accessibility improvements
- Added and applied `supabase/migrations/20261216_admin_study_flow.sql` for custom invite codes, guarded course deletion, and private study days
- Added per-student exam dates and chapter-per-day plans, with countdowns shown on each course and an optional migration at `supabase/migrations/20261216_course_exam_plans.sql`
- User reviewed the local preview and confirmed the update works
- `npm run build`, `npm run lint`, and `git diff --check` pass

## Next
- Apply `supabase/migrations/20261216_course_exam_plans.sql` in Supabase, then preview the exam countdown and daily targets locally
- Push and publish after the user approves the preview

## Later
- Study next card, exam countdown, quick-log/streak, class progress view, and offline support

## Last session
- 2026-12-16: added per-course exam countdowns and private daily chapter targets on `codex/exam-planning`
