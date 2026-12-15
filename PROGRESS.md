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
- On local feature branch, added admin controls for custom class codes, editing resources, restoring archives, and safe deletion of unused courses
- Added a Study next recommendation, personal daily streak recording, and mobile/accessibility improvements
- Added `supabase/migrations/20261216_admin_study_flow.sql` for custom invite codes, guarded course deletion, and private study days
- `npm run build`, `npm run lint`, and `git diff --check` pass for the local feature branch

## Next
- Apply `supabase/migrations/20261216_admin_study_flow.sql` in Supabase before reviewing the local feature branch
- Review admin editing, code updates, archive/restore, safe deletion, streak, and mobile layout locally
- Push or merge the feature after the user approves the preview

## Later
- Study next card, exam countdown, quick-log/streak, class progress view, and offline support

## Last session
- 2026-12-16: merged the shared catalog release to `master` and verified the production asset is live on Netlify
