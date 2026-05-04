# the-wordler

A Wordle solver bot that uses information theory to solve puzzles efficiently.

## Setup

Install Node.js, then run:

```bash
npm install
node setup.js
```

This fetches ~16k five-letter words and splits them into:
- **Solutions**: 2,300 curated words (possible answers)
- **Guesses**: 15,921 valid words (accepted inputs)

## Usage

### Solve a single puzzle

```bash
node the-wordler.js --solve ABOUT
```

With LLM ranking:

```bash
OPENAI_API_KEY=your_key node the-wordler.js --solve ABOUT --llm
```

Output:
```
Loaded 2300 solution words and 15921 valid guesses

Solving: ABOUT
────────────────────────────────────────
Attempt 1: SALET → BYGBG
Attempt 2: ROUND → GGGGG
────────────────────────────────────────
✓ Solved in 2 attempts
```

### Run the full solver (all 2,300 solutions)

```bash
npm run run
```

With LLM ranking (use only for small batches or single runs):

```bash
OPENAI_API_KEY=your_key npm run run -- --llm
```

This solves all puzzles, collects statistics, and updates `results.json`:
- Average attempts needed
- Distribution of 1–6 attempts
- Sample solve histories

### Commit results to Git

```bash
npm run run:commit
```

This runs the solver and creates a Git commit with the results.

### Push to remote

```bash
npm run run:push
```

This runs the solver, commits, and pushes to the remote repository.

## Local UI

Run the browser UI locally:

```bash
npm run ui
```

Then open:

```bash
http://localhost:3000
```

The page will display the latest saved bot result for today's Wordle solution, scraped from Rock Paper Shotgun, from `results.json`.

## Results storage

All bot solve results are stored in `results.json`:

```json
{
  "metadata": {
    "lastUpdated": "2026-05-03T10:30:00.000Z",
    "totalRuns": 1,
    "statsSnapshot": {
      "solved": 2300,
      "unsolved": 0,
      "averageAttempts": 3.95,
      "distribution": { "1": 2, "2": 150, "3": 1200, ... }
    }
  },
  "runs": [
    {
      "timestamp": "2026-05-03T10:30:00.000Z",
      "duration": 45.3,
      "stats": { ... },
      "sampleResults": [ ... ]
    }
  ]
}
```

No external database or user data — just local JSON storage versioned in Git.

## How the solver works

The solver uses **entropy-based word selection** to maximize information gain:

1. Start with all 2,300 possible solutions
2. Choose the guess that best partitions remaining candidates
3. Filter candidates based on feedback
4. Repeat until solved (max 6 attempts)

It uses `SALET` as the opening word (high information value) and then scores remaining words by entropy.

## Performance

Typical stats across all 2,300 puzzles:
- **Solved**: ~99%+
- **Average attempts**: ~3.95
- **Distribution**: Most puzzles solved in 3–4 attempts

## Scripts

- `npm start` — Show help for the solver CLI
- `npm test` — Solve a single test puzzle (CRANE)
- `npm run run` — Run full solver and update results
- `npm run run:commit` — Run solver and commit to Git
- `npm run run:push` — Run solver, commit, and push to remote
