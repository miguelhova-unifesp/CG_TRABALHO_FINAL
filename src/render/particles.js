// Particulas do miniturbo (so visual): faiscas atras das rodas traseiras no drift, na cor do nivel da
// carga, e chama atras do kart durante o boost. Um unico pool (ring buffer) de pontos aditivos com
// tamanho/alfa por particula num shader simples: nada e alocado por frame. Le o estado do kart (regra 3).
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { CAMERA, PARTICLES } from '../config/tuning.js';
import { createRng } from '../core/rng.js';

const GRAVITY = 9.8; // m/s^2 - so as faiscas
const WHEEL_GROUND_Y = 0.06; // m - altura em que nascem as faiscas
const RNG_SEED = 20261118;

const VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uScale;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.0, d);
    gl_FragColor = vec4(vColor, vAlpha * a);
  }
`;

/** 0xRRGGBB -> [r, g, b] em [0, 1], valores de tela (o shader nao converte espaco de cor). */
function rgb(hex) {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

/**
 * @param {import('three').Scene} scene
 */
export function createParticles(scene) {
  const N = PARTICLES.capacity;
  const position = new Float32Array(N * 3);
  const color = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const alpha = new Float32Array(N);
  const velocity = new Float32Array(N * 3);
  const life = new Float32Array(N); // s restantes (<= 0: morta)
  const maxLife = new Float32Array(N);
  const baseSize = new Float32Array(N);
  const flame = new Uint8Array(N); // 1 = chama (encolhe), 0 = faisca (cai com gravidade)
  let next = 0;

  const geometry = new BufferGeometry();
  const posAttr = new BufferAttribute(position, 3).setUsage(35048); // DynamicDrawUsage
  const colAttr = new BufferAttribute(color, 3).setUsage(35048);
  const sizeAttr = new BufferAttribute(size, 1).setUsage(35048);
  const alphaAttr = new BufferAttribute(alpha, 1).setUsage(35048);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aColor', colAttr);
  geometry.setAttribute('aSize', sizeAttr);
  geometry.setAttribute('aAlpha', alphaAttr);

  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uScale: { value: 600 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points = new Points(geometry, material);
  points.name = 'miniturboParticles';
  points.frustumCulled = false; // o buffer inteiro muda a cada frame
  scene.add(points);

  const levelColors = PARTICLES.levelColors.map(rgb);
  const rng = createRng(RNG_SEED);
  const emitters = new WeakMap(); // estado do kart -> { spark: acumulador, flame: acumulador }

  function spawn(x, y, z, vx, vy, vz, c, life0, size0, isFlame) {
    const i = next;
    next = (next + 1) % N;
    position[i * 3] = x;
    position[i * 3 + 1] = y;
    position[i * 3 + 2] = z;
    velocity[i * 3] = vx;
    velocity[i * 3 + 1] = vy;
    velocity[i * 3 + 2] = vz;
    color[i * 3] = c[0];
    color[i * 3 + 1] = c[1];
    color[i * 3 + 2] = c[2];
    life[i] = maxLife[i] = life0;
    baseSize[i] = size0;
    flame[i] = isFlame ? 1 : 0;
  }

  /** Local do kart (x esquerda, z frente) -> mundo, girando por heading (rotation.y). */
  const worldX = (root, lx, lz) => root.position.x + lx * Math.cos(root.rotation.y) + lz * Math.sin(root.rotation.y);
  const worldZ = (root, lx, lz) => root.position.z - lx * Math.sin(root.rotation.y) + lz * Math.cos(root.rotation.y);

  function emitSparks(state, model, count) {
    const { root, nodes } = model;
    const level = state.miniturboLevel;
    const c = levelColors[level - 1];
    const h = root.rotation.y;
    const fx = Math.sin(h), fz = Math.cos(h); // frente
    const lx = Math.cos(h), lz = -Math.sin(h); // esquerda
    for (let n = 0; n < count; n++) {
      const wheel = rng() < 0.5 ? nodes.wheelRL : nodes.wheelRR;
      const side = Math.sign(wheel.position.x);
      const back = 1 + rng() * 2.5; // m/s para tras do kart
      const out = side * (0.5 + rng() * 1.8); // m/s para fora
      spawn(
        worldX(root, wheel.position.x, wheel.position.z - 0.1),
        WHEEL_GROUND_Y,
        worldZ(root, wheel.position.x, wheel.position.z - 0.1),
        state.velocity.x * 0.25 - fx * back + lx * out,
        1.5 + rng() * 2.5,
        state.velocity.z * 0.25 - fz * back + lz * out,
        c,
        PARTICLES.sparkLife * (0.6 + rng() * 0.6),
        PARTICLES.sparkSize * (0.7 + rng() * 0.6),
        false,
      );
    }
  }

  function emitFlame(state, model, count) {
    const { root, nodes } = model;
    const h = root.rotation.y;
    const fx = Math.sin(h), fz = Math.cos(h);
    const lx = Math.cos(h), lz = -Math.sin(h);
    // branco-quente misturado com a cor do nivel do boost
    const lc = levelColors[state.boostLevel - 1];
    const mixc = [0.55 + lc[0] * 0.45, 0.55 + lc[1] * 0.45, 0.55 + lc[2] * 0.45];
    // a chama nasce na ponta do escapamento
    const ox = nodes.exhaust.position.x;
    const oy = nodes.exhaust.position.y;
    const oz = nodes.exhaust.position.z - 0.13;
    for (let n = 0; n < count; n++) {
      const spread = (rng() - 0.5) * 1.2;
      const back = 4 + rng() * 3 + state.boostLevel;
      spawn(
        worldX(root, ox, oz),
        oy,
        worldZ(root, ox, oz),
        state.velocity.x * 0.7 - fx * back + lx * spread,
        (rng() - 0.3) * 0.8,
        state.velocity.z * 0.7 - fz * back + lz * spread,
        mixc,
        PARTICLES.flameLife * (0.7 + rng() * 0.6),
        PARTICLES.flameSize * (0.6 + rng() * 0.6) * (0.8 + 0.1 * state.boostLevel),
        true,
      );
    }
  }

  return {
    /**
     * Chamar a cada frame de render, depois de updateKartVisual (usa root.position/rotation interpolados).
     * @param {Array<{ state: import('../physics/kartState.js').KartState, model: ReturnType<typeof import('../kart/kartModel.js').createKartModel> }>} karts
     * @param {number} frameTime s
     */
    update(karts, frameTime) {
      for (const { state, model } of karts) {
        let e = emitters.get(state);
        if (!e) emitters.set(state, (e = { spark: 0, flame: 0 }));
        if (state.drifting && state.miniturboLevel >= 1) e.spark += PARTICLES.sparkRate * 2 * frameTime;
        else e.spark = 0;
        if (e.spark >= 1) {
          emitSparks(state, model, Math.floor(e.spark));
          e.spark -= Math.floor(e.spark);
        }
        if (state.boostTime > 0) e.flame += PARTICLES.flameRate * frameTime;
        else e.flame = 0;
        if (e.flame >= 1) {
          emitFlame(state, model, Math.floor(e.flame));
          e.flame -= Math.floor(e.flame);
        }
      }

      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) {
          if (alpha[i] !== 0) alpha[i] = size[i] = 0;
          continue;
        }
        life[i] -= frameTime;
        const t = 1 - Math.max(0, life[i]) / maxLife[i]; // 0 nasceu, 1 morreu
        if (!flame[i]) velocity[i * 3 + 1] -= GRAVITY * frameTime;
        position[i * 3] += velocity[i * 3] * frameTime;
        position[i * 3 + 1] += velocity[i * 3 + 1] * frameTime;
        position[i * 3 + 2] += velocity[i * 3 + 2] * frameTime;
        if (position[i * 3 + 1] < 0) {
          position[i * 3 + 1] = 0;
          velocity[i * 3 + 1] *= -0.3; // quica no asfalto
        }
        alpha[i] = life[i] > 0 ? (flame[i] ? 0.9 * (1 - t) : 1 - t * t) : 0;
        size[i] = life[i] > 0 ? baseSize[i] * (flame[i] ? 1 - t * 0.6 : 1) : 0;
      }
      posAttr.needsUpdate = colAttr.needsUpdate = sizeAttr.needsUpdate = alphaAttr.needsUpdate = true;
    },

    /**
     * Pixels por metro a 1 m de distancia da camera (tamanho dos pontos em perspectiva).
     * @param {number} drawingBufferHeight altura do buffer de desenho em px
     * @param {number} [fovDeg]
     */
    resize(drawingBufferHeight, fovDeg = CAMERA.fov) {
      material.uniforms.uScale.value = (drawingBufferHeight * 0.5) / Math.tan((fovDeg * Math.PI) / 360);
    },

    /** Apaga todas as particulas (reiniciar a corrida). */
    clear() {
      life.fill(0);
      alpha.fill(0);
      size.fill(0);
      next = 0;
    },

    dispose() {
      geometry.dispose();
      material.dispose();
      points.removeFromParent();
    },
  };
}
