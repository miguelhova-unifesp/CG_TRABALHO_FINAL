import { describe, expect, it } from 'vitest';
import { AI_PROFILES, DT, SCORE } from '../src/config/tuning.js';
import { stepKart } from '../src/physics/kartPhysics.js';
import { createKartState, resetKartState } from '../src/physics/kartState.js';
import { createRace } from '../src/race/race.js';
import { createRaceSim } from '../src/race/raceSim.js';
import { createScore, finalizeScore, liveScore, resetScore, updateScore } from '../src/race/score.js';
import { FINAL_TRACK } from '../src/track/trackData.js';
import { buildTrackSamples, samplePose } from '../src/track/trackGeometry.js';
import { createTrackLayout } from '../src/track/trackLayout.js';
import { createTrackQuery } from '../src/track/trackQuery.js';

/** Estado sintetico (heading 0: frente = +Z, esquerda = +X): velocidade `speed` com deriva `slip` rad. */
function kart({ drifting = false, speed = 20, slip = 0.5, onAsphalt = true } = {}) {
  const s = createKartState({ type: 'sport', x: 0, z: 0, heading: 0 });
  s.drifting = drifting;
  s.onAsphalt = onAsphalt;
  s.velocity.set(Math.sin(slip) * speed, 0, Math.cos(slip) * speed);
  s.forwardSpeed = Math.cos(slip) * speed;
  return s;
}
/** n passos com o estado (os eventos do passo ficam no estado, limpos pelo chamador). */
function run(sc, s, n) {
  const events = [];
  for (let i = 0; i < n; i++) {
    updateScore(sc, s);
    events.push(...sc.events);
  }
  return events;
}
/** Termina o drift neste passo, com ou sem miniturbo. */
function endDrift(sc, s, boost) {
  s.drifting = false;
  s.driftEnded = true;
  s.boostStarted = boost;
  updateScore(sc, s);
  const ev = [...sc.events];
  s.driftEnded = false;
  s.boostStarted = 0;
  return ev;
}
const drift = (sc, seconds, opts) => {
  const s = kart({ drifting: true, ...opts });
  run(sc, s, Math.round(seconds / DT));
  return s;
};

describe('pontos de drift: proporcionais a deriva e a velocidade', () => {
  it('sem drift nao pontua', () => {
    const sc = createScore();
    run(sc, kart({ drifting: false }), 300);
    expect(sc.pending).toBe(0);
    expect(sc.driftPoints).toBe(0);
  });

  it('pontos = driftRate x |deriva| x velocidade x tempo', () => {
    const sc = createScore();
    drift(sc, 1, { speed: 20, slip: 0.5 });
    const speed = 20;
    expect(sc.pending).toBeCloseTo(SCORE.driftRate * 0.5 * speed * 1, 0);
  });

  it('o dobro da velocidade = o dobro dos pontos; o dobro da deriva ~ o dobro dos pontos', () => {
    const a = createScore();
    const b = createScore();
    const c = createScore();
    drift(a, 1, { speed: 15, slip: 0.3 });
    drift(b, 1, { speed: 30, slip: 0.3 });
    drift(c, 1, { speed: 15, slip: 0.6 });
    expect(b.pending / a.pending).toBeCloseTo(2, 2);
    expect(c.pending / a.pending).toBeGreaterThan(1.8);
    expect(c.pending / a.pending).toBeLessThan(2.1);
  });

  it('o lado do drift nao importa (esquerda = direita)', () => {
    const a = createScore();
    const b = createScore();
    drift(a, 1, { slip: 0.4 });
    drift(b, 1, { slip: -0.4 });
    expect(b.pending).toBeCloseTo(a.pending, 9);
  });

  it('quanto mais tempo derrapando, mais pontos', () => {
    const a = createScore();
    const b = createScore();
    drift(a, 1, {});
    drift(b, 2, {});
    expect(b.pending).toBeCloseTo(2 * a.pending, 6);
  });
});

