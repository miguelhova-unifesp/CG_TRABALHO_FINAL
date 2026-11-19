// Formatacao de tempos, posicoes e cores para as telas.

/** Segundos -> m:ss.mmm */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const ms = Math.round(Math.max(0, seconds) * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}

/** 1 -> "1º" */
export const ordinal = (n) => `${n}º`;

/** 0xRRGGBB -> "#rrggbb" */
export const cssHex = (hex) => `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
