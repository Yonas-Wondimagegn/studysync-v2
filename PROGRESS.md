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

## Next
- Test note privacy and image uploads with two accounts
- Build the “Study next” home card

## Later
- Study next card, exam countdown, quick-log/streak, class progress view, and offline support

## Last session
- 2026-12-16: merged the shared catalog release to `master` and verified the production asset is live on Netlify
