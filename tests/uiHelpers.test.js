import { describe, expect, it } from 'vitest';
import { DRIFT, KART_COLORS, KART_LOOKS, KART_TYPES } from '../src/config/tuning.js';
import { CAR_INFO, STAT_LABELS, carStats } from '../src/ui/carInfo.js';
import { cssHex, formatTime, ordinal } from '../src/ui/format.js';
import { createMinimapLayout } from '../src/ui/minimapLayout.js';
import { FINAL_TRACK } from '../src/track/trackData.js';
import { buildTrackSamples } from '../src/track/trackGeometry.js';

describe('formatacao', () => {
  it('formatTime: m:ss.mmm', () => {
    expect(formatTime(0)).toBe('0:00.000');
    expect(formatTime(48.133)).toBe('0:48.133');
    expect(formatTime(146.758)).toBe('2:26.758');
    expect(formatTime(60)).toBe('1:00.000');
    expect(formatTime(null)).toBe('--:--.---');
    expect(formatTime(NaN)).toBe('--:--.---');
  });
  it('ordinal e cor css', () => {
    expect(ordinal(1)).toBe('1º');
    expect(cssHex(0xd7262e)).toBe('#d7262e');
    expect(cssHex(0x00ff00)).toBe('#00ff00');
  });
});

describe('carros do menu', () => {
  const types = Object.keys(KART_TYPES);

  it('os 4 tipos tem nome, descricao e visual padrao; a paleta cobre os visuais padrao', () => {
    for (const t of types) {
      expect(CAR_INFO[t].name.length).toBeGreaterThan(2);
      expect(CAR_INFO[t].blurb.length).toBeGreaterThan(30);
      expect(KART_COLORS).toContain(KART_LOOKS[t].color);
      expect(KART_LOOKS[t].number).toBeGreaterThan(0);
    }
    expect(new Set(types.map((t) => KART_LOOKS[t].color)).size).toBe(4); // cores padrao diferentes
    expect(new Set(types.map((t) => KART_LOOKS[t].number)).size).toBe(4);
  });

  it('barras em (0, 1]; para cada atributo o melhor tipo vale exatamente 1', () => {
    for (const [key] of STAT_LABELS) {
      const values = types.map((t) => carStats(t)[key]);
      for (const v of values) {
        expect(v).toBeGreaterThan(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(Math.max(...values)).toBeCloseTo(1, 9);
    }
  });

  it('as barras refletem as personalidades: ford velocidade, sport aceleracao, sedan aderencia, gol drift e turbo', () => {
    const best = (key) => types.reduce((a, b) => (carStats(a)[key] >= carStats(b)[key] ? a : b));
    expect(best('speed')).toBe('ford');
    expect(best('accel')).toBe('sport');
    expect(best('grip')).toBe('ford'); // lateralGrip 11
    expect(best('drift')).toBe('gol');
    expect(best('turbo')).toBe('gol');
    expect(carStats('gol').speed).toBeLessThan(carStats('sport').speed);
    expect(carStats('ford').accel).toBeLessThan(carStats('sedan').accel);
    // a facilidade de drift vem da velocidade minima de entrada
    expect(carStats('sport').drift).toBeCloseTo((DRIFT.minSpeed * KART_TYPES.gol.drift.minSpeedScale) / DRIFT.minSpeed, 9);
  });

  it('as barras diferenciam os 4 carros', () => {
    const sig = (t) => STAT_LABELS.map(([k]) => carStats(t)[k].toFixed(3)).join('|');
    expect(new Set(types.map(sig)).size).toBe(4);
  });
});

describe('mini-mapa', () => {
  const samples = buildTrackSamples(FINAL_TRACK);
  const size = 180;
  const map = createMinimapLayout(samples.px, samples.pz, size, 10);

  it('a pista inteira cabe no quadrado, com a margem, e usa o lado maior', () => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < samples.count; i++) {
      const x = map.toX(samples.px[i]);
      const y = map.toY(samples.pz[i]);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    expect(minX).toBeGreaterThanOrEqual(10 - 1e-6);
    expect(maxX).toBeLessThanOrEqual(size - 10 + 1e-6);
    expect(minY).toBeGreaterThanOrEqual(10 - 1e-6);
    expect(maxY).toBeLessThanOrEqual(size - 10 + 1e-6);
    expect(Math.max(maxX - minX, maxY - minY)).toBeCloseTo(size - 20, 4);
  });

  it('orientacao 3D: +Z para cima e +X para a esquerda; escala igual nos 2 eixos', () => {
    expect(map.toY(100)).toBeLessThan(map.toY(0)); // z maior = mais acima
    expect(map.toX(100)).toBeLessThan(map.toX(0)); // x maior = mais a esquerda
    expect(map.toX(0) - map.toX(10)).toBeCloseTo(map.toY(0) - map.toY(10), 9);
  });
});

describe('grid da corrida a partir da escolha do menu', async () => {
  const { buildEntries } = await import('../src/race/entries.js');
  const { AI_PROFILES, RACE } = await import('../src/config/tuning.js');

  it('jogador primeiro, na vaga dele, com o carro/cor/numero escolhidos; sem IA', () => {
    const e = buildEntries({ type: 'gol', color: 0x8a4fd6, number: 99 });
    expect(e[0]).toEqual({ type: 'gol', color: 0x8a4fd6, number: 99, wing: true, slot: RACE.playerSlot }); // sem wing na escolha: o padrao do tipo
    expect(buildEntries({ type: 'gol', color: 0x8a4fd6, number: 99, wing: false })[0].wing).toBe(false);
    expect(buildEntries({ type: 'ford', color: 0x8a4fd6, number: 99, wing: true })[0].wing).toBe(true);
    expect(e[0].ai).toBeUndefined();
  });

  it('os outros 3 tipos viram adversarios com IA, um perfil cada, nas outras vagas', () => {
    for (const type of Object.keys(KART_TYPES)) {
      const e = buildEntries({ type, color: KART_LOOKS[type].color, number: KART_LOOKS[type].number });
      expect(e).toHaveLength(4);
      expect(new Set(e.map((x) => x.type)).size).toBe(4); // os 4 tipos, uma vez cada
      expect(e.slice(1).map((x) => x.type)).toEqual(Object.keys(KART_TYPES).filter((t) => t !== type));
      expect(e.slice(1).map((x) => x.ai)).toEqual(AI_PROFILES);
      expect(new Set(e.map((x) => x.slot))).toEqual(new Set([0, 1, 2, 3]));
    }
  });

  it('cores e numeros nunca se repetem, mesmo se o jogador escolhe a cor/numero de um adversario', () => {
    for (const color of KART_COLORS) {
      for (const type of Object.keys(KART_TYPES)) {
        const e = buildEntries({ type, color, number: 7 });
        expect(new Set(e.map((x) => x.color)).size).toBe(4);
        expect(new Set(e.map((x) => x.number)).size).toBe(4);
      }
    }
    const clash = buildEntries({ type: 'ford', color: KART_LOOKS.sport.color, number: KART_LOOKS.sport.number });
    expect(clash[0].color).toBe(KART_LOOKS.sport.color);
    expect(clash.find((x) => x.type === 'sport').color).not.toBe(KART_LOOKS.sport.color);
    expect(clash.find((x) => x.type === 'sport').number).not.toBe(KART_LOOKS.sport.number);
  });
});
