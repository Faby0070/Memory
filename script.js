const menuScreen = document.getElementById("menu-screen");
const gameScreen = document.getElementById("game-screen");
const resultModal = document.getElementById("result-modal");

const settingsForm = document.getElementById("settings-form");
const backToMenuBtn = document.getElementById("back-to-menu");
const restartBtn = document.getElementById("restart");
const playAgainBtn = document.getElementById("play-again");
const changeSettingsBtn = document.getElementById("change-settings");

const movesEl = document.getElementById("moves");
const matchesEl = document.getElementById("matches");
const timeEl = document.getElementById("time");

const gridEl = document.getElementById("grid");
const resultTitleEl = document.getElementById("result-title");
const resultMessageEl = document.getElementById("result-message");

const timerEnabledEl = document.getElementById("timerEnabled");
const timeLimitEl = document.getElementById("timeLimit");
const showHintsEl = document.getElementById("showHints");
const soundEnabledEl = document.getElementById("soundEnabled");
const animationsEnabledEl = document.getElementById("animationsEnabled");
const historyListEl = document.getElementById("history-list");

let state = {
  rows: 0,
  cols: 0,
  difficulty: "medium",
  theme: "symbols",
  timerEnabled: true,
  timeLimit: 120,
  soundEnabled: true,
  animationsEnabled: true,
  gridValues: [],
  flipped: [],
  matchedIds: new Set(),
  moves: 0,
  matches: 0,
  totalPairs: 0,
  timerId: null,
  elapsed: 0,
  remaining: null,
  gameOver: false,
};

let audioCtx = null;

const symbolSets = {
  symbols: ["★", "◆", "●", "☀", "☂", "✿", "♠", "♣", "♥", "♦", "✦", "☯"],
  numbers: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"],
  letters: "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""),
};

function resetState() {
  if (state.timerId) {
    clearInterval(state.timerId);
  }
  state = {
    ...state,
    flipped: [],
    matchedIds: new Set(),
    moves: 0,
    matches: 0,
    timerId: null,
    elapsed: 0,
    remaining: state.timerEnabled ? state.timeLimit : null,
    gameOver: false,
  };
  updateStatus();
  timeEl.textContent = state.timerEnabled ? `${state.timeLimit}s` : "0s";
}

function getDifficultySettings(difficulty) {
  switch (difficulty) {
    case "easy":
      return { rows: 3, cols: 4 };
    case "medium":
      return { rows: 4, cols: 4 };
    case "hard":
      return { rows: 4, cols: 6 };
    default:
      return { rows: 4, cols: 4 };
  }
}

function buildGridValues(rows, cols, theme) {
  const totalCards = rows * cols;
  const totalPairs = totalCards / 2;
  const source = symbolSets[theme] || symbolSets.symbols;
  const chosen = source.slice(0, totalPairs);

  const values = [];
  let idCounter = 0;
  chosen.forEach((value) => {
    values.push({ id: idCounter++, value });
    values.push({ id: idCounter++, value });
  });

  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }

  return { values, totalPairs };
}

function ensureAudioCtx() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
}

