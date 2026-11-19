// Orquestrador do jogo: renderer, cena da pista, menu, corrida, replay e resultados.
//
// Fases da INTERFACE (a simulacao tem as suas em race/race.js):
//   menu --Comecar--> race (contagem, corrida, bandeirada) --fim--> replay (so se o jogador terminou) --> results
//   results --Reiniciar--> race (mesmo carro, sem recarregar a pagina)     results --Menu--> menu
//
// Fluxo de dados em uma direcao (regra 3): input -> simulacao (physics/ai/race) -> estado -> (modelos, cameras,
// particulas, HUD). Nada aqui escreve no estado dos karts alem do input do jogador.
// Reiniciar/voltar ao menu descarta modelos, texturas de capacete/numero, particulas e o buffer do replay
// (dispose), sem recarregar a pagina.
import {
  ACESFilmicToneMapping,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Scene,
  Vector2,
  WebGLRenderer,
} from 'three';
import { CAMERA, DEBUG_VIEW, KART_TYPES, MINITURBO, RACE, REPLAY } from './config/tuning.js';
import { createInput } from './core/input.js';
import { createLoop } from './core/loop.js';
import { updateKartVisual } from './kart/kartAnimation.js';
import { createKartModel, getKartGeometries, setCockpitView } from './kart/kartModel.js';
import { HELMET_TEXTURE_SIZE } from './kart/kartUV.js';
import { buildEntries } from './race/entries.js';
import { createRace } from './race/race.js';
import { createRaceSim } from './race/raceSim.js';
import { createRecords } from './race/records.js';
import { createReplayBuffer } from './race/replay.js';
import { liveScore } from './race/score.js';
import { createChaseCamera, createFirstPersonCamera } from './render/camera.js';
import { createDemoMode } from './render/demoMode.js';
import { createLights } from './render/lights.js';
import { getMaterials } from './render/materials.js';
import { createParticles } from './render/particles.js';
import { configureTextures } from './render/textures.js';
import { createTvCamera } from './render/tvCamera.js';
import { createUvLayoutSpecs, drawUvLayout } from './render/uvLayout.js';
import { createFinishLine } from './track/finishLine.js';
import { createScenery, planScenery } from './track/scenery.js';
import { FINAL_TRACK } from './track/trackData.js';
import { buildTrackSamples, samplePose, tightestSampleIndex } from './track/trackGeometry.js';
import { createTrackLayout } from './track/trackLayout.js';
import { createTrackMeshes } from './track/trackMeshes.js';
import { createTrackQuery } from './track/trackQuery.js';
import { createTunnel } from './track/tunnelMesh.js';
import { CAR_INFO } from './ui/carInfo.js';
import { createDemoHud, keyLabel } from './ui/demoHud.js';
import { formatTime } from './ui/format.js';
import { createHud } from './ui/hud.js';
import { createMenu } from './ui/menu.js';
import { createResults } from './ui/results.js';
import { createUvLayoutPanel } from './ui/uvLayoutPanel.js';

const SKY = 0x8fbbe3;
const MENU_ORBIT = { radius: 26, height: 8, speed: 0.12 }; // camera que gira em volta da largada atras do menu
const PREVIEW = { spin: 0.9, camera: [4.4, 2.1, 5.0], look: [0, 0.55, 0], fov: 32, background: 0x1b2434 };

