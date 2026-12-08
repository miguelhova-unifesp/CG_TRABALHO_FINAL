// game loop: simulacao em passo fixo (DT = 1/60) com acumulador, o render interpola
import { DT, LOOP } from '../config/tuning.js';

/**
 * Joga o tempo do frame no acumulador e roda os passos que couberem.
 * Separado do loop de verdade pra dar pra testar sem relogio.
 * @param {number} accumulator tempo que sobrou (s)
 * @param {number} frameTime duracao do frame (s)
 * @param {() => void} step roda um passo de DT
 * @returns {number} o que sobrou, sempre em [0, DT)
 */
export function advanceAccumulator(accumulator, frameTime, step) {
  accumulator += Math.min(Math.max(frameTime, 0), LOOP.maxFrameTime);
  while (accumulator >= DT) {
    step();
    accumulator -= DT;
  }
  return accumulator;
}

/**
 * @param {{ step: () => void, render: (alpha: number, frameTime: number) => void }} callbacks
 *   alpha (de 0 a 1) diz onde estamos entre o estado anterior e o atual
 */
export function createLoop({ step, render }) {
  let accumulator = 0;
  let last = 0;
  let rafId = 0;

  function frame(now) {
    const frameTime = (now - last) / 1000;
    last = now;
    accumulator = advanceAccumulator(accumulator, frameTime, step);
    render(accumulator / DT, Math.min(frameTime, LOOP.maxFrameTime));
    rafId = requestAnimationFrame(frame);
  }

  return {
    start() {
      last = performance.now();
      rafId = requestAnimationFrame(frame);
    },
    stop() {
      cancelAnimationFrame(rafId);
    },
  };
}
