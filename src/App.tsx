import { Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { RippleLayer } from './components/motion';
import { LoadFailure } from './components/LoadFailure';
import { PreloadVeil } from './components/PreloadVeil';
import TownDecor from './components/TownDecor';
import PlayerApp from './player/PlayerApp';
import NotFoundRoute from './pages/NotFoundRoute';
import { HostApp, SpectatorApp } from './routes';

export default function App() {
  return (
    <>
      <TownDecor />
      <PreloadVeil />
      <LoadFailure>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<PlayerApp />} />
            <Route path="/join" element={<PlayerApp />} />
            <Route path="/join/:code" element={<PlayerApp />} />
            <Route path="/host" element={<HostApp />} />
            <Route path="/host/:code" element={<HostApp />} />
            <Route path="/watch/:code" element={<SpectatorApp />} />
            <Route path="*" element={<NotFoundRoute />} />
          </Routes>
        </Suspense>
      </LoadFailure>
      <RippleLayer />
    </>
  );
}
