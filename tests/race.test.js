import { describe, expect, it } from 'vitest';
import { AI_PROFILES, DT, RACE } from '../src/config/tuning.js';
import {
  createLapTracker,
  raceDistance,
  resetLapTracker,
  resyncLapTracker,
  updateLapTracker,
} from '../src/race/lapTracker.js';
import { createRace } from '../src/race/race.js';
import { createRaceSim } from '../src/race/raceSim.js';
import { compareProgress, rankKarts } from '../src/race/ranking.js';
import { FINAL_TRACK } from '../src/track/trackData.js';
import { buildTrackSamples } from '../src/track/trackGeometry.js';
import { createTrackLayout } from '../src/track/trackLayout.js';
import { createTrackQuery } from '../src/track/trackQuery.js';

const samples = buildTrackSamples(FINAL_TRACK);
const query = createTrackQuery(samples);
const layout = createTrackLayout(samples, FINAL_TRACK);
const L = layout.length;
const N = layout.checkpoints.length;
const wrap = (s) => ((s % L) + L) % L;

/** Anda o tracker de s0 ate s1 (arco, sentido da corrida) em passos de `step` m; devolve os resultados. */
function walk(t, from, to, now0 = 0, speed = 25) {
  const step = speed * DT;
  const results = [];
  let now = now0;
  for (let s = from; s < to; s += step) {
    now += DT;
    results.push(updateLapTracker(t, wrap(Math.min(s + step, to)), now));
  }
  return { now, results };
}

