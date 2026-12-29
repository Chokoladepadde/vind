# Vind

A personal running coach, installed on the phone from the browser. The code is public, the data is not: everything about the runner lives in Supabase, behind a login.

**Never put in this repository:** passwords, the Supabase secret key, the Garmin key, or anyone's training data.

## Work on it

- `npm install`, then `npm run dev`. Without a server address the app keeps everything in the browser, and any email and password work ("wrong" fails on purpose).
- To see another day, run `localStorage['vind.dev.today'] = '2027-03-03'` in the browser console and reload. This is not part of the built app.
- `npm test` checks calculations, the training rules on 1,500 random runners, database rules, sign-in and offline use. `npm run build` checks types and builds.

## Where things are

- `src/core`: all calculations, without screens or storage. `plan.ts` builds the plan and holds the training rules, `coach.ts` the weekly review and Tailwind, `runner.ts` pain and illness, `change.ts` the alternatives when a session is changed.
- `src/data`: storage. A run logged without a connection waits on the phone and is sent later.
- `src/ui`: the screens.

## Set it up

### 1. Supabase

1. Create a project in an EU region, on a private account.
2. SQL Editor: paste all of `supabase/migrations/0001_foundation.sql` and run it once. Then do the same with `0002_plan.sql`.
3. Authentication, Users: add your user with email and password, and mark it as confirmed.
4. Authentication, sign-in settings: turn off new sign-ups, so nobody else can create a user.
5. Project settings, API keys: note the project URL (`https://….supabase.co`) and the **publishable** key. Leave the secret key where it is.

### 2. GitHub

1. Create an empty public repository on a private account. Pages needs a paid plan for private repositories.
2. Settings, Pages: choose **GitHub Actions** as the source.
3. Settings, Secrets and variables, Actions, **Variables**: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY`. Both are public by design.
4. Push to `main`. The tests run first, then the app is published.

### 3. Phone

Open the address in Safari, choose Share, then Add to Home Screen.
