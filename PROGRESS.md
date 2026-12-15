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
- User confirmed the exam countdown and daily chapter plan work on the live site
- On `codex/multi-semester`, added a create-another-semester form and clearer semester selector labels with course counts and role
- Added owner-only deletion for a semester only when it has no other members, progress, or notes; added `supabase/migrations/20261216_delete_empty_semester.sql`
- User reviewed the local preview and confirmed multi-semester and safe deletion work
- Fast-forward merged to `master`; verified Netlify serves the updated app bundle
- `npm run build`, `npm run lint`, and `git diff --check` pass

## Next
- Run `supabase/migrations/20261216_class_progress.sql` in Supabase SQL Editor, then verify anonymous totals with at least three opt-in accounts and test offline chapter updates in the browser.
- After the user reviews the local preview, commit/push and deploy only when asked.

## Later
- Quick-log improvements

## Last session
- 2026-12-16: published multi-semester creation and guarded empty-semester deletion to `master` and Netlify
- 2026-12-16: added opt-in class aggregates with a three-person minimum and offline app shell/course cache with queued progress sync on `codex/class-progress-offline`; Supabase migration and browser verification remain
