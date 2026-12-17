// js/bubblePhysics.js
// Чистая физика пузырей на JavaScript (без DOM и без логики рейтинга)
// Базовая скорость увеличена в 1.5 раза (1.8 для цепочек, 2.7 для одиночных)

export class BubblePhysics {
  constructor(options = {}) {
    this.containerWidth = options.containerWidth ?? 800;
    this.containerHeight = options.containerHeight ?? 600;
    this.speedMultiplier = options.speedMultiplier ?? 1;
    this.maxDeltaTime = options.maxDeltaTime ?? 0.1;

    this.baseChainSpeed = 1.8;
    this.baseSingleSpeed = 2.7;

    this.bubbles = [];
    this.lastTime = null;
    this._smoothDt = 1 / 60;
    this.isRunning = false;
    this._rafId = null;
    this._onTick = null;
  }

  setBounds(width, height) {
    if (typeof width === "number" && width > 0) {
      this.containerWidth = width;
    }
    if (typeof height === "number" && height > 0) {
      this.containerHeight = height;
    }
  }

  setSpeedMultiplier(multiplier) {
    if (typeof multiplier !== "number" || Number.isNaN(multiplier) || multiplier <= 0) {
      return;
    }
    this.speedMultiplier = multiplier;
    for (const b of this.bubbles) {
      b.baseSpeed = (b.isChain ? this.baseChainSpeed : this.baseSingleSpeed) * this.speedMultiplier;
    }
  }

  /**
   * Добавляет пузырь или элемент цепочки в физический мир.
   */
  addBubble({ id, xPercent = 50, size = 120, groupId = null, y = -150 }) {
    const width = this.containerWidth || 800;
    const radius = size / 2;
    const normalizedGroup =
      groupId && groupId !== "00000000-0000-0000-0000-000000000000"
        ? String(groupId)
        : null;
    const isChainBubble = Boolean(normalizedGroup);

    let xPos = (xPercent / 100) * width;
    xPos = Math.max(radius, Math.min(width - radius, xPos));

    const bubble = {
      id: String(id),
      x: xPos,
      y,
      size,
      baseSpeed: (isChainBubble ? this.baseChainSpeed : this.baseSingleSpeed) * this.speedMultiplier,
      isChain: isChainBubble,
      groupId: normalizedGroup,
      wobbleOffset: Math.random() * 100,
      mass: isChainBubble ? 100 : 10,
      vx: 0
    };

    this.bubbles.push(bubble);
    return bubble;
  }

  removeBubble(id) {
    const targetId = String(id);
    const idx = this.bubbles.findIndex((b) => b.id === targetId);
    if (idx !== -1) {
      this.bubbles.splice(idx, 1);
      return true;
    }
    return false;
  }

  clear() {
    this.bubbles = [];
  }

  start(onTick) {
    this._onTick = onTick ?? this._onTick;
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastTime = performance.now();
    this._rafId = requestAnimationFrame((now) => this._loop(now));
  }

