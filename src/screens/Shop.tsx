import { useState } from 'react';
import { Sheet } from '../components/Sheet';
import type { Reward } from '../engine/progress';
import { FREEZE_COST } from '../engine/shop';
import { MAX_FREEZES } from '../engine/streak';
import { burst } from '../lib/confetti';
import { haptic } from '../lib/haptics';
import { sfx } from '../lib/sound';
import { useProgress } from '../store/progress';
import { toast } from '../store/ui';

const EMOJIS = ['📱', '🍫', '🎮', '🧋', '🍕', '📺', '🛌', '🎧', '☕', '🍦', '🛍️', '🎬'];

function RewardForm({ initial, onSave, onDelete, onClose }: { initial: Reward | null; onSave: (r: Reward) => void; onDelete?: () => void; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [emoji, setEmoji] = useState(initial?.emoji ?? '🎁');
  const [cost, setCost] = useState(String(initial?.cost ?? 150));
  const valid = name.trim().length > 0 && Number(cost) > 0;
  return (
    <Sheet onClose={onClose}>
      <h2>{initial ? 'Edit reward' : 'New reward'}</h2>
      <div className="form">
        <div className="emoji-row">
          {EMOJIS.map((e) => (
            <button key={e} type="button" className={`emoji-pick${e === emoji ? ' on' : ''}`} onClick={() => setEmoji(e)}>
              {e}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Reward</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 30 min of YouTube" maxLength={60} />
        </label>
        <label className="field">
          <span>Cost (XP)</span>
          <input value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, ''))} inputMode="numeric" />
        </label>
        <p className="fine">A perfect session earns about 100 XP.</p>
      </div>
      <button
        type="button"
        className="btn btn-primary"
        disabled={!valid}
        onClick={() => onSave({ id: initial?.id ?? `r-${Date.now()}`, name: name.trim(), emoji, cost: Number(cost) })}
      >
        Save
      </button>
      {onDelete && (
        <button type="button" className="btn btn-ghost danger-text" onClick={onDelete}>
          Delete reward
        </button>
      )}
    </Sheet>
  );
}

export function Shop() {
  const p = useProgress((s) => s.p);
  const { redeem, buyFreeze, saveReward, deleteReward } = useProgress.getState();
  const [confirm, setConfirm] = useState<Reward | null>(null);
  const [editing, setEditing] = useState<Reward | 'new' | null>(null);

  const doRedeem = (r: Reward) => {
    const err = redeem(r.id);
    setConfirm(null);
    if (err) return toast({ icon: '⚠️', title: err });
    haptic('success');
    sfx.finish();
    burst(['#e3c27a', '#ff8fb1', '#2ee6d6']);
    toast({ icon: r.emoji, title: 'Enjoy it. You earned it!', sub: `−${r.cost} XP` });
  };

  return (
    <section className="screen">
      <h1 className="screen-title">Reward shop</h1>
      <div className="card wallet">
        <span className="wallet-label">Spendable XP</span>
        <span className="wallet-amount">⚡ {p.xp.spendable}</span>
        <span className="fine">Spending never lowers your rank ({p.xp.lifetime} lifetime XP).</span>
      </div>

      <div className="section-head">
        <h2 className="section-label">Your rewards</h2>
        <button type="button" className="chip-btn" onClick={() => setEditing('new')}>
          + Add
        </button>
      </div>
      <div className="rewards">
        {p.rewards.map((r) => {
          const can = p.xp.spendable >= r.cost;
          return (
            <div key={r.id} className="card reward">
              <button type="button" className="reward-edit" onClick={() => setEditing(r)} aria-label={`Edit ${r.name}`}>
                ✎
              </button>
              <span className="reward-emoji">{r.emoji}</span>
              <span className="reward-name">{r.name}</span>
              <div className="reward-bar">
                <div style={{ width: `${Math.min(1, p.xp.spendable / r.cost) * 100}%` }} />
              </div>
              <button type="button" className={`btn btn-sm ${can ? 'btn-primary' : 'btn-locked'}`} disabled={!can} onClick={() => setConfirm(r)}>
                {can ? `Redeem · ${r.cost}` : `${r.cost - p.xp.spendable} XP to go`}
              </button>
            </div>
          );
        })}
        {p.rewards.length === 0 && <p className="fine">No rewards yet. Add something you'd actually want.</p>}
      </div>

      <h2 className="section-label">Power-ups</h2>
      <div className="card tile">
        <span className="tile-icon">❄️</span>
        <span>
          <b>Streak freeze</b>
          <small>
            Covers one missed day · you have {p.streak.freezes}/{MAX_FREEZES}
          </small>
        </span>
        <button
          type="button"
          className="btn btn-sm btn-ice"
          disabled={p.streak.freezes >= MAX_FREEZES || p.xp.spendable < FREEZE_COST}
          onClick={() => {
            const err = buyFreeze();
            if (err) return toast({ icon: '⚠️', title: err });
            haptic('success');
            toast({ icon: '❄️', title: 'Streak freeze equipped', sub: `−${FREEZE_COST} XP` });
          }}
        >
          {FREEZE_COST} XP
        </button>
      </div>

      {p.redemptions.length > 0 && (
        <>
          <h2 className="section-label">History</h2>
          <div className="card list">
            {p.redemptions.slice(0, 10).map((h, i) => (
              <div key={i} className="list-row">
                <span>
                  {h.emoji} {h.name}
                </span>
                <span className="muted-text">
                  −{h.cost} · {new Date(h.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {confirm && (
        <Sheet onClose={() => setConfirm(null)}>
          <div className="unit-sheet-icon">{confirm.emoji}</div>
          <h2>Redeem “{confirm.name}”?</h2>
          <p>
            {confirm.cost} XP · you'll have {p.xp.spendable - confirm.cost} left
          </p>
          <button type="button" className="btn btn-primary" onClick={() => doRedeem(confirm)}>
            Redeem
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setConfirm(null)}>
            Not now
          </button>
        </Sheet>
      )}

      {editing && (
        <RewardForm
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(r) => {
            saveReward(r);
            setEditing(null);
          }}
          onDelete={
            editing !== 'new'
              ? () => {
                  deleteReward(editing.id);
                  setEditing(null);
                }
              : undefined
          }
        />
      )}
    </section>
  );
}
