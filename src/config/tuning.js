// Todos os numeros de fisica/IA/pontuacao, agrupados por sistema e com unidade no comentario.
// Valores iniciais da etapa 1 - ajustar jogando (ver docs/TUNING.md).

// Passo fixo
export const DT = 1 / 60; // em segundos

export const LOOP = {
  maxFrameTime: 0.25, // em segundos - frame mais longo que isso e cortado
};

/*
Os 4 tipos de kart (sport, sedan, gol, ford). Os 3 parametros por kart sao maxSpeed, engineAccel e
lateralGrip; wheelBase e as medidas da capsula de colisao sao geometria (fisica e modelo usam a mesma
fonte). `drift` = multiplicadores sobre os numeros base de DRIFT/MINITURBO, para cada tipo ter um drift
diferente; sport e sedan ficam todos em 1 (fisica identica a de antes dos novos tipos).
  drift.gripScale: multiplica DRIFT.gripFactor (< 1 = mais de lado; > 1 = mais estavel)
  drift.steerScale: multiplica steerInner/Neutral/Outer (> 1 = arco mais fechado)
  drift.chargeRate: multiplica a carga do miniturbo (> 1 = turbo mais rapido)
  drift.retentionScale: multiplica DRIFT.speedRetention (o resultado e limitado a 1)
  drift.minSpeedScale: multiplica DRIFT.minSpeed (< 1 = entra no drift mais devagar)
*/
export const KART_TYPES = {
  // Equilibrado: o mais rapido em aceleracao, deriva grande
  sport: {
    maxSpeed: 30, // m/s - motor para de empurrar aqui
    engineAccel: 14, // m/s^2 - aceleracao do motor com throttle
    lateralGrip: 8, // 1/s - taxa de decaimento da velocidade lateral (maior = mais aderente)
    wheelBase: 2.1, // m - distancia entre eixos
    // Capsula de colisao no plano XZ: 2 circulos de raio collisionRadius, a +-collisionHalfSpan do
    // centro ao longo do nariz (cobre ~1,85 x 3,0 m: carcaca + rodas)
    collisionRadius: 0.92, // m
    collisionHalfSpan: 0.6, // m
    drift: { gripScale: 1, steerScale: 1, chargeRate: 1, retentionScale: 1, minSpeedScale: 1 },
  },
  // Mais aderente e mais lento; drift mais contido
  sedan: {
    maxSpeed: 27, // m/s
    engineAccel: 12.5, // m/s^2
    lateralGrip: 10, // 1/s
    wheelBase: 2.2, // m
    collisionRadius: 0.98, // m - ~1,96 x 3,3 m
    collisionHalfSpan: 0.68, // m
    drift: { gripScale: 1, steerScale: 1, chargeRate: 1, retentionScale: 1, minSpeedScale: 1 },
  },
  // Hatch compacto: o drift "entra facil" (a partir de menos velocidade), vai bem de lado, fecha o arco
  // e carrega o turbo rapido; em compensacao e o mais lento na reta
  gol: {
    maxSpeed: 26, // m/s
    engineAccel: 14, // m/s^2
    lateralGrip: 9, // 1/s
    wheelBase: 2.0, // m
    collisionRadius: 0.9, // m - ~1,8 x 2,9 m
    collisionHalfSpan: 0.55, // m
    drift: { gripScale: 0.9, steerScale: 1.1, chargeRate: 1.5, retentionScale: 1, minSpeedScale: 0.7 },
  },
  // Picape baixa: o mais rapido na reta, mas acelera devagar. Drift estavel (pouca deriva, arco largo,
  // nao perde velocidade) e turbo lento: compensa o drift longo e limpo
  ford: {
    maxSpeed: 32, // m/s
    engineAccel: 11, // m/s^2
    lateralGrip: 11, // 1/s
    wheelBase: 2.5, // m
    collisionRadius: 0.98, // m - ~1,96 x 3,56 m
    collisionHalfSpan: 0.8, // m
    drift: { gripScale: 1.25, steerScale: 0.9, chargeRate: 0.95, retentionScale: 1.25, minSpeedScale: 1.1 },
  },
};

