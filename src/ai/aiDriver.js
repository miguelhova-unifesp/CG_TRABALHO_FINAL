// IA dos adversarios. REGRA 4: a IA so produz o mesmo KartInput { throttle, brake, steer, drift } do
// teclado; nunca mexe em posicao, velocidade ou aderencia. Ela le o KartState (posicao, velocidade,
// drift) e uma consulta de progresso na pista, e responde com comandos, exatamente como o jogador.
// Sem Math.random (regra 6): o erro de esterco vem do RNG com seed. Sem alocar por passo. Ver docs/AI.md.
//
//   1. perseguicao pura: mira num ponto da linha de waypoints a `lookBase + lookGain * v` a frente
//      (deslocado lateralmente pelo desvio do perfil + desvio de outros karts) e converte a curvatura
//      do arco ate ele no comando de esterco que a fisica realmente converte em curva;
//   2. velocidade-alvo pela curvatura: para cada waypoint a frente calcula a maior velocidade com que a
//      direcao NORMAL do tipo (que perde curso com a velocidade) ainda faz a curva e freia a tempo;
//   3. drift: nas curvas em que a direcao normal obrigaria a ir bem devagar mas o drift do tipo consegue
//      fazer (curvatura entre a do esterco neutro e a do interno: grampo, S), entra no drift antes da curva, segura o esterco do drift pela curvatura
//      pedida e solta no fim da curva para disparar o miniturbo;
//   4. desvio e recuperacao: desloca a linha para o lado quando ha kart a frente; preso -> re.
import { AI, DRIFT, DT, KART_TYPES, STEERING } from '../config/tuning.js';
import { createRng } from '../core/rng.js';

const BIG = 99; // m/s - "sem limite"
const MIN_CORNER_SPEED = 3; // m/s - piso da velocidade de curva (o kart nunca "para" na curva)

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Angulo em (-pi, pi]. */
function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * @typedef {object} AiProgress consulta da pista na posicao do kart (vem da simulacao)
 * @property {number} s arco ao longo da pista (m)
 * @property {number} offset lado da linha central (m, + = esquerda)
 */

/**
 * @param {{
 *   type: import('../physics/kartState.js').KartTypeName,
 *   profile: (typeof import('../config/tuning.js').AI_PROFILES)[number],
 *   layout: import('../track/trackLayout.js').TrackLayout,
 *   seed: number,
 * }} options
 */