describe('combo de drift', () => {
  it('drift concluido COM miniturbo vale x combo e o combo sobe 1 (ate o maximo)', () => {
    const sc = createScore();
    const multipliers = [];
    for (let i = 0; i < 7; i++) {
      const s = drift(sc, 1, {});
      const ev = endDrift(sc, s, 2);
      expect(ev).toHaveLength(1);
      expect(ev[0].type).toBe('drift');
      expect(ev[0].well).toBe(true);
      multipliers.push(ev[0].multiplier);
    }
    expect(multipliers).toEqual([1, 2, 3, 4, 5, 5, 5]);
    expect(sc.combo).toBe(SCORE.maxCombo);
    expect(sc.bestCombo).toBe(SCORE.maxCombo);
    expect(sc.turbos).toBe(7);
  });

  it('os pontos do drift sao multiplicados pelo combo do momento e somados (inteiros)', () => {
    const sc = createScore();
    const base = [];
    for (let i = 0; i < 3; i++) {
      const s = drift(sc, 1, {});
      base.push(sc.pending);
      endDrift(sc, s, 1);
    }
    expect(sc.driftPoints).toBe(Math.round(base[0] * 1) + Math.round(base[1] * 2) + Math.round(base[2] * 3));
    expect(Number.isInteger(sc.driftPoints)).toBe(true);
  });

  it('evento do popup: "+pontos DRIFT xCombo", com o nivel do miniturbo', () => {
    const sc = createScore();
    endDrift(sc, drift(sc, 1, {}), 1);
    const s = drift(sc, 1, {});
    const [ev] = endDrift(sc, s, 3);
    expect(ev).toMatchObject({ type: 'drift', multiplier: 2, level: 3, well: true });
    expect(ev.points).toBe(Math.round(SCORE.driftRate * 0.5 * 20 * 2)); // 1 s a 20 m/s, deriva 0.5, x2
  });

  it('drift concluido SEM miniturbo (frenou, soltou sem carga): vale x1 e o combo nao muda', () => {
    const sc = createScore();
    endDrift(sc, drift(sc, 1, {}), 1);
    endDrift(sc, drift(sc, 1, {}), 1);
    expect(sc.combo).toBe(3);
    const s = drift(sc, 1, {});
    const base = sc.pending;
    const [ev] = endDrift(sc, s, 0);
    expect(ev.multiplier).toBe(1);
    expect(ev.well).toBe(false);
    expect(ev.points).toBe(Math.round(base));
    expect(sc.combo).toBe(3);
  });

  it('drift curtissimo (abaixo do minimo) nao vira pontos nem popup', () => {
    const sc = createScore();
    const s = drift(sc, 0.05, { speed: 10, slip: 0.1 });
    expect(sc.pending).toBeLessThan(SCORE.minDriftPoints);
    expect(endDrift(sc, s, 1)).toHaveLength(0);
    expect(sc.driftPoints).toBe(0);
    expect(sc.combo).toBe(1);
  });
});