/** @param {{ canvas: HTMLCanvasElement }} options */
export function createGame({ canvas }) {
  // ------------------------------------------------------------------ renderer e cena
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  configureTextures(renderer); // anisotropia maxima; antes de getMaterials()

  const scene = new Scene();
  scene.background = new Color(SKY);
  scene.fog = new Fog(SKY, 90, 340);

  // Pista: dados -> amostras -> malhas + consulta de superficie + dados de corrida (tudo da spline)
  const TRACK = FINAL_TRACK;
  const samples = buildTrackSamples(TRACK);
  const track = createTrackQuery(samples);
  const layout = createTrackLayout(samples, TRACK);
  const materials = getMaterials();
  const trackMeshes = createTrackMeshes(samples, materials);
  const tunnel = createTunnel(samples, layout.tunnel, materials);
  const finishLine = createFinishLine(samples, materials);
  const scenery = createScenery(planScenery(samples, track), materials);
  scene.add(trackMeshes.group, tunnel.group, finishLine.group, scenery.group);

  const aspect = () => window.innerWidth / window.innerHeight;
  const chase = createChaseCamera(aspect());
  const firstPerson = createFirstPersonCamera(aspect());
  const tv = createTvCamera(aspect(), samples, layout.tunnel);
  const menuCamera = new PerspectiveCamera(CAMERA.fov, aspect(), 0.1, 1000);
  const lights = createLights(scene);
  const particles = createParticles(scene);
  const drawingSize = new Vector2();
  const resizeParticles = () => particles.resize(renderer.getDrawingBufferSize(drawingSize).y);
  resizeParticles();

  const keyboard = createInput(window);
  const records = createRecords();

  // ------------------------------------------------------------------ preview 3D do menu (mesmo renderer)
  // Cena propria com o kart escolhido girando num disco. E desenhada no retangulo do elemento `previewEl` do
  // menu (viewport + scissor): sem 2o contexto WebGL, e o kart e o proprio createKartModel do jogo.
  const previewScene = new Scene();
  previewScene.background = new Color(PREVIEW.background);
  previewScene.add(new HemisphereLight(0xcfe4ff, 0x4f6b3a, 1.2));
  const previewSun = new DirectionalLight(0xfff2dd, 2.4);
  previewSun.position.set(4, 6, 3);
  previewScene.add(previewSun);
  const turntableGeometry = new CylinderGeometry(2.4, 2.4, 0.12, 48);
  const turntableMaterial = new MeshStandardMaterial({ color: 0x2b3547, roughness: 0.8 });
  const turntable = new Mesh(turntableGeometry, turntableMaterial);
  turntable.position.y = -0.06;
  previewScene.add(turntable);
  const previewCamera = new PerspectiveCamera(PREVIEW.fov, 1.4, 0.1, 100);
  previewCamera.position.set(...PREVIEW.camera);
  previewCamera.lookAt(...PREVIEW.look);
  let previewModel = null;

  function setPreview(selection) {
    const spin = previewModel ? previewModel.root.rotation.y : 0.6;
    if (previewModel) previewModel.dispose();
    previewModel = createKartModel(selection);
    previewModel.root.rotation.y = spin;
    previewScene.add(previewModel.root);
  }

  // ------------------------------------------------------------------ interface
  const menu = createMenu({ onStart: startSession, onChange: setPreview });
  const hud = createHud({ trackX: layout.waypoints.x, trackZ: layout.waypoints.z });
  const results = createResults({ onRestart: restartRace, onMenu: goMenu });

  // ------------------------------------------------------------------ sessao (uma corrida montada)
  /**
   * @typedef {object} Session
   * @property {ReturnType<typeof buildEntries>} entries
   * @property {ReturnType<typeof createRaceSim>} sim
   * @property {ReturnType<typeof createRace>} race
   * @property {Array<any>} karts simKart + model
   * @property {Array<any>} states KartState de cada kart (o que o replay grava)
   * @property {any} player
   * @property {ReturnType<typeof createReplayBuffer>} replay
   * @property {Array<{ state: any, model: any }>} replayKarts
   * @property {boolean} recording gravando o replay
   * @property {boolean} ended a corrida fechou (resultados calculados)
   * @property {number} replayTime
   * @property {() => void} unsubscribe
   * @property {any} recordInfo
   */
  /** @type {Session | null} */
  let session = null;
  /** @type {'menu' | 'race' | 'replay' | 'results'} */
  let uiPhase = 'menu';
  let cameraMode = 'chase'; // 'chase' | 'first'
  const hudView = {
    paused: false, countdown: 0, go: false, finished: false, position: 1, positionOf: 4, lap: 1, laps: RACE.laps, time: 0,
    bestLap: null, speedKmh: 0, charge: 0, level: 0, boost: 0, boostLevel: 0, score: 0, combo: 1, pending: 0, map: [],
  };

  function applyCockpit() {
    if (session) setCockpitView(session.player.model, uiPhase === 'race' && cameraMode === 'first');
  }

  function startSession(selection) {
    disposeSession();
    const entries = buildEntries(selection);
    const sim = createRaceSim({ query: track, layout, entries });
    const race = createRace({ sim, layout, playerIndex: 0 });
    const karts = sim.karts.map((simKart, i) => {
      const model = createKartModel(entries[i]);
      scene.add(model.root);
      return { ...simKart, model };
    });
    const replay = createReplayBuffer({ karts: karts.length });
    replay.states.forEach((s, i) => (s.type = entries[i].type));
    const unsubscribe = race.on(onRaceEvent);
    session = {
      entries, sim, race, karts, player: karts[0], replay, unsubscribe, states: sim.karts.map((k) => k.state),
      replayKarts: karts.map((k, i) => ({ state: replay.states[i], model: k.model })),
      recording: true, ended: false, replayTime: 0, recordInfo: null,
    };
    hudView.map = karts.map((k, i) => ({ x: 0, z: 0, heading: 0, color: entries[i].color, player: i === 0 }));
    hudView.laps = race.laps;
    menu.hide();
    results.hide();
    hud.show();
    hud.setReplay(false);
    particles.clear();
    demo.collect(); // registra os meshes dos novos karts no modo debug
    chase.snap();
    uiPhase = 'race';
    applyCockpit();
    race.start();
  }

  /** Descarta tudo que a corrida criou (modelos, texturas do capacete/numero, particulas, buffer do replay). */
  function disposeSession() {
    if (!session) return;
    session.unsubscribe();
    for (const k of session.karts) {
      demo.release(k.model.root); // o modo debug esquece os meshes antes de eles serem descartados
      k.model.dispose();
    }
    session.replay.clear();
    particles.clear();
    session = null;
  }

  function restartRace() {
    if (!session) return;
    results.hide();
    hud.show();
    hud.setReplay(false);
    session.race.restart();
    session.replay.clear();
    session.recording = true;
    session.ended = false;
    session.replayTime = 0;
    session.recordInfo = null;
    particles.clear();
    chase.snap();
    uiPhase = 'race';
    applyCockpit();
  }

  function goMenu() {
    results.hide();
    hud.hide();
    hud.setReplay(false);
    disposeSession();
    demo.collect();
    uiPhase = 'menu';
    menu.show();
  }

  function onRaceEvent(ev) {
    if (ev.kart !== 0) return;
    if (ev.type === 'drift') {
      hud.popup(`+${ev.points} DRIFT${ev.multiplier > 1 ? ` x${ev.multiplier}` : ''}${ev.level ? ` · turbo ${ev.level}` : ''}`, '#ffd23f');
    } else if (ev.type === 'penalty') {
      hud.popup(`${ev.points} ${ev.kind === 'wall' ? 'BATIDA NO RAIL' : 'BATIDA EM KART'}`, '#ff5a4f');
    } else if (ev.type === 'combo-lost') {
      hud.popup('COMBO PERDIDO', '#ff5a4f');
    } else if (ev.type === 'lap' && !ev.finished) {
      hud.popup(`Volta ${ev.lap} · ${formatTime(ev.time)}`, '#8fd6ff');
    }
  }

  /** A corrida fechou: registra o recorde e mostra o replay (se o jogador terminou) ou direto o resultado. */
  function onRaceEnded() {
    const { race, replay } = session;
    const me = race.state.result.standings.find((r) => r.kart === race.playerIndex);
    session.recordInfo = records.submit({
      time: me.estimated ? null : me.finishTime,
      bestLap: me.bestLap || null,
      score: me.score.total,
    });
    if (!me.estimated && replay.length > 2) startReplay();
    else showResults();
  }

  function startReplay() {
    uiPhase = 'replay';
    session.replayTime = 0;
    tv.reset();
    hud.setReplay(true);
    setCockpitView(session.player.model, false);
  }

  function showResults() {
    const { race, entries, recordInfo } = session;
    hud.setReplay(false);
    hud.hide();
    chase.snap();
    uiPhase = 'results';
    applyCockpit();
    results.show({
      result: race.state.result,
      names: entries.map((e) => `${CAR_INFO[e.type].name} #${e.number}`),
      colors: entries.map((e) => e.color),
      playerIndex: race.playerIndex,
      records: recordInfo,
      laps: race.laps,
    });
  }

  // ------------------------------------------------------------------ modo debug (texturas/luz): so render
  const debugHud = createDemoHud();
  const hairpin = tightestSampleIndex(samples);
  const tunnelInside = samplePose(samples, layout.tunnel.start + 12, 0);
  const kartTarget = (i) => (out) => (session ? out.copy(session.karts[i].model.root.position).setY(0.6) : out.set(0, 0, 0));
  const trackGeometry = (name) => trackMeshes.group.getObjectByName(name).geometry;
  const uvPanel = createUvLayoutPanel({
    // Desenhado so na 1a abertura; le geometrias/texturas, nao altera nada
    build: () =>
      createUvLayoutSpecs({
        track: { asphalt: trackGeometry('asphalt'), curbs: trackGeometry('curbs'), rails: trackGeometry('guardRails') },
        karts: Object.fromEntries(Object.keys(KART_TYPES).map((type) => [type, getKartGeometries(type)])),
        textures: getMaterials().textures,
        helmetTexture: (session?.player.model ?? previewModel).helmetTexture,
        trackWidth: TRACK.width,
        // proporcao da textura do capacete = (volta no equador) / (arco do topo a borda)
        helmetMeters: [HELMET_TEXTURE_SIZE.width, HELMET_TEXTURE_SIZE.height],
      }).map((spec) => ({ name: spec.name, title: spec.title, canvas: drawUvLayout(spec) })),
    closeHint: keyLabel(DEBUG_VIEW.keys.uvLayouts),
    onClose: () => demo.set('uvLayouts', false),
  });
  const demo = createDemoMode({
    scene,
    domElement: canvas,
    aspect: aspect(),
    lights,
    targets: [
      { name: 'kart do jogador', get: kartTarget(0) },
      { name: 'kart 2', get: kartTarget(1) },
      { name: 'kart 3', get: kartTarget(2) },
      { name: 'kart 4', get: kartTarget(3) },
      { name: 'emenda da volta (largada)', get: (out) => out.set(samples.px[0], 0, samples.pz[0]) },
      { name: 'grampo', get: (out) => out.set(samples.px[hairpin], 0, samples.pz[hairpin]) },
      { name: 'tunel', get: (out) => out.set(tunnelInside.x, 1, tunnelInside.z) },
    ],
    onChange: (state, targetName) => {
      debugHud.update(state, targetName);
      uvPanel.setOpen(state.enabled && state.uvLayouts);
    },
  });
  demo.collect();

  // ------------------------------------------------------------------ passo de simulacao (60 Hz fixo)
  const edge = { pause: false, enter: false, respawn: false, camera: false };
  /** true so no passo em que a tecla desceu. */
  function pressed(name, down) {
    const was = edge[name];
    edge[name] = down;
    return down && !was;
  }

  function step() {
    if (!session) return;
    const { race, player, replay } = session;
    const esc = pressed('pause', keyboard.isDown('Escape') || keyboard.isDown('KeyP'));
    const enter = pressed('enter', keyboard.isDown('Enter'));
    const respawn = pressed('respawn', keyboard.isDown('KeyR'));
    const camera = pressed('camera', keyboard.isDown('KeyC'));

    if (uiPhase === 'results') {
      if (enter) restartRace();
      else if (esc && keyboard.isDown('Escape')) goMenu();
      return;
    }
    if (uiPhase === 'replay') {
      if (enter || esc) endReplay();
      return;
    }

    // uiPhase === 'race'
    keyboard.read(player.input);
    if (esc) race.togglePause();
    if (camera) {
      cameraMode = cameraMode === 'chase' ? 'first' : 'chase';
      applyCockpit();
    }
    if (respawn) race.requestRespawn();
    race.step();
    if (player.respawn.respawned) chase.snap();

    // replay: 1 quadro por passo de simulacao; para REPLAY.tail s depois da chegada do jogador (o replay termina na bandeirada)
    const st = race.state;
    if (session.recording && race.running && (st.phase === 'racing' || st.phase === 'finished')) {
      replay.record(session.states);
      if (st.phase === 'finished' && st.sinceFinish >= REPLAY.tail) session.recording = false;
    }
    if (st.phase === 'results' && !session.ended) {
      session.ended = true;
      onRaceEnded();
    }
  }

  function endReplay() {
    if (!session) return;
    showResults();
  }

  // ------------------------------------------------------------------ render
  const trackInfo = { onAsphalt: true, index: 0, lateral: 0, offset: 0, s: 0, lx: 0, lz: 0 };
  let menuAngle = 0;
  let hintIndex = -1; // dica de busca da consulta da pista no replay

  function fillHudView() {
    const { race, player, sim } = session;
    const t = race.trackers[0];
    const st = player.state;
    const score = race.scores[0];
    const v = hudView;
    v.paused = race.state.paused;
    v.countdown = race.state.phase === 'countdown' ? race.state.countdown : 0;
    v.go = race.state.go;
    v.finished = t.finished;
    v.position = race.positions[0];
    v.positionOf = race.positions.length;
    v.lap = Math.min(race.laps, t.laps + 1);
    v.time = t.finished ? t.finishTime : race.state.time;
    v.bestLap = t.lapTimes.length ? Math.min(...t.lapTimes) : null;
    v.speedKmh = Math.abs(st.forwardSpeed) * 3.6;
    v.charge = st.miniturboCharge;
    v.level = st.miniturboLevel;
    v.boostLevel = st.boostLevel;
    v.boost = st.boostTime > 0 ? st.boostTime / MINITURBO.duration[st.boostLevel - 1] : 0;
    v.score = liveScore(score);
    v.combo = score.combo;
    v.pending = score.pending;
    sim.karts.forEach((k, i) => {
      const m = v.map[i];
      m.x = k.state.position.x;
      m.z = k.state.position.z;
      m.heading = k.state.heading;
    });
  }

  function renderMenu(frameTime) {
    menuAngle += frameTime * MENU_ORBIT.speed;
    const c = samplePose(samples, 0, 0);
    menuCamera.position.set(
      c.x + Math.cos(menuAngle) * MENU_ORBIT.radius,
      MENU_ORBIT.height,
      c.z + Math.sin(menuAngle) * MENU_ORBIT.radius,
    );
    menuCamera.lookAt(c.x, 1.5, c.z);
    lights.follow(menuCamera.position);
    renderer.render(scene, menuCamera);

    // preview do kart no retangulo do menu: viewport + scissor, sem limpar o resto da tela
    const rect = menu.previewEl.getBoundingClientRect();
    if (previewModel && rect.width > 8 && rect.height > 8) {
      previewModel.root.rotation.y += frameTime * PREVIEW.spin;
      previewCamera.aspect = rect.width / rect.height;
      previewCamera.updateProjectionMatrix();
      const y = window.innerHeight - rect.bottom;
      renderer.setScissorTest(true);
      renderer.setViewport(rect.left, y, rect.width, rect.height);
      renderer.setScissor(rect.left, y, rect.width, rect.height);
      renderer.autoClear = false; // o fundo da cena do preview limpa so dentro do scissor
      renderer.render(previewScene, previewCamera);
      renderer.autoClear = true;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  function renderRace(alpha, frameTime) {
    const { race, karts, player } = session;
    // Parado (pausa, resultados) nao interpola entre estados: senao o kart "vibra" entre 2 passos
    const running = race.running && uiPhase === 'race';
    const a = running ? alpha : 1;
    const ft = running ? frameTime : 0;
    for (const kart of karts) updateKartVisual(kart.model, kart.state, a, ft);
    particles.update(karts, ft);
    const root = player.model.root;
    chase.update(root.position, root.rotation.y, ft);
    if (cameraMode === 'first' && uiPhase === 'race') firstPerson.update(root, player.state.type);
    lights.follow(root.position);
    if (uiPhase === 'race') {
      fillHudView();
      hud.update(hudView);
    }
    demo.update();
    const active = cameraMode === 'first' && uiPhase === 'race' ? firstPerson.camera : chase.camera;
    renderer.render(scene, demo.camera(active));
  }

  function renderReplay(frameTime) {
    const s = session;
    s.replayTime += frameTime * REPLAY.speed;
    if (s.replayTime >= s.replay.duration) {
      endReplay();
      return;
    }
    s.replay.sample(s.replayTime);
    s.karts.forEach((k, i) => updateKartVisual(k.model, s.replay.states[i], 1, frameTime));
    particles.update(s.replayKarts, frameTime);
    const root = s.player.model.root;
    // arco do jogador na pista (para a camera de TV escolher a tomada); o indice anterior serve de dica
    track.surfaceAt(s.replay.states[0].position.x, s.replay.states[0].position.z, hintIndex, trackInfo);
    hintIndex = trackInfo.index;
    tv.update(root.position, trackInfo.s, s.replayTime, frameTime);
    lights.follow(root.position);
    fillReplayMap();
    hud.update(hudView);
    demo.update();
    renderer.render(scene, demo.camera(tv.camera));
  }

  function fillReplayMap() {
    session.replay.states.forEach((rs, i) => {
      const m = hudView.map[i];
      m.x = rs.position.x;
      m.z = rs.position.z;
      m.heading = rs.heading;
    });
  }

  function render(alpha, frameTime) {
    if (uiPhase === 'menu' || !session) renderMenu(frameTime);
    else if (uiPhase === 'replay') renderReplay(frameTime);
    else renderRace(alpha, frameTime);
  }

  // ------------------------------------------------------------------ janela
  function onResize() {
    const a = aspect();
    for (const cam of [chase.camera, firstPerson.camera, tv.camera, menuCamera]) {
      cam.aspect = a;
      cam.updateProjectionMatrix();
    }
    demo.resize(a);
    renderer.setSize(window.innerWidth, window.innerHeight);
    resizeParticles();
  }
  window.addEventListener('resize', onResize);

  // aba em segundo plano: pausa a corrida
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session && uiPhase === 'race' && !session.race.state.paused) session.race.togglePause();
  });

  const loop = createLoop({ step, render });
  loop.start();

  return {
    /** Contadores de recursos do renderer (para conferir que reiniciar nao vaza). */
    memory: () => ({ ...renderer.info.memory }),
  };
}