  stop() {
    this.isRunning = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _loop(now) {
    if (!this.isRunning) return;

    let rawDt = (now - this.lastTime) / 1000;
    if (rawDt > this.maxDeltaTime) rawDt = this.maxDeltaTime;
    if (rawDt < 0) rawDt = 0;
    this.lastTime = now;

    // Сглаживаем dt, чтобы микроскачки FPS не вызывали рывков на высокой скорости
    this._smoothDt = this._smoothDt * 0.75 + rawDt * 0.25;
    const dt = this._smoothDt;

    const escaped = this.step(dt, now);
    if (typeof this._onTick === "function") {
      this._onTick({
        bubbles: this.bubbles,
        escaped,
        dt,
        now
      });
    }

    this._rafId = requestAnimationFrame((t) => this._loop(t));
  }

  /**
   * Один шаг физики. Возвращает массив пузырей, ушедших за верхнюю границу.
   */
  step(dt, time = performance.now()) {
    const width = this.containerWidth || 800;
    const height = this.containerHeight || 600;

    // 1. Движение, боковое покачивание и отскоки от стен
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      const radius = b.size / 2;

      const frameScale = dt * 60;
      b.y += b.baseSpeed * frameScale;
      b.x += b.vx * frameScale;
      b.vx *= Math.pow(0.9, frameScale);

      if (!b.isChain) {
        b.x += Math.sin(time * 0.002 + b.wobbleOffset) * 0.45 * frameScale;
      }

      if (b.x - radius < 0) {
        b.x = radius;
        b.vx = Math.abs(b.vx) * 0.6;
      }
      if (b.x + radius > width) {
        b.x = width - radius;
        b.vx = -Math.abs(b.vx) * 0.6;
      }
    }

    // 2. Столкновения и "выстрел" одиночного пузыря при зажатии цепочкой
    for (let i = 0; i < this.bubbles.length; i++) {
      for (let j = i + 1; j < this.bubbles.length; j++) {
        const b1 = this.bubbles[i];
        const b2 = this.bubbles[j];

        if (b1.isChain && b2.isChain && b1.groupId === b2.groupId) continue;

        let dx = b2.x - b1.x;
        const dy = b2.y - b1.y;
        const distSq = dx * dx + dy * dy;
        const minDist = (b1.size + b2.size) * 0.5;

        if (distSq < minDist * minDist) {
          let dist = Math.sqrt(distSq);
          if (dist < 0.01) {
            dist = 0.01;
            dx = (Math.random() - 0.5) * 2;
          }

          const overlap = minDist - dist;
          const nx = dx / dist;
          const ny = dy / dist;

          const isChainVsSingle =
            (b1.isChain && !b2.isChain) || (!b1.isChain && b2.isChain);

          if (isChainVsSingle) {
            // Одиночный пузырь мягко обтекает дуэль, не сдвигая сами дуэльные пузыри
            const single = b1.isChain ? b2 : b1;
            const sign = b1.isChain ? 1 : -1;
            single.x += sign * nx * overlap * 0.85;
            single.y += sign * ny * overlap * 0.35;
            single.vx += sign * nx * 0.4;
          } else {
            const totalM = b1.mass + b2.mass;
            const pushFactor = 0.5;
            const bounceFactor = 0.25;

            b1.x -= nx * overlap * pushFactor * (b2.mass / totalM);
            b2.x += nx * overlap * pushFactor * (b1.mass / totalM);
            b1.y -= ny * overlap * 0.25 * (b2.mass / totalM);
            b2.y += ny * overlap * 0.25 * (b1.mass / totalM);
            b1.vx -= nx * bounceFactor;
            b2.vx += nx * bounceFactor;
          }
        }
      }
    }

    // 3. Выравнивание пузырей внутри одной цепочки
    const groups = Object.create(null);
    for (const b of this.bubbles) {
      if (b.isChain && b.groupId) {
        if (!groups[b.groupId]) groups[b.groupId] = [];
        groups[b.groupId].push(b);
      }
    }

    for (const gId in groups) {
      const chainMembers = groups[gId];
      if (chainMembers.length < 2) continue;

      chainMembers.sort((a, b) => a.x - b.x);
      const avgY = chainMembers.reduce((sum, b) => sum + b.y, 0) / chainMembers.length;
      const avgX = chainMembers.reduce((sum, b) => sum + b.x, 0) / chainMembers.length;
      const spacing = chainMembers[0].size * 1.12;
      const startX = avgX - ((chainMembers.length - 1) * spacing) / 2;

      chainMembers.forEach((b, idx) => {
        b.y += (avgY - b.y) * 0.1;
        const targetX = startX + idx * spacing;
        b.x += (targetX - b.x) * 0.3;
        b.vx = 0;
      });
    }

    // 4. Отбор ушедших за пределы поля
    const escaped = [];
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      if (b.y > height + 250) {
        escaped.push(b);
        this.bubbles.splice(i, 1);
      }
    }

    return escaped;
  }
}