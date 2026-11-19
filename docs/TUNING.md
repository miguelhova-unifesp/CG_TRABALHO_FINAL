# Ajuste de sensacao

Todos os numeros ficam em `src/config/tuning.js`. Aqui: o que cada um muda ao jogar.

## Drift (`DRIFT`)

| parametro | aumentar | diminuir |
|---|---|---|
| `gripFactor` (0.3) | kart mais "preso", deriva menor | mais de lado; abaixo de ~0.2 fica dificil de controlar |
| `steerInner` (0.16 rad) | curva fechada mais fechada com o direcional para dentro | |
| `steerNeutral` (0.11 rad) | drift solto vira mais | drift solto quase reto |
| `steerOuter` (0.06 rad) | contra-esterco abre menos a curva | contra-esterco abre mais (perto de 0 = quase reto) |
| `speedRetention` (0.8) | drift quase nao perde velocidade (1 = nada) | drift freia mais (0 = so a aderencia) |
| `enterTime` (0.15 s) | entrada mais suave | entrada mais seca |
| `exitTime` (0.3 s) | saida mais escorregadia | saida mais seca ("tranco") |
| `minSpeed` (8 m/s) / `exitSpeed` (5 m/s) | so derrapa rapido | derrapa ate devagar |
| `minSteer` (0.3) | precisa virar mais para entrar | (teclado: steer e -1/0/1, so importa no gamepad) |

Raio do nariz no drift = `wheelBase / tan(angulo)`: 0.16 rad -> ~13 m, 0.11 -> ~19 m, 0.06 -> ~35 m
(sport, 2.1 m). Deriva ~ `atan(yawRate / (lateralGrip * gripFactor))`.

## Animacao (`KART_ANIM`)

| parametro | efeito |
|---|---|
| `driftWheelspin` (0.3) | quanto as rodas de tras giram a mais no drift (0 = rolam normal) |

O contra-esterco das rodas da frente nao tem numero proprio: segue o angulo de deriva, limitado a
`STEERING.maxSteer`.

| parametro (`KART_ANIM`) | efeito |
|---|---|
| `rollGain` (0.0035 rad por m/s^2) / `rollMax` (0.075) | quanto o chassi rola para fora da curva e o limite (~4 graus) |
| `pitchGain` (0.0016) / `pitchMax` (0.045) | mergulho na frenagem / frente levantando na aceleracao |
| `bodySmoothing` (9 1/s) / `accelSmoothing` (12) | quao rapido o chassi acompanha / filtro da aceleracao medida |
| `steeringRatio` (3.2) | volante gira isto x o angulo visual das rodas (max ~82 graus) |
| `headSlipGain` (0.9) / `headSteerGain` (0.5) / `headMax` (0.75) / `headSmoothing` (7) | para onde e o quanto a cabeca gira |

`KART_RIG` (geometria do volante e dos bracos): `tilt`, `rimRadius`, `handAngle`, `shoulderX`, `shoulderUp`,
`columnLength`. O cubo do volante, o aerofolio e o escapamento de cada tipo estao em `kart/kartShapes.js`
(`hub`, `wing`, `exhaust`); o aerofolio padrao de cada tipo e `KART_LOOKS[tipo].wing`.


## Colisoes (`COLLISION`)

| parametro | aumentar | diminuir |
|---|---|---|
| `wallRestitution` (0.25) | kart quica mais do rail | gruda no rail (0 = para na normal) |
| `wallFriction` (0.35) | bater de frente/de lado freia mais | rail "escorregadio": perde pouco mesmo batendo |
| `kartRestitution` (0.45) | karts se empurram mais forte | batida entre karts mais "mole" |
| `minImpactSpeed` (2 m/s) | so batida forte conta (zera turbo/combo, penalidade) | raspadas tambem contam |
| `collisionRadius` / `collisionHalfSpan` (`KART_TYPES`) | capsula maior (bate mais longe do rail) | capsula menor (pode entrar visualmente no rail) |

