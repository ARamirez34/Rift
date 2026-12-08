# ⚡ Rift: learn SQL by climbing the ranks

**Rift** is a gamified, mobile-first SQL trainer built to be more fun to open than Instagram.
You play quick 5-question sessions against a League-style dataset, earn XP and combos, keep a
daily streak, and climb from **Iron IV to Challenger**. Then you spend your XP on real-life rewards you set yourself.

**▶ Live:** https://rift-puce.vercel.app/ (works on iPhone, Android and desktop; installable to the home screen)

---

## Why I built it

I'm preparing for data internships, and SQL fluency comes from reps. Most courses are long and easy
to drop. Rift turns practice into a habit loop: short sessions, instant feedback, spaced repetition,
and a reward system tied to real-life treats. No sign-ups, no tracking; optional sync is a single serverless function.

## Features

| | |
|---|---|
| 🎮 **Sessions** | 5 questions, ~3 minutes. Every miss adds 2 more: an immediate **Redemption** retry later in the session, plus a fresh question on the same concept (capped at 15). |
| 📚 **Teaches from zero** | The first time a concept appears you get a <60-second lesson card with a mini table, the query and its result. |
| ❓ **5 question types** | Multiple choice · **Predict the output** (pick the result table) · **Spot the bug** (tap the broken line) · ⌨️ **Fill the blank** · ⌨️ **Write the query**. |
| ⌨️ **You actually type** | Every session includes at least one typed question. Your query runs in real **SQLite (WebAssembly)** in the browser and is graded on its *result*, so any correct query passes, not just one exact string. Typos get one free retry with a friendly error; typed answers earn +5 XP. A symbol bar helps with `* , ' = ;` on a phone, but keywords are yours to type. |
| 🧠 **Spaced repetition** | 5-box Leitner system: missed questions come back next session, mastered ones fade out to 21 days. Sessions mix reviews with new material. |
| 🏆 **Ranks** | Iron → Bronze → Silver → Gold → Platinum → Emerald → Diamond (with divisions IV–I) → Master → Grandmaster → Challenger, with promotion animations. |
| 🔥 **Streaks** | One session a day keeps it alive. Earn a **streak freeze** every 7 days (or buy one) so one missed day doesn't reset it. |
| 🏅 **Achievements** | First Blood, PENTAKILL (5 in a row), Flawless, Week Warrior, Unit Cleared and more. |
| 🎁 **Reward shop** | Define your own rewards ("30 min guilt-free Instagram") and price them in XP. Spending uses *spendable* XP and never lowers your rank (*lifetime* XP). |
| 🗺️ **Learning path** | Units unlock when you've seen every question and ≥80% of your latest answers are correct. 👑 when everything is in long-term memory. |
| 📊 **Stats** | Accuracy per unit, 14-day XP chart, streak history, achievements. |
| ☁️ **Sync** | Same progress and PIN on phone and computer. Enter your PIN on a new device and everything loads. Works offline and syncs when you're back; if two devices both changed, the copy with more XP wins. |
| 💾 **Backup** | Export/import progress as a file (iOS share sheet) or text. Also moves progress between devices. |
| 🔒 **PIN lock** | Optional 4–6 digit PIN with "remember me for 30 days". It's a privacy curtain, salted + hashed with PBKDF2. |
| ✨ **Feel** | Combo counter, floating XP, confetti, iOS haptics (iOS 18+), optional synthesized sound. Works offline. |

## Tech

- **React 19 + TypeScript + Vite**, **Zustand** (state persisted to `localStorage`)
- **PWA** via `vite-plugin-pwa`: offline-first, installable, safe-area aware, responsive from iPhone SE to desktop
- **Pure game engine** (`src/engine/`): XP, ranks, streaks, Leitner boxes, unlock rules, session builder,
  achievements. No React inside, fully unit-tested with **Vitest**.
- **Content validated against a real SQL engine.** `npm run check` loads every lesson and question into
  **SQLite (sql.js)** and runs every query. It fails the build if a marked answer is wrong, if a "wrong" choice
  is actually right, if a "spot the bug" query secretly works, if its fix doesn't run, or if a typed question's blank doesn't matter or its result depends on tie order.
