const status = document.getElementById('status');
const resultCard = document.getElementById('result-card');
const runDate = document.getElementById('run-date');
const runSolution = document.getElementById('run-solution');
const runAttempts = document.getElementById('run-attempts');
const runSolved = document.getElementById('run-solved');
const runGuesses = document.getElementById('run-guesses');
const runFeedback = document.getElementById('run-feedback');
const runButton = document.getElementById('run-button');

async function loadResult() {
  setStatus('Loading latest result for today\'s Wordle...', 'info');

  try {
    const response = await fetch('/api/latest');
    const data = await response.json();

    if (!response.ok) {
      setStatus(data.error || 'Result not found.', 'error');
      return;
    }

    renderResult(data.run);
    setStatus('Loaded latest today\'s Wordle bot result.', 'success');
  } catch (error) {
    setStatus(`Unable to load result: ${error.message}`, 'error');
  }
}

async function runToday() {
  setStatus('Running the bot on today\'s Wordle...', 'info');
  runButton.disabled = true;

  try {
    const response = await fetch('/api/run-today', { method: 'POST' });
    const data = await response.json();

    if (!response.ok) {
      setStatus(data.error || 'Bot run failed.', 'error');
      return;
    }

    if (!data.run || !Array.isArray(data.run.feedback)) {
      setStatus('Bot run returned invalid result data.', 'error');
      return;
    }

    renderResult(data.run);
    setStatus('Bot run completed for today\'s Wordle.', 'success');
  } catch (error) {
    setStatus(`Bot run failed: ${error.message}`, 'error');
  } finally {
    runButton.disabled = false;
  }
}

function renderResult(run) {
  runDate.textContent = run.date || new Date().toISOString().slice(0, 10);
  runSolution.textContent = run.solution;
  runAttempts.textContent = run.attempts;
  runSolved.textContent = run.solved ? 'Yes' : 'No';
  runGuesses.textContent = run.guesses.join('\n');
  runFeedback.textContent = run.feedback.join('\n');
  resultCard.hidden = false;
}

function setStatus(message, type) {
  status.textContent = message;
  status.className = `status ${type}`;
}

runButton.addEventListener('click', runToday);
loadResult();
