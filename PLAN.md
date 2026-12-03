# Rift — Build Plan

A gamified, mobile-first SQL trainer. React + Vite + TypeScript, localStorage only,
installable to the iPhone home screen (PWA), deployed to GitHub Pages via GitHub Actions.

Live URL (once deployed): `https://aramirez34.github.io/rift/`

---

## 1. File structure

```
rift/
├─ .github/workflows/deploy.yml     # build + test + validate content → GitHub Pages
├─ public/                          # icons, apple-touch-icon, splash
├─ content/                         # ← YOU edit these. Plain JSON, no code.
│  ├─ dataset.json                  # players, champions, matches, match_stats
│  ├─ units.json                    # ordered curriculum (all 9 units; 4–9 "coming soon")
│  └─ units/
│     ├─ 01-select/   lessons.json  questions.json
│     ├─ 02-where/    lessons.json  questions.json
│     └─ 03-order-limit/ lessons.json questions.json
├─ scripts/
│  └─ validate-content.ts           # checks ids/answers + RUNS every SQL query in SQLite (sql.js)
├─ src/
│  ├─ main.tsx, App.tsx             # tiny state-based screen router (no URL routing → no Pages 404s)
│  ├─ engine/                       # pure, unit-tested game logic (no React)
│  │  ├─ xp.ts          ranks.ts       streak.ts
│  │  ├─ leitner.ts     session.ts     unlock.ts     achievements.ts
│  ├─ store/
│  │  ├─ progress.ts                # Zustand store + persist to localStorage
│  │  └─ backup.ts                  # export / import / schema migrations
│  ├─ screens/   Home, Session, Lesson, Summary, Map, Shop, Stats, Achievements, Settings
│  ├─ components/ SqlBlock, ResultTable, ChoiceButton, XpBar, StreakFlame,
│  │              RankBadge, ComboMeter, Celebration, Toast, BottomNav
│  ├─ lib/       sqlHighlight.ts (tiny tokenizer), haptics.ts, sound.ts (Web Audio), date.ts
│  └─ styles/    tokens.css, global.css
├─ tests/                           # Vitest for engine/*
├─ README.md
└─ PLAN.md
```

Dependencies kept small: react, zustand, vite-plugin-pwa (offline + home-screen),
canvas-confetti. Dev: vitest, sql.js (content validation only, never shipped).

---

## 2. Content data model (JSON you edit)

### units.json
```json
[
  { "id": "select", "order": 1, "title": "SELECT & FROM", "icon": "🗡️",
    "concepts": ["select-columns", "select-star", "alias-distinct"] },
  { "id": "joins", "order": 6, "title": "JOINs", "icon": "🔗", "concepts": [], "comingSoon": true }
]
```

### lessons.json (one lesson per concept, < 60 s read)
```json
{
  "id": "select-columns",
  "unit": "select",
  "title": "Picking columns",
  "body": [
    "A table is a grid: rows are records, columns are fields.",
    "SELECT lists the columns you want; FROM names the table."
  ],
  "example": {
    "table": { "name": "champions",
      "columns": ["name", "role", "difficulty"],
      "rows": [["Ahri", "Mid", 2], ["Garen", "Top", 1], ["Jinx", "ADC", 2]] },
    "sql": ["SELECT name, role", "FROM champions;"],
    "result": { "columns": ["name", "role"],
      "rows": [["Ahri", "Mid"], ["Garen", "Top"], ["Jinx", "ADC"]] }
  },
  "tip": "SQL keywords aren't case-sensitive, but UPPERCASE makes them easy to spot."
}
```

