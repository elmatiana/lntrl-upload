const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%&*<>[]";

export function scrambleByProgress(targetText: string, progress: number): string {
  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped >= 0.99) return targetText;

  const length = targetText.length;
  const resolvedCount = Math.floor(clamped * length);
  let out = "";

  for (let i = 0; i < length; i++) {
    const ch = targetText[i];
    if (ch === " ") {
      out += " ";
    } else if (i < resolvedCount) {
      out += ch;
    } else {
      const idx = (i * 7 + Math.floor(clamped * 37)) % GLYPHS.length;
      out += GLYPHS[idx];
    }
  }

  return out;
}
