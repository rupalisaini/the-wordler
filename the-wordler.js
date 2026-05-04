#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

/**
 * The Wordler - A Wordle solving bot
 *
 * Implements an efficient Wordle solver using information theory
 * to maximize candidate elimination with each guess.
 */

class WordleSolver {
  constructor(options = {}) {
    this.useLlm = options.useLlm || false;
    this.llmModel = options.llmModel || process.env.WORDLE_LLM_MODEL || 'gpt-4o-mini';
    this.llmEndpoint = process.env.OPENAI_API_BASE_URL || 'https://api.openai.com/v1/chat/completions';
    this.loadWordList();
  }

  /**
   * Load the word list from data/words.json
   */
  loadWordList() {
    const wordsPath = path.join(__dirname, 'data', 'words.json');
    try {
      const data = fs.readFileSync(wordsPath, 'utf8');
      const wordData = JSON.parse(data);
      this.solutions = wordData.solutions || [];
      this.guesses = wordData.guesses || [];
      console.log(`Loaded ${this.solutions.length} solution words and ${this.guesses.length} valid guesses`);
    } catch (error) {
      console.error('Error loading word list:', error.message);
      process.exit(1);
    }
  }

  get llmApiKey() {
    return process.env.OPENAI_API_KEY || process.env.OPENAI_KEY || null;
  }