### questions.json
SQL is stored as an **array of lines** — easy to edit in JSON and needed for “spot the bug”.
```jsonc
// 1) Multiple choice
{ "id": "select-007", "concept": "select-columns", "type": "mcq", "difficulty": 1,
  "prompt": "Which query returns every champion's name and role?",
  "choices": [
    { "sql": ["SELECT name, role FROM champions;"] },
    { "sql": ["SELECT champions FROM name, role;"] },
    { "text": "GET name, role IN champions" }
  ],
  "answer": 0,
  "explanation": "SELECT lists columns, FROM names the table — always in that order." }

// 2) Predict the output
{ "id": "where-003", "concept": "where-compare", "type": "predict", "difficulty": 2,
  "prompt": "What does this return?",
  "tables": [{ "name": "players", "columns": ["summoner_name", "level"],
               "rows": [["Faker8", 412], ["TiltProof", 87], ["Jungle Diff", 230]] }],
  "sql": ["SELECT summoner_name", "FROM players", "WHERE level > 200;"],
  "choices": [
    { "result": { "columns": ["summoner_name"], "rows": [["Faker8"], ["Jungle Diff"]] } },
    { "result": { "columns": ["summoner_name"], "rows": [["TiltProof"]] } },
    { "result": { "columns": ["summoner_name"], "rows": [["Faker8"]] } }
  ],
  "answer": 0,
  "explanation": "WHERE keeps only rows where the condition is true: 412 and 230 are > 200." }

// 3) Spot the bug — choices are generated from the SQL lines; answer = line index
{ "id": "order-005", "concept": "order-by", "type": "bug", "difficulty": 2,
  "prompt": "Which line breaks this query?",
  "sql": ["SELECT name, difficulty", "FROM champions", "LIMIT 3", "ORDER BY difficulty DESC;"],
  "answer": 2,
  "explanation": "LIMIT must come last — ORDER BY sorts first, then LIMIT cuts." }
```
Choice order is shuffled at runtime (answer tracked by identity, not position).

### Validation (`npm run check`, also runs in CI)
- unique ids, every `concept` has a lesson, `answer` in range, 2–4 choices
- **every query in a `predict` question and lesson example is executed in SQLite**
  against its tables and the result must equal the marked answer — so a typo in
  your JSON can't teach you something wrong.

---

## 3. Progress data model (localStorage key `qr.progress.v1`)

```ts
interface Progress {
  schemaVersion: 1;
  xp: { lifetime: number; spendable: number };        // rank uses lifetime only
  streak: {
    current: number; longest: number;
    lastActiveDay: string | null;                     // "2026-12-03" (local date)
    freezes: number;                                  // held, max 3
    frozenDays: string[];                             // shown as ❄️ on the calendar
  };
  cards: Record<QuestionId, {                         // Leitner state per question
    box: 1 | 2 | 3 | 4 | 5; dueDay: string;
    seen: number; correct: number; lastResult: 'right' | 'wrong';
  }>;
  lessonsSeen: string[];
  unitStats: Record<UnitId, { answered: number; correct: number }>;
  achievements: Record<AchievementId, string>;        // id → unlocked ISO date
  rewards: { id: string; name: string; emoji: string; cost: number }[];
  redemptions: { rewardId: string; cost: number; at: string }[];
  totals: { sessions: number; perfectSessions: number; answered: number;
            correct: number; bestCombo: number; xpByDay: Record<string, number> };
  settings: { sound: boolean /* default false */; haptics: boolean; };
  lastBackupAt: string | null;
}
```

Export = a JSON file (via the iOS share sheet → save to Files / AirDrop / Notes),
plus “copy as text”. Import = pick file or paste text; validated + migrated before replacing.
A banner nudges you if your last backup is > 7 days old.

---

## 4. Sessions

1. **Build the queue (5 questions):**
   - up to **3 reviews** that are due (lowest box first, then most overdue)
   - fill the rest with **new questions** from your current (frontier) unit, in order
   - at most **one new concept per session** → its lesson card plays first (+5 XP)
   - no reviews due → all 5 new; nothing new left → pull the earliest-due reviews
2. **Wrong answer** → show correct answer + 1–2 sentence explanation, then **+2 questions**
   (total cap 15): ① the **same question again** near the end (“Redemption”, choices
   reshuffled) and ② another question from the **same concept**.
3. **Summary:** XP breakdown (animated count-up), combo record, streak status
   (🔥 kept / ❄️ freeze used / new freeze earned), rank bar to next division,
   achievements unlocked, units unlocked.

Leaving mid-session discards it (no XP) — sessions are short, keeps logic simple.

---

## 5. Spaced repetition (Leitner, day-based)

| Box | Comes back in | Meaning |
|---|---|---|
| 1 | next session (same day ok) | just missed / brand new |
| 2 | 1 day | |
| 3 | 3 days | |
| 4 | 7 days | |
| 5 | 21 days | “mastered” |

- Correct → move up one box. Wrong → back to box 1.
- A question answered right on the **first ever try** starts in box 2.
- A Redemption retry doesn’t move the card up (it stays box 1 → you see it again soon).

---

## 6. Unlocking units (proposed rule)

