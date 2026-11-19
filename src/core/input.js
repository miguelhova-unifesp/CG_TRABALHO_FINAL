// Teclado/gamepad -> KartInput { throttle, brake, steer, drift }. Usa event.code (posicao fisica da tecla,
// independe do layout). read() e chamado UMA vez por passo de simulacao (DT): a rampa do esterco do teclado
// conta em passos fixos, nao no relogio.
import { DT, INPUT } from '../config/tuning.js';

const THROTTLE = ['KeyW', 'ArrowUp'];
const BRAKE = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const DRIFT = ['Space']; // segurar = drift (ver physics/kartPhysics.js)
const CAPTURED = new Set([...THROTTLE, ...BRAKE, ...LEFT, ...RIGHT, ...DRIFT, 'Escape', 'Enter']);

// Botoes do gamepad que valem como teclas (para o resto do jogo ler tudo por isDown): Y = R (respawn),
// LB = C (camera), Start = P (pausa), A = Enter (confirmar)
const PAD_AS_KEY = { respawn: 'KeyR', camera: 'KeyC', pause: 'KeyP' };

/**
 * Esterco do teclado com rampa: anda ate `target` (-1, 0 ou +1) em INPUT.steerRampTime; voltar ao centro ou
 * trocar de lado e mais rapido (steerReverseFactor). Pura (sem relogio) para ser testada.
 * @param {number} current esterco atual [-1, 1]
 * @param {number} target -1, 0 ou 1
 * @param {number} [dt] s
 */
export function rampSteer(current, target, dt = DT) {
  const base = dt / INPUT.steerRampTime;
  // indo para fora do centro no mesmo lado do alvo = rampa normal; o resto (voltar, inverter) e mais rapido
  const outward = target !== 0 && Math.sign(target) === Math.sign(current || target) && Math.abs(target) >= Math.abs(current);
  const step = outward ? base : base * INPUT.steerReverseFactor;
  if (current < target) return Math.min(target, current + step);
  if (current > target) return Math.max(target, current - step);
  return current;
}

/** Zona morta com reescala: [-dz, dz] -> 0, e o resto volta a cobrir [0, 1]. */
export function applyDeadzone(value, deadzone = INPUT.gamepadDeadzone) {
  const a = Math.abs(value);
  if (a <= deadzone) return 0;
  return Math.sign(value) * Math.min(1, (a - deadzone) / (1 - deadzone));
}

const pressedValue = (pad, i) => {
  const b = pad.buttons?.[i];
  return b ? (typeof b === 'object' ? (b.value ?? (b.pressed ? 1 : 0)) : b ? 1 : 0) : 0;
};

/**
 * Le um gamepad ("standard mapping") para um KartInput. Analogico esquerdo X = esterco; RT/A = acelerar;
 * LT/B = frear; RB/X = drift. Devolve se o gamepad esta sendo usado (qualquer comando acima da zona morta).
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
  let steer = 0; // esterco do teclado com rampa (estado entre passos)
  const pad = { steer: 0, throttle: 0, brake: 0, drift: false };

  function onKeyDown(e) {
    if (CAPTURED.has(e.code)) e.preventDefault(); // setas/Espaco nao rolam a pagina
    down.add(e.code);
  }
  function onKeyUp(e) {
    down.delete(e.code);
  }
  function onBlur() {
    down.clear(); // evita tecla "presa" ao trocar de janela
  }

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  const any = (codes) => codes.some((c) => down.has(c));

  /** Primeiro gamepad conectado (ou null; sem a API, nada acontece). */
  const activePad = () => {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p?.connected) return p;
    return null;
  };

  return {
    read(out) {
      const driftHeld = any(DRIFT);
      const target = (any(RIGHT) ? 1 : 0) - (any(LEFT) ? 1 : 0);
      // Com o drift segurado o esterco continua digital como sempre (entrar/abrir/fechar o drift nao ganha
      // atraso); fora do drift o teclado sobe e desce com rampa
      steer = driftHeld ? target : rampSteer(steer, target);
      out.throttle = any(THROTTLE) ? 1 : 0;
      out.brake = any(BRAKE) ? 1 : 0;
      out.steer = steer;
      out.drift = driftHeld;

      const gp = activePad();
      if (gp && readGamepad(gp, pad)) {
        if (pad.steer !== 0) out.steer = pad.steer; // analogico manda no esterco
        out.throttle = Math.max(out.throttle, pad.throttle);
        out.brake = Math.max(out.brake, pad.brake);
        out.drift = out.drift || pad.drift;
      }
      return out;
    },
    /** Tecla (ou botao de gamepad equivalente) pressionada agora. */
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

// Compatibilidade com o nome antigo
export const createKeyboardInput = createInput;
