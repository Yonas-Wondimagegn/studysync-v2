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
- Apply the Course Library migration in Supabase, then review publishing and importing with two accounts

## Problems
- The Course Library requires `supabase/migrations/20261216_course_library.sql` to be run once in the Supabase SQL Editor

## Last session
- 2026-12-16: built the shared Course Library and import flow
