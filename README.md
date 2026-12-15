# StudySync

StudySync is a study tracker. Create an account, add courses and chapters, mark chapters complete, and see progress weighted by course credit hours. Signed-in students can also publish course outlines to a shared library and import them into their own accounts.

## Run locally

Requirements: Node.js and npm.

1. Clone this repository and run `npm install`.
2. Create a new Supabase project.
3. In the new project's Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql). If your database already has the StudySync tables and policies, don't run this setup script again.
4. To enable the shared Course Library, run [`supabase/migrations/20261216_course_library.sql`](supabase/migrations/20261216_course_library.sql) once in the SQL Editor. Existing course progress stays private; publishing shares only a copied outline.
5. Create `.env.local` beside `package.json` with your project URL and **publishable** key:

   ```text
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
   ```

   These values are used by the browser app. Never put a Supabase `service_role` or secret key in this file or in frontend code. `.env.local` is ignored by Git.

6. Start the development server with `npm run dev` and open the local URL it prints.

## Supabase setup

The schema enables row-level security on courses and chapters. Each row is associated with its owner, and policies restrict access to the signed-in user's rows. The chapter foreign key also ensures a chapter belongs to a course owned by the same user. The library migration lets signed-in users read published outlines; authors can manage only their own templates. Importing copies the outline into the importing student's private course and starts progress at zero. Do not disable these policies for a public deployment.

Configure email confirmation and allowed redirect URLs in Supabase Authentication settings to match the domains where you host the app. Use a real email provider before inviting other people; the built-in test mail service is rate limited.

## Build and deploy

- `npm run build` creates the production site in `dist/`.
- For Netlify, set the build command to `npm run build` and publish directory to `dist`.
- Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the hosting provider's environment variables, then redeploy after changing them.
- Add the deployed site URL to Supabase's allowed redirect URLs and test account creation, sign-in, sign-out, and data separation with two accounts before sharing the link.

## Stack

React, TypeScript, Vite, and Supabase.
