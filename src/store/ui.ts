import { create } from 'zustand';
import type { Achievement } from '../engine/achievements';

export interface Toast {
  id: number;
  icon: string;
  title: string;
  sub?: string;
}

interface UiState {
  toasts: Toast[];
  toast: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
}

let seq = 0;

export const useUi = create<UiState>()((set, get) => ({
  toasts: [],
  toast(t) {
    const id = ++seq;
    set({ toasts: [...get().toasts, { ...t, id }] });
    setTimeout(() => get().dismiss(id), 3200);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export const toast = (t: Omit<Toast, 'id'>) => useUi.getState().toast(t);

export function pushAchievementToasts(list: Achievement[]) {
  for (const a of list) toast({ icon: a.icon, title: `Achievement: ${a.name}`, sub: `+${a.xp} XP` });
}
