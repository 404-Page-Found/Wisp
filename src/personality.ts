/**
 * How much life Wisp shows. Lively is the default: he hops, strolls, follows
 * the cursor and spins when poked. Calm keeps the breathing, the blinking, the
 * embers, an occasional slow glance and the sleepy droop, and drops the moving
 * parts, for when he is sitting next to work.
 */
export type Personality = 'calm' | 'lively';

export interface PersonalityOption {
  readonly id: Personality;
  readonly label: string;
}

export const PERSONALITIES: readonly PersonalityOption[] = [
  { id: 'calm', label: 'Calm' },
  { id: 'lively', label: 'Lively' },
];

export const DEFAULT_PERSONALITY: Personality = 'lively';

export function isPersonality(value: unknown): value is Personality {
  return typeof value === 'string' && PERSONALITIES.some((option) => option.id === value);
}