describe('voltas por checkpoint (progresso na spline)', () => {
  it('largada atras da linha: cruzar a linha comeca a volta 1 (nao conta volta)', () => {
    const t = createLapTracker(layout, 3, wrap(-10));
    expect(t.cpCount).toBe(0);
    expect(raceDistance(t)).toBeCloseTo(-10, 6);
    const { results } = walk(t, -10, 5);
    expect(results).toContain(1);
    expect(results).not.toContain(2);
    expect(t.started).toBe(true);
    expect(t.laps).toBe(0);
    expect(t.cpCount).toBe(1);
    expect(t.next).toBe(1);
  });

  it('3 voltas: conta uma a cada cruzamento da linha, com tempo por volta e fim na 3a', () => {
    const t = createLapTracker(layout, 3, wrap(-10));
    const speed = 24;
    let now = 0;
    let s = -10;
    const lapEnds = [];
    while (!t.finished && now < 400) {
      now += DT;
      s += speed * DT;
      if (updateLapTracker(t, wrap(s), now) === 2) lapEnds.push(now);
    }
    expect(t.finished).toBe(true);
    expect(t.laps).toBe(3);
    expect(t.lapTimes.length).toBe(3);
    for (const time of t.lapTimes) expect(time).toBeCloseTo(L / speed, 1); // 1 volta = L metros a speed
    expect(t.finishTime).toBeCloseTo(lapEnds[2], 1);
    expect(t.cpCount).toBe(1 + 3 * N);
    // depois de terminar nao conta mais nada
    updateLapTracker(t, wrap(s + 1), now + DT);
    expect(t.laps).toBe(3);
  });

  it('o instante do cruzamento e interpolado dentro do passo (tempo de volta exato)', () => {
    const t = createLapTracker(layout, 3, 0);
    // anda 1 volta a 22,5 m/s com passo que nao cai em cima da linha
    let now = 0;
    let s = 0;
    while (t.laps < 1) {
      now += DT;
      s += 22.5 * DT + 0.0001;
      updateLapTracker(t, wrap(s), now);
    }
    // a linha foi cruzada entre dois passos: o tempo gravado fica dentro do ultimo passo
    expect(t.lapTimes[0]).toBeGreaterThan(now - t.lapStart - DT - 1e-9);
    expect(Math.abs(t.lapStart - (now - DT * 0.5))).toBeLessThanOrEqual(DT);
  });

  it('checkpoint FORA DE ORDEM nao conta: atalho (salto de arco) e ressincronizacao', () => {
    const t = createLapTracker(layout, 3, wrap(-10));
    walk(t, -10, layout.checkpoints[3] - 20); // cruzou a linha e os checkpoints 1 e 2; falta o 3
    const before = t.cpCount;
    expect(t.next).toBe(3);
    // salto de 300 m para frente (atalho): passa por cima dos checkpoints 3, 4 e 5 sem validar nenhum
    updateLapTracker(t, wrap(layout.checkpoints[3] + 280), 10);
    expect(t.cpCount).toBe(before);
    expect(t.next).toBe(3);
    // seguir andando para frente a partir dai: os checkpoints 5, 6... nao contam (o esperado e o 3)
    walk(t, layout.checkpoints[3] + 280, layout.checkpoints[8] + 5, 10);
    expect(t.cpCount).toBe(before);
    expect(t.laps).toBe(0);
  });

  it('dar a volta toda sem passar pela linha de chegada nao completa volta (so a linha fecha a volta)', () => {
    const t = createLapTracker(layout, 3, wrap(-10));
    walk(t, -10, L - 30); // quase uma volta completa
    expect(t.laps).toBe(0);
    expect(t.next).toBe(0); // todos os checkpoints validados, falta a linha
    walk(t, L - 30, L + 5, 30);
    expect(t.laps).toBe(1);
  });

  it('andar para tras nao conta, nem cruzando a linha ou checkpoints para tras', () => {
    const t = createLapTracker(layout, 3, wrap(-10));
    walk(t, -10, layout.checkpoints[2] + 10); // passou 0, 1, 2 (next = 3)
    const count = t.cpCount;
    // volta de re por cima dos checkpoints 2 e 1
    let s = layout.checkpoints[2] + 10;
    for (let i = 0; i < 400; i++) {
      s -= 0.3;
      updateLapTracker(t, wrap(s), 20 + i * DT);
    }
    expect(t.cpCount).toBe(count);
    // e voltando para frente de novo: nao revalida o 1 nem o 2; so o 3 conta
    walk(t, s, layout.checkpoints[3] + 5, 30);
    expect(t.cpCount).toBe(count + 1);
    expect(t.next).toBe(4);
  });

  it('andar para tras por cima da linha de largada antes de comecar nao conta', () => {
    const t = createLapTracker(layout, 3, wrap(5));
    expect(t.started).toBe(false);
    let s = 5;
    for (let i = 0; i < 100; i++) {
      s -= 0.3;
      updateLapTracker(t, wrap(s), i * DT);
    }
    expect(t.cpCount).toBe(0);
    expect(t.started).toBe(false);
  });

  it('respawn (ressincronizar) nao conta e o progresso continua do ultimo checkpoint', () => {
    const t = createLapTracker(layout, 3, wrap(-10));
    walk(t, -10, layout.checkpoints[4] + 30);
    const count = t.cpCount;
    resyncLapTracker(t, wrap(layout.checkpoints[4] - 15)); // respawn 45 m para tras
    expect(t.cpCount).toBe(count);
    expect(t.segment).toBeLessThan(0);
    walk(t, layout.checkpoints[4] - 15, layout.checkpoints[5] + 5, 20);
    expect(t.cpCount).toBe(count + 1); // so o checkpoint 5 conta (o 4 ja tinha sido validado)
    expect(t.next).toBe(6);
  });

  it('um passo grande demais (descontinuidade) so ressincroniza', () => {
    const t = createLapTracker(layout, 3, wrap(-10));
    walk(t, -10, layout.checkpoints[1] - 2);
    const count = t.cpCount;
    updateLapTracker(t, wrap(layout.checkpoints[1] + 2 + RACE.maxStepArc), 5); // salto > maxStepArc por cima do cp 1
    expect(t.cpCount).toBe(count);
  });

  it('reset volta ao inicio', () => {
    const t = createLapTracker(layout, 3, wrap(-10));
    walk(t, -10, L + 10);
    resetLapTracker(t, wrap(-17));
    expect(t.cpCount).toBe(0);
    expect(t.laps).toBe(0);
    expect(t.lapTimes.length).toBe(0);
    expect(t.finished).toBe(false);
    expect(raceDistance(t)).toBeCloseTo(-17, 6);
  });

  it('raceDistance e continua: 0 na linha, cresce com os checkpoints e as voltas', () => {
    const t = createLapTracker(layout, 3, wrap(-10));
    let prev = raceDistance(t);
    let s = -10;
    for (let i = 0; i < 6000; i++) {
      s += 25 * DT;
      updateLapTracker(t, wrap(s), (i + 1) * DT);
      const d = raceDistance(t);
      expect(d).toBeGreaterThanOrEqual(prev - 1e-6);
      expect(d - prev).toBeLessThan(1);
      prev = d;
    }
    expect(prev).toBeCloseTo(s, 0);
  });
});

