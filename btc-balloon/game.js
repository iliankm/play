(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const context = canvas.getContext('2d', { alpha: false });
  const WORLD = { width: 420, height: 760 };
  const view = {
    width: 0,
    height: 0,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    worldWidth: WORLD.width,
    artOffsetX: 0,
    pixelRatio: 1,
    interpolation: 1
  };
  const COLORS = {
    background: '#071226',
    glassEdge: 'rgba(91, 174, 255, 0.7)',
    orange: '#f7931a',
    paleOrange: '#ffb84d',
    blue: '#3a9dff',
    white: '#f3f8ff',
    muted: '#a5b8d3',
    gold: '#f7931a'
  };
  const BULB_CURVES = [
    [[190, 520], [154, 492], [146, 466], [119, 438]],
    [[119, 438], [84, 388], [67, 327], [67, 260]],
    [[67, 260], [67, 165], [127, 88], [210, 88]],
    [[210, 88], [293, 88], [353, 165], [353, 260]],
    [[353, 260], [353, 327], [336, 388], [301, 438]],
    [[301, 438], [274, 466], [266, 492], [230, 520]]
  ];
  const BULB_OPENINGS = [
    { curve: 1, start: 0.34, end: 0.48 },
    { curve: 2, start: 0.38, end: 0.5 },
    { curve: 3, start: 0.5, end: 0.62 },
    { curve: 4, start: 0.52, end: 0.66 }
  ];
  const BITCOIN_PATTERN = [
    '.......#.#.......',
    '.......#.#.......',
    '.......#.#.......',
    '.....#######.....',
    '...###########...',
    '...##..#.#..##...',
    '...##..#.#..##...',
    '...##..#.#..##...',
    '...###########...',
    '...##..#.#..##...',
    '...##..#.#..##...',
    '...###########...',
    '...##..#.#..##...',
    '...##..#.#..##...',
    '...###########...',
    '.....#######.....',
    '.......#.#.......',
    '.......#.#.......',
    '.......#.#.......'
  ];
  const BRICK_TYPES = [
    { kind: 'teal', color: COLORS.white },
    { kind: 'amber', color: COLORS.white },
    { kind: 'violet', color: COLORS.white },
    { kind: 'blue', color: COLORS.white }
  ];
  const BRICK_SOUNDS = {
    teal: { frequency: 392, wave: 'sine' },
    amber: { frequency: 494, wave: 'triangle' },
    violet: { frequency: 587, wave: 'sine' },
    blue: { frequency: 659, wave: 'triangle' },
    bitcoin: { frequency: 784, wave: 'triangle' }
  };
  const BALL_RADIUS = 7;
  const PADDLE = { width: 96, height: 14, y: 646 };
  const BUTTON = { y: 704, width: 174, height: 42 };
  const KEY_SPEED = 450;
  const PADDLE_SMOOTHING = 26;
  const SERVE_SPEED = 330;
  const BOOSTER_DURATION = 5;
  const WIN_TEXT_DURATION = 10;
  const FIXED_STEP = 1 / 120;

  const game = {
    mode: 'ready',
    startedBefore: false,
    balls: [],
    bricks: makeBricks(),
    breaches: [],
    boosterRemaining: 0,
    drops: [],
    sats: 0,
    paddleX: view.worldWidth / 2,
    paddlePreviousX: view.worldWidth / 2,
    paddleTargetX: view.worldWidth / 2,
    winElapsed: 0,
    notice: '',
    noticeElapsed: 0
  };
  const keysDown = new Set();
  let stars = makeStars(view.worldWidth);
  let audioContext = null;
  let wallSegments = [];
  let previousFrame = 0;
  let accumulator = 0;

  function makeBricks() {
    const bricks = [];
    const columns = 17;
    const rows = 25;
    const cellSize = 16;
    const brickSize = 14;
    const startX = (WORLD.width - (columns * cellSize - 2)) / 2;
    const startY = 103;
    const logoStartColumn = Math.floor((columns - BITCOIN_PATTERN[0].length) / 2);
    const logoStartRow = 5;

    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.beginPath();
    bulbPath();
    context.closePath();

    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const x = startX + column * cellSize;
        const y = startY + row * cellSize;
        const inset = 2;
        const inside = [
          [x + inset, y + inset],
          [x + brickSize - inset, y + inset],
          [x + inset, y + brickSize - inset],
          [x + brickSize - inset, y + brickSize - inset],
          [x + brickSize / 2, y + brickSize / 2]
        ].every(([pointX, pointY]) => context.isPointInPath(pointX, pointY));
        if (!inside) continue;

        const logoRow = row - logoStartRow;
        const logoColumn = column - logoStartColumn;
        const isBitcoin = BITCOIN_PATTERN[logoRow]?.[logoColumn] === '#';
        const type = BRICK_TYPES[(row + column * 2) % BRICK_TYPES.length];
        bricks.push({
          x: x + view.artOffsetX,
          y,
          width: brickSize,
          height: brickSize,
          kind: isBitcoin ? 'bitcoin' : type.kind,
          color: isBitcoin ? COLORS.gold : type.color,
          id: `brick-${row}-${column}`
        });
      }
    }
    context.restore();
    return bricks;
  }

  function makeStars(worldWidth) {
    let seed = 41;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    return Array.from({ length: 42 }, () => ({
      x: 12 + random() * (worldWidth - 24),
      y: 15 + random() * (WORLD.height - 30),
      radius: 0.5 + random() * 1.1,
      alpha: 0.16 + random() * 0.35
    }));
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    view.width = Math.max(1, bounds.width);
    view.height = Math.max(1, bounds.height);
    view.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(view.width * view.pixelRatio);
    canvas.height = Math.round(view.height * view.pixelRatio);
    view.scale = Math.min(view.width / WORLD.width, view.height / WORLD.height, 1.5);
    view.offsetX = 0;
    view.offsetY = (view.height - WORLD.height * view.scale) / 2;
    view.worldWidth = view.width / view.scale;
    const previousArtOffsetX = view.artOffsetX;
    view.artOffsetX = (view.worldWidth - WORLD.width) / 2;
    const artShift = view.artOffsetX - previousArtOffsetX;
    if (artShift) {
      game.paddleX = clamp(game.paddleX + artShift, PADDLE.width / 2, view.worldWidth - PADDLE.width / 2);
      game.paddlePreviousX = game.paddleX;
      game.paddleTargetX = clamp(
        game.paddleTargetX + artShift,
        PADDLE.width / 2,
        view.worldWidth - PADDLE.width / 2
      );
      game.balls.forEach((ball) => {
        ball.x += artShift;
        collideWithScreenWalls(ball);
      });
      game.drops.forEach((drop) => { drop.x += artShift; });
      game.bricks.forEach((brick) => { brick.x += artShift; });
    }
    stars = makeStars(view.worldWidth);
    wallSegments = bulbSegments();
    render();
  }

  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }

  function pointerWorldPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    const px = event.clientX - bounds.left;
    const py = event.clientY - bounds.top;
    return {
      x: (px - view.offsetX) / view.scale,
      y: (py - view.offsetY) / view.scale
    };
  }

  function movePaddleTo(x, immediate = false) {
    game.paddleTargetX = clamp(x, PADDLE.width / 2, view.worldWidth - PADDLE.width / 2);
    if (immediate) game.paddleX = game.paddleTargetX;
  }

  function enableAudio() {
    if (!audioContext && typeof window.AudioContext === 'function') {
      audioContext = new window.AudioContext();
    }
    if (audioContext?.state === 'suspended') {
      audioContext.resume().catch((error) => {
        console.warn('Game audio could not be enabled.', error);
      });
    }
  }

  function capturePreviousPositions() {
    game.paddlePreviousX = game.paddleX;
    game.balls.forEach((ball) => {
      ball.previousX = ball.x;
      ball.previousY = ball.y;
    });
    game.drops.forEach((drop) => { drop.previousY = drop.y; });
  }

  function playBrickSound(kind) {
    if (!audioContext || audioContext.state !== 'running') return;
    const sound = BRICK_SOUNDS[kind];
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const volume = audioContext.createGain();
    oscillator.type = sound.wave;
    oscillator.frequency.setValueAtTime(sound.frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(sound.frequency * 0.72, now + 0.14);
    volume.gain.setValueAtTime(0.0001, now);
    volume.gain.exponentialRampToValueAtTime(0.11, now + 0.008);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
    oscillator.connect(volume);
    volume.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.18);
  }

  function playGlorySound() {
    if (!audioContext || audioContext.state !== 'running') return;
    const now = audioContext.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
      const start = now + index * 0.085;
      const oscillator = audioContext.createOscillator();
      const volume = audioContext.createGain();
      oscillator.type = index === 3 ? 'sine' : 'triangle';
      oscillator.frequency.setValueAtTime(frequency, start);
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.075, start + 0.025);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.62);
      oscillator.connect(volume);
      volume.connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.64);
    });
  }

  function startServe() {
    if (game.mode === 'celebration' || game.mode === 'won') return;
    enableAudio();
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.38;
    const speed = SERVE_SPEED * (game.boosterRemaining > 0 ? 2 : 1);
    game.balls = [{
      x: game.paddleX,
      y: PADDLE.y - BALL_RADIUS - 1,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed
    }];
    game.mode = 'playing';
    game.startedBefore = true;
    game.notice = '';
  }

  function activateBooster() {
    if (game.mode !== 'playing' || game.boosterRemaining > 0 || game.balls.length === 0) return false;
    game.boosterRemaining = BOOSTER_DURATION;
    game.balls.forEach((ball) => {
      ball.vx *= 2;
      ball.vy *= 2;
    });
    return true;
  }

  function updateBooster(deltaTime) {
    if (game.boosterRemaining <= 0) return;
    game.boosterRemaining = Math.max(0, game.boosterRemaining - deltaTime);
    if (game.boosterRemaining === 0) {
      game.balls.forEach((ball) => {
        ball.vx *= 0.5;
        ball.vy *= 0.5;
      });
    }
  }

  function startFreshRun() {
    game.mode = 'ready';
    game.startedBefore = false;
    game.balls = [];
    game.breaches = [];
    wallSegments = bulbSegments();
    game.bricks = makeBricks();
    game.drops = [];
    game.sats = 0;
    game.boosterRemaining = 0;
    game.paddleX = view.worldWidth / 2;
    game.paddlePreviousX = game.paddleX;
    game.paddleTargetX = view.worldWidth / 2;
    game.winElapsed = 0;
    game.notice = '';
    game.noticeElapsed = 0;
  }

  function handleCanvasPointerDown(event) {
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    const point = pointerWorldPoint(event);
    movePaddleTo(point.x, true);
    if (game.mode === 'won' && isInsideButton(point)) {
      startFreshRun();
    } else if (game.mode === 'ready') {
      startServe();
    }
    if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
  }

  function isInsideButton(point) {
    const x = (view.worldWidth - BUTTON.width) / 2;
    return point.x >= x && point.x <= x + BUTTON.width
      && point.y >= BUTTON.y && point.y <= BUTTON.y + BUTTON.height;
  }

  canvas.addEventListener('pointerdown', handleCanvasPointerDown);
  canvas.addEventListener('pointermove', (event) => {
    movePaddleTo(pointerWorldPoint(event).x);
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowleft', 'arrowright', ' ', 'a', 'd', 'enter', 'r'].includes(key)) {
      event.preventDefault();
    }
    keysDown.add(key);
  });
  canvas.addEventListener('keyup', (event) => keysDown.delete(event.key.toLowerCase()));
  window.addEventListener('keydown', (event) => {
    if (document.activeElement !== canvas) return;
    const key = event.key.toLowerCase();
    if (['arrowleft', 'arrowright', ' ', 'a', 'd', 'enter', 'r'].includes(key)) {
      event.preventDefault();
    }
    keysDown.add(key);
    if (key === ' ' && event.repeat) return;
    if (key === ' ') {
      if (game.mode === 'ready') startServe();
      else if (game.mode === 'playing') activateBooster();
      else if (game.mode === 'won') startFreshRun();
    } else if (key === 'enter') {
      if (game.mode === 'ready') startServe();
      else if (game.mode === 'won') startFreshRun();
    } else if (key === 'r' && game.mode === 'won') {
      startFreshRun();
    }
  });
  window.addEventListener('keyup', (event) => keysDown.delete(event.key.toLowerCase()));
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    previousFrame = 0;
    accumulator = 0;
  });

  function bulbSegments() {
    const segments = [];
    addSegment(segments, { x: 190 + view.artOffsetX, y: 552 }, { x: 190 + view.artOffsetX, y: 520 });
    BULB_CURVES.forEach((curve, curveIndex) => {
      curveRanges(curveIndex).forEach(([start, end]) => {
        const subdivisions = Math.max(1, Math.ceil((end - start) * 30));
        let previous = curvePoint(curve, start);
        let previousT = start;
        for (let step = 1; step <= subdivisions; step += 1) {
          const currentT = start + (end - start) * step / subdivisions;
          const current = curvePoint(curve, currentT);
          addSegment(
            segments,
            { x: previous.x + view.artOffsetX, y: previous.y },
            { x: current.x + view.artOffsetX, y: current.y },
            curveIndex,
            previousT,
            currentT
          );
          previous = current;
          previousT = currentT;
        }
      });
    });
    addSegment(segments, { x: 230 + view.artOffsetX, y: 520 }, { x: 230 + view.artOffsetX, y: 552 });
    return segments;
  }

  function curvePoint(curve, t) {
    const inverse = 1 - t;
    return {
      x: inverse ** 3 * curve[0][0]
        + 3 * inverse ** 2 * t * curve[1][0]
        + 3 * inverse * t ** 2 * curve[2][0]
        + t ** 3 * curve[3][0],
      y: inverse ** 3 * curve[0][1]
        + 3 * inverse ** 2 * t * curve[1][1]
        + 3 * inverse * t ** 2 * curve[2][1]
        + t ** 3 * curve[3][1]
    };
  }

  function curveRanges(curveIndex) {
    const ranges = [];
    let start = 0;
    [...BULB_OPENINGS, ...game.breaches]
      .filter((opening) => opening.curve === curveIndex)
      .sort((left, right) => left.start - right.start)
      .forEach((opening) => {
        if (opening.start > start) ranges.push([start, opening.start]);
        start = Math.max(start, opening.end);
      });
    if (start < 1) ranges.push([start, 1]);
    return ranges;
  }

  function curveSpeed(curve, t) {
    const inverse = 1 - t;
    const dx = 3 * inverse ** 2 * (curve[1][0] - curve[0][0])
      + 6 * inverse * t * (curve[2][0] - curve[1][0])
      + 3 * t ** 2 * (curve[3][0] - curve[2][0]);
    const dy = 3 * inverse ** 2 * (curve[1][1] - curve[0][1])
      + 6 * inverse * t * (curve[2][1] - curve[1][1])
      + 3 * t ** 2 * (curve[3][1] - curve[2][1]);
    return Math.hypot(dx, dy);
  }

  function openBulbAt(curveIndex, t) {
    const halfWidth = (BALL_RADIUS + 4) / curveSpeed(BULB_CURVES[curveIndex], t);
    game.breaches.push({
      curve: curveIndex,
      start: clamp(t - halfWidth, 0, 1),
      end: clamp(t + halfWidth, 0, 1)
    });
    wallSegments = bulbSegments();
  }

  function drawCurveRange(curve, start, end) {
    const subdivisions = Math.max(1, Math.ceil((end - start) * 30));
    const first = curvePoint(curve, start);
    context.moveTo(first.x, first.y);
    for (let step = 1; step <= subdivisions; step += 1) {
      const point = curvePoint(curve, start + (end - start) * step / subdivisions);
      context.lineTo(point.x, point.y);
    }
  }

  function addSegment(segments, start, end, curveIndex = null, startT = 0, endT = 1) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy) || 1;
    segments.push({
      ax: start.x, ay: start.y, bx: end.x, by: end.y,
      nx: -dy / length, ny: dx / length,
      curveIndex, startT, endT
    });
  }

  function reflect(ball, nx, ny) {
    const velocityIntoSurface = ball.vx * nx + ball.vy * ny;
    if (velocityIntoSurface < 0) {
      ball.vx -= 2 * velocityIntoSurface * nx;
      ball.vy -= 2 * velocityIntoSurface * ny;
    }
  }

  function collideWithBulb(ball) {
    for (const segment of wallSegments) {
      const dx = segment.bx - segment.ax;
      const dy = segment.by - segment.ay;
      const lengthSquared = dx * dx + dy * dy;
      const along = clamp(
        ((ball.x - segment.ax) * dx + (ball.y - segment.ay) * dy) / lengthSquared,
        0,
        1
      );
      const closestX = segment.ax + along * dx;
      const closestY = segment.ay + along * dy;
      let offsetX = ball.x - closestX;
      let offsetY = ball.y - closestY;
      const distance = Math.hypot(offsetX, offsetY);
      if (distance >= BALL_RADIUS) continue;

      const insideDistance = offsetX * segment.nx + offsetY * segment.ny;
      const velocityTowardInterior = ball.vx * segment.nx + ball.vy * segment.ny;
      if (insideDistance < 0 && velocityTowardInterior > 0
        && segment.curveIndex !== null) {
        const hitT = segment.startT + along * (segment.endT - segment.startT);
        openBulbAt(segment.curveIndex, hitT);
        ball.x = closestX + segment.nx * (BALL_RADIUS + 0.15);
        ball.y = closestY + segment.ny * (BALL_RADIUS + 0.15);
        return;
      }

      let nx = segment.nx;
      let ny = segment.ny;
      if (distance > 0.0001) {
        nx = offsetX / distance;
        ny = offsetY / distance;
      } else if (ball.vx * nx + ball.vy * ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      reflect(ball, nx, ny);
      ball.x = closestX + nx * (BALL_RADIUS + 0.15);
      ball.y = closestY + ny * (BALL_RADIUS + 0.15);
    }
  }

  function collideWithScreenWalls(ball) {
    if (ball.x < BALL_RADIUS) {
      ball.x = BALL_RADIUS;
      reflect(ball, 1, 0);
    } else if (ball.x > view.worldWidth - BALL_RADIUS) {
      ball.x = view.worldWidth - BALL_RADIUS;
      reflect(ball, -1, 0);
    }
    if (ball.y < BALL_RADIUS) {
      ball.y = BALL_RADIUS;
      reflect(ball, 0, 1);
    } else if (ball.y > WORLD.height - BALL_RADIUS) {
      ball.y = WORLD.height - BALL_RADIUS;
      reflect(ball, 0, -1);
    }
  }

  function collideWithBrick(ball, brick) {
    const closestX = clamp(ball.x, brick.x, brick.x + brick.width);
    const closestY = clamp(ball.y, brick.y, brick.y + brick.height);
    let dx = ball.x - closestX;
    let dy = ball.y - closestY;
    const distance = Math.hypot(dx, dy);
    if (distance >= BALL_RADIUS) return false;

    if (distance < 0.0001) {
      const gaps = [
        { gap: ball.x - brick.x, nx: -1, ny: 0, x: brick.x, y: ball.y },
        { gap: brick.x + brick.width - ball.x, nx: 1, ny: 0, x: brick.x + brick.width, y: ball.y },
        { gap: ball.y - brick.y, nx: 0, ny: -1, x: ball.x, y: brick.y },
        { gap: brick.y + brick.height - ball.y, nx: 0, ny: 1, x: ball.x, y: brick.y + brick.height }
      ];
      const nearest = gaps.reduce((best, candidate) => candidate.gap < best.gap ? candidate : best);
      dx = nearest.nx;
      dy = nearest.ny;
      ball.x = nearest.x + dx * (BALL_RADIUS + 0.15);
      ball.y = nearest.y + dy * (BALL_RADIUS + 0.15);
    } else {
      dx /= distance;
      dy /= distance;
      ball.x = closestX + dx * (BALL_RADIUS + 0.15);
      ball.y = closestY + dy * (BALL_RADIUS + 0.15);
    }
    reflect(ball, dx, dy);
    return true;
  }

  function splitBall(ball) {
    const angle = 0.14;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const direction = ball.vx >= 0 ? -1 : 1;
    game.balls.push({
      x: ball.x + direction * BALL_RADIUS * 1.8,
      y: ball.y,
      vx: ball.vx * cos - ball.vy * sin,
      vy: ball.vx * sin + ball.vy * cos
    });
  }

  function celebrateIfCleared() {
    if (game.bricks.length > 0 || game.drops.length > 0
      || game.mode === 'celebration' || game.mode === 'won') return false;
    playGlorySound();
    game.mode = 'celebration';
    game.winElapsed = 0;
    game.balls = [];
    game.notice = '';
    return true;
  }

  function destroyBrick(index, brick, ball) {
    game.bricks.splice(index, 1);
    playBrickSound(brick.kind);
    if (brick.kind === 'bitcoin') {
      splitBall(ball);
    } else {
      game.drops.push({ x: brick.x + brick.width / 2, y: brick.y + brick.height / 2, radius: 10 });
    }
  }

  function hitPaddle(ball, previousY) {
    const left = game.paddleX - PADDLE.width / 2;
    const right = game.paddleX + PADDLE.width / 2;
    const top = PADDLE.y;
    const bottom = top + PADDLE.height;
    if (ball.x + BALL_RADIUS < left || ball.x - BALL_RADIUS > right) return false;
    const fromTop = ball.vy > 0
      && previousY + BALL_RADIUS <= top
      && ball.y + BALL_RADIUS >= top;
    const fromBottom = ball.vy < 0
      && previousY - BALL_RADIUS >= bottom
      && ball.y - BALL_RADIUS <= bottom;
    if (!fromTop && !fromBottom) return false;

    ball.y = fromTop ? top - BALL_RADIUS - 0.15 : bottom + BALL_RADIUS + 0.15;
    const offset = clamp((ball.x - game.paddleX) / (PADDLE.width / 2), -1, 1);
    const angle = offset * 1.02;
    const speed = Math.max(245, Math.hypot(ball.vx, ball.vy));
    ball.vx = Math.sin(angle) * speed;
    ball.vy = (fromTop ? -1 : 1) * Math.cos(angle) * speed;
    return true;
  }

  function updatePaddle(deltaTime) {
    const moveLeft = keysDown.has('arrowleft') || keysDown.has('a');
    const moveRight = keysDown.has('arrowright') || keysDown.has('d');
    if (moveLeft !== moveRight) {
      movePaddleTo(game.paddleTargetX + (moveRight ? 1 : -1) * KEY_SPEED * deltaTime);
    }
    const blend = 1 - Math.exp(-PADDLE_SMOOTHING * deltaTime);
    game.paddleX += (game.paddleTargetX - game.paddleX) * blend;
  }

  function updateDrops(deltaTime, previousYByDrop) {
    for (let index = game.drops.length - 1; index >= 0; index -= 1) {
      const drop = game.drops[index];
      const previousY = previousYByDrop.get(drop) ?? drop.y;
      drop.y += 190 * deltaTime;
      const left = game.paddleX - PADDLE.width / 2;
      const right = game.paddleX + PADDLE.width / 2;
      if (drop.y + drop.radius >= PADDLE.y && previousY - drop.radius <= PADDLE.y
        && drop.x + drop.radius >= left && drop.x - drop.radius <= right) {
        game.sats += 1000;
        game.drops.splice(index, 1);
      } else if (drop.y - drop.radius > WORLD.height) {
        game.drops.splice(index, 1);
      }
    }
  }

  function updatePlaying(deltaTime) {
    const fastestBall = game.balls.reduce(
      (fastest, ball) => Math.max(fastest, Math.hypot(ball.vx, ball.vy)),
      0
    );
    const steps = Math.max(1, Math.ceil(deltaTime * fastestBall / (BALL_RADIUS * 0.55)));
    const stepTime = deltaTime / steps;
    for (let step = 0; step < steps && game.mode === 'playing'; step += 1) {
      updatePaddle(stepTime);
      const previousDrops = new Map(game.drops.map((drop) => [drop, drop.y]));
      const currentBalls = game.balls.slice();
      for (const ball of currentBalls) {
        if (!game.balls.includes(ball) || game.mode !== 'playing') continue;
        const previousY = ball.y;
        ball.x += ball.vx * stepTime;
        ball.y += ball.vy * stepTime;
        collideWithBulb(ball);
        collideWithScreenWalls(ball);

        for (let index = 0; index < game.bricks.length; index += 1) {
          const brick = game.bricks[index];
          if (collideWithBrick(ball, brick)) {
            destroyBrick(index, brick, ball);
            break;
          }
        }
        if (game.mode !== 'playing') break;
        hitPaddle(ball, previousY);
      }
      if (game.mode !== 'playing') break;
      game.balls = game.balls.filter((ball) => ball.y - BALL_RADIUS <= WORLD.height);
      updateDrops(stepTime, previousDrops);
      if (celebrateIfCleared()) break;
      if (game.balls.length === 0) {
        game.mode = 'ready';
        game.notice = 'No balls left — launch again; your bricks and sats stay.';
        game.noticeElapsed = 0;
      }
    }
  }

  function update(deltaTime) {
    game.noticeElapsed += deltaTime;
    updateBooster(deltaTime);
    if (game.mode === 'playing') updatePlaying(deltaTime);
    else if (game.mode === 'ready') {
      updatePaddle(deltaTime);
      const previousDrops = new Map(game.drops.map((drop) => [drop, drop.y]));
      updateDrops(deltaTime, previousDrops);
      celebrateIfCleared();
    } else if (game.mode === 'celebration') {
      game.winElapsed += deltaTime;
      if (game.winElapsed >= WIN_TEXT_DURATION) game.mode = 'won';
    }
  }

  function drawBackground() {
    const gradient = context.createRadialGradient(
      view.width * 0.5, view.height * 0.42, 0,
      view.width * 0.5, view.height * 0.42, Math.max(view.width, view.height) * 0.75
    );
    gradient.addColorStop(0, '#102746');
    gradient.addColorStop(1, COLORS.background);
    context.setTransform(view.pixelRatio, 0, 0, view.pixelRatio, 0, 0);
    context.fillStyle = gradient;
    context.fillRect(0, 0, view.width, view.height);
    context.setTransform(
      view.pixelRatio * view.scale, 0, 0, view.pixelRatio * view.scale,
      view.pixelRatio * view.offsetX, view.pixelRatio * view.offsetY
    );

    stars.forEach((star) => {
      context.beginPath();
      context.fillStyle = `rgba(174, 208, 255, ${star.alpha})`;
      context.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
      context.fill();
    });
    context.save();
    context.shadowColor = 'rgba(91, 174, 255, 0.58)';
    context.shadowBlur = 10;
    context.strokeStyle = 'rgba(125, 194, 255, 0.72)';
    context.lineWidth = 3;
    context.strokeRect(3, 3, view.worldWidth - 6, WORLD.height - 6);
    context.restore();
  }

  function bulbPath() {
    context.beginPath();
    context.moveTo(190, 520);
    BULB_CURVES.forEach((curve) => {
      context.bezierCurveTo(
        curve[1][0], curve[1][1], curve[2][0], curve[2][1], curve[3][0], curve[3][1]
      );
    });
  }

  function drawBulb() {
    context.save();
    context.translate(view.artOffsetX, 0);
    bulbPath();
    const glass = context.createLinearGradient(70, 100, 350, 520);
    glass.addColorStop(0, 'rgba(63, 154, 255, 0.18)');
    glass.addColorStop(0.52, 'rgba(35, 100, 175, 0.12)');
    glass.addColorStop(1, 'rgba(26, 93, 161, 0.2)');
    context.fillStyle = glass;
    context.fill();

    context.save();
    context.shadowColor = 'rgba(65, 157, 255, 0.58)';
    context.shadowBlur = 20;
    context.strokeStyle = COLORS.glassEdge;
    context.lineWidth = 2.4;
    BULB_CURVES.forEach((curve, curveIndex) => {
      curveRanges(curveIndex).forEach(([start, end]) => {
        context.beginPath();
        drawCurveRange(curve, start, end);
        context.stroke();
      });
    });
    context.beginPath();
    context.moveTo(190, 520);
    context.lineTo(190, 552);
    context.moveTo(230, 520);
    context.lineTo(230, 552);
    context.strokeStyle = 'rgba(91, 174, 255, 0.72)';
    context.lineWidth = 2.4;
    context.stroke();
    context.restore();

    context.beginPath();
    context.moveTo(105, 207);
    context.bezierCurveTo(119, 144, 158, 118, 196, 112);
    context.strokeStyle = 'rgba(175, 218, 255, 0.12)';
    context.lineWidth = 2;
    context.stroke();
    context.restore();
  }

  function roundedRect(x, y, width, height, radius) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
  }

  function drawBricks() {
    game.bricks.forEach((brick) => {
      const isBitcoin = brick.kind === 'bitcoin';
      const fill = brick.color;
      context.save();
      context.shadowColor = isBitcoin ? 'rgba(255, 197, 72, 0.65)' : `${fill}55`;
      context.shadowBlur = isBitcoin ? 4 : 3;
      roundedRect(brick.x, brick.y, brick.width, brick.height, isBitcoin ? 1 : 5);
      if (isBitcoin) {
        const gold = context.createLinearGradient(brick.x, brick.y, brick.x, brick.y + brick.height);
        gold.addColorStop(0, '#ffc36b');
        gold.addColorStop(0.48, '#f7931a');
        gold.addColorStop(1, '#d46b08');
        context.fillStyle = gold;
      } else {
        context.fillStyle = fill;
      }
      context.fill();
      if (isBitcoin) {
        context.strokeStyle = '#974400';
        context.lineWidth = 0.75;
        context.stroke();
      }
      context.restore();

      context.save();
      roundedRect(brick.x + 2, brick.y + 2, brick.width - 4, Math.max(3, brick.height * 0.22), 3);
      context.fillStyle = 'rgba(255, 255, 255, 0.24)';
      context.fill();
      context.restore();
    });
  }

  function drawHud() {
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = COLORS.white;
    context.font = '800 22px system-ui, sans-serif';
    context.fillText('₿ALLOON', view.worldWidth / 2, 30);
    context.fillStyle = COLORS.muted;
    context.font = '12px system-ui, sans-serif';
    context.fillText('A tiny brick-breaker. A big HODL.', view.worldWidth / 2, 53);

    context.textAlign = 'left';
    context.fillStyle = 'rgba(7, 18, 38, 0.78)';
    const satsPanelX = view.worldWidth - 178;
    roundedRect(satsPanelX, 66, 164, 29, 14);
    context.fill();
    context.fillStyle = COLORS.paleOrange;
    context.font = 'bold 16px system-ui, sans-serif';
    context.textAlign = 'center';
    context.fillText(`${game.sats.toLocaleString()} sats`, satsPanelX + 82, 81);

    context.fillStyle = '#c9dcf5';
    context.font = '11px system-ui, sans-serif';
    context.fillText('CATCH ₿  ·  +1,000 SATS', view.worldWidth / 2, 546);
    context.fillStyle = COLORS.muted;
    context.fillText('Gold ₿ bricks split only the ball that hits', view.worldWidth / 2, 568);
  }

  function drawPaddle() {
    const paddleX = game.paddlePreviousX
      + (game.paddleX - game.paddlePreviousX) * view.interpolation;
    const x = paddleX - PADDLE.width / 2;
    const y = PADDLE.y;
    context.save();
    context.shadowColor = 'rgba(58, 157, 255, 0.68)';
    context.shadowBlur = 18;
    roundedRect(x, y, PADDLE.width, PADDLE.height, 7);
    const paddleGradient = context.createLinearGradient(x, y, x, y + PADDLE.height);
    paddleGradient.addColorStop(0, '#95d5ff');
    paddleGradient.addColorStop(0.38, COLORS.blue);
    paddleGradient.addColorStop(1, '#1760c7');
    context.fillStyle = paddleGradient;
    context.fill();
    context.restore();
  }

  function drawBall(ball) {
    const x = ball.previousX === undefined
      ? ball.x
      : ball.previousX + (ball.x - ball.previousX) * view.interpolation;
    const y = ball.previousY === undefined
      ? ball.y
      : ball.previousY + (ball.y - ball.previousY) * view.interpolation;
    context.save();
    context.shadowColor = 'rgba(255, 255, 255, 0.88)';
    context.shadowBlur = 13;
    context.beginPath();
    context.arc(x, y, BALL_RADIUS, 0, Math.PI * 2);
    context.fillStyle = '#ffffff';
    context.fill();
    context.restore();
  }

  function drawReadyBall() {
    const paddleX = game.paddlePreviousX
      + (game.paddleX - game.paddlePreviousX) * view.interpolation;
    drawBall({ x: paddleX, y: PADDLE.y - BALL_RADIUS - 1 });
  }

  function drawDrops() {
    game.drops.forEach((drop) => {
      context.save();
      context.shadowColor = 'rgba(255, 166, 40, 0.85)';
      context.shadowBlur = 12;
      context.beginPath();
      const y = drop.previousY === undefined
        ? drop.y
        : drop.previousY + (drop.y - drop.previousY) * view.interpolation;
      context.arc(drop.x, y, drop.radius, 0, Math.PI * 2);
      context.fillStyle = '#ffbd52';
      context.fill();
      context.shadowBlur = 0;
      context.fillStyle = '#6e3c04';
      context.font = 'bold 13px system-ui, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('₿', drop.x, y + 0.5);
      context.restore();
    });
  }

  function drawButton(label, emphasized = false) {
    context.save();
    const x = (view.worldWidth - BUTTON.width) / 2;
    const buttonGradient = context.createLinearGradient(x, BUTTON.y, x, BUTTON.y + BUTTON.height);
    buttonGradient.addColorStop(0, emphasized ? '#ffb84d' : '#3d9bff');
    buttonGradient.addColorStop(1, emphasized ? '#f7931a' : '#1761c5');
    context.shadowColor = emphasized ? 'rgba(247, 147, 26, 0.48)' : 'rgba(58, 157, 255, 0.4)';
    context.shadowBlur = 14;
    roundedRect(x, BUTTON.y, BUTTON.width, BUTTON.height, 21);
    context.fillStyle = buttonGradient;
    context.fill();
    context.shadowBlur = 0;
    context.fillStyle = emphasized ? '#291d0b' : '#ffffff';
    context.font = 'bold 13px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, view.worldWidth / 2, BUTTON.y + BUTTON.height / 2);
    context.restore();
  }

  function drawInstructions() {
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = COLORS.white;
    context.font = 'bold 13px system-ui, sans-serif';
    context.fillText('←  →   /   A  D    ·    MOUSE   ·   TOUCH', view.worldWidth / 2, 604);

    let message;
    if (game.mode === 'playing') {
      message = `${game.balls.length} ${game.balls.length === 1 ? 'ball' : 'balls'} in play`;
    } else if (game.notice && game.noticeElapsed < 6) {
      message = game.notice;
    } else {
      message = 'Aim the ball through the narrow neck';
    }
    context.fillStyle = game.notice && game.noticeElapsed < 6 ? '#ffd78c' : COLORS.muted;
    context.font = '11px system-ui, sans-serif';
    context.fillText(message, view.worldWidth / 2, 627);

    drawPaddle();
    if (game.mode === 'playing') game.balls.forEach(drawBall);
    else if (game.mode === 'ready') drawReadyBall();
    drawDrops();

    if (game.mode === 'ready') {
      drawButton(game.startedBefore ? 'RELAUNCH' : 'START GAME');
      context.fillStyle = COLORS.muted;
      context.font = '10px system-ui, sans-serif';
      context.fillText('SPACE / ENTER or tap to launch', view.worldWidth / 2, 690);
    } else if (game.mode === 'playing') {
      context.fillStyle = COLORS.muted;
      context.font = '10px system-ui, sans-serif';
      const boosterHint = game.boosterRemaining > 0
        ? `BOOST ACTIVE · ${Math.ceil(game.boosterRemaining)}s`
        : 'SPACE · 5s 2× BALL BOOST';
      context.fillText(boosterHint, view.worldWidth / 2, 725);
    }
  }

  function drawWinOverlay() {
    const fade = clamp(game.winElapsed / 0.8, 0, 1);
    context.fillStyle = `rgba(4, 12, 27, ${0.42 + fade * 0.38})`;
    context.fillRect(0, 0, view.worldWidth, WORLD.height);
    context.textAlign = 'center';
    context.textBaseline = 'middle';

    if (game.winElapsed < WIN_TEXT_DURATION) {
      const pulse = 0.82 + Math.sin(game.winElapsed * 5) * 0.08;
      context.save();
      context.globalAlpha = fade;
      context.shadowColor = '#ffb638';
      context.shadowBlur = 20 + pulse * 18;
      context.fillStyle = '#ffe4a3';
      context.font = `900 ${Math.round(43 * pulse)}px system-ui, sans-serif`;
      context.fillText('HODL', view.worldWidth / 2, 347);
      context.restore();
      context.fillStyle = '#d9eaff';
      context.font = '14px system-ui, sans-serif';
      context.fillText('Every brick. One last hold.', view.worldWidth / 2, 388);
      context.fillStyle = COLORS.paleOrange;
      context.font = 'bold 13px system-ui, sans-serif';
      context.fillText('21 million - not even a sat more', view.worldWidth / 2, 418);
    } else if (game.mode === 'won') drawButton('START A FRESH RUN', true);
  }

  function render(interpolation = 1) {
    if (!context || !view.width || !view.height) return;
    view.interpolation = interpolation;
    drawBackground();
    drawHud();
    drawBulb();
    drawBricks();
    drawInstructions();
    if (game.mode === 'celebration' || game.mode === 'won') drawWinOverlay();
  }

  function frame(timestamp) {
    if (!previousFrame) previousFrame = timestamp;
    const deltaTime = Math.min((timestamp - previousFrame) / 1000, 0.05);
    previousFrame = timestamp;
    accumulator += Math.max(0, deltaTime);
    while (accumulator >= FIXED_STEP) {
      capturePreviousPositions();
      update(FIXED_STEP);
      accumulator -= FIXED_STEP;
    }
    render(accumulator / FIXED_STEP);
    window.requestAnimationFrame(frame);
  }

  resize();
  canvas.focus({ preventScroll: true });
  window.requestAnimationFrame(frame);
})();
