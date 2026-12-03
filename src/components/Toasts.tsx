import { useUi } from '../store/ui';

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismiss);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <button key={t.id} type="button" className="toast-card" onClick={() => dismiss(t.id)}>
          <span className="toast-icon">{t.icon}</span>
          <span>
            <b>{t.title}</b>
            {t.sub && <small>{t.sub}</small>}
          </span>
        </button>
      ))}
    </div>
  );
}