describe('posicoes em tempo real', () => {
  const tracker = (props) => ({ finished: false, finishTime: 0, cpCount: 0, segment: 0, lastCpTime: 0, ...props });
  const rank = (ts) => {
    const order = new Array(ts.length);
    const positions = new Array(ts.length);
    rankKarts(ts, order, positions);
    return { order, positions };
  };

  it('ordena por checkpoints validados (voltas + checkpoint) e depois pelo progresso no trecho', () => {
    const { order, positions } = rank([
      tracker({ cpCount: 5, segment: 10 }),
      tracker({ cpCount: 9, segment: 2 }),
      tracker({ cpCount: 5, segment: 40 }),
      tracker({ cpCount: 1 + N + 1, segment: 0 }), // ja na 2a volta
    ]);
    expect(order).toEqual([3, 1, 2, 0]);
    expect(positions).toEqual([4, 2, 3, 1]);
  });

  it('empate exato: quem validou o ultimo checkpoint antes fica na frente; depois, o menor indice', () => {
    const a = rank([
      tracker({ cpCount: 4, segment: 30, lastCpTime: 12.5 }),
      tracker({ cpCount: 4, segment: 30, lastCpTime: 12.1 }),
    ]);
    expect(a.order).toEqual([1, 0]);
    const b = rank([tracker({ cpCount: 4, segment: 30 }), tracker({ cpCount: 4, segment: 30 })]);
    expect(b.order).toEqual([0, 1]);
    expect(rank([tracker({ cpCount: 4, segment: 30 }), tracker({ cpCount: 4, segment: 30 })]).order).toEqual(b.order);
  });

  it('quem terminou fica a frente de todos, pela ordem de chegada (e o empate pelo indice)', () => {
    const { order } = rank([
      tracker({ cpCount: 40, segment: 70 }),
      tracker({ finished: true, finishTime: 150.2, cpCount: 49 }),
      tracker({ finished: true, finishTime: 149.8, cpCount: 49 }),
      tracker({ finished: true, finishTime: 150.2, cpCount: 49 }),
    ]);
    expect(order).toEqual([2, 1, 3, 0]);
  });

  it('a ordem e consistente (comparador antissimetrico)', () => {
    const a = tracker({ cpCount: 3, segment: 5 });
    const b = tracker({ cpCount: 3, segment: 9 });
    expect(Math.sign(compareProgress(a, b, 0, 1))).toBe(-Math.sign(compareProgress(b, a, 1, 0)));
  });

  it('grid: a pole (vaga 0) comeca na frente e a ordem segue as vagas', () => {
    const sim = createRaceSim({ query, layout, entries: [0, 1, 2, 3].map((slot) => ({ type: 'sedan', slot })) });
    const race = createRace({ sim, layout });
    race.start();
    expect(race.order).toEqual([0, 1, 2, 3]);
    expect(race.positions).toEqual([1, 2, 3, 4]);
  });
});

