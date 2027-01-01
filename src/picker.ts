/**
 * The first-run question: how much life should he have?
 *
 * Two cards, each showing the face that personality wears, because "Calm or
 * Lively" as words tells Page nothing about what he is choosing. The window
 * grows for the question and shrinks back afterwards, since two readable cards
 * do not fit in the 240 px he lives in.
 */
import { decorativeCharacterSvg } from './character';
import { PERSONALITIES, type Personality } from './personality';

export interface PickerOptions {
  readonly onPick: (personality: Personality) => void;
}

export interface Picker {
  show(): void;
  hide(): void;
}

export function createPicker(
  root: HTMLElement,
  cards: HTMLElement,
  options: PickerOptions,
): Picker {
  cards.replaceChildren(
    ...PERSONALITIES.map((personality) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `picker__card picker__card--${personality.id}`;
      card.innerHTML = `
        <span class="picker__pet">${decorativeCharacterSvg()}</span>
        <span class="picker__name">${personality.label}</span>
        <span class="picker__desc">${personality.description}</span>
      `;
      card.addEventListener('click', () => options.onPick(personality.id));
      return card;
    }),
  );

  return {
    show(): void {
      root.hidden = false;
      // A frame between unhiding and the class, so the fade actually runs.
      requestAnimationFrame(() => root.classList.add('is-showing'));
    },
    hide(): void {
      root.classList.remove('is-showing');
      root.hidden = true;
    },
  };
}
