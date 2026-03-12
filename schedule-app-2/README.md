# Schedule Creator

A retail employee schedule generator that optimizes shift assignments with fair weekend rotation.

## Features

- **Employee roster management** — Add/remove employees, set full-time or part-time with configurable days per week
- **Per-day shift restrictions** — Lock employees to Open only or Close only on specific days
- **Fair weekend rotation** — Automatically cycles who gets Saturday + Sunday off each week
- **Smart scheduling** — Balances opens vs closes across employees, enforces staffing minimums
- **Manual overrides** — Click any cell to force a specific shift assignment
- **Staffing rules**: 3 openers on Mon/Fri/Sat, 2 openers other days, always exactly 2 closers

## Quick Start (Local Development)

```bash
npm install
npm run dev
```

Then open http://localhost:5173

## Deploy to Vercel (Free)

### Option A: GitHub + Vercel (recommended)

1. Create a GitHub account if you don't have one: https://github.com
2. Install Git on your computer: https://git-scm.com/downloads
3. Open a terminal in this project folder and run:

```bash
git init
git add .
git commit -m "Initial commit"
```

4. Create a new repository on GitHub (click the + button → New repository)
5. Follow GitHub's instructions to push your code:

```bash
git remote add origin https://github.com/YOUR_USERNAME/schedule-creator.git
git branch -M main
git push -u origin main
```

6. Go to https://vercel.com and sign in with your GitHub account
7. Click "Add New Project" → Import your `schedule-creator` repository
8. Click "Deploy" — Vercel auto-detects Vite and configures everything
9. Your site will be live at `https://schedule-creator-XXXX.vercel.app`

### Option B: Vercel CLI (one command)

```bash
npm install -g vercel
vercel
```

Follow the prompts and you're live.

### Custom Domain

In Vercel dashboard → your project → Settings → Domains → add your domain and update your DNS records as instructed.

## Deploy to Netlify (Alternative)

1. Push to GitHub (same steps as above)
2. Go to https://netlify.com → Sign in with GitHub
3. Click "Add new site" → "Import an existing project" → select your repo
4. Build command: `npm run build`
5. Publish directory: `dist`
6. Click Deploy

## Tech Stack

- React 18
- Vite 6
- No external UI libraries — pure React with inline styles
