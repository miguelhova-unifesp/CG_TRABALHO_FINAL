// Corrida: maquina de estados do jogo por cima da simulacao (raceSim), voltas, posicoes e classificacao.
//
//   menu --start()--> countdown (3, 2, 1) --VAI--> racing --jogador cruza a linha--> finished (bandeirada)
//        <--toMenu()--                                |                                   |
//                                                     +-- maxRaceTime --+  todos terminam / finishTimeout
//                                                                       v
//                                                                    results --restart()--> countdown
//
// - Na contagem ninguem se move (inputs travados na simulacao, inclusive os da IA).
// - `paused` congela tudo (so vale na contagem, corrida e bandeirada).
// - Depois que o jogador termina, o kart dele passa a ser dirigido por uma IA e os outros seguem ate
//   terminarem; quem nao terminar em RACE.finishTimeout recebe um tempo ESTIMADO (distancia que falta /
//   velocidade media) para a classificacao fechar.
// Tudo em passos de DT (regra 1): o relogio da corrida e um contador de passos.
import { AI_PROFILES, DT, RACE } from '../config/tuning.js';
import { createLapTracker, raceDistance, resetLapTracker, resyncLapTracker, updateLapTracker } from './lapTracker.js';
import { rankKarts } from './ranking.js';
import { createScore, finalizeScore, resetScore, updateScore } from './score.js';

const STEPS_PER_SECOND = Math.round(1 / DT);

/**
 * @typedef {'menu' | 'countdown' | 'racing' | 'finished' | 'results'} RacePhase
 *
 * @typedef {object} Standing
 * @property {number} kart indice do kart
 * @property {number} position 1..n
 * @property {number} finishTime s de corrida (estimado se `estimated`)
 * @property {boolean} estimated nao terminou: tempo estimado
 * @property {number[]} lapTimes voltas completas (reais)
 * @property {number} bestLap melhor volta (s) ou 0
 * @property {number} respawns
 * @property {ReturnType<typeof finalizeScore>} score pontuacao detalhada (posicao, volta mais rapida, drift, multas)
 *
 * @typedef {object} RaceResult
 * @property {Standing[]} standings do 1o ao ultimo
 * @property {number} playerPosition
 * @property {boolean} victory jogador em 1o
 * @property {ReturnType<typeof finalizeScore>} playerScore pontuacao detalhada do jogador
 * @property {{ kart: number, time: number, lap: number } | null} fastestLap volta mais rapida da corrida
 */

/**
 * @param {{
 *   sim: ReturnType<typeof import('./raceSim.js').createRaceSim>,
 *   layout: import('../track/trackLayout.js').TrackLayout,
 *   playerIndex?: number,
 *   laps?: number,
 *   autopilot?: (typeof AI_PROFILES)[number],
 * }} options
 */
