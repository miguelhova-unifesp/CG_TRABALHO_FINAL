// Le teclado e gamepad e monta o KartInput { throttle, brake, steer, drift }.
// Usamos event.code pra nao depender do layout do teclado (ABNT2, US...).
// Obs: read() roda uma vez por passo de simulacao, entao a rampa da direcao anda em passos de DT.
import { DT, INPUT } from '../config/tuning.js';

const THROTTLE = ['KeyW', 'ArrowUp'];
const BRAKE = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const DRIFT = ['Space']; // segurando = drift
const CAPTURED = new Set([...THROTTLE, ...BRAKE, ...LEFT, ...RIGHT, ...DRIFT, 'Escape', 'Enter']);

// botoes do controle que funcionam como tecla, assim o resto do jogo so usa isDown()
// Y = R (respawn), LB = C (camera), Start = P (pausa). O A vira Enter la embaixo
const PAD_AS_KEY = { respawn: 'KeyR', camera: 'KeyC', pause: 'KeyP' };

/**
 * Rampa da direcao no teclado: vai ate o target em steerRampTime segundos.
 * Voltar pro centro ou trocar de lado e mais rapido (steerReverseFactor).
 * @param {number} current direcao atual [-1, 1]
 * @param {number} target -1, 0 ou 1
 * @param {number} [dt] s
 */
export function rampSteer(current, target, dt = DT) {
  const base = dt / INPUT.steerRampTime;
  // saindo do centro pro lado do alvo usa a rampa normal, o resto usa a rapida
  const outward = target !== 0 && Math.sign(target) === Math.sign(current || target) && Math.abs(target) >= Math.abs(current);
  const step = outward ? base : base * INPUT.steerReverseFactor;
  if (current < target) return Math.min(target, current + step);
  if (current > target) return Math.max(target, current - step);
  return current;
}

/** Zona morta do analogico. Depois dela o valor e reescalado pra ainda chegar em 1. */
export function applyDeadzone(value, deadzone = INPUT.gamepadDeadzone) {
  const a = Math.abs(value);
  if (a <= deadzone) return 0;
  return Math.sign(value) * Math.min(1, (a - deadzone) / (1 - deadzone));
}

// o botao pode vir como objeto ({ pressed, value }) ou como numero (nos testes)
function pressedValue(pad, i) {
  const b = pad.buttons?.[i];
  if (!b) return 0;
  if (typeof b === 'object') return b.value ?? (b.pressed ? 1 : 0);
  return 1;
}

/**
 * Gamepad (mapeamento standard) -> KartInput.
 * Analogico esquerdo = direcao, RT/A acelera, LT/B freia, RB/X drift.
 * Retorna true se o jogador esta mexendo em alguma coisa no controle.
 * @param {{ axes: ArrayLike<number>, buttons: ArrayLike<{ pressed?: boolean, value?: number } | number> }} pad
 * @param {import('../physics/kartState.js').KartInput} out
 */
export function readGamepad(pad, out) {
  const G = INPUT.gamepad;
  const steer = applyDeadzone(pad.axes?.[G.steerAxis] ?? 0);
  const throttle = applyDeadzone(Math.max(...G.throttle.map((i) => pressedValue(pad, i))));
  const brake = applyDeadzone(Math.max(...G.brake.map((i) => pressedValue(pad, i))));
  const drift = G.drift.some((i) => pressedValue(pad, i) > 0.5);
  out.steer = steer;
  out.throttle = throttle;
  out.brake = brake;
  out.drift = drift;
  return steer !== 0 || throttle > 0 || brake > 0 || drift;
}

/**
 * @param {Window | HTMLElement} target onde escutar o teclado
 * @returns {{
 *   read: (out: import('../physics/kartState.js').KartInput) => import('../physics/kartState.js').KartInput,
 *   isDown: (code: string) => boolean,
 *   dispose: () => void,
 * }}
 */
export function createInput(target = window) {
  const down = new Set();
  let steer = 0; // valor atual da rampa do teclado
  const pad = { steer: 0, throttle: 0, brake: 0, drift: false };

  function onKeyDown(e) {
    if (CAPTURED.has(e.code)) e.preventDefault(); // senao as setas/espaco rolam a pagina
    down.add(e.code);
  }
  function onKeyUp(e) {
    down.delete(e.code);
  }
  function onBlur() {
    down.clear(); // se trocar de janela segurando tecla ela fica presa
  }

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  const any = (codes) => codes.some((c) => down.has(c));

  // pega o primeiro controle conectado (ou null)
  const activePad = () => {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p?.connected) return p;
    return null;
  };

  return {
    read(out) {
      const driftHeld = any(DRIFT);
      const target = (any(RIGHT) ? 1 : 0) - (any(LEFT) ? 1 : 0);
      // no drift a direcao fica digital pra nao atrasar a resposta;
      // fora dele usa a rampa
      steer = driftHeld ? target : rampSteer(steer, target);
      out.throttle = any(THROTTLE) ? 1 : 0;
      out.brake = any(BRAKE) ? 1 : 0;
      out.steer = steer;
      out.drift = driftHeld;

      const gp = activePad();
      if (gp && readGamepad(gp, pad)) {
        if (pad.steer !== 0) out.steer = pad.steer; // se mexeu no analogico, ele ganha
        out.throttle = Math.max(out.throttle, pad.throttle);
        out.brake = Math.max(out.brake, pad.brake);
        out.drift = out.drift || pad.drift;
      }
      return out;
    },
    // tecla (ou botao equivalente do controle) apertada agora?
    isDown(code) {
      if (down.has(code)) return true;
      const gp = activePad();
      if (!gp) return false;
      for (const [name, key] of Object.entries(PAD_AS_KEY)) {
        if (key === code && pressedValue(gp, INPUT.gamepad[name]) > 0.5) return true;
      }
      return code === 'Enter' && pressedValue(gp, 0) > 0.5;
    },
    dispose() {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    },
  };
}

// nome antigo, deixei por compatibilidade
export const createKeyboardInput = createInput;
