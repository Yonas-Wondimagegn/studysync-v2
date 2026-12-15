# Progress

## Done
- Supabase schema with per-user row-level security and login
- Course and chapter tracking with progress weighted by credit hours
- Loading, save, and error feedback for authentication and course actions
- Chapter rename/delete controls, accessible progress descriptions, and responsive styling
- Setup and deployment documentation
- Added a Course Library view with outline previews, publish/update/unpublish actions, and one-click import
- Imports create a student's own course and unchecked chapters; progress remains private
- Added a Supabase migration with row-level security for published outlines and transactional publish/import functions

## Next
- Apply the Part B patch and migration, then review invite/import, resources, and private notes with two accounts

## Problems
- The Part B patch and `studysync_templates_migration.sql` were not present in the project, Downloads, or /tmp

## Last session
- 2026-12-16: pushed the local baseline to `codex/partb-baseline-20261216`; build and lint pass