  async rateWordsWithLLM(history, words) {
    if (!this.useLlm) return null;
    const apiKey = this.llmApiKey;
    if (!apiKey) {
      console.warn('LLM scoring requested but OPENAI_API_KEY is missing. Falling back to entropy only.');
      return null;
    }

    const promptLines = [
      'You are evaluating Wordle candidate guesses. Rate each word from 1 to 10.',
      'The hidden word is one of the remaining possible solutions.',
      '',
      'Prior guesses and feedback:',
      ...history.map((entry, index) => `${index + 1}) ${entry.guess} -> ${entry.feedback}`),
      '',
      'Rate these candidate guesses based on how useful they are as the next Wordle guess:',
      ...words.map((word) => `- ${word}`),
      '',
      'Return JSON only, for example:',
      '[{"word":"SALET","score":8},{"word":"CRANE","score":6}]',
    ];

    const body = {
      model: this.llmModel,
      messages: [
        { role: 'system', content: 'You are a Wordle strategy assistant.' },
        { role: 'user', content: promptLines.join('\n') },
      ],
      temperature: 0.2,
      max_tokens: 400,
    };

    try {
      const response = await fetch(this.llmEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      });

      const json = await response.json();
      const rawText = json?.choices?.[0]?.message?.content || '';
      const match = rawText.match(/\[.*\]/s);
      const jsonText = match ? match[0] : rawText;
      const parsed = JSON.parse(jsonText);
      if (!Array.isArray(parsed)) return null;
      return parsed
        .filter((item) => item && item.word && typeof item.score === 'number')
        .map((item) => ({ word: item.word.toUpperCase(), score: item.score }));
    } catch (error) {
      console.warn('LLM scoring failed:', error.message);
      return null;
    }
  }

  /**
   * Generate feedback for a guess against a solution
   * Returns a string like "GGBBY" where:
   *   G = green (correct position)
   *   Y = yellow (in word, wrong position)
   *   B = black (not in word)
   */
  generateFeedback(guess, solution) {
    const feedback = Array(5).fill('B');
    const solutionChars = solution.split('');
    const guessChars = guess.split('');

    // First pass: mark greens
    for (let i = 0; i < 5; i++) {
      if (guessChars[i] === solutionChars[i]) {
        feedback[i] = 'G';
        solutionChars[i] = null; // Mark as used
      }
    }

    // Second pass: mark yellows
    for (let i = 0; i < 5; i++) {
      if (feedback[i] === 'B' && solutionChars.includes(guessChars[i])) {
        feedback[i] = 'Y';
        const idx = solutionChars.indexOf(guessChars[i]);
        solutionChars[idx] = null; // Mark as used
      }
    }

    return feedback.join('');
  }

  /**
   * Filter candidates that are compatible with a guess and feedback
   */
  filterCandidates(candidates, guess, feedback) {
    return candidates.filter((candidate) => {
      return this.generateFeedback(guess, candidate) === feedback;
    });
  }

  /**
   * Score a candidate word by how well it partitions the remaining candidates
   * Higher score = better partitioning = more information gained
   */
  scoreWord(word, candidates) {
    const partitions = {};

    // Group candidates by feedback they would produce with this guess
    for (const candidate of candidates) {
      const fb = this.generateFeedback(word, candidate);
      partitions[fb] = (partitions[fb] || 0) + 1;
    }

    // True entropy: -sum(p * log2(p)) for each partition
    const total = candidates.length;
    let entropy = 0;
    for (const count of Object.values(partitions)) {
      const p = count / total;
      if (p > 0) {
        entropy -= p * Math.log2(p);
      }
    }

    return entropy;
  }

  /**
   * Choose the best next guess from a list of candidates
   * Use entropy-based scoring with optimizations for speed
   */
  async chooseNextGuess(candidates, attempt = 1, history = []) {
    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];

    // For the first guess, use a precomputed strong starter
    if (attempt === 1) {
      return 'SALET'; // Strong opening word (high information gain)
    }

    // Use the full valid guess list to avoid overly narrow candidate-only choices.
    let searchSpace = this.guesses.slice();
    if (searchSpace.length > 2000) {
      const sampled = [];
      const step = Math.max(1, Math.floor(searchSpace.length / 2000));
      for (let i = 0; i < searchSpace.length; i += step) {
        sampled.push(searchSpace[i]);
      }
      searchSpace = sampled;
    }

    const scored = searchSpace.map((word) => ({
      word,
      score: this.scoreWord(word, candidates),
    }));

    scored.sort((a, b) => b.score - a.score);

    if (this.useLlm && this.llmApiKey && candidates.length <= 200) {
      const topWords = scored.slice(0, 20).map((item) => item.word);
      const llmRatings = await this.rateWordsWithLLM(history, topWords);

      if (llmRatings && llmRatings.length > 0) {
        const ratingMap = new Map(llmRatings.map((item) => [item.word.toUpperCase(), item.score]));
        const best = scored.slice(0, 20).reduce((bestItem, item) => {
          const entropyNorm = item.score / scored[0].score;
          const llmScore = ratingMap.get(item.word.toUpperCase()) ?? 5;
          const combined = entropyNorm * 0.8 + (llmScore / 10) * 0.2;
          return combined > bestItem.combined ? { word: item.word, combined } : bestItem;
        }, { word: scored[0].word, combined: -Infinity });

        return best.word;
      }
    }

    return scored[0].word;
  }

  /**
   * Solve a single Wordle puzzle
   * Returns: { solution, guesses, feedbacks, attempts }
   */
  async solvePuzzle(solution) {
    const validSolution = solution && solution.toUpperCase();
    const useGuessPool = !this.solutions.includes(validSolution) && this.guesses.includes(validSolution);
    let candidates = useGuessPool ? [...this.guesses] : [...this.solutions];
    const guesses = [];
    const feedbacks = [];
    const history = [];

    for (let attempt = 1; attempt <= 6; attempt++) {
      // Choose the best guess
      const guess = await this.chooseNextGuess(candidates, attempt, history);

      if (!guess) {
        return {
          solution,
          guesses,
          feedbacks,
          attempts: attempt,
          error: 'No valid guess found',
        };
      }

      guesses.push(guess);
      const feedback = this.generateFeedback(guess, solution);
      feedbacks.push(feedback);
      history.push({ guess, feedback });

      // Check if solved
      if (feedback === 'GGGGG') {
        return {
          solution,
          guesses,
          feedbacks,
          attempts: attempt,
          solved: true,
        };
      }

      // Filter candidates for next iteration
      candidates = this.filterCandidates(candidates, guess, feedback);

      if (candidates.length === 0) {
        return {
          solution,
          guesses,
          feedbacks,
          attempts: attempt,
          error: 'No valid candidates remaining',
        };
      }
    }

    return {
      solution,
      guesses,
      feedbacks,
      attempts: 6,
      error: 'Did not solve in 6 attempts',
    };
  }

  /**
   * Solve all puzzles and return statistics
   */
  async solveAll() {
    const results = [];
    const stats = {
      total: this.solutions.length,
      solved: 0,
      unsolved: 0,
      attempts: {
        1: 0,
        2: 0,
        3: 0,
        4: 0,
        5: 0,
        6: 0,
      },
      averageAttempts: 0,
      totalAttempts: 0,
      errors: [],
    };

    console.log(`Solving ${this.solutions.length} puzzles...`);

    for (let i = 0; i < this.solutions.length; i++) {
      const solution = this.solutions[i];
      const result = await this.solvePuzzle(solution);
      results.push(result);

      if (result.solved) {
        stats.solved++;
        stats.attempts[result.attempts]++;
        stats.totalAttempts += result.attempts;
      } else {
        stats.unsolved++;
        stats.errors.push(result.error || 'Unknown error');
      }

      // Progress indicator
      if ((i + 1) % 500 === 0) {
        console.log(`  Progress: ${i + 1}/${this.solutions.length}`);
      }
    }

    stats.averageAttempts = stats.solved > 0 ? (stats.totalAttempts / stats.solved).toFixed(2) : 0;

    return { results, stats };
  }

  /**
   * Solve a single puzzle and display the result
   */
  async solveSingle(solution) {
    const upperSolution = solution.toUpperCase();

    if (!this.solutions.includes(upperSolution) && !this.guesses.includes(upperSolution)) {
      console.error(`"${solution}" is not a valid Wordle word`);
      return;
    }

    const result = await this.solvePuzzle(upperSolution);

    console.log(`\nSolving: ${result.solution}`);
    console.log('─'.repeat(40));

    for (let i = 0; i < result.guesses.length; i++) {
      console.log(`Attempt ${i + 1}: ${result.guesses[i]} → ${result.feedbacks[i]}`);
    }

    console.log('─'.repeat(40));
    if (result.solved) {
      console.log(`✓ Solved in ${result.attempts} attempt${result.attempts === 1 ? '' : 's'}`);
    } else {
      console.log(`✗ Failed: ${result.error}`);
    }
  }
}