// Visual padrao de cada tipo no menu e na corrida (cor da carcaca, numero) e a paleta de cores do menu
export const KART_LOOKS = {
  sport: { color: 0xd7262e, number: 7, wing: true }, // wing = aerofolio traseiro (opcional por kart, regra 8)
  sedan: { color: 0x2f6fd6, number: 12, wing: false },
  gol: { color: 0xf2c919, number: 21, wing: true },
  ford: { color: 0x2fa64a, number: 34, wing: false },
};
export const KART_COLORS = [0xd7262e, 0x2f6fd6, 0xf2c919, 0x2fa64a, 0xf08a24, 0x8a4fd6]; // vermelho, azul, amarelo, verde, laranja, roxo

export const PHYSICS = {
  brakeDecel: 25, // m/s^2 - frenagem com brake = 1 andando para frente
  reverseAccel: 6, // m/s^2 - aceleracao de re (brake segurado quase parado)
  reverseMaxSpeed: 8, // m/s - limite de velocidade em re
  reverseThreshold: 0.5, // m/s - abaixo disso, o freio vira re
  dragCoef: 0.002, // 1/m - arrasto aerodinamico: a = dragCoef * v^2
  rollingResistance: 1.0, // m/s^2 - resistencia de rolagem constante
};

export const STEERING = {
  maxSteer: 0.45, // rad - esterco maximo das rodas parado (~26 graus)
  steerFalloffSpeed: 9, // m/s - esterco cai com 1 / (1 + (v / isto)^2)
  steerRate: 3.0, // rad/s - velocidade com que as rodas viram ate o alvo
};

// Drift (Espaco + esterco). A direcao trava na entrada; o esterco so abre/fecha a curva.
// Ver docs/PHYSICS.md. Estes sao os numeros de SENSACAO do drift: ajustar jogando.
export const DRIFT = {
  minSpeed: 8, // m/s - velocidade minima para entrar no drift
  exitSpeed: 5, // m/s - abaixo disso o drift acaba sozinho
  minSteer: 0.3, // adimensional - |steer| minimo para entrar (define o lado do drift)
  gripFactor: 0.3, // adimensional - multiplica lateralGrip no drift (menor = mais de lado)
  steerInner: 0.16, // rad - esterco com o direcional para dentro da curva (raio ~13 m)
  steerNeutral: 0.11, // rad - esterco sem direcional (raio ~19 m)
  steerOuter: 0.06, // rad - esterco contra-esterco (raio ~35 m); nunca inverte o lado
  speedRetention: 0.8, // adimensional [0, 1] - fracao da velocidade que a derrapagem tiraria e que volta para a frente
  enterTime: 0.15, // s - rampa da aderencia ate o valor de drift
  exitTime: 0.3, // s - rampa da aderencia de volta ao normal (sem "tranco" na saida)
};

// Corrida (race/): estados, voltas por checkpoint, fim de jogo. Tempos em segundos de simulacao.
export const RACE = {
  laps: 3, // voltas da corrida
  playerSlot: 1, // vaga do jogador no grid 2 x 2 (0 = pole); os adversarios ocupam as outras
  countdownSeconds: 3, // s - "3", "2", "1" de 1 s cada; depois "VAI" e a corrida comeca
  goDisplay: 1, // s - quanto tempo o "VAI" fica na tela
  finishTimeout: 30, // s - depois que o jogador termina, espera os adversarios por isto; quem nao terminou tem tempo estimado
  maxRaceTime: 420, // s - limite da corrida inteira (o jogador nao terminou): fecha a classificacao com estimativas
  maxStepArc: 10, // m - avanco de arco por passo acima disto e descontinuidade (respawn): ressincroniza sem contar checkpoint
  estimatedMinSpeed: 5, // m/s - piso da velocidade media usada para estimar o tempo de quem nao terminou
};

