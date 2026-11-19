import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DT, KART_ANIM, STEERING } from '../src/config/tuning.js';
import { createRig, handPosition, shoulderPosition } from '../src/kart/kartRig.js';
import { updateKartVisual, visualSteerAngle } from '../src/kart/kartAnimation.js';
import { stepKart } from '../src/physics/kartPhysics.js';
import { createKartState } from '../src/physics/kartState.js';

const asphalt = { surfaceAt: (_x, _z, _h, out) => Object.assign(out, { onAsphalt: true, index: 0 }) };
const DT_RENDER = 1 / 60;

/** Modelo minimo com os nos que a animacao usa (o real precisa de DOM para as texturas). */
function fakeModel(type = 'sport') {
  const nodes = {};
  for (const name of ['root', 'chassis', 'head', 'steeringWheel', 'armL', 'armR', 'steerFL', 'steerFR', 'wheelFL', 'wheelFR', 'wheelRL', 'wheelRR']) {
    nodes[name] = new Object3D();
  }
  return {
    root: nodes.root,
    nodes,
    rig: createRig(type),
    wheelRadius: 0.3,
    anim: { frontSpin: 0, rearSpin: 0, roll: 0, pitch: 0, headYaw: 0, aLong: 0, prevForward: 0 },
  };
}

/** Sport acelerado em reta e depois `n` passos com o input dado. */
function drive(steer, drift, n) {
  const s = createKartState({ type: 'sport', x: 0, z: 0, heading: 0 });
  for (let i = 0; i < 300; i++) stepKart(s, { throttle: 1, brake: 0, steer: 0, drift: false }, asphalt);
  for (let i = 0; i < n; i++) stepKart(s, { throttle: 1, brake: 0, steer, drift }, asphalt);
  return s;
}

/** Copia so os campos simples + vetores, para conferir que a animacao nao escreve no estado. */
const snapshot = (s) => JSON.stringify(s);

describe('rodas no drift', () => {
  it('fora do drift: rodas da frente = esterco fisico e as 4 rodas giram igual (como antes)', () => {
    const s = drive(1, false, 60);
    const m = fakeModel();
    updateKartVisual(m, s, 1, DT_RENDER);
    expect(m.nodes.steerFL.rotation.y).toBe(s.steerAngle);
    expect(m.nodes.steerFR.rotation.y).toBe(s.steerAngle);
    expect(m.anim.frontSpin).toBeCloseTo((s.forwardSpeed / m.wheelRadius) * DT_RENDER, 12);
    expect(m.anim.rearSpin).toBe(m.anim.frontSpin);
  });

  it.each([[1, 'direita'], [-1, 'esquerda']])('drift para a %s: contra-esterco (rodas para fora da curva)', (steer) => {
    const s = drive(steer, true, 90);
    expect(s.drifting).toBe(true);
    const m = fakeModel();
    updateKartVisual(m, s, 1, DT_RENDER);
    const wheels = m.nodes.steerFL.rotation.y;
    // fisica esterça para dentro (sinal oposto a steer: steer +1 = yaw negativo)...
    expect(Math.sign(s.steerAngle)).toBe(-steer);
    // ...o visual aponta para o outro lado, para onde o kart esta indo
    expect(Math.sign(wheels)).toBe(steer);
    expect(Math.abs(wheels)).toBeLessThanOrEqual(STEERING.maxSteer + 1e-12);
    expect(m.nodes.steerFR.rotation.y).toBe(wheels);
  });

  it('rodas da frente alinhadas com a velocidade (deriva abaixo do limite)', () => {
    // driftAmount = 1, deriva de 20 graus: a roda aponta exatamente para a velocidade
    const slip = (20 * Math.PI) / 180;
    expect(visualSteerAngle(-0.1, Math.cos(slip), Math.sin(slip), 1)).toBeCloseTo(slip, 12);
  });

  it('transicao suave: driftAmount mistura esterco fisico e contra-esterco', () => {
    const slip = 0.3;
    const vF = Math.cos(slip), vL = Math.sin(slip);
    expect(visualSteerAngle(-0.1, vF, vL, 0)).toBe(-0.1);
    expect(visualSteerAngle(-0.1, vF, vL, 0.5)).toBeCloseTo((-0.1 + slip) / 2, 12);
    expect(visualSteerAngle(-0.1, 0.1, 0.5, 1)).toBe(-0.1); // quase parado: sem deriva
  });

  it('no drift as rodas de tras giram mais rapido que a velocidade de avanco (patinando)', () => {
    const s = drive(1, true, 90);
    const m = fakeModel();
    updateKartVisual(m, s, 1, DT_RENDER);
    expect(m.anim.rearSpin).toBeGreaterThan((s.forwardSpeed / m.wheelRadius) * DT_RENDER);
    // a frente rola com a velocidade na direcao da roda: mais que vF (a roda aponta para a velocidade)
    expect(m.anim.frontSpin).toBeGreaterThan((s.forwardSpeed / m.wheelRadius) * DT_RENDER);
  });

  it('a animacao so le o estado fisico (regra 3)', () => {
    const s = drive(1, true, 90);
    const before = snapshot(s);
    const m = fakeModel();
    for (let i = 0; i < 10; i++) updateKartVisual(m, s, i / 10, DT_RENDER);
    expect(snapshot(s)).toBe(before);
  });
});