- **CI/CD:** GitHub Actions validates content, runs tests, and builds on every push; **Vercel** deploys `main` automatically.

```
content/            ← all lessons & questions (plain JSON, easy to extend)
  dataset.json        players · champions · matches · match_stats
  units.json          the 9-unit curriculum
  units/01-select/    lessons.json · questions.json
scripts/validate-content.ts
src/engine/         game logic (pure TS)
src/store/          Zustand store + persistence
src/screens/        Home, Session, Summary, Path, Shop, Stats, Settings, Lock
api/sync.ts         optional sync (Vercel Function + Upstash Redis)
src/components/     SqlBlock (custom highlighter), ResultTable, RankEmblem, …
tests/              Vitest
```

## Sync (optional)

Sync is one Vercel Function (`api/sync.ts`) backed by a free **Upstash Redis** database.

1. Vercel → your project → **Storage** → **Create Database** → **Upstash for Redis** (free plan) → connect it to the project.
   This adds `KV_REST_API_URL` / `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_*`) automatically.
2. **Redeploy** (Deployments → ⋯ → Redeploy).
3. Open Rift: the first device enters its PIN once to create the account; other devices enter the same PIN to join.

Without the database the app works exactly as before, local-only. The server stores a salted PBKDF2 hash of the PIN
(never the PIN), devices get a long-lived token, and wrong PINs trigger an escalating lockout (1 min, doubling, max 24 h).

## Curriculum

9 units · 32 lessons · 156 questions (60 typed), all checked against SQLite:

| # | Unit | Covers |
|---|---|---|
| 1 | SELECT & FROM | columns, aliases, DISTINCT |
| 2 | WHERE | comparisons, AND/OR, IN/BETWEEN, LIKE, NULL |
| 3 | ORDER BY & LIMIT | sorting, tie-breakers, top-N |
| 4 | Aggregates | COUNT, SUM, AVG, MIN, MAX, win-rate with AVG |
| 5 | GROUP BY & HAVING | per-group stats, HAVING, CASE WHEN |
| 6 | JOINs | INNER, aliases, 3-table joins, LEFT JOIN, anti-joins, COUNT pitfalls |
| 7 | Subqueries | scalar, IN / NOT IN (and the NULL trap), subqueries in FROM |
| 8 | CTEs | WITH, chained steps, comparing a group with the overall number |
| 9 | Window functions | ROW_NUMBER / RANK / DENSE_RANK, PARTITION BY, top-N per group, running totals, LAG / LEAD |

## Adding questions

Questions live in `content/units/<unit>/questions.json`. SQL is written as an array of lines:

```json
{
  "id": "where-14",
  "concept": "where-compare",
  "type": "predict",
  "difficulty": 2,
  "prompt": "What does this query return?",
  "tables": [{ "name": "players", "columns": ["summoner_name", "level"], "rows": [["Faker8", 612], ["ADCarry", 42]] }],
  "sql": ["SELECT summoner_name", "FROM players", "WHERE level < 100;"],
  "choices": [
    { "result": { "columns": ["summoner_name"], "rows": [["ADCarry"]] } },
    { "result": { "columns": ["summoner_name"], "rows": [["Faker8"]] } }
  ],
  "answer": 0,
  "explanation": "Only ADCarry's level (42) is under 100."
}
```

Typed types: `"write"` (`solution` = reference query; the learner must produce the same result; alias computed columns so the target table doesn't reveal the answer) and
`"fill"` (`sql` contains `___`, `blank` = the expected text; graded by running the filled query).
Other types: `"mcq"` (choices with `text` or `sql`, optional `expect` result to verify) and `"bug"`
(`answer` = broken line index, `fix` = corrected line, `"bugKind": "logic"` if the query runs but is wrong).
Run `npm run check` and the validator will tell you if anything is off.

## Run locally

```bash
npm install
npm run dev      # dev server
npm run check    # validate content against SQLite
npm test         # engine unit tests
npm run build    # production build
```

---

*Champion names are used as sample data for a personal learning project. Not affiliated with or endorsed by Riot Games.*