// Pontuacao (race/score.js). Ver docs/SCORING.md. Pontos sao numeros inteiros no HUD.
export const SCORE = {
  positionPoints: [1000, 600, 350, 150], // pontos por posicao final (1o, 2o, 3o, 4o)
  fastestLapBonus: 200, // pontos para quem fez a volta mais rapida da corrida
  driftRate: 3, // pontos por (rad de deriva x m/s) x s: ~36 pontos/s num drift pleno do sport (35 graus a 22 m/s)
  maxCombo: 5, // multiplicador maximo do combo de drift
  minDriftPoints: 10, // drift que somou menos que isto nao vira pontos nem popup
  wallPenalty: 30, // pontos perdidos por batida no guard rail
  kartPenalty: 40, // pontos perdidos por batida em outro kart
  collisionCooldown: 0.6, // s - batidas seguidas dentro deste tempo contam como uma so (raspar o rail nao multiplica a multa)
  offTrackPerSecond: 15, // pontos perdidos por segundo fora do asfalto
};

// IA dos adversarios (ai/aiDriver.js). A IA so produz KartInput (regra 4); estes numeros dizem COMO ela
// dirige. Ver docs/AI.md.
export const AI = {
  seed: 20261118, // seed base do RNG de cada IA (soma o slot do grid)
  horizonWaypoints: 22, // waypoints olhados a frente para planejar a freada (~170 m)
  lookMin: 5, // m - distancia minima do ponto de mira
  lookMax: 32, // m
  curveSmoothing: 1, // waypoints de cada lado: a curvatura de um waypoint e o maximo da janela
  slowCurveFraction: 0.8, // adimensional - curva em que a direcao normal obriga a ir abaixo disto x maxSpeed vira curva de drift
  driftCurvatureScale: 1.1, // adimensional - curvatura maxima de drift = isto x cos(deriva) x tan(esterco interno) / entre-eixos
  driftMinScale: 0.9, // adimensional - curva so e de drift se for pelo menos isto x a curvatura do esterco neutro do tipo
  driftExitScale: 0.8, // adimensional - o drift termina quando a curva a frente fica abaixo de isto x a curvatura minima de drift
  driftSlipCos: 0.85, // adimensional - cos tipico da deriva no drift (a curvatura da trajetoria e cos x tan(esterco) / L)
  driftEntryWindow: 0.45, // s - o drift comeca quando a curva que exige drift esta a menos de v x isto a frente
  driftEntryMin: 4, // m - janela minima de entrada
  driftSpeedMargin: 0.5, // m/s - folga sobre a velocidade minima de drift do tipo
  brakeBand: 1.2, // m/s - tolerancia acima do limite de curva antes de frear
  brakeGain: 0.35, // 1/s - freio proporcional ao excesso de velocidade
  throttleGain: 0.5, // 1/s - acelerador proporcional a velocidade que falta
  offsetTaperFrom: 1 / 70, // 1/m - abaixo desta curvatura o desvio lateral da linha vale inteiro
  offsetTaperTo: 1 / 28, // 1/m - acima desta o desvio vale 0 (nas curvas fechadas segue o centro)
  edgeMargin: 0.9, // m - folga entre a lateral do kart e a borda do asfalto ao deslocar a linha
  avoidRange: 30, // m - distancia a frente em que outro kart conta como obstaculo (~1 s a 27 m/s)
  avoidBeside: 2.6, // m - kart ao lado (ate isto atras do centro) tambem conta: afasta sem frear
  avoidWidth: 2.5, // m - lateral maxima em que outro kart conta como obstaculo
  avoidRate: 6, // m/s - velocidade com que o desvio lateral anda
  followGap: 7, // m - atras de outro kart nessa distancia, nao passa da velocidade dele
  noiseHold: 0.5, // s - de quanto em quanto tempo o erro de esterco sorteia um novo alvo
  noiseRate: 2.5, // 1/s - suavizacao do erro de esterco
  stuckSpeed: 1.2, // m/s - abaixo disto (tentando andar) conta como preso
  stuckTime: 0.8, // s - preso por este tempo -> engata a re
  reverseTime: 1.4, // s - duracao da re
  turnedAroundAngle: 1.9, // rad - angulo com a pista acima do qual o kart esta "virado" e devagar -> manobra
};