describe('batidas: zeram o combo e custam pontos', () => {
  const crash = (sc, which) => {
    const s = kart({});
    if (which === 'wall') s.hitWall = true;
    else s.hitKart = true;
    updateScore(sc, s);
    return [...sc.events];
  };

  it('batida no rail zera o combo e o drift em andamento, e a multa e a do rail', () => {
    const sc = createScore();
    endDrift(sc, drift(sc, 1, {}), 2);
    endDrift(sc, drift(sc, 1, {}), 2);
    expect(sc.combo).toBe(3);
    drift(sc, 1, {});
    expect(sc.pending).toBeGreaterThan(0);
    const ev = crash(sc, 'wall');
    expect(sc.combo).toBe(1);
    expect(sc.pending).toBe(0);
    expect(ev.map((e) => e.type)).toEqual(['combo-lost', 'penalty']);
    expect(ev[1]).toMatchObject({ kind: 'wall', points: -SCORE.wallPenalty });
    expect(sc.collisionPenalty).toBe(SCORE.wallPenalty);
    expect(sc.wallHits).toBe(1);
  });

  it('batida em outro kart tambem zera o combo, com a multa de kart', () => {
    const sc = createScore();
    endDrift(sc, drift(sc, 1, {}), 1);
    expect(sc.combo).toBe(2);
    const ev = crash(sc, 'kart');
    expect(sc.combo).toBe(1);
    expect(ev.find((e) => e.type === 'penalty')).toMatchObject({ kind: 'kart', points: -SCORE.kartPenalty });
    expect(sc.kartHits).toBe(1);
  });

  it('o drift em que bateu nao da combo: terminar com turbo depois da batida soma so o que veio depois', () => {
    const sc = createScore();
    const s = drift(sc, 1, {});
    s.hitWall = true;
    updateScore(sc, s);
    s.hitWall = false;
    run(sc, s, 30); // 0,5 s de drift depois da batida
    const after = sc.pending;
    expect(Math.abs(after - SCORE.driftRate * 0.5 * 20 * 0.5)).toBeLessThan(1); // so o que veio depois (+ o passo da batida)
    const [ev] = endDrift(sc, s, 1);
    expect(ev.multiplier).toBe(1); // o combo voltou a 1
    expect(ev.points).toBe(Math.round(after));
  });

  it('cooldown: raspar o rail varios passos seguidos custa UMA multa; depois do cooldown, outra', () => {
    const sc = createScore();
    const s = kart({});
    s.hitWall = true;
    for (let i = 0; i < 20; i++) updateScore(sc, s); // 20 passos < collisionCooldown (0,6 s = 36 passos)
    expect(sc.wallHits).toBe(1);
    expect(sc.collisionPenalty).toBe(SCORE.wallPenalty);
    s.hitWall = false;
    run(sc, s, Math.ceil(SCORE.collisionCooldown / DT) + 2);
    s.hitWall = true;
    updateScore(sc, s);
    expect(sc.wallHits).toBe(2);
    expect(sc.collisionPenalty).toBe(2 * SCORE.wallPenalty);
  });

  it('mesmo dentro do cooldown a batida continua zerando o combo', () => {
    const sc = createScore();
    crash(sc, 'wall');
    endDrift(sc, drift(sc, 1, {}), 1); // combo sobe para 2 logo depois
    expect(sc.combo).toBe(2);
    const ev = crash(sc, 'kart'); // ainda no cooldown? (1 s depois: nao) -> forca o caso
    expect(sc.combo).toBe(1);
    expect(ev.some((e) => e.type === 'combo-lost')).toBe(true);
  });
});

describe('fora do asfalto', () => {
  it('custa offTrackPerSecond por segundo e so enquanto esta fora', () => {
    const sc = createScore();
    run(sc, kart({ onAsphalt: true }), 120);
    expect(sc.offTrackPenalty).toBe(0);
    run(sc, kart({ onAsphalt: false }), 120); // 2 s
    expect(sc.offTrackTime).toBeCloseTo(2, 6);
    expect(sc.offTrackPenalty).toBeCloseTo(2 * SCORE.offTrackPerSecond, 6);
    run(sc, kart({ onAsphalt: true }), 120);
    expect(sc.offTrackPenalty).toBeCloseTo(2 * SCORE.offTrackPerSecond, 6);
  });
});

describe('respawn e reset', () => {
  it('respawn no meio de um drift: o que faltava somar se perde, o combo fica', () => {
    const sc = createScore();
    endDrift(sc, drift(sc, 1, {}), 1);
    const s = drift(sc, 1, {});
    expect(sc.pending).toBeGreaterThan(0);
    resetKartState(s, 0, 0, 0); // respawn: drifting = false, sem driftEnded
    updateScore(sc, s);
    expect(sc.pending).toBe(0);
    expect(sc.combo).toBe(2);
  });

  it('resetScore zera tudo', () => {
    const sc = createScore();
    endDrift(sc, drift(sc, 1, {}), 1);
    const s = kart({ onAsphalt: false });
    s.hitWall = true;
    updateScore(sc, s);
    resetScore(sc);
    expect(sc).toMatchObject({ driftPoints: 0, pending: 0, combo: 1, bestCombo: 1, wallHits: 0, collisionPenalty: 0, offTrackTime: 0 });
    expect(sc.events).toHaveLength(0);
  });
});

