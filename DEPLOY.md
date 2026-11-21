# THE BENCH: How to deploy

The game is a static site. Vercel runs `npm run build` and serves the `dist/` folder. `vercel.json` already sets the build command, the output folder and the security headers, so you do not need to change any settings in the Vercel dashboard.

## Before you start

- A GitHub account and a Vercel account. Sign up to Vercel with GitHub; it is the easiest way.
- Node 22.18 or later on your PC (`node -v`).
- The build passes on your PC:

```powershell
npm ci
```

```powershell
npm test
```

```powershell
npm run build
```

If `npm run build` fails here, it will also fail on Vercel. Fix it first.

## Step 1: Put the project on GitHub

This folder is not a Git repository yet.

**With GitHub Desktop** (the folder is already in `Documents\GitHub`):

1. File → Add local repository → choose `courtroom-game`.
2. GitHub Desktop says it is not a repository. Click **create a repository**.
3. Make the first commit.
4. Click **Publish repository**. Choose public or private (both work with Vercel).

**Or in the terminal:**

```powershell
git init
```

```powershell
git add .
```

```powershell
git commit -m "First commit"
```

Then create an empty repository on github.com (no README), and run the two commands GitHub shows you (`git remote add origin …` and `git push -u origin main`).

Check that `.gitignore` keeps `node_modules/`, `dist/` and `src/generated/` out of the repository. It already does. Commit `package-lock.json`, because Vercel runs `npm ci`, which needs it.

## Step 2: Import the project in Vercel

1. Go to vercel.com → **Add New… → Project**.
2. Choose the `courtroom-game` repository and click **Import**. If you do not see it, click **Adjust GitHub App Permissions** and give Vercel access to that repository.
3. Framework preset: Vercel detects **Vite**. Leave the build settings as they are; `vercel.json` overrides them anyway.
4. Click **Deploy**. The first build takes about a minute.

You get a URL such as `courtroom-game-xxxx.vercel.app`.

## Step 3: Set the Node version

`package.json` asks for Node 22.18 or later. In the Vercel project: **Settings → Build and Deployment → Node.js Version**, choose **24.x** (or 22.x), and redeploy if you changed it.

If the build log says it cannot run `scripts/build-cases.ts`, the Node version is too old. This setting fixes it.

## Step 4: Check the live site

1. Open the URL. Play the tutorial case to the first ruling.
2. Open DevTools (F12) → Console. There must be no red errors, and no "Content Security Policy" warnings.
3. Check the security headers:

```powershell
curl.exe -sI https://YOUR-URL.vercel.app
```

You should see `content-security-policy`, `x-content-type-options: nosniff`, `referrer-policy: no-referrer` and `permissions-policy`.

4. Open the site on your phone. Saves are kept in the browser, so each device has its own progress.

## Every update after that

- Push to `main`: Vercel builds and publishes it as the live site.
- Push to any other branch, or open a pull request: Vercel builds a **preview** URL and posts it on the pull request. Use this to test a change before it goes live.
- A bad deploy: in Vercel → **Deployments**, open the last good one and click **Promote** (or **Instant Rollback**).

## Optional

- **Your own domain:** Settings → Domains → add it, then add the DNS record that Vercel shows at your domain registrar.
- **Without GitHub (quick test):** install the Vercel CLI with `npm i -g vercel`, run `vercel` in the project folder for a preview, and `vercel --prod` to publish. The CLI makes a `.vercel` folder; it is already in `.gitignore`.

## If the build fails

| Message in the build log | Cause | Fix |
|---|---|---|
| `npm ci` … lock file | `package-lock.json` is missing or out of date | Run `npm install` on your PC, commit the lock file |
| An error with a case file and line number | The case validator found a problem | Run `npm run cases` on your PC and fix what it reports |
| A TypeScript error | Type check failed | Run `npm run typecheck` on your PC |
| `Unknown file extension ".ts"` | Node is too old | Step 3 |

Sources: [Vercel: Vite on Vercel](https://vercel.com/docs/frameworks/vite) · [Vite: deploying a static site](https://v6.vite.dev/guide/static-deploy)