A unit is **cleared** — and the next unit unlocks — when:
1. you have answered **every question** in it at least once, **and**
2. **≥ 80 %** of its questions have your latest answer correct (box ≥ 2).

So you can’t skip ahead by luck, but fixing your misses (which reviews do) gets you there.
A unit is **mastered** (gold crown on the map) when all its questions reach box ≥ 4.

**Map:** a vertical winding path of unit nodes, styled like a lane. Node states:
🔒 locked · ⚔️ current (progress ring = % toward the clear rule) · ✅ cleared · 👑 mastered ·
🌫️ coming soon. Tap a node → its lessons (re-readable anytime) + accuracy.

---

## 7. XP values

| Event | XP |
|---|---|
| Correct answer | **10** |
| Combo bonus (consecutive correct in session) | **+2 × (combo − 1)**, max +10 → 10, 12, 14, 16, 18, 20, 20… |
| Redemption (correct retry of a missed question) | **5** (no combo bonus, but keeps combo alive) |
| Wrong answer | 0 (combo resets) |
| Read a new lesson | **5** |
| Finish a session | **10** |
| Perfect session (no mistakes) | **+25** |
| First session of the day | **+20** |
| Achievement | **25–100** each |

A perfect 5-question session ≈ 10+12+14+16+18 + 10 + 25 = **105 XP** (+20 if first of the day).

All XP goes to both `lifetime` (rank) and `spendable` (shop). Spending only lowers `spendable`.

---

## 8. Ranks (lifetime XP)

Iron → Diamond have divisions **IV → I** (small rank-ups often); Master+ are single tiers.

| Tier | Starts at | Each division |
|---|---|---|
| Iron | 0 | 100 |
| Bronze | 400 | 200 |
| Silver | 1,200 | 300 |
| Gold | 2,400 | 450 |
| Platinum | 4,200 | 600 |
| Emerald | 6,600 | 850 |
| Diamond | 10,000 | 1,250 |
| Master | 15,000 | — |
| Grandmaster | 22,000 | — |
| Challenger | 30,000 | — |

At ~2–3 sessions/day: Bronze in ~2 days, Gold in ~2 weeks, Challenger in ~3–4 months.
Division-up = quick badge pop + confetti burst. **Tier-up = full-screen celebration**
(emblem slam, glow, confetti, haptic burst).

---

## 9. Streaks & freezes

- Day = your **local calendar day**. ≥ 1 completed session that day keeps the streak.
- Earn **1 freeze each time your streak hits a multiple of 7** (hold max 3).
- Also buyable in the shop for **150 spendable XP**.
- On app open, for each missed day since `lastActiveDay`: use a freeze if you have one
  (day marked ❄️); if you run out, streak resets to 0. Longest streak is kept forever.
- Home shows a big flame with the count, and a “do 1 session to keep it alive” state
  after 6 pm if today isn’t done yet.

---

## 10. Achievements (starter set)

| Badge | Condition | XP |
|---|---|---|
| First Blood | first correct answer | 25 |
| Rift Arrival | first session completed | 25 |
| Flawless | perfect session | 50 |
| Killing Spree / Pentakill / Legendary | combo 3 / 5 / 10 | 25 / 50 / 100 |
| Redemption Arc | fix a missed question in the same session | 25 |
| On Fire / Week Warrior / Unkillable | 3 / 7 / 30-day streak | 25 / 75 / 100 |
| Centurion / Veteran | 100 / 500 questions answered | 50 / 100 |
| Scholar | read 5 lessons | 25 |
| Unit Cleared (one per unit) | clear the unit | 50 |
| First JOIN (when unit 6 ships) | first correct JOIN question | 50 |
| Treat Yourself | first reward redeemed | 25 |
| Iced | first streak freeze saves you | 25 |

---

## 11. Reward shop

- You create rewards: emoji + name + cost. Seeded examples you can edit/delete:
  📱 30 min guilt-free Instagram (150) · 🍫 Snack (100) · 🎮 Gaming session (300) · 🧋 Boba (250)
- Redeem → confirm sheet → spendable XP counts down → “Enjoy it, you earned it” + history.
- Spending never affects rank or lifetime XP.

---

## 12. Feel (mobile polish)

- Big thumb-zone buttons in the bottom half; safe-area aware; dark theme with gold/teal
  accents; 60 fps CSS transforms only.
- Correct: button turns green + pop + “+12” floats up + combo meter fills.
  Wrong: red shake, then the explanation card slides up.