export function createRace({ sim, layout, playerIndex = 0, laps = RACE.laps, autopilot = AI_PROFILES[1] }) {
  const n = sim.karts.length;
  const trackers = sim.karts.map((k) => createLapTracker(layout, laps, k.respawn.s));
  const order = new Array(n).fill(0);
  const positions = new Array(n).fill(0);
  const finishedSeen = new Array(n).fill(false);
  const scores = sim.karts.map(() => createScore());
  const listeners = [];

  /** Estado legivel (HUD, camera, replay). Nada aqui e escrito de fora. */
  const state = {
    /** @type {RacePhase} */
    phase: 'menu',
    paused: false,
    /** Numero da contagem (3, 2, 1) ou 0 depois do "VAI". */
    countdown: 0,
    /** "VAI" na tela (os primeiros RACE.goDisplay s da corrida). */
    go: false,
    /** Segundos desde o "VAI". */
    time: 0,
    /** Segundos desde que o jogador terminou (0 antes). */
    sinceFinish: 0,
    /** @type {RaceResult | null} */
    result: null,
    /**
     * Eventos do ultimo passo: { type: 'go' | 'lap' | 'finish' | 'drift' | 'penalty' | 'combo-lost', kart, ... }.
     * Limpo a cada step(); quem renderiza mais devagar que a simulacao assina com race.on().
     */
    events: [],
  };
  let countdownSteps = 0;
  let raceSteps = 0;
  let finishSteps = 0;

  function resetAll() {
    sim.reset();
    sim.karts.forEach((k, i) => resetLapTracker(trackers[i], k.respawn.s));
    finishedSeen.fill(false);
    scores.forEach(resetScore);
    countdownSteps = raceSteps = finishSteps = 0;
    state.countdown = 0;
    state.go = false;
    state.time = 0;
    state.sinceFinish = 0;
    state.result = null;
    state.paused = false;
    state.events.length = 0;
    rankKarts(trackers, order, positions);
  }

  function updateCountdown() {
    state.countdown = Math.max(0, Math.ceil((RACE.countdownSeconds * STEPS_PER_SECOND - countdownSteps) / STEPS_PER_SECOND));
  }

  /** Distancia que falta / velocidade media (piso estimatedMinSpeed) para quem nao terminou. */
  function estimatedFinish(i) {
    const t = trackers[i];
    const covered = Math.max(0, raceDistance(t));
    const remaining = Math.max(0, laps * layout.length - covered);
    const average = Math.max(RACE.estimatedMinSpeed, state.time > 0 ? covered / state.time : 0);
    return state.time + remaining / average;
  }

  function finalize() {
    const rows = sim.karts.map((k, i) => {
      const t = trackers[i];
      return {
        kart: i,
        position: 0,
        score: null,
        finishTime: t.finished ? t.finishTime : estimatedFinish(i),
        estimated: !t.finished,
        lapTimes: t.lapTimes.slice(),
        bestLap: t.lapTimes.length ? Math.min(...t.lapTimes) : 0,
        respawns: k.respawn.count,
      };
    });
    rows.sort((a, b) => a.finishTime - b.finishTime || a.kart - b.kart);
    rows.forEach((r, k) => (r.position = k + 1));

    let fastest = null;
    for (const r of rows) {
      r.lapTimes.forEach((time, lap) => {
        if (!fastest || time < fastest.time) fastest = { kart: r.kart, time, lap: lap + 1 };
      });
    }
    for (const r of rows) r.score = finalizeScore(scores[r.kart], r.position, fastest?.kart === r.kart);
    const player = rows.find((r) => r.kart === playerIndex);
    state.result = {
      standings: rows,
      playerPosition: player.position,
      victory: player.position === 1,
      playerScore: player.score,
      fastestLap: fastest,
    };
    state.phase = 'results';
  }

  function emit(ev) {
    state.events.push(ev);
    for (const fn of listeners) fn(ev);
  }

  function onFinish(i) {
    finishedSeen[i] = true;
    const position = trackers.filter((t, j) => t.finished && (t.finishTime < trackers[i].finishTime || (t.finishTime === trackers[i].finishTime && j < i))).length + 1;
    emit({ type: 'finish', kart: i, position, time: trackers[i].finishTime });
    if (i === playerIndex) {
      // bandeirada: o kart do jogador segue com uma IA (rola sozinho ate o fim) e a classificacao se fecha
      state.phase = 'finished';
      sim.attachDriver(playerIndex, autopilot);
    }
  }

  function stepRaceLogic() {
    sim.step();
    raceSteps++;
    state.time = raceSteps * DT;
    for (let i = 0; i < n; i++) {
      const k = sim.karts[i];
      if (k.respawn.respawned) {
        resyncLapTracker(trackers[i], k.respawn.s);
        continue;
      }
      if (!finishedSeen[i]) {
        // pontuacao so enquanto o kart esta na corrida (depois da bandeirada ele so rola)
        updateScore(scores[i], k.state);
        for (const ev of scores[i].events) emit({ ...ev, kart: i });
      }
      const r = updateLapTracker(trackers[i], k.respawn.s, state.time);
      if (r === 2) {
        const t = trackers[i];
        emit({ type: 'lap', kart: i, lap: t.laps, time: t.lapTimes[t.laps - 1], finished: t.finished });
      }
      if (trackers[i].finished && !finishedSeen[i]) onFinish(i);
    }
    rankKarts(trackers, order, positions);
  }

  return {
    state,
    trackers,
    /** Pontuacao de cada kart (mesmo indice), ao vivo. Ver race/score.js. */
    scores,
    /**
     * Assina os eventos da corrida (volta, chegada, drift, multa...). Devolve a funcao que cancela.
     * @param {(ev: { type: string, kart?: number }) => void} fn
     */
    on(fn) {
      listeners.push(fn);
      return () => listeners.splice(listeners.indexOf(fn), 1);
    },
    /** Kart do 1o ao ultimo, em tempo real (indices). */
    order,
    /** positions[kart] = 1..n. */
    positions,
    laps,
    playerIndex,

    /** menu -> contagem. */
    start() {
      resetAll();
      state.phase = 'countdown';
      updateCountdown();
    },

    /** Reinicia (mesmo carro, mesmas IAs): volta ao grid e comeca a contagem. */
    restart() {
      this.start();
    },

    /** Volta ao menu, com o grid pronto. */
    toMenu() {
      resetAll();
      state.phase = 'menu';
    },

    /** Pausa/continua (so durante contagem, corrida e bandeirada). */
    togglePause() {
      if (state.phase === 'countdown' || state.phase === 'racing' || state.phase === 'finished') state.paused = !state.paused;
    },

    /** Respawn do jogador (tecla R): so durante a corrida. */
    requestRespawn() {
      if ((state.phase === 'racing' || state.phase === 'finished') && !state.paused) sim.requestRespawn(playerIndex);
    },

    /** A simulacao esta avancando (a renderizacao so interpola nesse caso). */
    get running() {
      return !state.paused && (state.phase === 'countdown' || state.phase === 'racing' || state.phase === 'finished');
    },

    /** Um passo de DT. */
    step() {
      state.events.length = 0;
      if (state.paused) return;
      switch (state.phase) {
        case 'countdown': {
          sim.locked = true; // ninguem se move antes do "VAI"
          sim.step();
          countdownSteps++;
          if (countdownSteps >= RACE.countdownSeconds * STEPS_PER_SECOND) {
            sim.locked = false;
            state.phase = 'racing';
            state.go = true;
            raceSteps = 0;
            emit({ type: 'go' });
          }
          updateCountdown();
          break;
        }
        case 'racing':
          stepRaceLogic();
          state.go = state.time < RACE.goDisplay;
          if (state.phase === 'racing' && state.time >= RACE.maxRaceTime) finalize();
          break;
        case 'finished': {
          stepRaceLogic();
          finishSteps++;
          state.sinceFinish = finishSteps * DT;
          state.go = false;
          const all = trackers.every((t) => t.finished);
          if (all || state.sinceFinish >= RACE.finishTimeout || state.time >= RACE.maxRaceTime) finalize();
          break;
        }
        default:
          break; // menu e resultados: o mundo fica parado
      }
    },
  };
}
