// Adapted from GooseUI Confetti (21st.dev id 52852, MIT). The particle physics follow
// canvas-confetti by Kiril Vatev (MIT): launch speed and angle, per-frame step, wobble,
// tilt and the quad "paper flip" drawing. Steps are scaled by real frame time, so the
// speed is the same on 60 and 120 Hz screens.
import { useEffect } from 'react';
import { prefersReducedMotion } from './motion';

const SHAPES = ['square', 'strip', 'circle'] as const;
const GRAVITY = 3;
/** What is left of the speed after each frame. */
const DECAY = 0.9;
const Z_INDEX = '70';

interface Particle {
  x: number;
  y: number;
  wobble: number;
  wobbleSpeed: number;
  velocity: number;
  /** Direction of flight, in radians. */
  heading: number;
  tilt: number;
  color: string;
  shape: (typeof SHAPES)[number];
  age: number;
  /** In frames, at 60 a second. */
  lifetime: number;
}

// One canvas for every burst on the page.
let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let particles: Particle[] = [];
let frame = 0;
let lastTime = 0;

function resize() {
  if (!canvas || !ctx) return;
  const ratio = window.devicePixelRatio || 1;
  // Stored in device pixels, drawn in CSS pixels.
  canvas.width = Math.round(window.innerWidth * ratio);
  canvas.height = Math.round(window.innerHeight * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function mount() {
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: Z_INDEX
  });
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
  resize();
  window.addEventListener('resize', resize);
}

function unmount() {
  cancelAnimationFrame(frame);
  frame = 0;
  window.removeEventListener('resize', resize);
  canvas?.remove();
  canvas = null;
  ctx = null;
  particles = [];
}

/** Moves one particle on by `dt` frames and draws it. Returns false when it is done. */
function step(c: CanvasRenderingContext2D, p: Particle, dt: number): boolean {
  p.x += Math.cos(p.heading) * p.velocity * dt;
  p.y += (Math.sin(p.heading) * p.velocity + GRAVITY) * dt;
  p.velocity *= DECAY ** dt;
  p.wobble += p.wobbleSpeed * dt;
  p.tilt += 0.1 * dt;

  const random = Math.random() + 2;
  const tiltX = random * Math.cos(p.tilt);
  const tiltY = random * Math.sin(p.tilt);
  // Strips are narrow: the wobble is squeezed on one axis.
  const wobbleX = p.x + 10 * Math.cos(p.wobble) * (p.shape === 'strip' ? 0.35 : 1);
  const wobbleY = p.y + 10 * Math.sin(p.wobble);

  c.globalAlpha = Math.max(0, 1 - p.age / p.lifetime);
  p.age += dt;
  c.fillStyle = p.color;
  c.beginPath();
  if (p.shape === 'circle') {
    c.ellipse(p.x, p.y, Math.abs(wobbleX - p.x) * 0.6, Math.abs(wobbleY - p.y) * 0.6, (Math.PI / 10) * p.wobble, 0, 2 * Math.PI);
  } else {
    c.moveTo(p.x, p.y);
    c.lineTo(wobbleX, p.y + tiltY);
    c.lineTo(wobbleX + tiltX, wobbleY + tiltY);
    c.lineTo(p.x + tiltX, wobbleY);
  }
  c.closePath();
  c.fill();
  return p.age < p.lifetime && p.y < window.innerHeight + 100;
}

function loop(time: number) {
  const c = ctx;
  if (!c) {
    unmount();
    return;
  }
  const dt = lastTime ? Math.min((time - lastTime) / 16.667, 3) : 1;
  lastTime = time;
  c.clearRect(0, 0, window.innerWidth, window.innerHeight);
  particles = particles.filter((particle) => step(c, particle, dt));
  c.globalAlpha = 1;
  if (particles.length > 0) frame = requestAnimationFrame(loop);
  else unmount();
}

interface Burst {
  /** Where it starts, as a part of the window's width and height. */
  from: [x: number, y: number];
  count: number;
  /** Degrees. 90 is straight up. */
  angle: number;
  /** How wide the cone is, in degrees. */
  spread: number;
  /** Pixels per frame. Each particle gets between half and one and a half times this. */
  velocity: number;
  lifetime: number;
}

function fire({ from: [x, y], count, angle, spread, velocity, lifetime }: Burst, colors: string[]) {
  mount();
  const radians = Math.PI / 180;
  for (let i = 0; i < count; i += 1) {
    particles.push({
      x: x * window.innerWidth,
      y: y * window.innerHeight,
      wobble: Math.random() * 10,
      wobbleSpeed: Math.min(0.11, Math.random() * 0.1 + 0.05),
      velocity: velocity * (0.5 + Math.random()),
      heading: (-angle + spread * (0.5 - Math.random())) * radians,
      tilt: (Math.random() * 0.5 + 0.25) * Math.PI,
      color: colors[i % colors.length]!,
      shape: SHAPES[Math.floor(Math.random() * SHAPES.length)]!,
      age: 0,
      lifetime
    });
  }
  if (!frame) {
    lastTime = 0;
    frame = requestAnimationFrame(loop);
  }
}

const CENTRE: Burst = { from: [0.5, 0.6], count: 130, angle: 90, spread: 85, velocity: 46, lifetime: 240 };
const LEFT: Burst = { from: [0.04, 0.94], count: 55, angle: 62, spread: 55, velocity: 52, lifetime: 200 };
const RIGHT: Burst = { ...LEFT, from: [0.96, 0.94], angle: 118 };

/** The app's own colours, led by the winner's. */
function colorsFor(winner: string): string[] {
  const names =
    winner === 'wolf' || winner === 'vampire'
      ? ['--nw-danger', '--nw-accent', '--brass-light', '--nw-text']
      : winner === 'village'
        ? ['--nw-accent', '--brass-light', '--nw-ok', '--nw-text']
        : ['--nw-accent', '--brass-light', '--nw-text', '--nw-ok'];
  const style = getComputedStyle(document.documentElement);
  return names.map((name) => style.getPropertyValue(name).trim() || '#d7a84b');
}

/** One celebration when a game ends: a burst from the middle, then one from each side. */
export function WinnerConfetti({ winner }: { winner?: string | null }) {
  useEffect(() => {
    if (!winner || prefersReducedMotion()) return;
    const colors = colorsFor(winner);
    fire(CENTRE, colors);
    const sides = window.setTimeout(() => {
      fire(LEFT, colors);
      fire(RIGHT, colors);
    }, 320);
    return () => window.clearTimeout(sides);
  }, [winner]);
  return null;
}
