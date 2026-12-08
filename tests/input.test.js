import { describe, expect, it } from 'vitest';
import { DT, INPUT } from '../src/config/tuning.js';
import { applyDeadzone, rampSteer, readGamepad } from '../src/core/input.js';
import { createKartInput } from '../src/physics/kartState.js';

const steps = (from, target, n) => {
  let v = from;
  for (let i = 0; i < n; i++) v = rampSteer(v, target);
  return v;
};

describe('rampa de direcao do teclado', () => {
  it('sobe de 0 a +-1 em steerRampTime, sem pular (nao e digital)', () => {
    const n = Math.ceil(INPUT.steerRampTime / DT - 1e-9);
    const v1 = rampSteer(0, 1);
    expect(v1).toBeGreaterThan(0);
    expect(v1).toBeLessThan(0.5);
    expect(steps(0, 1, n)).toBeCloseTo(1, 6);
    expect(steps(0, 1, n - 2)).toBeLessThan(1);
    expect(steps(0, -1, n)).toBeCloseTo(-1, 6);
  });

  it('nunca passa do alvo e e monotona', () => {
    let v = 0;
    let prev = 0;
    for (let i = 0; i < 60; i++) {
      v = rampSteer(v, 1);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeLessThanOrEqual(1);
      prev = v;
    }
    expect(v).toBe(1);
  });

  it('voltar ao centro e trocar de lado e mais rapido que ir para o lado', () => {
    const out = steps(0, 1, 3);
    const back = steps(1, 0, 3);
    expect(1 - back).toBeGreaterThan(out); // em 3 passos volta mais do que subiu
    // trocar de lado: -1 -> +1 leva menos que o dobro de 0 -> 1
    let v = -1;
    let n = 0;
    while (v < 1 && n < 200) {
      v = rampSteer(v, 1);
      n++;
    }
    expect(n).toBeLessThan(2 * Math.ceil(INPUT.steerRampTime / DT));
  });

  it('com o alvo igual ao atual, nao muda', () => {
    expect(rampSteer(1, 1)).toBe(1);
    expect(rampSteer(0, 0)).toBe(0);
    expect(rampSteer(-1, -1)).toBe(-1);
  });
});

describe('gamepad', () => {
  const pad = (axes = [0], pressed = {}) => ({
    axes,
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: (pressed[i] ?? 0) > 0.5, value: pressed[i] ?? 0 })),
  });

  it('zona morta: dentro nao conta, fora reescala ate 1', () => {
    expect(applyDeadzone(0.1)).toBe(0);
    expect(applyDeadzone(-0.15)).toBe(0);
    expect(applyDeadzone(1)).toBe(1);
    expect(applyDeadzone(-1)).toBe(-1);
    expect(applyDeadzone(0.575)).toBeCloseTo(0.5, 6);
  });

  it('analogico = direcao (+1 = direita), gatilhos = acelerar/frear, RB/X = drift', () => {
    const out = createKartInput();
    expect(readGamepad(pad([0.6], { 7: 1, 5: 1 }), out)).toBe(true);
    expect(out.steer).toBeGreaterThan(0.4);
    expect(out.throttle).toBe(1);
    expect(out.brake).toBe(0);
    expect(out.drift).toBe(true);
    readGamepad(pad([-1], { 6: 0.6, 2: 1 }), out);
    expect(out.steer).toBe(-1);
    expect(out.brake).toBeGreaterThan(0.4);
    expect(out.drift).toBe(true);
  });

  it('parado (nada acima da zona morta) devolve false e comandos zerados', () => {
    const out = createKartInput();
    expect(readGamepad(pad([0.05], {}), out)).toBe(false);
    expect(out).toEqual({ steer: 0, throttle: 0, brake: 0, drift: false });
  });
});
