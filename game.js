(() => {
  'use strict';

  const COLS = 10;
  const ROWS = 20;
  const BLOCK = 30;
  const LEADERBOARD_KEY = 'dragonTetrisLeaderboard';
  const MAX_LEADERBOARD = 10;

  const DIFFICULTY = {
    easy: {
      label: 'Easy · 易',
      baseInterval: 900,
      minInterval: 180,
      levelFactor: 55,
      softDropBonus: 1,
    },
    profi: {
      label: 'Profi · 专业',
      baseInterval: 450,
      minInterval: 80,
      levelFactor: 35,
      softDropBonus: 2,
    },
  };

  const COLORS = {
    I: { fill: '#4a8b72', glow: '#6bc4a0' },
    O: { fill: '#c9a227', glow: '#e8c547' },
    T: { fill: '#8b1a1a', glow: '#c41e3a' },
    S: { fill: '#2d5a4a', glow: '#4a9078' },
    Z: { fill: '#7a3020', glow: '#b84830' },
    J: { fill: '#3a2858', glow: '#6a4898' },
    L: { fill: '#8b5a18', glow: '#c48828' },
  };

  const SHAPES = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    O: [[1, 1], [1, 1]],
    T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
  };

  const PIECE_KEYS = Object.keys(SHAPES);

  // DOM
  const startScreen = document.getElementById('start-screen');
  const gameScreen = document.getElementById('game-screen');
  const startForm = document.getElementById('start-form');
  const playerNameInput = document.getElementById('player-name');
  const displayName = document.getElementById('display-name');
  const displayDifficulty = document.getElementById('display-difficulty');
  const scoreEl = document.getElementById('score');
  const levelEl = document.getElementById('level');
  const linesEl = document.getElementById('lines');
  const canvas = document.getElementById('game-canvas');
  const nextCanvas = document.getElementById('next-canvas');
  const ctx = canvas.getContext('2d');
  const nextCtx = nextCanvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const overlayText = document.getElementById('overlay-text');
  const pauseBtn = document.getElementById('pause-btn');
  const quitBtn = document.getElementById('quit-btn');
  const gameOverModal = document.getElementById('game-over-modal');
  const finalScoreEl = document.getElementById('final-score');
  const rankMessageEl = document.getElementById('rank-message');
  const playAgainBtn = document.getElementById('play-again-btn');
  const menuBtn = document.getElementById('menu-btn');
  const leaderboardList = document.getElementById('leaderboard-list');

  // State
  let playerName = '';
  let difficulty = 'easy';
  let board = [];
  let current = null;
  let next = null;
  let score = 0;
  let level = 1;
  let lines = 0;
  let dropTimer = null;
  let lastTime = 0;
  let dropAccumulator = 0;
  let paused = false;
  let gameOver = false;
  let running = false;

  function createBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  }

  function randomPiece() {
    const type = PIECE_KEYS[Math.floor(Math.random() * PIECE_KEYS.length)];
    return {
      type,
      shape: SHAPES[type].map(row => [...row]),
      x: Math.floor(COLS / 2) - Math.ceil(SHAPES[type][0].length / 2),
      y: 0,
    };
  }

  function rotateMatrix(matrix) {
    const n = matrix.length;
    const rotated = matrix.map(row => [...row]);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        rotated[x][n - 1 - y] = matrix[y][x];
      }
    }
    return rotated;
  }

  function collides(piece, offsetX = 0, offsetY = 0, shape = piece.shape) {
    for (let y = 0; y < shape.length; y++) {
      for (let x = 0; x < shape[y].length; x++) {
        if (!shape[y][x]) continue;
        const nx = piece.x + x + offsetX;
        const ny = piece.y + y + offsetY;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && board[ny][nx]) return true;
      }
    }
    return false;
  }

  function getDropInterval() {
    const cfg = DIFFICULTY[difficulty];
    const interval = cfg.baseInterval - (level - 1) * cfg.levelFactor;
    return Math.max(cfg.minInterval, interval);
  }

  function lockPiece() {
    const { type, shape, x, y } = current;
    for (let row = 0; row < shape.length; row++) {
      for (let col = 0; col < shape[row].length; col++) {
        if (!shape[row][col]) continue;
        const by = y + row;
        const bx = x + col;
        if (by >= 0) board[by][bx] = type;
      }
    }
    clearLines();
    spawnPiece();
  }

  function clearLines() {
    let cleared = 0;
    for (let row = ROWS - 1; row >= 0; row--) {
      if (board[row].every(cell => cell !== null)) {
        board.splice(row, 1);
        board.unshift(Array(COLS).fill(null));
        cleared++;
        row++;
      }
    }
    if (cleared > 0) {
      const points = [0, 100, 300, 500, 800][cleared] * level;
      score += points;
      lines += cleared;
      level = Math.floor(lines / 10) + 1;
      updateHUD();
    }
  }

  function spawnPiece() {
    current = next || randomPiece();
    next = randomPiece();
    if (collides(current)) {
      endGame();
    }
    drawNext();
  }

  function movePiece(dx, dy) {
    if (!current || paused || gameOver) return false;
    if (!collides(current, dx, dy)) {
      current.x += dx;
      current.y += dy;
      return true;
    }
    return false;
  }

  function rotatePiece() {
    if (!current || paused || gameOver) return;
    const rotated = rotateMatrix(current.shape);
    const kicks = [0, -1, 1, -2, 2];
    for (const kick of kicks) {
      if (!collides(current, kick, 0, rotated)) {
        current.shape = rotated;
        current.x += kick;
        return;
      }
    }
  }

  function hardDrop() {
    if (!current || paused || gameOver) return;
    let dropped = 0;
    while (!collides(current, 0, 1)) {
      current.y++;
      dropped++;
    }
    score += dropped * 2;
    lockPiece();
    updateHUD();
  }

  function softDrop() {
    if (!current || paused || gameOver) return;
    if (movePiece(0, 1)) {
      score += DIFFICULTY[difficulty].softDropBonus;
      updateHUD();
    } else {
      lockPiece();
    }
  }

  function drawBlock(context, x, y, type, size = BLOCK) {
    const colors = COLORS[type];
    const pad = 2;
    const px = x * size + pad;
    const py = y * size + pad;
    const s = size - pad * 2;

    context.fillStyle = colors.fill;
    context.fillRect(px, py, s, s);

    context.strokeStyle = colors.glow;
    context.lineWidth = 1.5;
    context.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);

    context.fillStyle = 'rgba(255,255,255,0.12)';
    context.fillRect(px + 2, py + 2, s * 0.4, s * 0.25);
  }

  function drawBoard() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (board[y][x]) {
          drawBlock(ctx, x, y, board[y][x]);
        }
      }
    }

    if (current) {
      const ghost = { ...current, y: current.y };
      while (!collides(ghost, 0, 1)) ghost.y++;
      for (let y = 0; y < current.shape.length; y++) {
        for (let x = 0; x < current.shape[y].length; x++) {
          if (!current.shape[y][x]) continue;
          const gx = current.x + x;
          const gy = ghost.y + y;
          if (gy >= 0) {
            ctx.fillStyle = 'rgba(201, 162, 39, 0.15)';
            ctx.fillRect(gx * BLOCK + 2, gy * BLOCK + 2, BLOCK - 4, BLOCK - 4);
          }
        }
      }

      for (let y = 0; y < current.shape.length; y++) {
        for (let x = 0; x < current.shape[y].length; x++) {
          if (!current.shape[y][x]) continue;
          const bx = current.x + x;
          const by = current.y + y;
          if (by >= 0) drawBlock(ctx, bx, by, current.type);
        }
      }
    }
  }

  function drawNext() {
    nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    if (!next) return;

    const size = 24;
    const shape = next.shape;
    const offsetX = Math.floor((4 - shape[0].length) / 2);
    const offsetY = Math.floor((4 - shape.length) / 2);

    for (let y = 0; y < shape.length; y++) {
      for (let x = 0; x < shape[y].length; x++) {
        if (shape[y][x]) {
          drawBlock(nextCtx, offsetX + x, offsetY + y, next.type, size);
        }
      }
    }
  }

  function updateHUD() {
    scoreEl.textContent = score.toLocaleString();
    levelEl.textContent = level;
    linesEl.textContent = lines;
  }

  function gameLoop(timestamp) {
    if (!running) return;

    if (!paused && !gameOver) {
      const delta = timestamp - lastTime;
      lastTime = timestamp;
      dropAccumulator += delta;

      const interval = getDropInterval();
      while (dropAccumulator >= interval) {
        dropAccumulator -= interval;
        if (!movePiece(0, 1)) {
          lockPiece();
        }
      }
    }

    drawBoard();
    requestAnimationFrame(gameLoop);
  }

  function startGame() {
    board = createBoard();
    score = 0;
    level = 1;
    lines = 0;
    paused = false;
    gameOver = false;
    running = true;
    dropAccumulator = 0;
    lastTime = performance.now();

    next = randomPiece();
    spawnPiece();
    updateHUD();

    overlay.classList.add('hidden');
    gameOverModal.classList.add('hidden');
    pauseBtn.textContent = 'Pause';

    requestAnimationFrame(gameLoop);
  }

  function pauseGame() {
    if (gameOver || !running) return;
    paused = !paused;
    if (paused) {
      overlayText.textContent = 'Paused · 暂停';
      overlay.classList.remove('hidden');
      pauseBtn.textContent = 'Resume';
    } else {
      overlay.classList.add('hidden');
      pauseBtn.textContent = 'Pause';
      lastTime = performance.now();
    }
  }

  function endGame() {
    gameOver = true;
    running = false;
    finalScoreEl.textContent = score.toLocaleString();

    const rank = saveScore(playerName, score, difficulty);
    renderLeaderboard();

    if (rank > 0 && rank <= MAX_LEADERBOARD) {
      rankMessageEl.textContent = `You reached #${rank} on the Hall of Dragons!`;
    } else {
      rankMessageEl.textContent = 'Train harder — the dragon awaits your return.';
    }

    gameOverModal.classList.remove('hidden');
  }

  function quitToMenu() {
    running = false;
    gameOver = false;
    paused = false;
    gameScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
    gameOverModal.classList.add('hidden');
    overlay.classList.add('hidden');
    headerVisible(true);
  }

  function headerVisible(show) {
    document.querySelector('.header').style.display = show ? '' : 'none';
  }

  // Leaderboard
  function loadLeaderboard() {
    try {
      const data = localStorage.getItem(LEADERBOARD_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  function saveScore(name, playerScore, diff) {
    const entries = loadLeaderboard();
    entries.push({
      name,
      score: playerScore,
      difficulty: diff,
      date: new Date().toISOString(),
    });
    entries.sort((a, b) => b.score - a.score);
    const trimmed = entries.slice(0, MAX_LEADERBOARD);
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(trimmed));

    const rank = trimmed.findIndex(e => e.name === name && e.score === playerScore && e.difficulty === diff) + 1;
    return rank;
  }

  function renderLeaderboard() {
    const entries = loadLeaderboard();
    leaderboardList.innerHTML = '';

    if (entries.length === 0) {
      const li = document.createElement('li');
      li.className = 'leaderboard-empty';
      li.textContent = 'No warriors yet — be the first!';
      li.style.display = 'block';
      li.style.gridColumn = '1 / -1';
      leaderboardList.appendChild(li);
      return;
    }

    entries.forEach(entry => {
      const li = document.createElement('li');
      const diffLabel = entry.difficulty === 'profi' ? '龍' : '☯';

      li.innerHTML = `
        <span class="leaderboard-name">${escapeHtml(entry.name)}</span>
        <span class="leaderboard-score">${entry.score.toLocaleString()}</span>
        <span class="leaderboard-meta">${diffLabel} ${entry.difficulty === 'profi' ? 'Profi' : 'Easy'}</span>
      `;
      leaderboardList.appendChild(li);
    });
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // Events
  startForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = playerNameInput.value.trim();
    if (!name) {
      playerNameInput.focus();
      return;
    }

    playerName = name;
    difficulty = startForm.querySelector('input[name="difficulty"]:checked').value;

    displayName.textContent = playerName;
    displayDifficulty.textContent = DIFFICULTY[difficulty].label;

    startScreen.classList.add('hidden');
    gameScreen.classList.remove('hidden');
    headerVisible(false);

    renderLeaderboard();
    startGame();
  });

  document.addEventListener('keydown', (e) => {
    if (!running || gameOver) return;

    if (e.key === 'p' || e.key === 'P') {
      pauseGame();
      return;
    }
    if (paused) return;

    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        movePiece(-1, 0);
        break;
      case 'ArrowRight':
        e.preventDefault();
        movePiece(1, 0);
        break;
      case 'ArrowDown':
        e.preventDefault();
        softDrop();
        break;
      case 'ArrowUp':
        e.preventDefault();
        rotatePiece();
        break;
      case ' ':
        e.preventDefault();
        hardDrop();
        break;
    }
  });

  pauseBtn.addEventListener('click', pauseGame);
  quitBtn.addEventListener('click', quitToMenu);
  playAgainBtn.addEventListener('click', () => {
    gameOverModal.classList.add('hidden');
    startGame();
  });
  menuBtn.addEventListener('click', quitToMenu);

  // Init
  renderLeaderboard();
  playerNameInput.focus();
})();
