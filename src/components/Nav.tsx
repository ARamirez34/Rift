import { NAV, type ScreenId } from '../nav';
import { Brand } from './Brand';
import { haptic } from '../lib/haptics';

interface Props {
  current: ScreenId;
  onGo: (id: ScreenId) => void;
}

/** Bottom tab bar on phones/tablets, left sidebar on desktop (CSS decides). */
export function Nav({ current, onGo }: Props) {
  return (
    <nav className="nav" aria-label="Main">
      <div className="nav-brand">
        <Brand size={36} />
        <span>Rift</span>
      </div>
      {NAV.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`nav-item${current === item.id ? ' active' : ''}`}
          aria-current={current === item.id ? 'page' : undefined}
          onClick={() => {
            if (current !== item.id) haptic('tap');
            onGo(item.id);
          }}
        >
          <span className="nav-icon" aria-hidden>
            {item.icon}
          </span>
          <span className="nav-label">{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