// 3 personalidades (sem trapaca: so mudam o jeito de dirigir). Todos os adversarios usam os mesmos
// limites da fisica.
export const AI_PROFILES = [
  {
    name: 'agressivo',
    cornerMargin: 0.9, // fracao da curvatura maxima da direcao normal usada nas curvas (maior = curva mais rapido)
    topSpeed: 1.0, // fracao de maxSpeed que o acelerador persegue
    brakeDecel: 17, // m/s^2 - o que ele conta ter para frear (maior = freia mais tarde)
    lookBase: 5, // m - distancia de mira parado
    lookGain: 0.3, // s - a distancia de mira cresce isto x velocidade
    lineOffset: 1.0, // m - desvio lateral fixo da linha (+ = esquerda)
    steerNoise: 0.05, // [0, 1] - erro de esterco (fracao do curso), sorteado com o RNG com seed
    drift: 1.2, // adimensional - 0 = nunca usa drift; maior = comeca o drift mais cedo
    avoidance: 1.6, // m - quanto desvia de outro kart a frente (menor = mais teimoso)
  },
  {
    name: 'equilibrado',
    cornerMargin: 0.82,
    topSpeed: 0.97,
    brakeDecel: 15,
    lookBase: 6,
    lookGain: 0.35,
    lineOffset: -1.0,
    steerNoise: 0.03,
    drift: 1.0,
    avoidance: 2.4,
  },
  {
    name: 'cauteloso',
    cornerMargin: 0.72,
    topSpeed: 0.93,
    brakeDecel: 13,
    lookBase: 7,
    lookGain: 0.4,
    lineOffset: 0,
    steerNoise: 0.02,
    drift: 0.8,
    avoidance: 3.2,
  },
];

// Miniturbo (physics/miniturbo.js). Carga = integral de (angulo de deriva em rad) x (velocidade em m/s)
// durante o drift, em rad*m. Soltar o botao com carga >= limiar dispara o boost do nivel. Frear, sair do
// asfalto ou ficar abaixo de DRIFT.exitSpeed cancela (sem boost); bater zera a carga. Ver docs/PHYSICS.md.
export const MINITURBO = {
  thresholds: [9, 23, 41], // rad*m - carga para os niveis 1 (azul), 2 (laranja) e 3 (roxo)
  duration: [0.55, 1.0, 1.5], // s - duracao do boost de cada nivel
  boostAccel: [24, 30, 36], // m/s^2 - empurrao extra para a frente durante o boost (cai a 0 em maxSpeed + speedBonus)
  speedBonus: [3, 5, 7], // m/s - quanto acima de maxSpeed o boost deixa o kart chegar
};

// Particulas do miniturbo (render/particles.js): so visual
export const PARTICLES = {
  capacity: 900, // particulas simultaneas (todas as fontes)
  sparkRate: 70, // faiscas/s por roda traseira no drift com nivel >= 1
  sparkLife: 0.35, // s
  sparkSize: 0.16, // m
  flameRate: 130, // particulas/s da chama no boost
  flameLife: 0.28, // s
  flameSize: 0.5, // m
  levelColors: [0x2a8cff, 0xff8a1f, 0xc04bff], // azul, laranja, roxo (niveis 1..3)
};

