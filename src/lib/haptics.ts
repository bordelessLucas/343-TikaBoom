/** Haptic leve e opcional: nunca quebra se o módulo nativo não estiver no build. */
let mod: any = null;
let tried = false;
let lastAt = 0;

export function lightTapHaptic(minGapMs = 70) {
  const now = Date.now();
  if (now - lastAt < minGapMs) return;
  lastAt = now;
  try {
    if (!tried) {
      tried = true;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mod = require('expo-haptics');
    }
    const p = mod?.impactAsync?.(mod?.ImpactFeedbackStyle?.Light);
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    mod = null;
  }
}
