import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';

const libDir = path.dirname(fileURLToPath(import.meta.url));
export const OUT_DIR = path.resolve(libDir, '../out');
export const FLOW_DIR = path.join(OUT_DIR, 'flow');
export const PLAYERS_DIR = path.join(OUT_DIR, 'players');
export const LOGS_DIR = path.join(OUT_DIR, 'agents');
export const BASE_URL = process.env.PLAYTEST_URL || 'http://127.0.0.1:3000';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function ensureDirs() {
  for (const dir of [OUT_DIR, FLOW_DIR, PLAYERS_DIR, LOGS_DIR]) fs.mkdirSync(dir, { recursive: true });
}

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

export async function waitForFile(file, timeoutMs = 15000, label = path.basename(file)) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fs.existsSync(file)) return;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

export function logEvent(agent, type, data = {}) {
  ensureDirs();
  const line = `${JSON.stringify({ t: new Date().toISOString(), ts: Date.now(), agent, type, ...data })}\n`;
  fs.appendFileSync(path.join(OUT_DIR, 'events.jsonl'), line);
}

export function agentLog(agent, message) {
  const stamp = new Date().toISOString().slice(11, 23);
  console.log(`[${stamp}] [${agent}] ${message}`);
}

export async function api(pathname, { method = 'GET', body, headers } = {}) {
  const res = await fetch(`${BASE_URL}${pathname}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(headers || {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const message = (data && typeof data === 'object' && (data.error || data.message)) || text || res.statusText;
    throw new Error(`${method} ${pathname} failed (${res.status}): ${message}`);
  }
  return data;
}

export function connectRoom(auth, onView, { onAuthError } = {}) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE_URL, {
      auth,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 300,
    });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      socket.close();
      reject(new Error('Timed out connecting to room socket'));
    }, 8000);

    socket.on('connect', () => {
      socket.emit('client.sync', auth);
    });
    socket.on('state.sync', (payload) => {
      const view = payload && payload.view ? payload.view : payload;
      if (!view) return;
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(socket);
      }
      onView(view);
    });
    socket.on('auth.error', (payload) => {
      onAuthError?.(payload?.error || 'Authentication error');
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        socket.close();
        reject(new Error(payload?.error || 'Authentication error'));
      }
    });
    socket.on('connect_error', (err) => {
      if (!settled) agentLog('socket', `connect_error: ${err.message}`);
    });
  });
}

export function emitAck(socket, event, payload = {}, timeoutMs = 6000) {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve({ ok: false, error: 'timeout' });
    }, timeoutMs);
    socket.emit(event, payload, (response) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(response && typeof response === 'object' ? response : { ok: Boolean(response) });
    });
  });
}
