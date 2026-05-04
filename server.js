#!/usr/bin/env node

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WordleSolver } = require('./the-wordler');

// Set time zone to Los Angeles
process.env.TZ = 'America/Los_Angeles';

const publicDir = path.join(__dirname, 'public');
const resultsPath = path.join(__dirname, 'results.json');
const wordsPath = path.join(__dirname, 'data', 'words.json');
const port = process.env.PORT || 3000;

const mimeTypes = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function sendFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = mimeTypes[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

function loadResults() {
  if (!fs.existsSync(resultsPath)) {
    return { metadata: { lastUpdated: null, totalRuns: 0, statsSnapshot: {} }, runs: [] };
  }
  return JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
}

function saveResults(data) {
  fs.writeFileSync(resultsPath, JSON.stringify(data, null, 2));
}

function loadWordList() {
  if (!fs.existsSync(wordsPath)) {
    throw new Error('Word list not found. Run setup.js first.');
  }
  return JSON.parse(fs.readFileSync(wordsPath, 'utf8'));
}

async function getDailyWord() {
  const today = new Date();
  console.log('System date:', today.toISOString());
  console.log('Date in LA:', today.toLocaleString('en-US', {timeZone: 'America/Los_Angeles'}));
  const laDate = new Date(today.toLocaleString('en-US', {timeZone: 'America/Los_Angeles'}));
  const dd = String(laDate.getDate()).padStart(2, '0');
  const mm = String(laDate.getMonth() + 1).padStart(2, '0');
  const yy = String(laDate.getFullYear()).slice(-2);
  const url = `https://www.rockpapershotgun.com/wordle-hint-and-answer-today-${dd}-${mm}-${yy}`;
  console.log('Fetching daily word from URL:', url);

  try {
    const response = await fetch(url);
    console.log('Fetch status:', response.status);
    if (!response.ok) {
      throw new Error(`Failed to fetch: ${response.status}`);
    }
    const html = await response.text();
    console.log('Fetched HTML length:', html.length);
    const index = html.indexOf('The word is');
    if (index !== -1) {
      console.log('HTML snippet around word:', html.substring(index, index + 300));
    } else {
      console.log(' "The word is" not found in HTML');
    }
    const match = html.match(/The word is.*?([A-Z]{5})/s);
    if (match) {
      const word = match[1].toUpperCase();
      console.log('Scraped word:', word);
      return word;
    } else {
      console.log('No match found in HTML for word pattern');
      throw new Error('Word not found in page');
    }
  } catch (error) {
    console.error('Error fetching daily word:', error.message);
    return 'RANDO';
  }
}

function isValidFiveLetter(word) {
  return /^[A-Z]{5}$/.test(word);
}

function isValidFeedback(value) {
  return /^[GYB]{5}$/.test(value);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function validateUpload(body) {
  const errors = [];
  const solution = String(body.solution || '').trim().toUpperCase();
  const guesses = Array.isArray(body.guesses) ? body.guesses.map((g) => String(g).trim().toUpperCase()) : [];
  const feedback = Array.isArray(body.feedback) ? body.feedback.map((f) => String(f).trim().toUpperCase()) : [];
  const attempts = Number(body.attempts);
  const date = body.date ? String(body.date).trim() : new Date().toISOString().slice(0, 10);

  if (!isValidFiveLetter(solution)) {
    errors.push('Solution must be a 5-letter word.');
  }

  if (guesses.length === 0) {
    errors.push('At least one guess is required.');
  }

  if (guesses.some((word) => !isValidFiveLetter(word))) {
    errors.push('Every guess must be a valid 5-letter word.');
  }

  if (feedback.length !== guesses.length) {
    errors.push('Feedback array must have the same count as guesses.');
  }

  if (feedback.some((value) => !isValidFeedback(value))) {
    errors.push('Each feedback entry must be 5 characters of G, Y, or B.');
  }

  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 6) {
    errors.push('Attempts must be an integer between 1 and 6.');
  }

  return {
    solution,
    guesses,
    feedback,
    attempts,
    date,
    errors,
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'GET' && url.pathname === '/api/latest') {
    try {
      const solution = (url.searchParams.get('solution') || await getDailyWord()).toUpperCase();
      const results = loadResults();
      const runs = (results.runs || []).slice();
      const matching = runs
        .filter((run) => run.solution === solution)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

      if (matching.length === 0) {
        sendJson(res, 404, { ok: false, error: `No result found for ${solution}` });
        return;
      }

      sendJson(res, 200, { ok: true, run: matching[0] });
    } catch (error) {
      sendJson(res, 500, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/run-today') {
    try {
      const dailyWord = await getDailyWord();
      const solver = new WordleSolver({ useLlm: false });
      const result = await solver.solvePuzzle(dailyWord);
      const timestamp = new Date().toISOString();
      const solved = result.solved || false;
      const runRecord = {
        timestamp,
        date: new Date().toISOString().slice(0, 10),
        solution: dailyWord,
        guesses: result.guesses || [],
        feedback: result.feedbacks || [],
        attempts: result.attempts,
        solved,
        source: 'bot',
      };

      const results = loadResults();
      results.metadata = results.metadata || { lastUpdated: null, totalRuns: 0, statsSnapshot: {} };
      results.metadata.lastUpdated = timestamp;
      results.metadata.totalRuns = (results.metadata.totalRuns || 0) + 1;
      results.metadata.statsSnapshot = {
        lastUploadedSolution: dailyWord,
        attempts: result.attempts,
        solved,
      };
      results.runs = results.runs || [];
      results.runs.unshift(runRecord);
      saveResults(results);

      sendJson(res, 200, { ok: true, run: runRecord });
    } catch (error) {
      sendJson(res, 500, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === 'GET') {
    let filePath = url.pathname === '/' ? path.join(publicDir, 'index.html') : path.join(publicDir, url.pathname);

    if (!filePath.startsWith(publicDir)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      sendFile(res, filePath);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/upload') {
    try {
      const raw = await parseBody(req);
      const payload = validateUpload(raw);

      if (payload.errors.length > 0) {
        sendJson(res, 400, { ok: false, errors: payload.errors });
        return;
      }

      const results = loadResults();
      const timestamp = new Date().toISOString();
      const solved = payload.feedback[payload.feedback.length - 1] === 'GGGGG';
      const runRecord = {
        timestamp,
        date: payload.date,
        solution: payload.solution,
        guesses: payload.guesses,
        feedback: payload.feedback,
        attempts: payload.attempts,
        solved,
        source: 'ui',
      };

      results.metadata = results.metadata || { lastUpdated: null, totalRuns: 0, statsSnapshot: {} };
      results.metadata.lastUpdated = timestamp;
      results.metadata.totalRuns = (results.metadata.totalRuns || 0) + 1;
      results.metadata.statsSnapshot = {
        lastUploadedSolution: payload.solution,
        attempts: payload.attempts,
        solved,
      };
      results.runs = results.runs || [];
      results.runs.unshift(runRecord);

      saveResults(results);
      sendJson(res, 200, { ok: true, run: runRecord });
    } catch (error) {
      sendJson(res, 400, { ok: false, error: error.message });
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(port, () => {
  console.log(`Wordle UI server running at http://localhost:${port}`);
});
