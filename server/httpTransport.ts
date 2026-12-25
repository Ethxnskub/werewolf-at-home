import type { Server, Socket } from 'socket.io';
import type { SocketAuth } from './realtime.js';

export interface CapturedEvent {
  event: string;
  payload: unknown;
}

export interface PollCapture {
  io: Server;
  events: CapturedEvent[];
  takeEvents: () => CapturedEvent[];
}

export function createPollCapture(): PollCapture {
  const events: CapturedEvent[] = [];
  const record = (event: string, payload?: unknown): void => {
    events.push({ event, payload });
  };
  const io = {
    sockets: {
      sockets: new Map(),
      adapter: { rooms: new Map() },
    },
    to: (_channel: string) => ({ emit: record }),
  } as unknown as Server;
  return {
    io,
    events,
    takeEvents: () => events.splice(0),
  };
}

export function createRequestSocket(
  auth: SocketAuth | undefined,
  id: string,
  capture: PollCapture,
): Socket {
  const socket = {
    id,
    connected: true,
    data: { auth },
    emit: (event: string, payload?: unknown) => {
      capture.events.push({ event, payload });
      return true;
    },
    join: () => undefined,
    leave: () => undefined,
    disconnect: () => undefined,
    on: () => socket,
    off: () => socket,
    once: () => socket,
  };
  return socket as unknown as Socket;
}
