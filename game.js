(() => {
  'use strict';

  // Canvas & DOM references
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const hudLap = document.getElementById('hud-lap');
  const hudTime = document.getElementById('hud-time');
  const hudCoins = document.getElementById('hud-coins');
  const hudBest = document.getElementById('hud-best');
  const muteBtn = document.getElementById('mute-btn');
  const boostBadge = document.getElementById('boost-badge');

  const startOverlay = document.getElementById('start-overlay');
  const finishOverlay = document.getElementById('finish-overlay');
  const startBest = document.getElementById('start-best');
  const finalTimeEl = document.getElementById('final-time');
  const finalBestEl = document.getElementById('final-best');
  const finalCoinsEl = document.getElementById('final-coins');
  const newRecordBadge = document.getElementById('new-record-badge');

  const startBtn = document.getElementById('start-btn');
  const restartBtn = document.getElementById('restart-btn');
  const btnLeft = document.getElementById('btn-left');
  const btnRight = document.getElementById('btn-right');

  // Constants
  const W = canvas.width;   // 420
  const H = canvas.height;  // 680
  const ROAD_X = 56;
  const ROAD_W = W - ROAD_X * 2; // 308
  const TOTAL_LAPS = 3;
  const LAP_DISTANCE = 2800; // pixels of road travel per lap
  const BEST_TIME_KEY = 'auto_rally_best_time_ms';
  const MUTE_KEY = 'auto_rally_muted';

  const BASE_SPEED = 320;
  const BOOST_SPEED = 520;
  const HIT_SPEED = 140;

  // Audio (Web Audio API - offline, zero dependencies)
  let audioCtx = null;
  let isMuted = localStorage.getItem(MUTE_KEY) === 'true';

  function updateMuteUI() {
    muteBtn.textContent = isMuted ? '🔇' : '🔊';
    muteBtn.setAttribute('aria-label', isMuted ? 'Unmute sound' : 'Mute sound');
  }

  function ensureAudio() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freq, duration, type = 'sine', volume = 0.14, slideTo = null) {
    if (isMuted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function sfxCoin() {
    playTone(880, 0.08, 'triangle', 0.15);
    setTimeout(() => playTone(1320, 0.11, 'triangle', 0.14), 45);
  }

  function sfxHit() {
    playTone(170, 0.2, 'sawtooth', 0.18, 60);
  }

  function sfxBoost() {
    playTone(360, 0.25, 'square', 0.1, 880);
  }

  function sfxLap() {
    playTone(523.25, 0.1, 'triangle', 0.15);
    setTimeout(() => playTone(659.25, 0.14, 'triangle', 0.15), 90);
  }

  function sfxFinish() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => playTone(n, 0.18, 'triangle', 0.16), idx * 100);
    });
  }

  // Formatting & Storage
  function formatTime(ms) {
    if (ms === null || ms === undefined || Number.isNaN(ms)) return '--:--.--';
    const totalCs = Math.floor(ms / 10);
    const cs = totalCs % 100;
    const totalSec = Math.floor(totalCs / 100);
    const sec = totalSec % 60;
    const min = Math.floor(totalSec / 60);
    return (
      String(min).padStart(2, '0') +
      ':' +
      String(sec).padStart(2, '0') +
      '.' +
      String(cs).padStart(2, '0')
    );
  }

  function loadBestTime() {
    const raw = localStorage.getItem(BEST_TIME_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  function saveBestTime(ms) {
    localStorage.setItem(BEST_TIME_KEY, String(Math.round(ms)));
  }

  // Game State
  let bestTimeMs = loadBestTime();
  let state = 'idle'; // 'idle' | 'racing' | 'finished'
  let lastTimestamp = 0;

  let raceTimeMs = 0;
  let totalDistance = 0;
  let currentLap = 1;
  let coinsCollected = 0;
  let roadScroll = 0;

  let boostTimer = 0;
  let hitTimer = 0;
  let invulnTimer = 0;
  let shakeTimer = 0;

  let obstacleSpawnTimer = 0;
  let coinSpawnTimer = 0;
  let boostSpawnTimer = 0;

  const player = {
    x: W / 2,
    y: H - 115,
    w: 44,
    h: 68,
    vx: 0,
    steerSpeed: 310,
    tilt: 0
  };

  let obstacles = [];
  let coins = [];
  let powerUps = [];
  let floatingTexts = [];

  // Input State
  const input = {
    left: false,
    right: false
  };

  function syncBestDisplays() {
    const formatted = formatTime(bestTimeMs);
    hudBest.textContent = formatted;
    startBest.textContent = formatted;
    finalBestEl.textContent = formatted;
  }

  function resetGame() {
    raceTimeMs = 0;
    totalDistance = 0;
    currentLap = 1;
    coinsCollected = 0;
    roadScroll = 0;
    boostTimer = 0;
    hitTimer = 0;
    invulnTimer = 0;
    shakeTimer = 0;

    obstacleSpawnTimer = 0.7;
    coinSpawnTimer = 0.4;
    boostSpawnTimer = 4.5;

    player.x = W / 2;
    player.vx = 0;
    player.tilt = 0;

    obstacles = [];
    coins = [];
    powerUps = [];
    floatingTexts = [];

    boostBadge.classList.add('hidden');
    hudLap.textContent = `1 / ${TOTAL_LAPS}`;
    hudTime.textContent = '00:00.00';
    hudCoins.textContent = '0';
    syncBestDisplays();
  }

  function startRace() {
    ensureAudio();
    resetGame();
    state = 'racing';
    startOverlay.classList.add('hidden');
    finishOverlay.classList.add('hidden');
    playTone(440, 0.12, 'triangle', 0.14, 660);
  }

  function finishRace() {
    state = 'finished';
    boostBadge.classList.add('hidden');
    sfxFinish();

    let isNewRecord = false;
    if (bestTimeMs === null || raceTimeMs < bestTimeMs) {
      bestTimeMs = raceTimeMs;
      saveBestTime(bestTimeMs);
      isNewRecord = true;
    }

    syncBestDisplays();
    finalTimeEl.textContent = formatTime(raceTimeMs);
    finalCoinsEl.textContent = String(coinsCollected);
    newRecordBadge.classList.toggle('hidden', !isNewRecord);
    finishOverlay.classList.remove('hidden');
  }

  // Spawning helpers
  function randomRoadX(margin) {
    const minX = ROAD_X + margin;
    const maxX = ROAD_X + ROAD_W - margin;
    return minX + Math.random() * (maxX - minX);
  }

  function spawnObstacle() {
    const types = ['cone', 'barrier', 'pothole'];
    const type = types[Math.floor(Math.random() * types.length)];
    const w = type === 'barrier' ? 54 : 34;
    const h = type === 'barrier' ? 28 : 34;
    obstacles.push({
      type,
      x: randomRoadX(w / 2 + 12),
      y: -45,
      w,
      h
    });
  }

  function spawnCoin() {
    const x = randomRoadX(24);
    coins.push({
      x,
      y: -30,
      r: 14,
      spin: Math.random() * Math.PI * 2
    });
  }

  function spawnPowerUp() {
    powerUps.push({
      x: randomRoadX(26),
      y: -35,
      r: 17,
      pulse: 0
    });
  }

  function addFloatingText(text, x, y, color) {
    floatingTexts.push({ text, x, y, color, life: 0.75 });
  }

  // Collision helper (circle/rect simplified to AABB with slight forgiveness)
  function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return (
      Math.abs(ax - bx) < (aw + bw) * 0.5 &&
      Math.abs(ay - by) < (ah + bh) * 0.5
    );
  }

  // Update Loop
  function update(dt) {
    if (state !== 'racing') return;

    raceTimeMs += dt * 1000;
    hudTime.textContent = formatTime(raceTimeMs);

    // Timers
    if (boostTimer > 0) {
      boostTimer = Math.max(0, boostTimer - dt);
      if (boostTimer === 0) boostBadge.classList.add('hidden');
    }
    if (hitTimer > 0) hitTimer = Math.max(0, hitTimer - dt);
    if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

    // Current forward speed
    let speed = BASE_SPEED;
    if (hitTimer > 0) {
      speed = HIT_SPEED;
    } else if (boostTimer > 0) {
      speed = BOOST_SPEED;
    }

    // Distance & Lap progression
    const stepDist = speed * dt;
    roadScroll += stepDist;
    totalDistance += stepDist;

    const computedLap = Math.floor(totalDistance / LAP_DISTANCE) + 1;
    if (computedLap > currentLap) {
      if (computedLap > TOTAL_LAPS) {
        hudLap.textContent = `${TOTAL_LAPS} / ${TOTAL_LAPS}`;
        finishRace();
        return;
      } else {
        currentLap = computedLap;
        hudLap.textContent = `${currentLap} / ${TOTAL_LAPS}`;
        addFloatingText(`LAP ${currentLap}!`, W / 2, H * 0.35, '#4ade80');
        sfxLap();
      }
    }

    // Player steering
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const targetVx = dir * player.steerSpeed;
    player.vx += (targetVx - player.vx) * Math.min(1, dt * 14);
    player.x += player.vx * dt;

    const minPlayerX = ROAD_X + player.w / 2 + 6;
    const maxPlayerX = ROAD_X + ROAD_W - player.w / 2 - 6;
    if (player.x < minPlayerX) {
      player.x = minPlayerX;
      player.vx = 0;
    } else if (player.x > maxPlayerX) {
      player.x = maxPlayerX;
      player.vx = 0;
    }
    player.tilt = (player.vx / player.steerSpeed) * 0.14;

    // Spawning
    obstacleSpawnTimer -= dt;
    if (obstacleSpawnTimer <= 0) {
      spawnObstacle();
      obstacleSpawnTimer = 0.75 + Math.random() * 0.7;
    }

    coinSpawnTimer -= dt;
    if (coinSpawnTimer <= 0) {
      spawnCoin();
      coinSpawnTimer = 0.65 + Math.random() * 0.65;
    }

    boostSpawnTimer -= dt;
    if (boostSpawnTimer <= 0) {
      spawnPowerUp();
      boostSpawnTimer = 6.5 + Math.random() * 4.5;
    }

    // Move & collide obstacles
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const ob = obstacles[i];
      ob.y += stepDist;
      if (
        invulnTimer <= 0 &&
        rectsOverlap(player.x, player.y, player.w - 8, player.h - 10, ob.x, ob.y, ob.w - 6, ob.h - 6)
      ) {
        hitTimer = 0.9;
        invulnTimer = 1.25;
        shakeTimer = 0.25;
        boostTimer = 0;
        boostBadge.classList.add('hidden');
        addFloatingText('OUCH!', player.x, player.y - 40, '#f87171');
        sfxHit();
        obstacles.splice(i, 1);
        continue;
      }
      if (ob.y > H + 60) {
        obstacles.splice(i, 1);
      }
    }

    // Move & collect coins
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.y += stepDist;
      c.spin += dt * 7;
      if (rectsOverlap(player.x, player.y, player.w, player.h, c.x, c.y, c.r * 2, c.r * 2)) {
        coinsCollected += 1;
        hudCoins.textContent = String(coinsCollected);
        addFloatingText('+1 🪙', c.x, c.y - 10, '#facc15');
        sfxCoin();
        coins.splice(i, 1);
        continue;
      }
      if (c.y > H + 40) {
        coins.splice(i, 1);
      }
    }

    // Move & collect power-ups
    for (let i = powerUps.length - 1; i >= 0; i--) {
      const p = powerUps[i];
      p.y += stepDist;
      p.pulse += dt * 6;
      if (rectsOverlap(player.x, player.y, player.w, player.h, p.x, p.y, p.r * 2, p.r * 2)) {
        boostTimer = 3.2;
        hitTimer = 0;
        boostBadge.classList.remove('hidden');
        addFloatingText('TURBO!', p.x, p.y - 12, '#fb923c');
        sfxBoost();
        powerUps.splice(i, 1);
        continue;
      }
      if (p.y > H + 40) {
        powerUps.splice(i, 1);
      }
    }

    // Floating texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 48 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
  }

  // Drawing helpers
  function drawEnvironment() {
    // Grass background
    ctx.fillStyle = '#1f7a3e';
    ctx.fillRect(0, 0, W, H);

    // Subtle grass stripes for speed feel
    ctx.fillStyle = '#1b6b36';
    const stripeH = 60;
    const grassOffset = roadScroll % (stripeH * 2);
    for (let y = -stripeH * 2 + grassOffset; y < H; y += stripeH * 2) {
      ctx.fillRect(0, y, ROAD_X, stripeH);
      ctx.fillRect(ROAD_X + ROAD_W, y, W - (ROAD_X + ROAD_W), stripeH);
    }

    // Asphalt road
    ctx.fillStyle = '#334155';
    ctx.fillRect(ROAD_X, 0, ROAD_W, H);

    // Rumble strips (red/white curbs)
    const curbW = 10;
    const curbH = 34;
    const curbOffset = roadScroll % (curbH * 2);
    for (let y = -curbH * 2 + curbOffset; y < H; y += curbH) {
      const isRed = Math.floor((y - curbOffset) / curbH) % 2 === 0;
      ctx.fillStyle = isRed ? '#ef4444' : '#f8fafc';
      ctx.fillRect(ROAD_X, y, curbW, curbH);
      ctx.fillRect(ROAD_X + ROAD_W - curbW, y, curbW, curbH);
    }

    // Dashed lane markings (3 lanes => 2 inner dashed lines)
    ctx.fillStyle = '#e2e8f0';
    const dashH = 38;
    const gap = 34;
    const period = dashH + gap;
    const dashOffset = roadScroll % period;
    const lane1X = ROAD_X + ROAD_W / 3;
    const lane2X = ROAD_X + (ROAD_W * 2) / 3;

    for (let y = -period + dashOffset; y < H; y += period) {
      ctx.fillRect(lane1X - 3, y, 6, dashH);
      ctx.fillRect(lane2X - 3, y, 6, dashH);
    }

    // Checkered lap/finish line visual near end of each lap
    const distInLap = totalDistance % LAP_DISTANCE;
    const distToLine = LAP_DISTANCE - distInLap;
    if (distToLine < H + 40 && state === 'racing') {
      const lineY = player.y - distToLine;
      if (lineY > -40 && lineY < H + 40) {
        const sq = 16;
        const cols = Math.floor((ROAD_W - 20) / sq);
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < cols; c++) {
            ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#0f172a';
            ctx.fillRect(ROAD_X + 10 + c * sq, lineY + r * sq, sq, sq);
          }
        }
      }
    }
  }

  function drawObstacles() {
    for (const ob of obstacles) {
      ctx.save();
      ctx.translate(ob.x, ob.y);
      if (ob.type === 'cone') {
        // Traffic cone
        ctx.fillStyle = '#ea580c';
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ob.type === 'barrier') {
        // Road barrier
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-ob.w / 2, -ob.h / 2, ob.w, ob.h);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-ob.w / 2 + 6, -4, ob.w - 12, 8);
      } else {
        // Pothole
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.ellipse(0, 0, 17, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawCoins() {
    for (const c of coins) {
      const scaleX = 0.45 + 0.55 * Math.abs(Math.cos(c.spin));
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(scaleX, 1);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(0, 0, c.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(-3, -3, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPowerUps() {
    for (const p of powerUps) {
      const scale = 1 + Math.sin(p.pulse) * 0.08;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(scale, scale);

      // Glow circle
      ctx.fillStyle = 'rgba(249, 115, 22, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 6, 0, Math.PI * 2);
      ctx.fill();

      // Badge
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(0, 0, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff7ed';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Lightning bolt
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(2, -10);
      ctx.lineTo(-7, 1);
      ctx.lineTo(0, 1);
      ctx.lineTo(-2, 10);
      ctx.lineTo(7, -1);
      ctx.lineTo(0, -1);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }

  function drawAutoRickshaw() {
    // Blink when invulnerable after hitting obstacle
    if (invulnTimer > 0 && Math.floor(invulnTimer * 14) % 2 === 0) {
      return;
    }

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.tilt);

    // Boost flame behind rickshaw
    if (boostTimer > 0) {
      const flicker = 10 + Math.random() * 12;
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(-10, player.h / 2 - 2);
      ctx.lineTo(0, player.h / 2 + flicker + 10);
      ctx.lineTo(10, player.h / 2 - 2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(-5, player.h / 2 - 2);
      ctx.lineTo(0, player.h / 2 + flicker);
      ctx.lineTo(5, player.h / 2 - 2);
      ctx.closePath();
      ctx.fill();
    }

    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 22, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3 Wheels (1 front, 2 rear)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-4, -player.h / 2 - 3, 8, 12); // front wheel
    ctx.fillRect(-player.w / 2 - 3, 12, 7, 16); // rear left
    ctx.fillRect(player.w / 2 - 4, 12, 7, 16);  // rear right

    // Lower body (classic green)
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.roundRect(-player.w / 2, -player.h / 2 + 8, player.w, player.h - 10, [14, 14, 8, 8]);
    ctx.fill();

    // Front nose (yellow)
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.roundRect(-14, -player.h / 2 + 2, 28, 18, [12, 12, 4, 4]);
    ctx.fill();

    // Windshield
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.roundRect(-13, -player.h / 2 + 13, 26, 10, 4);
    ctx.fill();

    // Canopy roof (yellow/black classic auto roof)
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.roundRect(-player.w / 2 + 4, -8, player.w - 8, 36, 8);
    ctx.fill();

    // Roof stripe
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-3, -6, 6, 32);

    // Headlight
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, -player.h / 2 + 4, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawFloatingTexts() {
    ctx.save();
    ctx.font = 'bold 16px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    for (const ft of floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / 0.75);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  function render() {
    ctx.save();
    if (shakeTimer > 0) {
      const mag = 5;
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    drawEnvironment();
    drawCoins();
    drawPowerUps();
    drawObstacles();
    drawAutoRickshaw();
    drawFloatingTexts();

    ctx.restore();
  }

  function gameLoop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;

    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  // Event Listeners: Keyboard
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      input.left = true;
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      input.right = true;
    } else if (e.key === ' ' || e.key === 'Enter') {
      if (state !== 'racing') {
        startRace();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      input.left = false;
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      input.right = false;
    }
  });

  // Event Listeners: Touch / Pointer buttons
  function bindSteerButton(btn, side) {
    const activate = (e) => {
      e.preventDefault();
      ensureAudio();
      input[side] = true;
      btn.classList.add('active');
    };
    const deactivate = (e) => {
      e.preventDefault();
      input[side] = false;
      btn.classList.remove('active');
    };

    btn.addEventListener('pointerdown', activate);
    btn.addEventListener('pointerup', deactivate);
    btn.addEventListener('pointercancel', deactivate);
    btn.addEventListener('pointerleave', deactivate);
  }

  bindSteerButton(btnLeft, 'left');
  bindSteerButton(btnRight, 'right');

  // Also allow tapping/holding left or right half of the canvas directly
  canvas.addEventListener('pointerdown', (e) => {
    if (state !== 'racing') return;
    ensureAudio();
    const rect = canvas.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    if (relX < rect.width / 2) {
      input.left = true;
      input.right = false;
    } else {
      input.right = true;
      input.left = false;
    }
  });

  const clearCanvasTouch = () => {
    input.left = false;
    input.right = false;
  };
  canvas.addEventListener('pointerup', clearCanvasTouch);
  canvas.addEventListener('pointercancel', clearCanvasTouch);

  // Buttons
  startBtn.addEventListener('click', startRace);
  restartBtn.addEventListener('click', startRace);

  muteBtn.addEventListener('click', () => {
    ensureAudio();
    isMuted = !isMuted;
    localStorage.setItem(MUTE_KEY, String(isMuted));
    updateMuteUI();
  });

  // Init
  updateMuteUI();
  resetGame();
  requestAnimationFrame(gameLoop);
})();
