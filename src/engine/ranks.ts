export interface Tier {
  id: string;
  name: string;
  start: number;
  /** XP per division (IV→I). null = single-division tier (Master+). */
  div: number | null;
  color: string;
  color2: string;
}

export const TIERS: Tier[] = [
  { id: 'iron', name: 'Iron', start: 0, div: 100, color: '#9b938c', color2: '#4a4440' },
  { id: 'bronze', name: 'Bronze', start: 400, div: 200, color: '#d08a55', color2: '#6e3d1e' },
  { id: 'silver', name: 'Silver', start: 1200, div: 300, color: '#d5dee8', color2: '#6b7a8a' },
  { id: 'gold', name: 'Gold', start: 2400, div: 450, color: '#f2d48c', color2: '#9c6f22' },
  { id: 'platinum', name: 'Platinum', start: 4200, div: 600, color: '#6fe0d2', color2: '#1d7a73' },
  { id: 'emerald', name: 'Emerald', start: 6600, div: 850, color: '#4ee59a', color2: '#12784a' },
  { id: 'diamond', name: 'Diamond', start: 10000, div: 1250, color: '#9ec0ff', color2: '#3b5bbd' },
  { id: 'master', name: 'Master', start: 15000, div: null, color: '#d6a3ff', color2: '#7a3db8' },
  { id: 'grandmaster', name: 'Grandmaster', start: 22000, div: null, color: '#ff8a8a', color2: '#a3242c' },
  { id: 'challenger', name: 'Challenger', start: 30000, div: null, color: '#fff1b8', color2: '#3fb6e8' },
];

const ROMAN = ['', 'I', 'II', 'III', 'IV'];

export interface Rank {
  tier: Tier;
  tierIndex: number;
  /** 4 = IV (lowest) … 1 = I. null for Master+. */
  division: number | null;
  label: string;
  /** Strictly increasing across every division: use to detect rank-ups. */
  ordinal: number;
  floor: number;
  /** XP where the next division/tier starts; null at Challenger. */
  next: number | null;
  nextLabel: string | null;
  /** 0..1 progress toward `next`. */
  progress: number;
}

function labelOf(tierIndex: number, division: number | null) {
  const t = TIERS[tierIndex];
  return division ? `${t.name} ${ROMAN[division]}` : t.name;
}

export function rankFor(xp: number): Rank {
  let i = TIERS.length - 1;
  while (i > 0 && xp < TIERS[i].start) i--;
  const tier = TIERS[i];
  let division: number | null = null;
  let floor = tier.start;
  let next: number | null = TIERS[i + 1]?.start ?? null;
  let nextLabel: string | null = TIERS[i + 1] ? labelOf(i + 1, TIERS[i + 1].div ? 4 : null) : null;

  if (tier.div) {
    const step = Math.min(3, Math.floor((xp - tier.start) / tier.div));
    division = 4 - step;
    floor = tier.start + step * tier.div;
    if (division > 1) {
      next = floor + tier.div;
      nextLabel = labelOf(i, division - 1);
    }
  }
  const ordinal = tier.div ? i * 4 + (4 - division!) : 28 + (i - 7);
  const progress = next === null ? 1 : Math.min(1, (xp - floor) / (next - floor));
  return { tier, tierIndex: i, division, label: labelOf(i, division), ordinal, floor, next, nextLabel, progress };
}

export const romanOf = (division: number | null) => (division ? ROMAN[division] : '');