export function createAiDriver({ type, profile, layout, seed }) {
  const kart = KART_TYPES[type];
  const wheelBase = kart.wheelBase;
  const wp = layout.waypoints;
  const n = wp.count;
  const spacing = layout.length / n;
  const maxOffset = Math.max(0, layout.width / 2 - kart.collisionRadius - AI.edgeMargin);
  const rng = createRng(seed);

  /** Curvatura maxima (1/m) da direcao normal na velocidade v: o esterco cai com v (fisica). */
  const normalCapacity = (v) =>
    Math.tan(STEERING.maxSteer / (1 + (v / STEERING.steerFalloffSpeed) ** 2)) / wheelBase;

  // ---- tabelas por waypoint (uma vez por IA: dependem do tipo e do perfil, nao do estado) ----
  const kappaAbs = new Float64Array(n); // |curvatura| suavizada (maximo da janela)
  const kappaSigned = new Float64Array(n); // com sinal (+ = esquerda), do ponto de maior |curvatura| da janela
  for (let k = 0; k < n; k++) {
    let best = 0;
    for (let j = -AI.curveSmoothing; j <= AI.curveSmoothing; j++) {
      const c = wp.curvature[(k + j + n) % n];
      if (Math.abs(c) > Math.abs(best)) best = c;
    }
    kappaSigned[k] = best;
    kappaAbs[k] = Math.abs(best);
  }

  /** Maior velocidade com que a direcao normal faz a curvatura k (com a margem do perfil). */
  function normalCornerSpeed(k) {
    let lo = MIN_CORNER_SPEED;
    let hi = kart.maxSpeed * 1.2;
    if (normalCapacity(hi) * profile.cornerMargin >= k) return hi;
    if (normalCapacity(lo) * profile.cornerMargin < k) return lo;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (normalCapacity(mid) * profile.cornerMargin >= k) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  // Curvatura maxima que o drift do tipo faz: a trajetoria tem curvatura cos(deriva) * tan(esterco) / L
  const driftMaxCurvature =
    (AI.driftCurvatureScale * AI.driftSlipCos * Math.tan(DRIFT.steerInner * kart.drift.steerScale)) / wheelBase;
  // ...e o drift nao consegue ser mais reto que o esterco "neutro": curvas mais abertas ficam na direcao
  // normal (com freada), e o drift acaba quando a curva a frente fica mais aberta que isto
  const driftMinCurvature =
    (AI.driftMinScale * AI.driftSlipCos * Math.tan(DRIFT.steerNeutral * kart.drift.steerScale)) / wheelBase;
  const driftExitCurvature = AI.driftExitScale * driftMinCurvature;
  const driftEnabled = profile.drift > 0;
  const driftEntrySpeed = DRIFT.minSpeed * kart.drift.minSpeedScale + AI.driftSpeedMargin;
  const driftAngles = {
    inner: DRIFT.steerInner * kart.drift.steerScale,
    neutral: DRIFT.steerNeutral * kart.drift.steerScale,
    outer: DRIFT.steerOuter * kart.drift.steerScale,
  };

  const cornerLimit = new Float64Array(n); // velocidade maxima ao passar pelo waypoint (BIG nos de drift)
  const driftCurve = new Uint8Array(n); // 1 = curva que o AI faz em drift
  for (let k = 0; k < n; k++) {
    const vNormal = normalCornerSpeed(kappaAbs[k]);
    const drift = driftEnabled && vNormal < AI.slowCurveFraction * kart.maxSpeed && kappaAbs[k] >= driftMinCurvature && kappaAbs[k] <= driftMaxCurvature;
    driftCurve[k] = drift ? 1 : 0;
    cornerLimit[k] = drift ? BIG : vNormal;
  }

  // ---- estado do motorista ----
  let noise = 0;
  let noiseTarget = 0;
  let noiseTimer = 0;
  let avoidOffset = 0;
  let stuckTimer = 0;
  let reverseTimer = 0;

  /** Leitura de depuracao/testes (sem alocar). */
  const debug = { mode: 'normal', vLimit: BIG, speed: 0, aimKappa: 0, obstacle: false };

  /**
   * Preenche o `input` deste passo.
   * @param {import('../physics/kartState.js').KartInput} input saida
   * @param {import('../physics/kartState.js').KartState} state so leitura
   * @param {AiProgress} progress
   * @param {Array<{ state: import('../physics/kartState.js').KartState, respawn: AiProgress }>} others
   *   todos os karts da corrida (inclui o proprio): estado + progresso na pista de cada um
   */
  function update(input, state, progress, others) {
    const vx = state.velocity.x;
    const vz = state.velocity.z;
    const speed = Math.hypot(vx, vz);
    const heading = state.heading;
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    const s = progress.s;
    const k0 = Math.min(n - 1, Math.floor(s / spacing));

    // ---- 1. planejamento de velocidade: o limite de cada waypoint a frente, trazido ate aqui pela
    // freada que o perfil conta ter (v_permitida^2 = v_curva^2 + 2 a d)
    let vLimit = BIG;
    let entryKappa = 0; // curva de drift mais fechada na janela de entrada (com sinal)
    const entryWindow = Math.max(AI.driftEntryMin, speed * AI.driftEntryWindow * profile.drift);
    for (let j = 1; j <= AI.horizonWaypoints; j++) {
      const k = (k0 + j) % n;
      const d = (k0 + j) * spacing - s;
      const allowed = Math.sqrt(cornerLimit[k] * cornerLimit[k] + 2 * profile.brakeDecel * d);
      if (allowed < vLimit) vLimit = allowed;
      if (d <= entryWindow && driftCurve[k] && kappaAbs[k] > Math.abs(entryKappa)) entryKappa = kappaSigned[k];
    }

    // ---- 2. outros karts, em coordenadas da PISTA (arco a frente e diferenca de lado), que nao se
    // confundem nas curvas: o mais proximo a frente (ou ao lado) decide o desvio e a velocidade
    let obstacleDist = Infinity;
    let obstacleLeft = 0;
    let obstacleSpeed = 0;
    for (const o of others) {
      if (o.state === state) continue;
      let ahead = (o.respawn.s - s) % layout.length;
      if (ahead > layout.length / 2) ahead -= layout.length;
      else if (ahead < -layout.length / 2) ahead += layout.length;
      const dl = o.respawn.offset - progress.offset; // + = o esta mais a esquerda que eu
      if (ahead > -AI.avoidBeside && ahead < AI.avoidRange && Math.abs(dl) < AI.avoidWidth && ahead < obstacleDist) {
        obstacleDist = ahead;
        obstacleLeft = dl;
        obstacleSpeed = Math.hypot(o.state.velocity.x, o.state.velocity.z);
      }
    }
    let avoidTarget = 0;
    if (obstacleDist < Infinity) {
      const dir = obstacleLeft > 0.3 ? -1 : obstacleLeft < -0.3 ? 1 : progress.offset > 0 ? -1 : 1;
      avoidTarget = dir * profile.avoidance * (1 - 0.5 * (Math.max(0, obstacleDist) / AI.avoidRange));
      if (obstacleDist > 0 && obstacleDist < AI.followGap && Math.abs(obstacleLeft) < 1.6) {
        vLimit = Math.min(vLimit, Math.max(MIN_CORNER_SPEED, obstacleSpeed * 0.95));
      }
    }
    avoidOffset += clamp(avoidTarget - avoidOffset, -AI.avoidRate * DT, AI.avoidRate * DT);

    // ---- 3. ponto de mira na linha (arco s + ld) e curvatura la
    const ld = clamp(profile.lookBase + profile.lookGain * speed, AI.lookMin, AI.lookMax);
    const aim = (s + ld) / spacing;
    const i0 = Math.floor(aim) % n;
    const i1 = (i0 + 1) % n;
    const t = aim - Math.floor(aim);
    const aimKappa = kappaSigned[i0];
    const taper = clamp(
      (AI.offsetTaperTo - Math.abs(aimKappa)) / (AI.offsetTaperTo - AI.offsetTaperFrom),
      0,
      1,
    );
    const offset = clamp(profile.lineOffset * taper + avoidOffset, -maxOffset, maxOffset);
    const hd = wp.heading[i0];
    const tx = wp.x[i0] + (wp.x[i1] - wp.x[i0]) * t + Math.cos(hd) * offset;
    const tz = wp.z[i0] + (wp.z[i1] - wp.z[i0]) * t - Math.sin(hd) * offset;

    // ---- 4. curvatura pedida (perseguicao pura). No drift a direcao de referencia e a da VELOCIDADE (a
    // trajetoria real), fora do drift e o nariz.
    const drifting = state.drifting && speed > 3;
    const ref = drifting ? Math.atan2(vx, vz) : heading;
    const rs = Math.sin(ref);
    const rc = Math.cos(ref);
    const dx = tx - state.position.x;
    const dz = tz - state.position.z;
    const dist = Math.max(0.5, Math.hypot(dx, dz));
    const ahead = dx * rs + dz * rc;
    const left = dx * rc - dz * rs; // + = o ponto esta a esquerda
    // arco circular ate o ponto: k = 2 sin(alpha) / d; atras do kart, curva o maximo para o lado do ponto
    const kappaWanted = ahead > 0 ? (2 * left) / (dist * dist) : left >= 0 ? 1 : -1;

    // ---- 5. decide o drift (liga/desliga com histerese)
    let wantDrift = false;
    if (driftEnabled) {
      if (state.drifting) {
        const side = -state.driftDir; // + = a curva e para a esquerda
        wantDrift =
          Math.abs(aimKappa) >= driftExitCurvature &&
          Math.sign(aimKappa) === side &&
          speed >= DRIFT.exitSpeed + 2;
      } else if (entryKappa !== 0 && speed >= driftEntrySpeed && reverseTimer <= 0 && !state.driftLatch) {
        wantDrift = true;
      }
    }

    // ---- 6. comandos
    let steer;
    let throttle;
    let brake;
    let mode;
    const trackErr = wrapAngle(wp.heading[k0] - heading);

    if (reverseTimer > 0) {
      // Re: ao andar para tras o yaw inverte, entao o esterco sai invertido para apontar o nariz ao ponto
      mode = 'reverse';
      reverseTimer -= DT;
      throttle = 0;
      brake = 1;
      steer = left >= 0 ? 1 : -1;
      wantDrift = false;
    } else if (wantDrift) {
      mode = 'drift';
      throttle = 1;
      brake = 0;
      if (!state.drifting) {
        // entrada: esterco todo para o lado da curva (define o lado do drift); curva a esquerda = steer -1
        steer = entryKappa > 0 ? -1 : 1;
      } else {
        // dentro do drift: escolhe o esterco que da a curvatura pedida. Trajetoria: k = cos(deriva) tan(d) / L
        const vF = state.forwardSpeed;
        const vL = vx * cosH - vz * sinH;
        const cosSlip = Math.max(0.5, vF > 0 ? vF / Math.max(0.1, Math.hypot(vF, vL)) : 1);
        const towardSide = Math.sign(kappaWanted) === -state.driftDir;
        const angle = towardSide ? Math.atan((Math.abs(kappaWanted) * wheelBase) / cosSlip) : 0;
        const a = driftAngles;
        const into =
          angle >= a.neutral
            ? (angle - a.neutral) / (a.inner - a.neutral)
            : -(a.neutral - angle) / (a.neutral - a.outer);
        steer = clamp(into, -1, 1) * state.driftDir;
      }
    } else {
      mode = 'normal';
      const vF = Math.max(0, state.forwardSpeed);
      const maxEff = STEERING.maxSteer / (1 + (vF / STEERING.steerFalloffSpeed) ** 2);
      steer = clamp(-Math.atan(kappaWanted * wheelBase) / maxEff, -1, 1);

      const vTop = kart.maxSpeed * profile.topSpeed;
      const over = speed - vLimit;
      if (over > AI.brakeBand) {
        brake = clamp(over * AI.brakeGain + 0.2, 0, 1);
        throttle = 0;
      } else {
        brake = 0;
        throttle = clamp((Math.min(vTop, vLimit) - speed) * AI.throttleGain, 0, 1);
      }

      // Virado para o lado errado e devagar: gira o nariz para a pista (a re cobre o caso de encostado)
      if (Math.abs(trackErr) > AI.turnedAroundAngle && speed < 8) {
        steer = trackErr > 0 ? -1 : 1;
        throttle = 0.6;
        brake = 0;
        mode = 'turn';
      }
    }

    // ---- 7. preso: tentando andar sem sair do lugar -> re por reverseTime
    if (reverseTimer <= 0 && throttle > 0 && speed < AI.stuckSpeed && !state.drifting) stuckTimer += DT;
    else stuckTimer = 0;
    if (stuckTimer >= AI.stuckTime) {
      reverseTimer = AI.reverseTime;
      stuckTimer = 0;
    }

    // ---- 8. erro de esterco (sorteado com a seed, suavizado): so no esterco, nunca nos comandos de drift
    noiseTimer -= DT;
    if (noiseTimer <= 0) {
      noiseTarget = (rng() * 2 - 1) * profile.steerNoise;
      noiseTimer = AI.noiseHold;
    }
    noise += (noiseTarget - noise) * Math.min(1, AI.noiseRate * DT);
    steer = clamp(steer + (mode === 'drift' && !state.drifting ? 0 : noise), -1, 1);

    // um drift cancelado pela fisica (freio, grama...) exige soltar o botao antes de poder entrar de novo
    input.throttle = throttle;
    input.brake = brake;
    input.steer = steer;
    input.drift = mode === 'drift';

    debug.mode = mode;
    debug.vLimit = vLimit;
    debug.speed = speed;
    debug.aimKappa = aimKappa;
    debug.obstacle = obstacleDist < Infinity;
  }

  return {
    update,
    debug,
    /** Zera o estado interno (respawn/reinicio). O RNG continua a sequencia: determinismo por seed. */
    reset() {
      noise = noiseTarget = noiseTimer = 0;
      avoidOffset = stuckTimer = reverseTimer = 0;
    },
  };
}
