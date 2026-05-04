#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { WordleSolver } = require('./the-wordler');

/**
 * Run the solver on all solutions and update results.json
 */
async function runAndUpdateResults(options = {}) {
  const { commit = false, push = false, verbose = false, useLlm = false, save = false } = options;

  console.log('Starting solver run...');
  const solver = new WordleSolver({ useLlm });

  // Run the solver on all solutions
  const startTime = Date.now();
  const { results, stats } = await solver.solveAll();
  const duration = ((Date.now() - startTime) / 1000).toFixed(2);

  console.log(`\nCompleted in ${duration} seconds\n`);

  // Load existing results.json
  const resultsPath = path.join(__dirname, 'results.json');
  const existingData = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));

  // Create a new run record
  const runRecord = {
    timestamp: new Date().toISOString(),
    duration: parseFloat(duration),
    solverVersion: '1.0',
    stats: {
      total: stats.total,
      solved: stats.solved,
      unsolved: stats.unsolved,
      averageAttempts: parseFloat(stats.averageAttempts),
      distribution: stats.attempts,
    },
    sampleResults: results.slice(0, 5), // Store a few examples
  };

  // Update metadata
  existingData.metadata.lastUpdated = runRecord.timestamp;
  existingData.metadata.totalRuns = (existingData.metadata.totalRuns || 0) + 1;
  existingData.metadata.statsSnapshot = runRecord.stats;

  // Add the run record
  existingData.runs.push(runRecord);

  // Write updated results
  fs.writeFileSync(resultsPath, JSON.stringify(existingData, null, 2));
  console.log(`✓ Results updated in ${resultsPath}`);

  // Print summary
  console.log('\n' + '='.repeat(50));
  console.log('RUN SUMMARY');
  console.log('='.repeat(50));
  console.log(`Timestamp: ${runRecord.timestamp}`);
  console.log(`Total puzzles: ${stats.total}`);
  console.log(`Solved: ${stats.solved}`);
  console.log(`Unsolved: ${stats.unsolved}`);
  console.log(`Average attempts: ${stats.averageAttempts}`);
  console.log(`\nDistribution:`);
  for (let i = 1; i <= 6; i++) {
    const count = stats.attempts[i] || 0;
    const pct = stats.solved > 0 ? ((count / stats.solved) * 100).toFixed(1) : 0;
    console.log(`  ${i} attempts: ${count} (${pct}%)`);
  }
  console.log('='.repeat(50));

  if (save) {
    const savePath = path.join(__dirname, 'solver-results.json');
    fs.writeFileSync(savePath, JSON.stringify({ stats, sampleResults: results.slice(0, 10) }, null, 2));
    console.log(`✓ Partial results saved to ${savePath}`);
  }

  // Git operations
  if (commit || push) {
    try {
      console.log('\nUpdating Git repository...');

      // Stage results
      execSync('git add results.json', { stdio: 'inherit' });

      // Commit
      const commitMsg = `Update wordle solver results - ${runRecord.stats.solved}/${stats.total} solved, avg ${stats.averageAttempts} attempts`;
      execSync(`git commit -m "${commitMsg}"`, { stdio: 'inherit' });
      console.log('✓ Git commit created');

      // Push if requested
      if (push) {
        execSync('git push', { stdio: 'inherit' });
        console.log('✓ Changes pushed to remote');
      }
    } catch (error) {
      console.error('Git error:', error.message);
      if (!verbose) {
        console.log('(Use --verbose to see full error)');
      }
    }
  }

  if (verbose) {
    console.log('\nFull results file:');
    console.log(JSON.stringify(existingData, null, 2));
  }
}

/**
 * CLI
 */
async function main() {
  const args = process.argv.slice(2);

  const options = {
    commit: args.includes('--commit'),
    push: args.includes('--push'),
    verbose: args.includes('--verbose'),
    useLlm: args.includes('--llm'),
    save: args.includes('--save'),
  };

  if (args.includes('--help')) {
    console.log(`
Run the Wordle solver and update results

Usage:
  node run.js [options]

Options:
  --commit    Create a git commit after updating results
  --push      Push changes to remote (implies --commit)
  --llm       Enable LLM-assisted ranking for candidate selection
  --save      Save a partial solver-results.json file
  --verbose   Show detailed output
  --help      Show this help message

Examples:
  node run.js
  node run.js --commit
  node run.js --commit --push
  node run.js --llm
    `);
    return;
  }

  await runAndUpdateResults(options);
}

// Export for programmatic use
module.exports = { runAndUpdateResults };

// Run if invoked directly
if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