describe('maquina de estados da corrida', () => {
  const makeRace = (types = ['sport', 'sedan', 'gol', 'ford'], aiAll = false) => {
    const slots = [RACE.playerSlot, 0, 2, 3];
    const sim = createRaceSim({
      query,
      layout,
      entries: types.map((type, i) => ({ type, slot: slots[i], ai: i > 0 || aiAll ? AI_PROFILES[i % 3] : undefined })),
    });
    return { sim, race: createRace({ sim, layout, playerIndex: 0 }) };
  };
  const run = (race, steps) => {
    for (let i = 0; i < steps; i++) race.step();
  };
  const positionsOf = (sim) => sim.karts.map((k) => [k.state.position.x, k.state.position.z]);

  it('menu -> contagem 3, 2, 1 -> VAI -> corrida', () => {
    const { race } = makeRace();
    expect(race.state.phase).toBe('menu');
    race.step(); // no menu o mundo fica parado
    expect(race.state.phase).toBe('menu');
    race.start();
    expect(race.state.phase).toBe('countdown');
    const seen = [];
    let go = false;
    for (let i = 0; i < 4 * 60; i++) {
      race.step();
      if (race.state.phase === 'countdown' && seen[seen.length - 1] !== race.state.countdown) seen.push(race.state.countdown);
      if (race.state.events.some((e) => e.type === 'go')) go = true;
    }
    expect(seen).toEqual([3, 2, 1]);
    expect(go).toBe(true);
    expect(race.state.phase).toBe('racing');
    expect(race.state.countdown).toBe(0);
    expect(race.state.go).toBe(false); // o "VAI" ja saiu (4 s depois da largada da contagem)
  });

  it('o "VAI" fica na tela por goDisplay s e o relogio da corrida so anda depois dele', () => {
    const { race } = makeRace();
    race.start();
    run(race, RACE.countdownSeconds * 60);
    expect(race.state.phase).toBe('racing');
    expect(race.state.go).toBe(true);
    expect(race.state.time).toBe(0);
    run(race, 30);
    expect(race.state.go).toBe(true);
    expect(race.state.time).toBeCloseTo(0.5, 9);
    run(race, 40);
    expect(race.state.go).toBe(false);
  });

  it('NINGUEM se move antes do VAI (nem a IA, nem o jogador apertando tudo)', () => {
    const { sim, race } = makeRace();
    race.start();
    const before = positionsOf(sim);
    const player = sim.karts[0];
    for (let i = 0; i < RACE.countdownSeconds * 60 - 1; i++) {
      player.input.throttle = 1; // jogador "apertando" acelerar, esterco e drift
      player.input.steer = 1;
      player.input.drift = true;
      race.step();
      expect(race.state.phase).toBe('countdown');
    }
    expect(positionsOf(sim)).toEqual(before);
    for (const k of sim.karts) expect(Math.hypot(k.state.velocity.x, k.state.velocity.z)).toBe(0);
    // no passo do VAI a fisica ainda esta travada e, no seguinte, destravada: todos andam
    run(race, 1);
    expect(race.state.phase).toBe('racing');
    for (let i = 0; i < 90; i++) {
      player.input.throttle = 1; // o teclado e lido de novo a cada passo (a travada zera o input na contagem)
      player.input.steer = 0;
      player.input.drift = false;
      race.step();
    }
    for (const k of sim.karts) expect(Math.hypot(k.state.velocity.x, k.state.velocity.z)).toBeGreaterThan(1);
  });

  it('pausa congela tudo (relogio, karts, contagem) e continua de onde parou', () => {
    const { sim, race } = makeRace();
    race.start();
    run(race, 100); // no meio da contagem
    race.togglePause();
    expect(race.state.paused).toBe(true);
    expect(race.running).toBe(false);
    const steps = sim.steps;
    const count = race.state.countdown;
    run(race, 200);
    expect(sim.steps).toBe(steps);
    expect(race.state.countdown).toBe(count);
    race.togglePause();
    run(race, 80); // 100 + 80 = 180 passos = 3 s de contagem
    expect(race.state.phase).toBe('racing');

    run(race, 120);
    const t = race.state.time;
    const pos = positionsOf(sim);
    race.togglePause();
    run(race, 300);
    expect(race.state.time).toBe(t);
    expect(positionsOf(sim)).toEqual(pos);
    race.togglePause();
    run(race, 30);
    expect(race.state.time).toBeGreaterThan(t);
  });

  it('pausa so existe durante contagem, corrida e bandeirada (nao no menu)', () => {
    const { race } = makeRace();
    race.togglePause();
    expect(race.state.paused).toBe(false);
    race.start();
    race.togglePause();
    expect(race.state.paused).toBe(true);
  });

  it('respawn (tecla R) so vale durante a corrida', () => {
    const { sim, race } = makeRace();
    race.start();
    race.requestRespawn();
    expect(sim.karts[0].respawn.requested).toBe(false);
    run(race, RACE.countdownSeconds * 60 + 1);
    race.requestRespawn();
    expect(sim.karts[0].respawn.requested).toBe(true);
  });
});

