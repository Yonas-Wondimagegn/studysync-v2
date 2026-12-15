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

## Next
- Apply `supabase/migrations/20261216_shared_semester_catalog.sql` in the Supabase project after creating the private `note-images` bucket
- Review the local app with the existing account, then test invite/join, shared catalog edits, independent progress, and private notes with a second account
- After the user approves the preview, merge or deploy the staging branch to production

## Later
- Study next card, exam countdown, quick-log/streak, class progress view, and offline support

## Last session
- 2026-12-16: replaced copy-based course library with shared semester catalog, personal progress, private notes, and resources
