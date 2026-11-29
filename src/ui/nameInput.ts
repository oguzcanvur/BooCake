import { FONT } from '../config';
import { T } from '../text';
import { cleanName, validName } from '../net/leaderboard';

/**
 * A small HTML box over the game that asks for the player's leaderboard name. A real text field, so phones open
 * their keyboard and computers can type. Resolves to the name, or null when skipped.
 */
export function askName(current = ''): Promise<string | null> {
  return new Promise((resolve) => {
    const cover = document.createElement('div');
    cover.style.cssText =
      'position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:rgba(10,6,24,.55);touch-action:auto;';
    const card = document.createElement('div');
    card.style.cssText = `font-family:${FONT},sans-serif;width:min(440px,88vw);padding:22px 24px 18px;border-radius:22px;background:#6b4f8c;border:3px solid #4a2a2e;box-shadow:0 8px 0 rgba(0,0,0,.3);color:#fff;text-align:center;`;
    const title = document.createElement('div');
    title.textContent = T.nameTitle;
    title.style.cssText = 'font-size:24px;font-weight:700;color:#ffd6ec;margin-bottom:6px;';
    const hint = document.createElement('div');
    hint.textContent = T.nameHint;
    hint.style.cssText = 'font-size:15px;color:#efe4ff;margin-bottom:14px;';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 12;
    input.value = current;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', T.nameTitle);
    input.style.cssText = `font-family:${FONT},sans-serif;font-size:24px;font-weight:700;width:100%;box-sizing:border-box;padding:10px 12px;border-radius:12px;border:3px solid #4a2a2e;background:#fff8ea;color:#2b1d4f;text-align:center;outline:none;user-select:text;-webkit-user-select:text;`;
    const error = document.createElement('div');
    error.style.cssText = 'font-size:14px;color:#ffd166;min-height:20px;margin-top:6px;';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:12px;justify-content:center;margin-top:8px;';
    const button = (label: string, bg: string) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = `font-family:${FONT},sans-serif;font-size:20px;font-weight:700;padding:10px 22px;border-radius:14px;border:3px solid #4a2a2e;background:${bg};color:#fff;cursor:pointer;box-shadow:0 4px 0 rgba(0,0,0,.3);`;
      return b;
    };
    const ok = button(T.nameOk, '#4fcf86');
    const skip = button(T.nameSkip, '#b3a2e6');
    row.append(skip, ok);
    card.append(title, hint, input, error, row);
    cover.append(card);
    document.body.append(cover);
    setTimeout(() => input.focus(), 50);

    const done = (value: string | null) => {
      cover.remove();
      resolve(value);
    };
    const submit = () => {
      if (!validName(input.value)) {
        error.textContent = T.nameBad;
        input.focus();
        return;
      }
      done(cleanName(input.value));
    };
    ok.addEventListener('click', submit);
    skip.addEventListener('click', () => done(null));
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') done(null);
    });
    // keys typed here must not reach the game (P / Esc pause it)
    input.addEventListener('keyup', (e) => e.stopPropagation());
  });
}
