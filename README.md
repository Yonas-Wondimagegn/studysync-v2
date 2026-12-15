# StudySync

StudySync is a shared semester course catalog with private study tracking. Classmates join the same catalog, so course and chapter edits are shared. Each student's completion status, notes, and note images remain private.

## Local setup

1. Install Node.js and npm, clone the repository, then run `npm install`.
2. In Supabase, create a project and run [`supabase/schema.sql`](supabase/schema.sql) for a brand new database. Skip this when upgrading the existing StudySync database.
3. For an existing StudySync database, create a **private** Storage bucket named `note-images` in Supabase → Storage. Set its file limit to 5 MB and allowed MIME types to `image/png`, `image/jpeg`, and `image/webp`.
4. In Supabase → SQL Editor, run [`supabase/migrations/20261216_shared_semester_catalog.sql`](supabase/migrations/20261216_shared_semester_catalog.sql) once. It creates the shared catalog and private progress/notes tables, then migrates existing courses into private owner groups while preserving their chapter IDs and completion state.
5. Create `.env.local` beside `package.json` with your Supabase project URL and **publishable** key:

   ```text
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
   ```

   Never put a Supabase secret or `service_role` key in the browser app or GitHub. `.env.local` is ignored by Git.

6. Run `npm run dev` and open the local URL Vite prints. A new user can enter a class invite code or create a semester. The first existing account gets a private migrated semester; the admin invite code is displayed in the app.

## Sharing and privacy

- Share the semester invite code with classmates. Joining only adds a membership link; it does not copy course data or progress.
- Catalog admins can add, rename, archive courses and chapters, and set a Drive folder URL. Archiving hides shared content without deleting students' notes or progress.
- Students can open resource links and mark chapters complete. Progress rows are created only when a student marks a chapter, so a new member starts at 0%.
- Chapter notes and uploaded images are private to their author. The `note-images` bucket must stay private; signed URLs are used to display images.
- Google Drive controls access to the linked documents. Set the shared folders to “Anyone with the link can view” if every class member should be able to open them.

## Build and hosting

- `npm run build` creates the production site in `dist/`.
- For Netlify, use build command `npm run build` and publish directory `dist`.
- Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the host environment. Add the deployed domain to Supabase Authentication's allowed redirect URLs.
- Test with two accounts: join using the invite code, verify catalog updates are shared, and verify progress and notes stay private.

## Stack

React, TypeScript, Vite, and Supabase.
