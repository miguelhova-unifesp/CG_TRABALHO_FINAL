// IA dos adversarios. Ela so gera o mesmo KartInput que o teclado (acelerar, frear, virar, drift),
// nunca mexe direto na posicao ou velocidade do kart. Le o estado do kart e onde ele esta na pista e
// decide os comandos, como um jogador faria. O erro de direcao usa o RNG com seed. Mais em docs/AI.md.
//
// Em resumo:
//   1. perseguicao pura: mira num ponto dos waypoints um pouco a frente (mais longe quanto mais rapido)
//      e calcula quanto precisa virar pra chegar nele;
//   2. velocidade: olha as curvas a frente e calcula a velocidade maxima pra conseguir fazer cada uma
//      (e frear a tempo);
//   3. drift: nas curvas que sem drift exigiriam ir bem devagar mas que o drift consegue fazer (grampo,
//      os S), entra no drift antes, controla a direcao durante e solta no fim pra pegar o miniturbo;
//   4. desvia de outros karts e, se ficar preso, da re.
import { AI, DRIFT, DT, KART_TYPES, STEERING } from '../config/tuning.js';
import { createRng } from '../core/rng.js';

const BIG = 99; // m/s - usado como "sem limite"
const MIN_CORNER_SPEED = 3; // m/s - velocidade minima em curva (pra nao parar)

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// normaliza o angulo pra (-pi, pi]
function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * @typedef {object} AiProgress onde o kart esta na pista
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

  // curvatura maxima (1/m) que da pra fazer sem drift na velocidade v (a direcao diminui com a velocidade)
  const normalCapacity = (v) =>
    Math.tan(STEERING.maxSteer / (1 + (v / STEERING.steerFalloffSpeed) ** 2)) / wheelBase;

  // ---- tabelas por waypoint, calculadas uma vez so ----
  const kappaAbs = new Float64Array(n); // |curvatura| (o maximo dos vizinhos)
  const kappaSigned = new Float64Array(n); // a mesma, com sinal (+ = esquerda)
  for (let k = 0; k < n; k++) {
    let best = 0;
    for (let j = -AI.curveSmoothing; j <= AI.curveSmoothing; j++) {
      const c = wp.curvature[(k + j + n) % n];
      if (Math.abs(c) > Math.abs(best)) best = c;
    }
    kappaSigned[k] = best;
    kappaAbs[k] = Math.abs(best);
  }

  // velocidade maxima pra fazer a curvatura k sem drift (com a margem do perfil)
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

  // curvatura maxima no drift: a trajetoria tem curvatura cos(deriva) * tan(direcao) / L
  const driftMaxCurvature =
    (AI.driftCurvatureScale * AI.driftSlipCos * Math.tan(DRIFT.steerInner * kart.drift.steerScale)) / wheelBase;
  // e a minima, porque no drift nao da pra ir mais reto que a direcao neutra. Curvas mais abertas
  // que isso sao feitas sem drift, e o drift termina quando a curva abre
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

  const cornerLimit = new Float64Array(n); // velocidade maxima em cada waypoint (BIG nos de drift)
  const driftCurve = new Uint8Array(n); // 1 = faz essa curva em drift
  for (let k = 0; k < n; k++) {
    const vNormal = normalCornerSpeed(kappaAbs[k]);
    const drift = driftEnabled && vNormal < AI.slowCurveFraction * kart.maxSpeed && kappaAbs[k] >= driftMinCurvature && kappaAbs[k] <= driftMaxCurvature;
    driftCurve[k] = drift ? 1 : 0;
    cornerLimit[k] = drift ? BIG : vNormal;
  }

  // ---- estado da IA ----
  let noise = 0;
  let noiseTarget = 0;
  let noiseTimer = 0;
  let avoidOffset = 0;
  let stuckTimer = 0;
  let reverseTimer = 0;

  // so pra debug e testes
  const debug = { mode: 'normal', vLimit: BIG, speed: 0, aimKappa: 0, obstacle: false };

  /**
   * Decide o input do passo.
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

    // ---- 1. velocidade: pra cada waypoint a frente, ate que velocidade da pra estar agora e ainda
    // frear a tempo (v^2 = v_curva^2 + 2 a d)
    let vLimit = BIG;
    let entryKappa = 0; // curva de drift mais fechada logo a frente (com sinal)
    const entryWindow = Math.max(AI.driftEntryMin, speed * AI.driftEntryWindow * profile.drift);
    for (let j = 1; j <= AI.horizonWaypoints; j++) {
      const k = (k0 + j) % n;
      const d = (k0 + j) * spacing - s;
      const allowed = Math.sqrt(cornerLimit[k] * cornerLimit[k] + 2 * profile.brakeDecel * d);
      if (allowed < vLimit) vLimit = allowed;
      if (d <= entryWindow && driftCurve[k] && kappaAbs[k] > Math.abs(entryKappa)) entryKappa = kappaSigned[k];
    }

    // ---- 2. outros karts. Usa a posicao ao longo da pista (s e lado) em vez de x/z, pra nao se
    // confundir nas curvas. O mais perto a frente (ou do lado) decide pra onde desviar
    let obstacleDist = Infinity;
    let obstacleLeft = 0;
    let obstacleSpeed = 0;
    for (const o of others) {
      if (o.state === state) continue;
      let ahead = (o.respawn.s - s) % layout.length;
      if (ahead > layout.length / 2) ahead -= layout.length;
      else if (ahead < -layout.length / 2) ahead += layout.length;
      const dl = o.respawn.offset - progress.offset; // + = o outro esta mais a esquerda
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

    // ---- 3. ponto de mira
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

    // ---- 4. quanto precisa curvar (perseguicao pura). No drift a referencia e a direcao da velocidade,
    // porque o nariz nao aponta pra onde o kart vai
    const drifting = state.drifting && speed > 3;
    const ref = drifting ? Math.atan2(vx, vz) : heading;
    const rs = Math.sin(ref);
    const rc = Math.cos(ref);
    const dx = tx - state.position.x;
    const dz = tz - state.position.z;
    const dist = Math.max(0.5, Math.hypot(dx, dz));
    const ahead = dx * rs + dz * rc;
    const left = dx * rc - dz * rs; // + = ponto a esquerda
    // arco ate o ponto: k = 2 sin(alpha) / d. Se o ponto ficou pra tras, vira tudo pro lado dele
    const kappaWanted = ahead > 0 ? (2 * left) / (dist * dist) : left >= 0 ? 1 : -1;

    // ---- 5. entra ou sai do drift
    let wantDrift = false;
    if (driftEnabled) {
      if (state.drifting) {
        const side = -state.driftDir; // + = curva pra esquerda
        wantDrift =
          Math.abs(aimKappa) >= driftExitCurvature &&
          Math.sign(aimKappa) === side &&
          speed >= DRIFT.exitSpeed + 2;
      } else if (entryKappa !== 0 && speed >= driftEntrySpeed && reverseTimer <= 0 && !state.driftLatch) {
        wantDrift = true;
      }
    }

    // ---- 6. monta os comandos
    let steer;
    let throttle;
    let brake;
    let mode;
    const trackErr = wrapAngle(wp.heading[k0] - heading);

    if (reverseTimer > 0) {
      // de re o volante funciona ao contrario, entao inverte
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
        // entrando: vira tudo pro lado da curva (e isso que define o lado do drift)
        steer = entryKappa > 0 ? -1 : 1;
      } else {
        // ja no drift: acha a direcao que da a curvatura que precisa (k = cos(deriva) tan(d) / L)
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

      // virado pro lado errado e devagar: vira de volta pra pista
      if (Math.abs(trackErr) > AI.turnedAroundAngle && speed < 8) {
        steer = trackErr > 0 ? -1 : 1;
        throttle = 0.6;
        brake = 0;
        mode = 'turn';
      }
    }

    // ---- 7. se ficou preso, da re por um tempo
    if (reverseTimer <= 0 && throttle > 0 && speed < AI.stuckSpeed && !state.drifting) stuckTimer += DT;
    else stuckTimer = 0;
    if (stuckTimer >= AI.stuckTime) {
      reverseTimer = AI.reverseTime;
      stuckTimer = 0;
    }

    // ---- 8. um errinho na direcao pra nao ficar perfeito demais (so na direcao, nao no drift)
    noiseTimer -= DT;
    if (noiseTimer <= 0) {
      noiseTarget = (rng() * 2 - 1) * profile.steerNoise;
      noiseTimer = AI.noiseHold;
    }
    noise += (noiseTarget - noise) * Math.min(1, AI.noiseRate * DT);
    steer = clamp(steer + (mode === 'drift' && !state.drifting ? 0 : noise), -1, 1);

    // se o drift foi cancelado (freio, grama...), tem que soltar o botao antes de tentar de novo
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
    // zera o estado (respawn/reinicio). o RNG continua de onde parou
    reset() {
      noise = noiseTarget = noiseTimer = 0;
      avoidOffset = stuckTimer = reverseTimer = 0;
    },
  };
}
