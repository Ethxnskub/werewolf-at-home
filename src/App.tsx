import { Route, Routes } from 'react-router-dom';
import { RippleLayer } from './components/motion';
import { PreloadVeil } from './components/PreloadVeil';
import TownDecor from './components/TownDecor';
import HostApp from './host/HostApp';
import PlayerApp from './player/PlayerApp';
import SpectatorApp from './player/SpectatorApp';
import NotFoundRoute from './pages/NotFoundRoute';

export default function App() {
  return (
    <>
      <TownDecor />
      <PreloadVeil />
      <Routes>
        <Route path="/" element={<PlayerApp />} />
        <Route path="/join" element={<PlayerApp />} />
        <Route path="/join/:code" element={<PlayerApp />} />
        <Route path="/host" element={<HostApp />} />
        <Route path="/host/:code" element={<HostApp />} />
        <Route path="/watch/:code" element={<SpectatorApp />} />
        <Route path="*" element={<NotFoundRoute />} />
      </Routes>
      <RippleLayer />
    </>
  );
}