// Animacao procedural do kart (so visual: kart/kartAnimation.js le o estado, nunca escreve)
export const KART_ANIM = {
  driftWheelspin: 0.3, // adimensional - no drift as rodas de tras giram (1 + isto) x o que rolariam
  // Chassi: rola para FORA da curva com a aceleracao lateral (velocidade x taxa de guinada) e mergulha na frenagem /
  // levanta a frente na aceleracao (aceleracao longitudinal). Angulos pequenos: o chassi nao pode "descolar" das rodas.
  rollGain: 0.0035, // rad por (m/s^2) de aceleracao lateral
  rollMax: 0.075, // rad - ~4,3 graus
  pitchGain: 0.0016, // rad por (m/s^2) de aceleracao longitudinal
  pitchMax: 0.045, // rad - ~2,6 graus
  bodySmoothing: 9, // 1/s - quao rapido o chassi acompanha (maior = mais seco)
  accelSmoothing: 12, // 1/s - filtro da aceleracao longitudinal medida entre frames
  // Volante, bracos e cabeca
  steeringRatio: 3.2, // adimensional - volante gira isto x o angulo visual das rodas da frente (max ~82 graus)
  headSlipGain: 0.9, // adimensional - a cabeca gira isto x o angulo de deriva (olha para onde o kart realmente vai)
  headSteerGain: 0.5, // adimensional - e isto x o esterco visual (antecipa a curva)
  headMax: 0.75, // rad - limite do giro da cabeca (~43 graus)
  headSmoothing: 7, // 1/s
};

// Geometria do volante e dos bracos (kart/kartRig.js; o cubo de cada tipo esta em kartShapes.js)
export const KART_RIG = {
  tilt: 0.5, // rad - inclinacao do volante (topo para longe do piloto) e da coluna de direcao
  rimRadius: 0.13, // m - raio do aro do volante
  handAngle: 0.45, // rad - as maos ficam a esta altura acima do horizontal (posicao "10 e 2")
  shoulderX: 0.2, // m - ombros a esquerda/direita do centro
  shoulderUp: 0.36, // m - altura dos ombros acima do banco
  columnLength: 0.36, // m - coluna de direcao
};

export const OFFROAD = {
  accelFactor: 0.5, // adimensional - multiplica engineAccel na grama
  gripFactor: 0.5, // adimensional - multiplica lateralGrip na grama
  extraDrag: 4, // m/s^2 - resistencia extra constante na grama
};

// Colisoes (physics/collisions.js): guard rail e kart x kart, no plano XZ
export const COLLISION = {
  wallRestitution: 0.25, // adimensional [0, 1] - fracao da velocidade normal devolvida pelo rail (0 = gruda, 1 = quica)
  wallFriction: 0.35, // adimensional - atrito do rail: perda de velocidade tangencial = isto x impulso normal
  kartRestitution: 0.45, // adimensional [0, 1] - "quique" entre karts (massas iguais)
  minImpactSpeed: 2, // m/s - velocidade normal minima para contar como batida (zera combo/turbo, penalidade)
};

// Respawn (race/respawn.js): mesma regra para jogador e IA (regra 4: a IA nao se teleporta sozinha)
export const RESPAWN = {
  offTrackTime: 4, // s - fora do asfalto seguido por isto -> respawn
  stuckTime: 3, // s - tentando andar (acelerador/freio) abaixo de stuckSpeed por isto -> respawn
  stuckSpeed: 1, // m/s
  wrongWayTime: 2.5, // s - andando para tras ao longo da pista por isto -> respawn
  wrongWaySpeed: 2, // m/s - velocidade para tras (ao longo da pista) que conta como contramao/re
  maxSkip: 3, // pontos de respawn - avanco maximo aceito de uma vez (atalho nao "alcanca" pontos)
  clearRadius: 4, // m - se houver kart a menos disso do ponto, o respawn desloca para o lado
  sideOffset: 3, // m - deslocamento lateral nesse caso
};

// Camera em 1a pessoa (no capacete do piloto) e de TV do replay
export const FIRST_PERSON = {
  eyeAboveHead: 0.12, // m - olho acima do centro da cabeca
  lookAhead: 14, // m - ponto de mira a frente do nariz
  lookDown: 0.5, // m - o ponto de mira fica um pouco abaixo do olho
  fov: 82, // graus
};

// Replay dos ultimos segundos antes do resultado (race/replay.js) com camera de TV (render/tvCamera.js)
export const REPLAY = {
  seconds: 10, // s - duracao do buffer circular (a 60 Hz)
  tail: 2.5, // s - depois que o jogador cruza a linha a gravacao continua por isto e para: o replay termina na chegada
  speed: 1, // adimensional - velocidade de reproducao
};