describe('corrida completa: bandeirada, classificacao e fim', () => {
  /** 4 karts, todos com IA (o 0 faz o papel do jogador): corre ate os resultados. */
  function fullRace() {
    const sim = createRaceSim({
      query,
      layout,
      entries: ['sport', 'sedan', 'gol', 'ford'].map((type, i) => ({ type, slot: [1, 0, 2, 3][i], ai: AI_PROFILES[i % 3] })),
    });
    const race = createRace({ sim, layout, playerIndex: 0 });
    race.start();
    const events = [];
    for (let i = 0; i < 60 * 600 && race.state.phase !== 'results'; i++) {
      race.step();
      events.push(...race.state.events);
    }
    return { sim, race, events };
  }
  const result = fullRace();

  it('passa por contagem -> corrida -> bandeirada -> resultados', () => {
    expect(result.race.state.phase).toBe('results');
    expect(result.race.state.result).not.toBeNull();
    const types = result.events.map((e) => e.type);
    expect(types[0]).toBe('go');
    expect(types.filter((t) => t === 'finish').length).toBe(4);
  });

  it('cada kart completou 3 voltas (3 tempos de volta), com tempos razoaveis', () => {
    for (const row of result.race.state.result.standings) {
      expect(row.estimated).toBe(false);
      expect(row.lapTimes.length).toBe(3);
      for (const t of row.lapTimes) {
        expect(t).toBeGreaterThan(40);
        expect(t).toBeLessThan(80);
      }
      expect(row.bestLap).toBe(Math.min(...row.lapTimes));
      expect(row.finishTime).toBeGreaterThan(3 * 40);
    }
    const laps = result.events.filter((e) => e.type === 'lap');
    expect(laps.length).toBe(12); // 4 karts x 3 voltas
  });

  it('classificacao ordenada pelo tempo de chegada, posicoes 1..4 sem repeticao', () => {
    const { standings } = result.race.state.result;
    expect(standings.map((r) => r.position)).toEqual([1, 2, 3, 4]);
    for (let i = 1; i < standings.length; i++) {
      expect(standings[i].finishTime).toBeGreaterThanOrEqual(standings[i - 1].finishTime);
    }
    expect(new Set(standings.map((r) => r.kart)).size).toBe(4);
    // a ordem dos eventos 'finish' bate com a classificacao
    const finishOrder = result.events.filter((e) => e.type === 'finish').map((e) => e.kart);
    expect(finishOrder).toEqual(standings.map((r) => r.kart));
    expect(result.events.filter((e) => e.type === 'finish').map((e) => e.position)).toEqual([1, 2, 3, 4]);
  });

  it('volta mais rapida da corrida e a menor de todas as voltas', () => {
    const { standings, fastestLap } = result.race.state.result;
    const all = standings.flatMap((r) => r.lapTimes);
    expect(fastestLap.time).toBe(Math.min(...all));
    const owner = standings.find((r) => r.kart === fastestLap.kart);
    expect(owner.lapTimes[fastestLap.lap - 1]).toBe(fastestLap.time);
  });

  it('vitoria = jogador em 1o; derrota = em outra posicao (e informa qual)', () => {
    const r = result.race.state.result;
    expect(r.victory).toBe(r.playerPosition === 1);
    expect(r.playerPosition).toBe(r.standings.find((x) => x.kart === 0).position);
    // o sport agressivo (kart 0) e o mais rapido deste grid: vence
    expect(r.victory).toBe(true);
    expect(r.playerPosition).toBe(1);
  });

  it('o jogador que termina em ultimo perde, com a posicao certa', () => {
    // o jogador (kart 0) fica parado (sem IA, sem input) e os 3 adversarios correm: ele termina estimado, em 4o
    const sim = createRaceSim({
      query,
      layout,
      entries: [
        { type: 'sedan', slot: 1 },
        { type: 'sport', slot: 0, ai: AI_PROFILES[0] },
        { type: 'gol', slot: 2, ai: AI_PROFILES[1] },
        { type: 'ford', slot: 3, ai: AI_PROFILES[2] },
      ],
    });
    const race = createRace({ sim, layout, playerIndex: 0 });
    race.start();
    for (let i = 0; i < 60 * 500 && race.state.phase !== 'results'; i++) race.step();
    // ninguem "bandeirou" o jogador: a corrida fecha no tempo maximo, com estimativa para ele
    expect(race.state.phase).toBe('results');
    const r = race.state.result;
    expect(r.victory).toBe(false);
    expect(r.playerPosition).toBe(4);
    expect(r.standings[3].estimated).toBe(true);
    expect(r.standings.slice(0, 3).every((x) => !x.estimated)).toBe(true);
  });

  it('depois que o jogador termina, quem nao terminou recebe tempo estimado e a classificacao fecha', () => {
    // jogador com IA (termina); os outros 3: um com IA e dois parados (nunca terminam)
    const sim = createRaceSim({
      query,
      layout,
      entries: [
        { type: 'sport', slot: 1, ai: AI_PROFILES[0] },
        { type: 'sedan', slot: 0 },
        { type: 'gol', slot: 2, ai: AI_PROFILES[2] },
        { type: 'ford', slot: 3 },
      ],
    });
    const race = createRace({ sim, layout, playerIndex: 0 });
    race.start();
    let phaseAtFinish = null;
    let finishedAt = 0;
    for (let i = 0; i < 60 * 600 && race.state.phase !== 'results'; i++) {
      race.step();
      if (race.state.phase === 'finished' && !phaseAtFinish) {
        phaseAtFinish = 'finished';
        finishedAt = race.state.time;
      }
    }
    expect(phaseAtFinish).toBe('finished'); // houve bandeirada
    const r = race.state.result;
    expect(r.victory).toBe(true);
    // a classificacao fechou em, no maximo, finishTimeout depois da chegada do jogador
    expect(race.state.time - finishedAt).toBeLessThanOrEqual(RACE.finishTimeout + 0.1);
    const byKart = (k) => r.standings.find((x) => x.kart === k);
    expect(byKart(1).estimated).toBe(true);
    expect(byKart(3).estimated).toBe(true);
    expect(byKart(0).estimated).toBe(false);
    // estimados chegam depois de quem terminou de verdade
    for (const k of [1, 3]) expect(byKart(k).finishTime).toBeGreaterThan(byKart(0).finishTime);
    expect(r.standings.map((x) => x.position)).toEqual([1, 2, 3, 4]);
  });

  it('o kart do jogador passa a ser dirigido por uma IA depois da bandeirada', () => {
    const sim = createRaceSim({
      query,
      layout,
      entries: [
        { type: 'sport', slot: 1 }, // jogador: sem IA ate terminar
        { type: 'sedan', slot: 0, ai: AI_PROFILES[1] },
        { type: 'gol', slot: 2, ai: AI_PROFILES[2] },
        { type: 'ford', slot: 3, ai: AI_PROFILES[2] },
      ],
    });
    const race = createRace({ sim, layout, playerIndex: 0 });
    race.start();
    expect(sim.karts[0].driver).toBeNull();
    // o "jogador" e dirigido por fora (como o teclado): um motorista solto so preenche o input dele
    const external = createAiDriverLike(sim);
    for (let i = 0; i < 60 * 500 && (race.state.phase === 'countdown' || race.state.phase === 'racing'); i++) {
      external(sim.karts[0]);
      race.step();
    }
    expect(race.state.phase === 'finished' || race.state.phase === 'results').toBe(true);
    expect(sim.karts[0].driver).not.toBeNull(); // a bandeirada passou o kart para uma IA
  });
});