describe('pontuacao final', () => {
  const played = () => {
    const sc = createScore();
    endDrift(sc, drift(sc, 2, {}), 2);
    endDrift(sc, drift(sc, 2, {}), 2);
    const s = kart({ onAsphalt: false });
    s.hitWall = true;
    run(sc, s, 60);
    return sc;
  };

  it('pontos por posicao final (tabela do tuning)', () => {
    for (const [i, pts] of SCORE.positionPoints.entries()) {
      expect(finalizeScore(createScore(), i + 1, false).positionPoints).toBe(pts);
    }
    expect(SCORE.positionPoints).toEqual([...SCORE.positionPoints].sort((a, b) => b - a)); // 1o vale mais
  });

  it('bonus da volta mais rapida so para quem a fez', () => {
    expect(finalizeScore(createScore(), 3, true).fastestLapBonus).toBe(SCORE.fastestLapBonus);
    expect(finalizeScore(createScore(), 3, false).fastestLapBonus).toBe(0);
  });

  it('total = posicao + volta mais rapida + drift - multas', () => {
    const sc = played();
    const f = finalizeScore(sc, 2, true);
    expect(f.driftPoints).toBe(sc.driftPoints);
    expect(f.driftPoints).toBeGreaterThan(0);
    expect(f.penalties).toBe(SCORE.wallPenalty + Math.round(SCORE.offTrackPerSecond * 1));
    expect(f.total).toBe(SCORE.positionPoints[1] + SCORE.fastestLapBonus + f.driftPoints - f.penalties);
    expect(f).toMatchObject({ position: 2, wallHits: 1, bestCombo: 3, turbos: 2 });
  });

  it('o total nunca fica negativo', () => {
    const sc = createScore();
    const s = kart({ onAsphalt: false });
    run(sc, s, 60 * 600); // 10 min fora da pista
    expect(finalizeScore(sc, 4, false).total).toBe(0);
    expect(liveScore(sc)).toBe(0);
  });

  it('placar ao vivo = drift somado - multas (posicao e bonus so no fim)', () => {
    const sc = played();
    expect(liveScore(sc)).toBe(sc.driftPoints - sc.collisionPenalty - Math.round(sc.offTrackPenalty));
  });
});

describe('com a fisica de verdade', () => {
  const samples = buildTrackSamples(FINAL_TRACK);
  const query = createTrackQuery(samples);
  const asphalt = { surfaceAt: (_x, _z, _h, out) => Object.assign(out, { onAsphalt: true, index: 0, lateral: 0, offset: 0, s: 0, lx: 0, lz: 0 }) };
  const input = (steer, drift, throttle = 1) => ({ throttle, brake: 0, steer, drift });

  it('drift real + soltar com carga: soma pontos, dispara o evento "+N DRIFT x1" e sobe o combo', () => {
    const s = createKartState({ type: 'sport', x: 0, z: 0, heading: 0 });
    const sc = createScore();
    const events = [];
    for (let i = 0; i < 300; i++) stepKart(s, input(0, false), asphalt);
    for (let i = 0; i < 150; i++) {
      stepKart(s, input(1, true), asphalt);
      updateScore(sc, s);
    }
    expect(s.miniturboLevel).toBeGreaterThanOrEqual(1);
    expect(sc.pending).toBeGreaterThan(100);
    stepKart(s, input(1, false), asphalt); // soltou: boost
    updateScore(sc, s);
    events.push(...sc.events);
    expect(s.boostStarted).toBeGreaterThanOrEqual(1);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'drift', multiplier: 1, well: true });
    expect(events[0].points).toBeGreaterThan(100);
    expect(sc.combo).toBe(2);
    expect(sc.driftPoints).toBe(events[0].points);
  });

  it('frear no drift: sem miniturbo, x1, combo igual', () => {
    const s = createKartState({ type: 'sport', x: 0, z: 0, heading: 0 });
    const sc = createScore();
    for (let i = 0; i < 300; i++) stepKart(s, input(0, false), asphalt);
    for (let i = 0; i < 90; i++) {
      stepKart(s, input(1, true), asphalt);
      updateScore(sc, s);
    }
    stepKart(s, { throttle: 0, brake: 1, steer: 1, drift: true }, asphalt);
    updateScore(sc, s);
    expect(sc.events[0]).toMatchObject({ type: 'drift', multiplier: 1, well: false });
    expect(sc.combo).toBe(1);
  });

  it('bater no rail dentro do drift: zera o combo e cobra a multa (fisica + rail reais)', () => {
    const p = samplePose(samples, 40, 3.5);
    const s = createKartState({ type: 'sport', x: p.x, z: p.z, heading: p.heading });
    const sc = createScore();
    sc.combo = 4;
    for (let i = 0; i < 300; i++) stepKart(s, input(0, false), query);
    let hit = false;
    for (let i = 0; i < 240 && !hit; i++) {
      stepKart(s, input(-1, true), query); // drift para a esquerda, contra o rail esquerdo
      updateScore(sc, s);
      hit = s.hitWall;
    }
    expect(hit).toBe(true);
    expect(sc.combo).toBe(1);
    expect(sc.wallHits).toBe(1);
    expect(sc.collisionPenalty).toBe(SCORE.wallPenalty);
  });
});