export const TV = {
  cutSeconds: 3, // s - de quanto em quanto tempo a camera de TV troca de posicao
  // tomadas fixas ao lado da pista: a frente/atras do kart (m de arco), lado (m, alterna o lado a cada tomada),
  // altura (m) e campo de visao (graus)
  shots: [
    { ahead: 35, lateral: 13, height: 2.6, fov: 38 },
    { ahead: 12, lateral: 11, height: 1.4, fov: 55 },
    { ahead: 55, lateral: 16, height: 5.5, fov: 30 },
  ],
  finishDistance: 45, // m - perto da linha de chegada (antes e depois) a camera fica no portico
  finishLateral: 12, // m
  finishHeight: 3.4, // m
  finishFov: 45, // graus
  lookSmoothing: 6, // 1/s - suavizacao da mira
  // No tunel (e perto dele) uma camera ao lado da pista ficaria atras da parede: ela segue o kart por tras
  tunnelMargin: 14, // m - antes e depois do tunel a camera ja usa a tomada de seguir
  followBehind: 9, // m - atras do kart
  followHeight: 2.4, // m
  followFov: 62, // graus
};

export const CAMERA = {
  distance: 6.5, // m - distancia atras do kart
  height: 2.6, // m - altura acima do kart
  lookAhead: 4, // m - ponto de mira a frente do kart
  lookHeight: 0.8, // m - altura do ponto de mira
  smoothing: 8, // 1/s - taxa de aproximacao da camera (maior = mais rigida; atraso ~ v / isto)
  fov: 65, // graus - campo de visao vertical
};

// Controles (core/input.js). Teclas por event.code: W/A/S/D e setas dirigem, Espaco = drift, R = respawn,
// C = camera 1a/3a pessoa, Esc ou P = pausa, Enter = confirma (menu, resultados).
export const INPUT = {
  steerRampTime: 0.12, // s - o teclado leva isto para ir de 0 a +-1 (FORA do drift; no drift o esterco continua digital)
  steerReverseFactor: 2.5, // adimensional - voltar ao centro ou inverter o lado e mais rapido que ir para o lado
  gamepadDeadzone: 0.15, // [0, 1] - zona morta do analogico e dos gatilhos
  // Botoes do gamepad padrao (Gamepad API, mapeamento "standard"); steer = analogico esquerdo X
  gamepad: { steerAxis: 0, throttle: [7, 0], brake: [6, 1], drift: [5, 2], respawn: 3, camera: 4, pause: 9 },
};

export const TRACK_GEN = {
  samples: 240, // amostras da pista de TESTE (os testes antigos passam esse numero explicitamente)
  sampleSpacing: 2.1, // m - espacamento das amostras quando o numero nao e dado (pista final: ~590)
  asphaltY: 0.02, // m - altura do asfalto acima da grama (evita z-fighting)
  grassMargin: 60, // m - quanto o plano de grama passa da caixa da pista
  surfaceSearchWindow: 8, // amostras - janela de busca local a partir do indice anterior
  asphaltColumns: 4, // colunas na largura do asfalto (reduz a "dobra" do UV afim nas curvas fechadas)
  curbWidth: 1, // m - largura de cada zebra, colada na borda do asfalto (so visual)
  railOffset: 7.5, // m - distancia da linha central ate a face do guard rail
  railHeight: 0.8, // m
  railThickness: 0.1, // m
  // m - comprimento nominal de 1 tile de UV (v = 1) ao longo do tracado; o valor real e ajustado
  // para caber um numero inteiro de tiles na volta (emenda sem salto)
  uvTile: { asphalt: 12, curb: 2, rail: 2 },
  grassTile: 8, // m - 1 tile de UV da grama (projecao planar no mundo)
  // Tunel: malha gerada da spline no trecho [start, end] de TrackData.tunnel (ver track/tunnelMesh.js)
  tunnel: {
    wallOffset: 8.4, // m - linha central ate a face interna da parede (o rail fica na frente, a 7,5 m)
    height: 5.2, // m - altura do teto (face de baixo)
    thickness: 0.6, // m - espessura das paredes e do teto
    uvTile: 4, // m - 1 tile de UV do concreto (paineis de 4 x 4 m)
    lampSpacing: 10, // m - distancia entre as luminarias (emissivas) do teto
    lights: 4, // PointLights (sem sombra) distribuidas ao longo do tunel
    lightIntensity: 40, // cd - intensidade de cada PointLight
    lightDistance: 18, // m - alcance da PointLight (nao clareia a grama do lado de fora)
  },
  finishLine: {
    length: 1.6, // m - comprimento da faixa quadriculada ao longo da pista
    gantryHeight: 6.5, // m - altura da viga do portico
    postOffset: 8.4, // m - distancia dos postes do portico a linha central (atras do rail)
  },
};

