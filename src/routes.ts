import { createElement, lazy, useState, type ComponentType } from 'react';
import { matchPath } from 'react-router-dom';

// Most people open the game to play, so the moderator's console and the
// spectator's screen are downloaded only by those who use them.

/**
 * A screen in its own file. Once that file is here the screen is drawn directly:
 * React holds back anything it had to wait for, by up to half a second.
 */
function separateScreen(load: () => Promise<{ default: ComponentType }>) {
  let ready: ComponentType | null = null;
  const fetchScreen = async () => {
    const screen = await load();
    ready = screen.default;
    return screen;
  };
  const Waiting = lazy(fetchScreen);
  function Screen() {
    const [Current] = useState<ComponentType>(() => ready ?? Waiting);
    return createElement(Current);
  }
  return { Screen, fetchScreen };
}

const host = separateScreen(() => import('./host/HostApp'));
const spectator = separateScreen(() => import('./player/SpectatorApp'));

export const HostApp = host.Screen;
export const SpectatorApp = spectator.Screen;

/** Starts on the code a page needs. Resolves once the page can be shown. */
export function loadRoute(path: string): Promise<unknown> {
  if (matchPath('/host/*', path)) return host.fetchScreen();
  if (matchPath('/watch/*', path)) return spectator.fetchScreen();
  return Promise.resolve();
}
