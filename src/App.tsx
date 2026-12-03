import { useEffect, useState } from 'react';
import { Nav } from './components/Nav';
import { Toasts } from './components/Toasts';
import type { SessionSummary } from './engine/apply';
import { setHapticsEnabled } from './lib/haptics';
import { setSoundEnabled } from './lib/sound';
import type { ScreenId } from './nav';
import { Home } from './screens/Home';
import { LockGate } from './screens/LockGate';
import { PathMap } from './screens/PathMap';
import { Session } from './screens/Session';
import { Settings } from './screens/Settings';
import { Shop } from './screens/Shop';
import { Stats } from './screens/Stats';
import { Summary } from './screens/Summary';
import { useProgress } from './store/progress';
import { sync } from './store/sync';

type Mode = { kind: 'tabs' } | { kind: 'session'; n: number } | { kind: 'summary'; summary: SessionSummary };

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('home');
  const [mode, setMode] = useState<Mode>({ kind: 'tabs' });
  const settings = useProgress((s) => s.p.settings);

  useEffect(() => {
    setHapticsEnabled(settings.haptics);
    setSoundEnabled(settings.sound);
  }, [settings]);

  // Streak rollover on launch and whenever the app returns to the foreground.
  useEffect(() => {
    const check = () => document.visibilityState === 'visible' && useProgress.getState().startOfDay();
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  // Sync: pull on open, on focus and when back online. Hold off while a quiz is running.
  const inSession = mode.kind === 'session';
  useEffect(() => {
    sync.setPaused(inSession);
  }, [inSession]);
  useEffect(() => {
    const pull = () => document.visibilityState === 'visible' && void sync.syncNow();
    document.addEventListener('visibilitychange', pull);
    window.addEventListener('online', pull);
    return () => {
      document.removeEventListener('visibilitychange', pull);
      window.removeEventListener('online', pull);
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [screen, mode.kind]);

  const go = (s: ScreenId) => {
    setScreen(s);
    setMode({ kind: 'tabs' });
  };
  const start = () => setMode((m) => ({ kind: 'session', n: m.kind === 'session' ? m.n + 1 : Date.now() }));

  return (
    <LockGate>
      {mode.kind === 'session' ? (
        <Session key={mode.n} onExit={() => go('home')} onDone={(summary) => setMode({ kind: 'summary', summary })} />
      ) : mode.kind === 'summary' ? (
        <Summary s={mode.summary} onHome={() => go('home')} onAgain={start} />
      ) : (
        <div className="app">
          <Nav current={screen} onGo={go} />
          <main className="main" key={screen}>
            {screen === 'home' && <Home onGo={go} onStart={start} />}
            {screen === 'map' && <PathMap />}
            {screen === 'shop' && <Shop />}
            {screen === 'stats' && <Stats />}
            {screen === 'settings' && <Settings />}
          </main>
        </div>
      )}
      <Toasts />
    </LockGate>
  );
}