// Dados gerados da spline para corrida e IA (track/trackLayout.js)
export const TRACK_LAYOUT = {
  waypointCount: 160, // waypoints igualmente espacados (linha de corrida da IA)
  checkpointCount: 16, // checkpoints igualmente espacados; o 0 e a linha de chegada (s = 0)
  respawnSpacing: 20, // m - distancia entre pontos de respawn ao longo da linha central
};

// Cenario procedural (track/scenery.js), posicoes com o RNG de core/rng.js
export const SCENERY = {
  seed: 20261118, // seed do posicionamento (mesma seed = mesmo cenario)
  trees: 260, // numero de arvores
  treeMinOffset: 15, // m - distancia minima da arvore ate a linha central (rail a 7,6 m)
  treeScale: [0.8, 1.5], // fator de escala aleatorio das arvores
  signMaxRadius: 22, // m - curvas com raio menor que isso ganham placas de chevron por fora
  signOffset: 9.5, // m - distancia das placas ate a linha central (atras do rail)
  signsPerCurve: 3, // placas por curva
  signGap: 9, // m - distancia entre placas ao longo da curva
  conesPerCurve: 5, // cones por dentro de cada curva fechada
  coneOffset: 9, // m - distancia dos cones ate a linha central (do lado de dentro)
  grandstand: {
    offset: 17, // m - linha central ate a frente da arquibancada (lado esquerdo da reta)
    from: -35, // m - inicio da arquibancada em s (relativo a linha de chegada)
    to: 45, // m - fim
    steps: 5, // degraus
    stepDepth: 1.4, // m
    stepHeight: 0.7, // m
  },
};

// Modo debug de texturas/luz (so render, ver docs/TEXTURES.md). Teclas por event.code
// (posicao fisica: Backquote = tecla a esquerda do 1, no ABNT2 e a do apostrofo).
export const DEBUG_VIEW = {
  enabledByDefault: false, // tambem liga com ?debug na URL
  keys: {
    toggle: 'Backquote', // liga/desliga o modo debug inteiro
    checker: 'KeyT', // textura xadrez de UV no lugar de todas as texturas
    textures: 'KeyM', // com/sem texturas (map, normal, roughness), mantendo a luz
    unlit: 'KeyL', // so textura, sem luz (MeshBasicMaterial)
    hemiLight: 'Digit1', // liga/desliga a luz hemisferica
    sunLight: 'Digit2', // liga/desliga o sol (e a sombra)
    uvLayouts: 'KeyU', // painel com os layouts UV (baixar PNG)
    inspect: 'KeyI', // camera de inspecao (orbita); a tecla C agora troca a camera 1a/3a pessoa do jogo
    nextTarget: 'KeyV', // proximo alvo da inspecao
    hud: 'KeyH', // esconde o painel de teclas (screenshots)
  },
};

// Grid 2 x 2 escalonado atras da linha de chegada. Slot 0 = pole (direita, mais a frente).
export const GRID = {
  lateralOffset: 2.5, // m - distancia de cada kart ao centro da pista no grid
  firstRow: 8, // m - distancia da pole ate a linha de chegada
  rowGap: 9, // m - distancia entre as fileiras
  stagger: 4, // m - o kart da esquerda de cada fileira fica isto mais atras
};