## Respawn (`RESPAWN`)

| parametro | efeito |
|---|---|
| `offTrackTime` (4 s) | tempo fora do asfalto seguido ate o respawn automatico |
| `stuckTime` (3 s) / `stuckSpeed` (1 m/s) | tempo acelerando/freando sem passar de stuckSpeed |
| `wrongWayTime` (2.5 s) / `wrongWaySpeed` (2 m/s) | tempo andando para tras ao longo da pista |
| `maxSkip` (3) | pontos de respawn (~20 m cada) que podem ser "alcancados" de uma vez |
| `clearRadius` (4 m) / `sideOffset` (3 m) | kart no ponto de respawn -> recoloca deslocado para o lado |

## Miniturbo (`MINITURBO`)

Nenhum valor de `DRIFT` mudou: o miniturbo so le o drift, nao o altera.

| parametro | aumentar | diminuir |
|---|---|---|
| `thresholds` ([9, 23, 41] rad*m) | niveis demoram mais (drifts longos para o roxo) | niveis vem mais cedo (sport: ~16 de carga por s no drift pleno) |
| `duration` ([0.55, 1.0, 1.5] s) | boost dura mais | boost mais curto |
| `boostAccel` ([24, 30, 36] m/s^2) | boost "chuta" mais forte | boost mais suave (abaixo de ~15 quase nao se nota no nivel 1) |
| `speedBonus` ([3, 5, 7] m/s) | teto de velocidade do boost mais alto | boost satura cedo |

Ganho medido de pico: +2 / +5 / +8 m/s sobre a velocidade de cruzeiro (niveis 1 / 2 / 3).

## Particulas (`PARTICLES`)

`sparkRate` (70/s por roda), `sparkLife` (0,35 s), `sparkSize` (0,16 m), `flameRate` (130/s),
`flameLife` (0,28 s), `flameSize` (0,5 m), `levelColors` (azul, laranja, roxo), `capacity` (900). So
visual: nada aqui afeta a fisica.

## Tipos de kart (`KART_TYPES`)

| tipo | maxSpeed | engineAccel | lateralGrip | wheelBase | personalidade |
|---|---|---|---|---|---|
| sport | 30 | 14 | 8 | 2.1 | equilibrado, acelera bem, deriva grande |
| sedan | 27 | 12.5 | 10 | 2.2 | aderente, drift contido |
| gol | 26 | 14 | 9 | 2.0 | entra no drift facil, turbo rapido, o mais lento na reta |
| ford | 32 | 11 | 11 | 2.5 | o mais rapido na reta, acelera devagar, drift estavel e turbo lento |

O bloco `drift` de cada tipo (multiplicadores, tabela em `docs/PHYSICS.md`): `gripScale`
(mais baixo = mais de lado), `steerScale` (mais alto = arco mais fechado), `chargeRate` (mais alto =
turbo mais rapido), `retentionScale` e `minSpeedScale` (mais baixo = entra no drift mais devagar). Para
mudar a "personalidade" de um tipo basta mexer so no bloco dele; `sport` e `sedan` ficam em 1.
Capsula de colisao por tipo: `collisionRadius` / `collisionHalfSpan`.

## IA (`AI`, `AI_PROFILES`) - ver `docs/AI.md`

Perfis (`AI_PROFILES`, 3 adversarios): os que mais mudam a "personalidade" sao `cornerMargin`
(quanto da direcao normal usa nas curvas), `topSpeed`, `brakeDecel` (freia mais tarde), `drift` (0 =
nunca), `lineOffset` e `avoidance`. Se a IA estiver facil/dificil demais, mexa primeiro em
`topSpeed` e `cornerMargin` (os tempos por volta do sport: 49-52 s agressivo, 55 s cauteloso).