function playTone(frequency, duration, type = "sine", volume = 0.2) {
  if (!state.soundEnabled) return;
  ensureAudioCtx();
  if (!audioCtx) return;

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.value = volume;

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  const now = audioCtx.currentTime;
  osc.start(now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.stop(now + duration);
}

function playSound(name) {
  switch (name) {
    case "flip":
      playTone(420, 0.08, "square", 0.15);
      break;
    case "match":
      playTone(520, 0.09, "sine", 0.22);
      setTimeout(() => playTone(650, 0.12, "sine", 0.22), 70);
      break;
    case "mismatch":
      playTone(220, 0.14, "sawtooth", 0.2);
      break;
    case "win":
      playTone(560, 0.12, "triangle", 0.22);
      setTimeout(() => playTone(720, 0.12, "triangle", 0.22), 120);
      setTimeout(() => playTone(910, 0.16, "triangle", 0.22), 240);
      break;
    case "lose":
      playTone(320, 0.16, "sawtooth", 0.22);
      setTimeout(() => playTone(220, 0.18, "sawtooth", 0.22), 140);
      break;
    default:
      break;
  }
}

function createCardElement(card, index) {
  const tile = document.createElement("div");
  tile.className = "card-tile";

  const inner = document.createElement("div");
  inner.className = "card-inner";
  inner.dataset.index = String(index);
  inner.dataset.value = String(card.value);

  const front = document.createElement("div");
  front.className = "card-face card-front";

  const back = document.createElement("div");
  back.className = "card-face card-back";
  back.textContent = card.value;

  inner.appendChild(front);
  inner.appendChild(back);
  tile.appendChild(inner);

  inner.addEventListener("click", () => handleCardClick(inner));

  return tile;
}

function renderGrid() {
  gridEl.innerHTML = "";
  gridEl.style.gridTemplateColumns = `repeat(${state.cols}, minmax(0, 1fr))`;

  state.gridValues.forEach((card, index) => {
    const el = createCardElement(card, index);
    gridEl.appendChild(el);
  });
}

function handleCardClick(cardEl) {
  if (state.gameOver) return;
  if (cardEl.classList.contains("flipped")) return;

  if (state.flipped.length === 2) return;

  const index = Number(cardEl.dataset.index);
  if (state.matchedIds.has(index)) return;

  flipCard(cardEl, true);
  playSound("flip");
  state.flipped.push({ index, value: cardEl.dataset.value, el: cardEl });

  if (state.flipped.length === 2) {
    state.moves += 1;
    updateStatus();
    checkMatch();
  }
}

function flipCard(cardEl, faceUp) {
  if (faceUp) {
    cardEl.classList.add("flipped");
  } else {
    cardEl.classList.remove("flipped");
  }
}

function checkMatch() {
  const [first, second] = state.flipped;
  if (!first || !second) return;

  const isMatch = first.value === second.value;
  if (isMatch) {
    state.matchedIds.add(first.index);
    state.matchedIds.add(second.index);
    state.matches = state.matchedIds.size / 2;
    first.el.classList.add("matched", "disabled");
    second.el.classList.add("matched", "disabled");

    if (state.animationsEnabled) {
      first.el.classList.add("match-anim");
      second.el.classList.add("match-anim");
      setTimeout(() => {
        first.el.classList.remove("match-anim");
        second.el.classList.remove("match-anim");
      }, 450);
    }

    playSound("match");
    state.flipped = [];
    updateStatus();

    if (state.matches === state.totalPairs) {
      endGame(true);
    }
  } else {
    first.el.classList.add("disabled");
    second.el.classList.add("disabled");

    playSound("mismatch");
    setTimeout(() => {
      flipCard(first.el, false);
      flipCard(second.el, false);
      first.el.classList.remove("disabled");
      second.el.classList.remove("disabled");
      state.flipped = [];
    }, 1200);
  }
}

function updateStatus() {
  movesEl.textContent = String(state.moves);
  matchesEl.textContent = `${state.matches}/${state.totalPairs}`;
}

function startTimer() {
  if (!state.timerEnabled) return;
  if (state.timerId) clearInterval(state.timerId);

  const mode = timeLimitEl.value ? "countdown" : "stopwatch";

  state.elapsed = 0;
  state.remaining = state.timeLimit;

  function renderTime() {
    const seconds =
      mode === "countdown" ? Math.max(0, state.remaining) : state.elapsed;
    timeEl.textContent = `${seconds}s`;
  }

  renderTime();

  state.timerId = setInterval(() => {
    state.elapsed += 1;
    if (mode === "countdown") {
      state.remaining -= 1;
      if (state.remaining <= 0) {
        renderTime();
        clearInterval(state.timerId);
        endGame(false);
        return;
      }
    }
    renderTime();
  }, 1000);
}

function startGameFromSettings() {
  const formData = new FormData(settingsForm);
  const difficulty = formData.get("difficulty") || "medium";
  const theme = formData.get("theme") || "symbols";

  const { rows, cols } = getDifficultySettings(String(difficulty));

  state.rows = rows;
  state.cols = cols;
  state.difficulty = String(difficulty);
  state.theme = String(theme);
  state.timerEnabled = timerEnabledEl.checked;
  state.timeLimit = Number(timeLimitEl.value) || 120;
  state.soundEnabled = soundEnabledEl.checked;
  state.animationsEnabled = animationsEnabledEl.checked;

  const { values, totalPairs } = buildGridValues(rows, cols, state.theme);
  state.gridValues = values;
  state.totalPairs = totalPairs;

  resetState();
  renderGrid();

  menuScreen.classList.remove("active");
  gameScreen.classList.add("active");

  if (showHintsEl.checked) {
    showHintPreview();
  } else if (state.timerEnabled) {
    startTimer();
  }
}

function showHintPreview() {
  const allCards = gridEl.querySelectorAll(".card-inner");
  allCards.forEach((el) => el.classList.add("flipped", "disabled"));

  setTimeout(() => {
    allCards.forEach((el) => {
      el.classList.remove("flipped", "disabled");
    });
    if (state.timerEnabled) {
      startTimer();
    }
  }, 1200);
}

function endGame(won) {
  state.gameOver = true;
  if (state.timerId) {
    clearInterval(state.timerId);
    state.timerId = null;
  }

  resultTitleEl.textContent = won ? "You win!" : "Time's up!";

  let timeInfo;
  let timeUsedSeconds;
  if (state.timerEnabled) {
    const used = state.timeLimit - (state.remaining ?? 0);
    timeUsedSeconds = used;
    timeInfo = `Time: ${used}s`;
  } else {
    timeUsedSeconds = state.elapsed;
    timeInfo = `Time: ${state.elapsed}s`;
  }

  resultMessageEl.textContent = `Moves: ${state.moves} • Matches: ${state.matches}/${state.totalPairs} • ${timeInfo}`;

  saveGameToHistory({
    won,
    moves: state.moves,
    matches: state.matches,
    totalPairs: state.totalPairs,
    timeSeconds: timeUsedSeconds,
    difficulty: state.difficulty,
    theme: state.theme,
    rows: state.rows,
    cols: state.cols,
    usedTimer: state.timerEnabled,
  });
  renderHistory();

  if (won) {
    playSound("win");
  } else {
    playSound("lose");
  }

  resultModal.classList.remove("hidden");
}

function goToMenu() {
  if (state.timerId) {
    clearInterval(state.timerId);
  }
  resultModal.classList.add("hidden");
  gameScreen.classList.remove("active");
  menuScreen.classList.add("active");
}

function loadHistory() {
  try {
    const raw = localStorage.getItem("memory-card-history");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return [];
  } catch {
    return [];
  }
}

function saveHistoryList(list) {
  try {
    localStorage.setItem("memory-card-history", JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

function saveGameToHistory(entry) {
  const history = loadHistory();
  const now = new Date();
  const record = {
    ...entry,
    timestamp: now.toISOString(),
  };
  history.unshift(record);
  const trimmed = history.slice(0, 20);
  saveHistoryList(trimmed);
}

function formatTimeShort(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${day}.${month} ${hours}:${mins}`;
}

function renderHistory() {
  const history = loadHistory();
  historyListEl.innerHTML = "";

  if (!history.length) {
    const p = document.createElement("p");
    p.className = "history-empty";
    p.textContent = "No games played yet.";
    historyListEl.appendChild(p);
    return;
  }

  history.forEach((item) => {
    const row = document.createElement("div");
    row.className = "history-row";

    const left = document.createElement("div");
    left.innerHTML = `<strong>${item.won ? "Win" : "Loss"}</strong> · ${
      item.difficulty
    } · ${item.theme}`;

    const middle = document.createElement("div");
    middle.className = "history-meta";
    middle.textContent = `${item.moves} moves · ${item.timeSeconds}s · ${
      item.rows * item.cols
    } cards`;

    const right = document.createElement("div");
    right.className = "history-result";
    right.textContent = formatTimeShort(item.timestamp);

    row.appendChild(left);
    row.appendChild(middle);
    row.appendChild(right);

    historyListEl.appendChild(row);
  });
}

settingsForm.addEventListener("submit", (e) => {
  e.preventDefault();
  startGameFromSettings();
});

backToMenuBtn.addEventListener("click", () => {
  goToMenu();
});

restartBtn.addEventListener("click", () => {
  if (!state.rows || !state.cols) {
    startGameFromSettings();
  } else {
    const { values, totalPairs } = buildGridValues(
      state.rows,
      state.cols,
      state.theme
    );
    state.gridValues = values;
    state.totalPairs = totalPairs;
    resetState();
    renderGrid();
    if (state.timerEnabled) {
      startTimer();
    }
  }
});

playAgainBtn.addEventListener("click", () => {
  resultModal.classList.add("hidden");
  restartBtn.click();
});

changeSettingsBtn.addEventListener("click", () => {
  resultModal.classList.add("hidden");
  goToMenu();
});

timerEnabledEl.addEventListener("change", () => {
  timeLimitEl.disabled = !timerEnabledEl.checked;
});

timeLimitEl.disabled = !timerEnabledEl.checked;

soundEnabledEl.checked = state.soundEnabled;
animationsEnabledEl.checked = state.animationsEnabled;
renderHistory();

