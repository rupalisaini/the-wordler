#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const resultsPath = path.resolve(__dirname, '../results.json');

function parseArgs() {
  const args = process.argv.slice(2);
  const result = {
    commit: false,
    push: false,
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];

    if (arg === '--data' || arg === '-d') {
      result.data = JSON.parse(args[++i]);
      continue;
    }

    if (arg === '--solution') {
      result.solution = args[++i].toUpperCase();
      continue;
    }

    if (arg === '--guesses') {
      result.guesses = args[++i].split(',').map((word) => word.toUpperCase());
      continue;
    }

    if (arg === '--feedback') {
      result.feedback = args[++i].split(',').map((item) => item.toUpperCase());
      continue;
    }

    if (arg === '--attempts') {
      result.attempts = Number(args[++i]);
      continue;
    }

    if (arg === '--date') {
      result.date = args[++i];
      continue;
    }

    if (arg === '--commit') {
      result.commit = true;
      continue;
    }

    if (arg === '--push') {
      result.push = true;
      continue;
    }
  }

  return result;
}

function validateEntry(entry) {
  const errors = [];

  if (!entry.solution) {
    errors.push('Missing --solution');
  }
  if (!Array.isArray(entry.guesses) || entry.guesses.length === 0) {
    errors.push('Missing or invalid --guesses');
  }
  if (!Array.isArray(entry.feedback) || entry.feedback.length === 0) {
    errors.push('Missing or invalid --feedback');
  }
  if (entry.guesses.length !== entry.feedback.length) {
    errors.push('The number of guesses and feedback entries must match');
  }
  if (entry.attempts == null || Number.isNaN(entry.attempts)) {
    errors.push('Missing or invalid --attempts');
  }
  if (!entry.date) {
    entry.date = new Date().toISOString().slice(0, 10);
  }

  return errors;
}

function loadResults() {
  if (!fs.existsSync(resultsPath)) {
    return { runs: [] };
  }

  const contents = fs.readFileSync(resultsPath, 'utf8');
  return JSON.parse(contents);
}

function saveResults(results) {
  fs.writeFileSync(resultsPath, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
}

function createSummary(runs) {
  if (!runs.length) {
    return {
      totalGames: 0,
      wins: 0,
      averageAttempts: 0,
    };
  }

  const totalGames = runs.length;
  const wins = runs.filter((run) => run.attempts <= 6).length;
  const averageAttempts = parseFloat(
    (runs.reduce((sum, run) => sum + run.attempts, 0) / totalGames).toFixed(2)
  );

  return { totalGames, wins, averageAttempts };
}

function commitChanges(push) {
  try {
    execSync('git add results.json', { stdio: 'inherit' });
    execSync('git commit -m "Update wordle bot results"', { stdio: 'inherit' });
    if (push) {
      execSync('git push', { stdio: 'inherit' });
    }
  } catch (error) {
    if (error.status === 1) {
      console.log('No changes to commit.');
      return;
    }
    throw error;
  }
}

function printUsage() {
  console.log(`Usage:
  node scripts/update-results.js --solution CRANE --guesses CRANE,SHOAL,TRITE --feedback GGBBY,YGBBG,GGGGG --attempts 3 [--date 2026-05-03] [--commit] [--push]

Options:
  --solution   Wordle solution word
  --guesses    Comma-separated guess words
  --feedback   Comma-separated feedback strings
  --attempts   Number of attempts used
  --date       Optional date for the run (YYYY-MM-DD)
  --commit     Commit updated results.json locally
  --push       Push the commit to origin
  --data       JSON string containing the run object
`);
}

function main() {
  const args = parseArgs();

  if (!args.solution && !args.data) {
    printUsage();
    process.exit(1);
  }

  const entry = args.data || {
    solution: args.solution,
    guesses: args.guesses,
    feedback: args.feedback,
    attempts: args.attempts,
    date: args.date,
  };

  const validationErrors = validateEntry(entry);
  if (validationErrors.length) {
    console.error('Error:', validationErrors.join('; '));
    process.exit(1);
  }

  const results = loadResults();
  results.runs.push(entry);
  results.summary = createSummary(results.runs);
  saveResults(results);

  console.log('Updated results.json with new run.');
  console.log(`Total runs: ${results.runs.length}`);

  if (args.commit) {
    commitChanges(args.push);
  }
}

main();