// ---------------------------------------------------------------- chassi, volante, bracos e cabeca
/** Roda n frames de render com o estado fixo (os filtros convergem). */
function settle(model, state, n = 120, ft = DT) {
  for (let i = 0; i < n; i++) updateKartVisual(model, state, 1, ft);
}

describe('chassi: roll e pitch', () => {
  it('reta em velocidade constante: sem roll nem pitch', () => {
    const s = drive(0, false, 0);
    const m = fakeModel();
    settle(m, s);
    expect(m.nodes.chassis.rotation.z).toBeCloseTo(0, 9);
    expect(Math.abs(m.nodes.chassis.rotation.x)).toBeLessThan(0.01); // so o resto da aceleracao inicial
  });

  it.each([[1, 'direita', -1], [-1, 'esquerda', 1]])('curva a %s: o chassi rola para fora (sinal %i do yaw)', (steer, _name, expectedSign) => {
    const s = drive(steer, false, 60);
    const m = fakeModel();
    settle(m, s);
    // virar a direita = yaw negativo = rola para a direita-fora (z negativo); a esquerda = positivo
    expect(Math.sign(m.nodes.chassis.rotation.z)).toBe(expectedSign);
    expect(Math.abs(m.nodes.chassis.rotation.z)).toBeGreaterThan(0.01);
  });

  it('o roll e limitado (rollMax) e e maior no drift que na curva normal', () => {
    const normal = fakeModel();
    const drifting = fakeModel();
    settle(normal, drive(1, false, 90));
    settle(drifting, drive(1, true, 90));
    expect(Math.abs(drifting.nodes.chassis.rotation.z)).toBeGreaterThan(Math.abs(normal.nodes.chassis.rotation.z));
    expect(Math.abs(drifting.nodes.chassis.rotation.z)).toBeLessThanOrEqual(KART_ANIM.rollMax + 1e-9);
  });

  it('frenagem: a frente mergulha (pitch +); aceleracao: levanta a frente (pitch -)', () => {
    const m = fakeModel();
    const s = drive(0, false, 0);
    // desacelera 25 m/s^2 durante 0,5 s (frames de render a 60 Hz)
    for (let i = 0; i < 30; i++) {
      s.forwardSpeed -= 25 * DT;
      updateKartVisual(m, s, 1, DT);
    }
    expect(m.nodes.chassis.rotation.x).toBeGreaterThan(0.01);
    expect(m.nodes.chassis.rotation.x).toBeLessThanOrEqual(KART_ANIM.pitchMax + 1e-9);

    const a = fakeModel();
    const s2 = drive(0, false, 0);
    s2.forwardSpeed = 5;
    for (let i = 0; i < 30; i++) {
      s2.forwardSpeed += 14 * DT;
      updateKartVisual(a, s2, 1, DT);
    }
    expect(a.nodes.chassis.rotation.x).toBeLessThan(-0.005);
  });

  it('pausa (frameTime = 0) congela a pose do chassi', () => {
    const m = fakeModel();
    const s = drive(1, false, 60);
    settle(m, s, 30);
    const roll = m.nodes.chassis.rotation.z;
    const pitch = m.nodes.chassis.rotation.x;
    for (let i = 0; i < 20; i++) updateKartVisual(m, s, 0.5, 0);
    expect(m.nodes.chassis.rotation.z).toBe(roll);
    expect(m.nodes.chassis.rotation.x).toBe(pitch);
  });

  it('um respawn (velocidade some de uma vez) nao vira um tranco enorme', () => {
    const m = fakeModel();
    const s = drive(0, false, 0);
    settle(m, s, 10);
    s.forwardSpeed = 0;
    updateKartVisual(m, s, 1, DT);
    expect(Math.abs(m.nodes.chassis.rotation.x)).toBeLessThanOrEqual(KART_ANIM.pitchMax);
  });
});