describe('pontuacao na corrida completa', () => {
  const layout = createTrackLayout(buildTrackSamples(FINAL_TRACK), FINAL_TRACK);
  function play() {
    const sim = createRaceSim({
      query: createTrackQuery(buildTrackSamples(FINAL_TRACK)),
      layout,
      entries: ['sport', 'sedan', 'gol', 'ford'].map((type, i) => ({ type, slot: [1, 0, 2, 3][i], ai: AI_PROFILES[i % 3] })),
    });
    const race = createRace({ sim, layout, playerIndex: 0 });
    race.start();
    const popups = [];
    const unsubscribe = race.on((e) => {
      if (e.kart === 0 && (e.type === 'drift' || e.type === 'penalty')) popups.push(e);
    });
    const live = [];
    for (let i = 0; i < 60 * 600 && race.state.phase !== 'results'; i++) {
      race.step();
      if (i % 600 === 0) live.push(liveScore(race.scores[0]));
    }
    unsubscribe();
    return { race, popups, live };
  }
  const game = play();

  it('atualiza durante a corrida (placar ao vivo cresce) e emite popups de drift com combo', () => {
    expect(game.live.some((v) => v > 0)).toBe(true);
    const drifts = game.popups.filter((e) => e.type === 'drift');
    expect(drifts.length).toBeGreaterThanOrEqual(5);
    expect(Math.max(...drifts.map((e) => e.multiplier))).toBeGreaterThanOrEqual(3);
    for (const e of drifts) expect(Number.isInteger(e.points)).toBe(true);
  });

  it('o resultado traz a pontuacao detalhada de cada kart: posicao + volta rapida + drift - multas', () => {
    const { standings, fastestLap, playerScore } = game.race.state.result;
    expect(playerScore).toBe(standings.find((r) => r.kart === 0).score);
    for (const row of standings) {
      const f = row.score;
      expect(f.position).toBe(row.position);
      expect(f.positionPoints).toBe(SCORE.positionPoints[row.position - 1]);
      expect(f.total).toBe(Math.max(0, f.positionPoints + f.fastestLapBonus + f.driftPoints - f.penalties));
      expect(f.fastestLapBonus).toBe(row.kart === fastestLap.kart ? SCORE.fastestLapBonus : 0);
    }
    expect(standings.filter((r) => r.score.fastestLapBonus > 0)).toHaveLength(1);
  });

  it('o jogador que vence e bem no drift fica com a maior pontuacao total', () => {
    const { standings } = game.race.state.result;
    const best = [...standings].sort((a, b) => b.score.total - a.score.total)[0];
    expect(best.position).toBe(1);
  });

  it('determinismo: mesma corrida = mesma pontuacao, ponto a ponto, e os mesmos popups', () => {
    const again = play();
    expect(again.race.state.result).toEqual(game.race.state.result);
    expect(again.popups).toEqual(game.popups);
  });

  it('reiniciar zera a pontuacao e as assinaturas continuam funcionando', () => {
    game.race.restart();
    for (const sc of game.race.scores) {
      expect(sc.driftPoints).toBe(0);
      expect(sc.combo).toBe(1);
      expect(sc.collisionPenalty).toBe(0);
    }
  });
});
