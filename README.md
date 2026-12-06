# Coached by Curbs

Jerry Zhang's self-coaching app: daily weigh-ins, weekly averages with coaching notes, lifts with form videos and history, training split, meal plan and macro targets. Installable on a phone home screen.

- **Frontend:** Vite + React + TypeScript, Tailwind CSS v4, Framer Motion
- **Data and sign-in:** Supabase (every table is locked to the owner's email by row-level security)
- **Hosting:** Vercel, which deploys every push to `main`

## Run locally

```bash
npm install
npm run dev
```

## Weekly status rules

A week (Sunday–Saturday) counts once it has 4+ weigh-ins. Its average is compared with the last complete week:

| Change | Status |
|---|---|
| more than 0% | Gaining |
| −1% or more | Too fast |
| −0.5% to −1% | On track |
| under 0.5% lost, previous week also under 0.5% | Stalled 2 wks: adjust |
| under 0.5% lost | Slow: watch |
