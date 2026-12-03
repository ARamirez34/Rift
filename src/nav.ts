export type ScreenId = 'home' | 'map' | 'shop' | 'stats' | 'settings';

export const NAV: { id: ScreenId; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: '🏠' },
  { id: 'map', label: 'Path', icon: '🗺️' },
  { id: 'shop', label: 'Shop', icon: '🎁' },
  { id: 'stats', label: 'Stats', icon: '📊' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
];
