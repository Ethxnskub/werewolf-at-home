import type { Server, Socket } from 'socket.io';
import type { AckFn } from '../socketSupport.js';

export type HandleFn = (
  event: string,
  handler: (data: Record<string, unknown>, ack: AckFn | undefined) => void | Promise<void>,
) => void;

export interface HandlerContext {
  io: Server;
  socket: Socket;
  handle: HandleFn;
}
