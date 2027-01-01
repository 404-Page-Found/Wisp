/**
 * How much life Wisp shows. Lively is the default: he hops, strolls, follows
 * the cursor and spins when poked. Calm keeps the breathing, the blinking, the
 * embers, an occasional slow glance and the sleepy droop, and drops the moving
 * parts, for when he is sitting next to work.
 *
 * The description is what the first-run picker and the settings window show, so
 * a choice is a thing Page can picture rather than a word.
 */
export type Personality = 'calm' | 'lively';

export interface PersonalityOption {
  readonly id: Personality;
  readonly label: string;
  readonly description: string;
}

export const PERSONALITIES: readonly PersonalityOption[] = [
  {
    id: 'lively',
    label: 'Lively',
    description: 'Hops, strolls, follows the cursor and spins when poked.',
  },
  {
    id: 'calm',
    label: 'Calm',
    description: 'Breathing, blinking and drifting embers, with a sleepy droop.',
  },
];

export const DEFAULT_PERSONALITY: Personality = 'lively';

export function isPersonality(value: unknown): value is Personality {
  return typeof value === 'string' && PERSONALITIES.some((option) => option.id === value);
}
