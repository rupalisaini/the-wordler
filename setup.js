#!/usr/bin/env node

const https = require('https');
const fs = require('fs');
const path = require('path');

/**
 * Fetch Wordle word lists from public GitHub repo
 * Uses the reverse-engineered NYT Wordle lists
 */

async function fetchFromUrl(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        resolve(data);
      });
    }).on('error', reject);
  });
}

async function setup() {
  console.log('Setting up word lists...');

  const dataDir = path.join(__dirname, 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  try {
    // Fetch the NYT Wordle answer list (solutions)
    console.log('Fetching NYT Wordle solution list...');
    const solutionsUrl = 'https://raw.githubusercontent.com/andrew-templeton/wordle-answers/main/answers.txt';
    const solutionsData = await fetchFromUrl(solutionsUrl);
    const solutions = solutionsData
      .split('\n')
      .map((w) => w.trim().toUpperCase())
      .filter((w) => w.length === 5 && /^[A-Z]+$/.test(w));

    // Fetch guesses from the same repo or use all words
    console.log('Fetching Wordle valid guesses...');
    const guessesUrl = 'https://raw.githubusercontent.com/tabatkins/wordle-list/main/words';
    const guessesData = await fetchFromUrl(guessesUrl);
    const guesses = guessesData
      .split('\n')
      .map((w) => w.trim().toUpperCase())
      .filter((w) => w.length === 5 && /^[A-Z]+$/.test(w));

    console.log(`Fetched ${solutions.length} solutions and ${guesses.length} valid guesses`);

    // Save to data/words.json
    const outputPath = path.join(dataDir, 'words.json');
    const wordList = {
      solutions,
      guesses,
      timestamp: new Date().toISOString(),
    };
    fs.writeFileSync(outputPath, JSON.stringify(wordList, null, 2));

    console.log(`✓ Word list saved to ${outputPath}`);
    console.log(`  - Solutions: ${wordList.solutions.length}`);
    console.log(`  - Valid guesses: ${wordList.guesses.length}`);

    // Save to data/words.json
    const outputPath = path.join(dataDir, 'words.json');
    fs.writeFileSync(outputPath, JSON.stringify(wordList, null, 2));

    console.log(`✓ Word list saved to ${outputPath}`);
    console.log(`  - Solutions: ${wordList.solutions.length}`);
    console.log(`  - Valid guesses: ${wordList.guesses.length}`);
  } catch (error) {
    console.error('Error setting up word lists:', error.message);
    process.exit(1);
  }
}

setup();