/** Um motorista externo (como se fosse o teclado): usa uma IA solta so para preencher o input. */
function createAiDriverLike(sim) {
  const k = sim.karts[0];
  const helper = createRaceSim({ query, layout, entries: [{ type: k.type, slot: k.slot, ai: AI_PROFILES[0] }] }).karts[0].driver;
  return (kart) => helper.update(kart.input, kart.state, kart.respawn, [kart]);
}

describe('reiniciar e determinismo', () => {
  const makeAll = () => {
    const sim = createRaceSim({
      query,
      layout,
      entries: ['sport', 'sedan', 'gol', 'ford'].map((type, i) => ({ type, slot: [1, 0, 2, 3][i], ai: AI_PROFILES[i % 3] })),
    });
    return { sim, race: createRace({ sim, layout, playerIndex: 0 }) };
  };
  const finish = (race) => {
    race.start();
    for (let i = 0; i < 60 * 600 && race.state.phase !== 'results'; i++) race.step();
    return race.state.result;
  };

  it('mesma configuracao = mesma classificacao e mesmos tempos, bit a bit', () => {
    const a = finish(makeAll().race);
    const b = finish(makeAll().race);
    expect(b).toEqual(a);
  });

  it('restart(): limpa tudo (grid, voltas, relogio, resultado) e a nova corrida repete a anterior', () => {
    const { sim, race } = makeAll();
    const first = finish(race);
    race.restart();
    expect(race.state.phase).toBe('countdown');
    expect(race.state.result).toBeNull();
    expect(race.state.time).toBe(0);
    expect(sim.steps).toBe(0);
    for (const t of race.trackers) {
      expect(t.laps).toBe(0);
      expect(t.cpCount).toBe(0);
      expect(t.finished).toBe(false);
      expect(t.lapTimes.length).toBe(0);
    }
    for (const k of sim.karts) {
      expect(Math.hypot(k.state.velocity.x, k.state.velocity.z)).toBe(0);
      expect(k.respawn.count).toBe(0);
    }
    expect(race.order).toEqual([0, 1, 2, 3].sort((x, y) => sim.karts[x].slot - sim.karts[y].slot));
    for (let i = 0; i < 60 * 600 && race.state.phase !== 'results'; i++) race.step();
    expect(race.state.result).toEqual(first);
  });

  it('toMenu(): volta ao menu com o grid pronto e parado', () => {
    const { sim, race } = makeAll();
    race.start();
    for (let i = 0; i < 600; i++) race.step();
    race.toMenu();
    expect(race.state.phase).toBe('menu');
    expect(sim.steps).toBe(0);
    race.step();
    expect(sim.steps).toBe(0);
    expect(race.running).toBe(false);
  });

  it('reiniciar depois da bandeirada devolve o kart do jogador a quem o dirige (sem IA ate terminar)', () => {
    const sim = createRaceSim({
      query,
      layout,
      entries: [
        { type: 'sport', slot: 1 },
        { type: 'sedan', slot: 0, ai: AI_PROFILES[1] },
      ],
    });
    const race = createRace({ sim, layout, playerIndex: 0 });
    race.start();
    sim.attachDriver(0, AI_PROFILES[1]); // simula o autopiloto pos-bandeirada
    race.restart();
    expect(sim.karts[0].driver).toBeNull();
    expect(sim.karts[1].driver).not.toBeNull();
  });
});
