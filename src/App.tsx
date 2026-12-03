import { useEffect, useState } from 'react';
import { Nav } from './components/Nav';
import { Placeholder } from './components/Placeholder';
import { LockGate } from './screens/LockGate';
import { Home } from './screens/Home';
import { Settings } from './screens/Settings';
import type { ScreenId } from './nav';

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('home');

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [screen]);

  return (
    <LockGate>
      <div className="app">
        <Nav current={screen} onGo={setScreen} />
        <main className="main" key={screen}>
          {screen === 'home' && <Home onGo={setScreen} />}
          {screen === 'map' && (
            <Placeholder title="Learning path" icon="🗺️" step={4}>
              Your units as a winding path — SELECT → WHERE → ORDER BY → … → window functions.
            </Placeholder>
          )}
          {screen === 'shop' && (
            <Placeholder title="Reward shop" icon="🎁" step={7}>
              Spend XP on real-life rewards you define. Spending never lowers your rank.
            </Placeholder>
          )}
          {screen === 'stats' && (
            <Placeholder title="Stats" icon="📊" step={8}>
              Accuracy per unit, total questions, longest streak.
            </Placeholder>
          )}
          {screen === 'settings' && <Settings />}
        </main>
      </div>
    </LockGate>
  );
}