| parametro (`AI`) | efeito |
|---|---|
| `slowCurveFraction` (0.8) | maior = mais curvas viram "curva de drift" (menos freada) |
| `driftMinScale` (0.9) / `driftCurvatureScale` (1.1) | faixa de curvatura em que a IA acha que o drift faz a curva (se bater no rail dentro do drift, diminua o 1.1) |
| `driftExitScale` (0.8) | maior = solta o drift mais cedo no fim da curva |
| `driftEntryWindow` (0.45 s) | maior = entra no drift mais cedo |
| `brakeBand` (1.2 m/s) / `brakeGain` (0.35) | tolerancia e forca do freio acima do limite de curva |
| `avoidRange` (30 m) / `avoidRate` (6 m/s) | quao cedo e rapido desvia de outro kart |
| `stuckTime` (0.8 s) / `reverseTime` (1.4 s) | quando engata a re e por quanto tempo |

## Corrida (`RACE`)

| parametro | efeito |
|---|---|
| `laps` (3) | voltas da corrida |
| `playerSlot` (1) | vaga do jogador no grid 2 x 2 (0 = pole, mais a frente; 3 = ultima) |
| `countdownSeconds` (3) / `goDisplay` (1 s) | duracao da contagem e do "VAI" na tela |
| `finishTimeout` (30 s) | depois que o jogador termina, quanto espera os adversarios antes de estimar o tempo deles |
| `maxRaceTime` (420 s) | limite da corrida inteira |
| `maxStepArc` (10 m) | salto de arco por passo acima disto = descontinuidade (so ressincroniza o checkpoint) |
| `estimatedMinSpeed` (5 m/s) | piso da velocidade media usada na estimativa de quem nao terminou |

## Pontuacao (`SCORE`) - ver `docs/SCORING.md`

| parametro | efeito |
|---|---|
| `positionPoints` ([1000, 600, 350, 150]) | pontos por posicao final |
| `fastestLapBonus` (200) | bonus da volta mais rapida da corrida |
| `driftRate` (3) | quanto o drift rende: pontos por (rad de deriva x m/s) por segundo (~36 pontos/s no drift pleno do sport) |
| `maxCombo` (5) | multiplicador maximo do combo de drift |
| `minDriftPoints` (10) | drift menor que isto nao vira pontos nem popup |
| `wallPenalty` (30) / `kartPenalty` (40) | multa por batida |
| `collisionCooldown` (0.6 s) | batidas seguidas dentro deste tempo contam como uma multa so |
| `offTrackPerSecond` (15) | multa por segundo fora do asfalto |

## Controles, cameras e replay (`INPUT`, `FIRST_PERSON`, `REPLAY`, `TV`)

| parametro | efeito |
|---|---|
| `INPUT.steerRampTime` (0.12 s) | tempo do teclado para ir de 0 a +-1 **fora do drift**; menor = mais "digital" (0 = como antes). No drift o esterco continua digital |
| `INPUT.steerReverseFactor` (2.5) | voltar ao centro / inverter o lado e tantas vezes mais rapido que ir para o lado |
| `INPUT.gamepadDeadzone` (0.15) | zona morta do analogico e dos gatilhos |
| `FIRST_PERSON.eyeAboveHead`, `lookAhead`, `fov` | posicao do olho no capacete, ponto de mira e campo de visao da 1a pessoa |
| `REPLAY.seconds` (10) | tamanho do buffer circular do replay |
| `REPLAY.tail` (2.5 s) | quanto depois da chegada do jogador o replay ainda grava (o replay termina na bandeirada) |
| `TV.shots` / `cutSeconds` (3 s) | tomadas fixas da camera de TV (a frente do kart, lado, altura, zoom) e de quanto em quanto tempo troca |
| `TV.finish*` | camera do portico perto da linha de chegada |
| `TV.followBehind/Height/Fov`, `tunnelMargin` | tomada de seguir por tras, usada dentro e perto do tunel |
