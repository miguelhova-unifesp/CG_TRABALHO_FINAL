// Monta a lista dos 4 karts a partir do que o jogador escolheu no menu. Os outros 3 tipos viram os
// adversarios, cada um com uma personalidade. Se o jogador pegar a cor ou o numero de outro carro,
// o adversario troca, pra nao ter dois iguais.
import { AI_PROFILES, KART_COLORS, KART_LOOKS, KART_TYPES, RACE } from '../config/tuning.js';

/**
 * @param {{ type: string, color: number, number: number, wing?: boolean }} player
 * @returns {Array<{ type: string, color: number, number: number, wing: boolean, slot: number, ai?: object }>} o jogador primeiro
 */
export function buildEntries(player) {
  const entries = [
    { type: player.type, color: player.color, number: player.number, wing: player.wing ?? KART_LOOKS[player.type].wing, slot: RACE.playerSlot },
  ];
  const slots = [0, 1, 2, 3].filter((v) => v !== RACE.playerSlot);
  const numbers = new Set([player.number]);
  const others = Object.keys(KART_TYPES).filter((t) => t !== player.type);
  others.forEach((type, i) => {
    let color = KART_LOOKS[type].color;
    if (entries.some((e) => e.color === color)) color = KART_COLORS.find((c) => !entries.some((e) => e.color === c));
    let number = KART_LOOKS[type].number;
    while (numbers.has(number)) number = (number + 1) % 100;
    numbers.add(number);
    entries.push({ type, color, number, wing: KART_LOOKS[type].wing, slot: slots[i], ai: AI_PROFILES[i] });
  });
  return entries;
}