- **Haptics:** iPhone Safari doesn’t support the vibration API. iOS 18+ gives a real tap
  when a hidden `<input type="checkbox" switch>` is toggled — I’ll use that trick, with
  visual micro-motion as the fallback.
- **Sound:** tiny synthesized blips via Web Audio (no files), **off by default**.
- **SQL display:** custom highlighter (keywords, functions, strings, numbers), one clause
  per line, 15–16 px monospace, never needs horizontal scrolling for starter content.
- Works offline after first load (service worker).

**iPhone gotcha:** a home-screen app gets **separate storage** from Safari tabs.
Use the home-screen icon as “the app”; export/import moves progress if needed.

---

## 13. Build steps (each ends with something you can test on your phone)

| # | Step | You test |
|---|---|---|
| 1 | Scaffold Vite/React/TS, PWA manifest + icons, responsive shell (bottom tabs / sidebar), password lock + remember me, GitHub Actions → Pages | Open on iPhone and computer, set password, “Add to Home Screen”, it launches full-screen |
| 2 | Dataset + units 1–3 lessons & ~10 questions each, validator, SqlBlock/ResultTable | A preview screen showing highlighted SQL + tables |
| 3 | Session loop: 3 question types, feedback, explanations, +2 rule, lesson cards | Play a full session |
| 4 | Persistence, Leitner, session builder, unlock rule, curriculum map | Close/reopen keeps progress; map shows unit progress |
| 5 | XP, combos, ranks + celebrations, summary screen | Earn XP, watch a rank-up |
| 6 | Streaks + freezes, Home screen polished | Streak counts; (debug toggle to simulate a missed day) |
| 7 | Achievements + reward shop | Unlock badges, create & redeem a reward |
| 8 | Stats, settings (sound/haptics), export/import, backup nudge | Export file, reset, import it back |
| 9 | Polish pass + README for your portfolio | Final run-through |

Every step is screenshot-checked at iPhone SE, iPhone 15 Pro Max, iPad and 1440 px desktop
before I hand it to you.

Engine logic (XP, streak, Leitner, unlock, ranks) gets Vitest unit tests; CI blocks a deploy
if tests or content validation fail.

---

## 14. iPhone + desktop browser support

**Targets:** iPhone Safari (iOS 16+) and the home-screen app, plus current Chrome, Safari,
Edge and Firefox on desktop.

| Width | Layout |
|---|---|
| < 640 px (phone) | single column, bottom tab bar, answers in the thumb zone |
| 640–1023 px (tablet / small window) | single centered column, tabs stay at the bottom |
| ≥ 1024 px (desktop) | left sidebar nav; Home becomes a 2-column dashboard (streak + rank on one side, map preview + daily stats on the other); sessions stay a centered ~560 px card so they never stretch across a wide screen |

- **Input:** touch and mouse/trackpad, with hover states that only show on devices that hover.
  Desktop keyboard shortcuts: `1`–`4` pick an answer, `Enter`/`Space` continue, `Esc` quit the session.
- **Text and SQL:** sizes adjust to the screen; long SQL lines wrap instead of scrolling sideways;
  result tables scroll inside their own box if needed.
- **iPhone details:** safe areas for the notch and home bar, no zoom-on-tap in inputs (16 px+),
  no rubber-band bounce in sessions, `100dvh` so Safari's toolbar doesn't cut off buttons.
- **Progress is per device.** There is no server, so your iPhone and your computer each keep
  their own progress. Export on one and import on the other to move it.

## 15. Password lock + “Remember me”

- **First launch:** create a password (or a 4–6 digit PIN, which is quicker on a phone).
  It is never stored as-is. It's salted and hashed with PBKDF2 (the browser's built-in crypto),
  and only the hash is kept in localStorage.
- **Lock screen** on every visit unless remembered. Wrong attempts shake the field; after 5
  misses, a 30-second cool-down.
- **Remember me** checkbox: keeps you unlocked on that device for 30 days (re-locks after).
  Unchecked: unlocked until the tab or app is closed.
- **Settings:** change password, “Lock now” button, turn the lock off.
- **Forgot password:** with no server, the only reset is “erase this device's data”.
  Your export file is your safety net; importing it restores progress (and asks you to set a new password).
- **Honest limits:** this is a privacy curtain against someone picking up your phone or laptop.
  It's not bank-grade security: anyone with developer tools on your unlocked device could get past
  it, and the app's code is public on GitHub. Your progress itself never leaves your device.