describe('volante e bracos seguem o esterco visual', () => {
  it('o volante gira com o esterco visual das rodas da frente (relacao steeringRatio)', () => {
    const s = drive(1, false, 60);
    const m = fakeModel();
    updateKartVisual(m, s, 1, DT);
    expect(m.nodes.steeringWheel.rotation.z).toBeCloseTo(-m.nodes.steerFL.rotation.y * KART_ANIM.steeringRatio, 9);
  });

  it('no drift o volante faz o contra-esterco, junto com as rodas (mesmo sinal das rodas)', () => {
    const s = drive(1, true, 90);
    const m = fakeModel();
    updateKartVisual(m, s, 1, DT);
    const wheels = m.nodes.steerFL.rotation.y;
    expect(Math.sign(m.nodes.steeringWheel.rotation.z)).toBe(-Math.sign(wheels));
    expect(m.nodes.steeringWheel.rotation.z).toBeCloseTo(-wheels * KART_ANIM.steeringRatio, 9);
  });

  it.each(['sport', 'sedan', 'gol', 'ford'])('%s: a ponta de cada braco chega na mao, no aro, para qualquer giro', (type) => {
    const m = fakeModel(type);
    for (const steer of [-1, 1]) {
      const s = drive(steer, steer > 0, 70);
      updateKartVisual(m, s, 1, DT);
      for (const [side, arm] of [[1, m.nodes.armL], [-1, m.nodes.armR]]) {
        const sh = shoulderPosition(m.rig, side, { x: 0, y: 0, z: 0 });
        const target = handPosition(m.rig, side, m.nodes.steeringWheel.rotation.z, { x: 0, y: 0, z: 0 });
        const tip = new Vector3(0, arm.scale.y, 0).applyQuaternion(arm.quaternion);
        expect(sh.x + tip.x).toBeCloseTo(target.x, 6);
        expect(sh.y + tip.y).toBeCloseTo(target.y, 6);
        expect(sh.z + tip.z).toBeCloseTo(target.z, 6);
      }
    }
  });

  it('virar a esquerda: a mao esquerda desce e a direita sobe (comparado com o volante reto)', () => {
    const m = fakeModel();
    const straight = drive(0, false, 0);
    updateKartVisual(m, straight, 1, DT);
    const leftTip0 = new Vector3(0, m.nodes.armL.scale.y, 0).applyQuaternion(m.nodes.armL.quaternion).y;
    const left = drive(-1, false, 60); // esquerda
    updateKartVisual(m, left, 1, DT);
    const leftTip1 = new Vector3(0, m.nodes.armL.scale.y, 0).applyQuaternion(m.nodes.armL.quaternion).y;
    expect(leftTip1).toBeLessThan(leftTip0);
  });
});

describe('cabeca olha para onde o kart realmente vai', () => {
  it('em reta, a cabeca fica de frente (~0)', () => {
    const m = fakeModel();
    settle(m, drive(0, false, 0), 60);
    expect(Math.abs(m.nodes.head.rotation.y)).toBeLessThan(0.02);
  });

  it('no drift para a direita (velocidade a esquerda do nariz) a cabeca gira para a esquerda (+), e vice-versa', () => {
    const right = fakeModel();
    settle(right, drive(1, true, 90), 90);
    expect(right.nodes.head.rotation.y).toBeGreaterThan(0.2);
    const left = fakeModel();
    settle(left, drive(-1, true, 90), 90);
    expect(left.nodes.head.rotation.y).toBeLessThan(-0.2);
  });

  it('o giro e limitado (headMax) e suave (nao pula de uma vez)', () => {
    const m = fakeModel();
    const s = drive(1, true, 90);
    updateKartVisual(m, s, 1, DT);
    const first = Math.abs(m.nodes.head.rotation.y);
    settle(m, s, 300);
    const settled = Math.abs(m.nodes.head.rotation.y);
    expect(first).toBeLessThan(settled * 0.5);
    expect(settled).toBeLessThanOrEqual(KART_ANIM.headMax + 1e-9);
  });
});

describe('regra 3: a animacao do corpo so le o estado fisico', () => {
  it('nada do KartState muda (roll, pitch, volante, bracos, cabeca)', () => {
    const s = drive(1, true, 90);
    const before = snapshot(s);
    const m = fakeModel();
    for (let i = 0; i < 50; i++) updateKartVisual(m, s, (i % 10) / 10, DT);
    expect(snapshot(s)).toBe(before);
  });

  it('um modelo sem as pecas novas (so rodas) continua funcionando', () => {
    const m = fakeModel();
    delete m.rig;
    expect(() => updateKartVisual(m, drive(1, true, 60), 1, DT)).not.toThrow();
  });
});