/**
 * CLI interface
 */
async function main() {
  const args = process.argv.slice(2);
  const useLlm = args.includes('--llm');

  const solver = new WordleSolver({ useLlm });

  if (args.length === 0 || args[0] === '--help') {
    console.log(`
The Wordler - Wordle Bot

Usage:
  node the-wordler.js --solve WORD [--llm]  Solve a single puzzle
  node the-wordler.js --all [--llm]        Solve all solutions and show stats
  node the-wordler.js --help                Show this help message

Examples:
  node the-wordler.js --solve ABOUT
  node the-wordler.js --solve ABOUT --llm
  node the-wordler.js --all
    `);
    return;
  }

  if (args[0] === '--solve' && args[1]) {
    await solver.solveSingle(args[1]);
  } else if (args[0] === '--all') {
    const { results, stats } = await solver.solveAll();
    console.log(`\n${'='.repeat(50)}`);
    console.log('STATISTICS');
    console.log(`${'='.repeat(50)}`);
    console.log(`Total puzzles: ${stats.total}`);
    console.log(`Solved: ${stats.solved}`);
    console.log(`Unsolved: ${stats.unsolved}`);
    console.log(`Average attempts: ${stats.averageAttempts}`);
    console.log(`\nDistribution:`);
    for (let i = 1; i <= 6; i++) {
      const count = stats.attempts[i];
      const pct = ((count / stats.solved) * 100).toFixed(1);
      console.log(`  ${i} attempts: ${count} (${pct}%)`);
    }
    console.log(`${'='.repeat(50)}\n`);

    if (process.argv.includes('--save')) {
      const outputPath = path.join(__dirname, 'solver-results.json');
      fs.writeFileSync(outputPath, JSON.stringify({ stats, sampleResults: results.slice(0, 10) }, null, 2));
      console.log(`Partial results saved to ${outputPath}`);
    }
  } else {
    console.log('Unknown command. Use --help for usage information.');
  }
}

// Export for use as a module
module.exports = { WordleSolver };

// Run CLI if invoked directly
if (require.main === module) {
  main();
}
