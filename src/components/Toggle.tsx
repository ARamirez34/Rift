import { haptic } from '../lib/haptics';

export function Toggle({ label, icon, checked, onChange, hint }: { label: string; icon: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="list-row toggle-row">
      <span>
        {icon} {label}
        {hint && <small className="row-hint">{hint}</small>}
      </span>
      <input
        type="checkbox"
        className="toggle"
        checked={checked}
        onChange={(e) => {
          onChange(e.target.checked);
          haptic('tap');
        }}
      />
    </label>
  );
}
