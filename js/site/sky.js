// Landing page night sky: twinkling stars in three depth layers plus the occasional shooting star.
// Plain 2D canvas, no libraries, nothing loaded from anywhere. Calm by design; still when the visitor prefers reduced motion.
export function startSky(canvas) {
  const ctx = canvas.getContext('2d');
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rand = (a, b) => a + Math.random() * (b - a);
  const LAYERS = [
    { count: 260, minR: .3, maxR: .8, minA: .3, maxA: .85, spd: .004 },
    { count: 80, minR: .8, maxR: 1.4, minA: .4, maxA: 1, spd: .007 },
    { count: 30, minR: 1.4, maxR: 2.2, minA: .6, maxA: 1, spd: .012 },
  ];
  let W = 0, H = 0, stars = [], shooters = [], last = 0, sinceShot = 0, nextIn = rand(2500, 5000), raf = 0;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Fewer stars on small screens, more on big ones.
    const k = Math.min(1.6, Math.max(.35, (W * H) / (1920 * 1080)));
    stars = [];
    for (const L of LAYERS) for (let i = 0; i < Math.round(L.count * k); i++)
      stars.push({ x: Math.random(), y: Math.random(), r: rand(L.minR, L.maxR), base: rand(L.minA, L.maxA), a: Math.random(), spd: rand(L.spd * .5, L.spd * 1.5), dir: Math.random() < .5 ? 1 : -1 });
    if (still) draw(0);
  }

  function draw(ts) {
    const f = still ? 0 : Math.min(3, (ts - last) / 16.67 || 1);   // frames elapsed at 60 Hz, so fast screens do not run double speed
    last = ts;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    for (const s of stars) {
      s.a += s.spd * s.dir * f;
      if (s.a > 1) { s.a = 1; s.dir = -1; } else if (s.a < 0) { s.a = 0; s.dir = 1; }
      ctx.globalAlpha = s.base * (.4 + .6 * Math.abs(Math.sin(s.a * Math.PI)));
      ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (still) return;
    sinceShot += f * 16.67;
    if (sinceShot > nextIn) {
      const ang = rand(.18, .45), v = rand(9, 16);
      shooters.push({ x: rand(.05, .75) * W, y: rand(.02, .45) * H, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, len: rand(90, 180), life: 1, decay: rand(.014, .024) });
      sinceShot = 0; nextIn = rand(6000, 14000);
    }
    shooters = shooters.filter(s => s.life > 0);
    for (const s of shooters) {
      const ang = Math.atan2(s.vy, s.vx), tx = s.x - Math.cos(ang) * s.len, ty = s.y - Math.sin(ang) * s.len;
      const g = ctx.createLinearGradient(tx, ty, s.x, s.y);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(.7, `rgba(200,220,255,${s.life * .6})`);
      g.addColorStop(1, `rgba(255,255,255,${s.life})`);
      ctx.strokeStyle = g; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(s.x, s.y); ctx.stroke();
      s.x += s.vx * f; s.y += s.vy * f; s.life -= s.decay * f;
    }
    raf = requestAnimationFrame(draw);
  }

  resize();
  window.addEventListener('resize', resize);
  if (still) return;
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(draw); }
  });
  raf = requestAnimationFrame(draw);
}
