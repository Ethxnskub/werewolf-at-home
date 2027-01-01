import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { loadRoute } from './routes';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource-variable/ibm-plex-sans';
import '@fontsource-variable/alegreya';
import '@fontsource/ibm-plex-sans-thai-looped/thai-400.css';
import '@fontsource/ibm-plex-sans-thai-looped/thai-500.css';
import '@fontsource/ibm-plex-sans-thai-looped/thai-600.css';
import '@fontsource/trirong/thai-600.css';
import './css/index.css';
import { listenForInstall } from './install';
import { storage } from './storage';

document.documentElement.lang = storage.getLang();
listenForInstall();

// After an update is published, a page opened before it asks for files that are gone. Opening it again gets the new ones.
window.addEventListener('vite:preloadError', (event) => {
  if (!storage.claimReload()) return;
  event.preventDefault();
  window.location.reload();
});

const root = createRoot(document.getElementById('root') as HTMLElement);
// The loading screen is up until the page can be drawn in one go.
void loadRoute(window.location.pathname)
  .catch(() => undefined)
  .then(() =>
    root.render(
      <React.StrictMode>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </React.StrictMode>
    )
  );
