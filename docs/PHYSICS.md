# Fisica do kart

Codigo: `src/physics/kartPhysics.js` (`stepKart`), `src/physics/kartState.js` (`KartState`,
`KartInput`). Um passo = `DT = 1/60` s (regra 1). Nada de alocacao no passo.

## Passo (nesta ordem)

```
salva prevPosition/prevHeading/prevSteerAngle (interpolacao do render)
f = (sin h, 0, cos h)  frente      l = (cos h, 0, -sin h)  esquerda
vF = v.f   vL = v.l

superficie (trackQuery): na grama  engineAccel *= OFFROAD.accelFactor
                                   lateralGrip *= OFFROAD.gripFactor
                                   resistencia += OFFROAD.extraDrag
drift:   maquina de estados (abaixo); driftAmount em [0, 1]
         lateralGrip *= 1 + (DRIFT.gripFactor - 1) * driftAmount

motor:   a += engineAccel * throttle * max(0, 1 - (vF/maxSpeed)^2)
freio:   vF > reverseThreshold ? a -= brakeDecel * brake : (re) a -= reverseAccel * brake
         (re limitada a reverseMaxSpeed)
vF += a*DT
arrasto: |vF| -= (dragCoef*vF^2 + rollingResistance) * DT, sem trocar o sinal
aderencia: vL *= exp(-lateralGrip * DT)
         no drift: |v| perdida pela aderencia volta em parte para vF (speedRetention * driftAmount)
v = f*vF + l*vL ;  pos += v*DT

esterco: normal: alvo = -steer * maxSteer / (1 + (|vF|/steerFalloffSpeed)^2)
         drift:  alvo = -driftDir * (steerOuter .. steerNeutral .. steerInner) conforme steer*driftDir
         steerAngle anda ate o alvo a no maximo steerRate*DT
yaw:     h += vF * tan(steerAngle) / wheelBase * DT   (bicicleta cinematica)
```

A velocidade e montada na base *antes* de girar o heading: o giro cria velocidade lateral no
passo seguinte, e a aderencia vai comendo. Com aderencia alta o kart segue o nariz; com baixa ele
escorrega (angulo de deriva ~ yawRate / lateralGrip). Por isso grip e "o" parametro do drift.

## Velocidades resultantes (com o tuning atual)

| | maxSpeed | velocidade final no asfalto | 0-20 m/s |
|---|---|---|---|
| ford | 32 | ~28.0 m/s (101 km/h) | ~2.5 s (acelera devagar) |
| sport | 30 | ~27.2 m/s (98 km/h) | ~2.0 s |
| sedan | 27 | ~24.5 m/s (88 km/h) | ~2.4 s |
| gol | 26 | ~23.8 m/s (86 km/h) | ~2.2 s |

Na grama a velocidade cai para ~metade (OFFROAD).

`maxSpeed` e onde o motor para de empurrar; arrasto + rolagem deixam a velocidade final um pouco
abaixo.

## Drift

Entrada `KartInput.drift` (Espaco segurado). Estado em `KartState`: `drifting`, `driftDir`,
`driftTime`, `driftAmount`, `driftLatch`. Numeros em `DRIFT` (`config/tuning.js`).

| | condicao |
|---|---|
| entra | botao segurado e ainda nao usado (`driftLatch`), `abs(steer) >= minSteer`, `vF >= minSpeed`, no asfalto, sem freio |
| lado | `driftDir = sign(steer)` na entrada, travado ate o fim |
| sai | soltou o botao, freou, saiu do asfalto ou `vF < exitSpeed` |
| de novo | precisa soltar e apertar o botao (segurar direto nao encadeia drifts) |

Durante o drift:

- **Aderencia** cai para `gripFactor` x o normal, com rampa (`enterTime` na entrada, `exitTime` na
  saida). Deriva ~ `atan(yawRate / grip)`: menos grip = mais de lado. O sport (grip 8) derrapa
  mais que o sedan (grip 10) com os mesmos numeros (e cada tipo tem multiplicadores proprios, abaixo).
- **Esterco** sem a queda com a velocidade: o direcional para dentro usa `steerInner` (curva
  fechada), solto `steerNeutral`, contra-esterco `steerOuter` (curva aberta). Pela bicicleta
  cinematica o raio do nariz e `wheelBase / tan(angulo)` e nao depende da velocidade.
- **Velocidade**: sem nada, matar a velocidade lateral com grip baixo freia muito (o drift viraria
  freio). `speedRetention` devolve essa fracao do modulo perdido para a frente; o modulo nunca
  passa do que era antes do passo (teste).
- `driftTime` conta a duracao do drift atual; a carga do miniturbo e acumulada em paralelo (secao abaixo).

Sem o botao, `driftAmount = 0` e o passo e identico ao de antes do drift.

### Drift por tipo (`KART_TYPES[tipo].drift`)

Cada tipo tem um bloco de **multiplicadores** sobre os numeros base de `DRIFT`/`MINITURBO`; `sport` e
`sedan` ficam todos em 1 (a fisica deles e identica a de antes dos novos tipos).

| multiplicador | usado em | sport | sedan | gol | ford |
|---|---|---|---|---|---|
| `gripScale` | `DRIFT.gripFactor` (< 1 = mais de lado) | 1 | 1 | 0.9 | 1.25 |
| `steerScale` | steerInner/Neutral/Outer (> 1 = arco mais fechado) | 1 | 1 | 1.1 | 0.9 |
| `chargeRate` | carga do miniturbo | 1 | 1 | 1.5 | 0.95 |
| `retentionScale` | `DRIFT.speedRetention` (resultado limitado a 1) | 1 | 1 | 1 | 1.25 |
| `minSpeedScale` | `DRIFT.minSpeed` (velocidade para entrar) | 1 | 1 | 0.7 | 1.1 |

Resultado medido (steer para dentro, a ~20 m/s, acelerando):

| | entra a (m/s) | deriva | raio | niveis do turbo (s) |
|---|---|---|---|---|
| sport | 8.0 | 35 graus | ~16 m | 0.85 / 1.70 / 2.80 |
| sedan | 8.0 | 28 graus | ~15 m | 1.05 / 2.27 / 3.83 |
| gol | 5.8 | 35 graus | ~13 m | ~0.7 / ~1.3 / ~2.2 |
| ford | 9.0 | 22 graus | ~19 m | ~1.2 / ~2.6 / ~4.2 |

O **gol** entra facil (a partir de ~6 m/s), vai de lado, fecha o arco e carrega o turbo rapido, mas
e o mais lento na reta. O **ford** e o mais rapido na reta, mas acelera devagar; no drift fica
estavel (pouca deriva, arco largo, mantem a velocidade) e carrega o turbo devagar: compensa o drift
longo e limpo. O grampo (raio ~14,6 m) pede freada para o ford.

### Numeros com o tuning atual (acelerando, ~1 s depois de entrar)

| | normal, steer = 1 | drift para dentro | drift neutro | drift contra-esterco |
|---|---|---|---|---|
| sport (~27 m/s) | deriva 4.5 graus, raio ~44 m | 35 graus, ~16 m | 28 graus, ~21 m | 17 graus, ~37 m |
| sedan (~24 m/s) | 3.8 graus, ~39 m | 28 graus, ~15 m | 21 graus, ~21 m | 12 graus, ~37 m |

Perda de velocidade no drift: < 1 m/s. Saida (soltar o botao): deriva < 3.5 graus em 0.4 s.

## Colisoes (`physics/collisions.js`)

Tudo no plano XZ, sem alocar. Cada kart e uma **capsula**: 2 circulos de raio `collisionRadius` em
`centro +- collisionHalfSpan * frente` (por tipo em `KART_TYPES`; sport 0,92 / 0,6 m, sedan 0,98 /
0,68 m). Um circulo so no centro deixaria o nariz entrar no rail numa batida de frente.

**Guard rail** (fim de `stepKart`, depois de mover):

```
para o circulo da frente e o de tras: offset = surfaceAt(centro do circulo).offset (com sinal)
pen = |offset| + raio - railOffset           (o maior dos 2)
se pen > 0:
  n = normal para dentro da pista (= -sinal(offset) * vetor esquerda do segmento)
  posicao += n * pen
  vn = v . n ; se vn < 0 (indo contra o rail):
    impulso = -(1 + wallRestitution) * vn ;  v += n * impulso      (quica um pouco)
    |v_tangencial| -= wallFriction * impulso  (sem inverter)       (atrito de Coulomb)
    se -vn >= minImpactSpeed: hitWall = true, impactSpeed = -vn
```

Raspar de lado (vn pequeno) quase nao perde velocidade e nao conta como batida; bater de frente
perde quase tudo. O tunel nao tem colisao propria: a parede fica atras do rail.

**Kart x kart** (`collideKarts`, depois do `stepKart` de todos, pares i < j em ordem fixa): dos 4
pares de circulos, o mais proximo define a normal; se sobrepostos, cada kart anda metade da
sobreposicao (massas iguais) e, se estiverem se aproximando, recebem o impulso
`j = (1 + kartRestitution) * |v_rel . n| / 2` em sentidos opostos (momento conservado). `hitKart` nos
dois se `|v_rel . n| >= minImpactSpeed`.

`hitWall`, `hitKart` e `impactSpeed` valem so no passo da batida (`clearImpacts` no inicio do passo).
Quem le: miniturbo e combo (zeram), pontuacao (penalidade).

A IA (docs/AI.md) usa a mesma fisica e o mesmo `KartInput`; nao ha nenhum parametro de fisica so dela.

Respawn nao e fisica: e regra de corrida em `race/respawn.js` (ver `docs/TRACK.md` e `DECISIONS`).

## Miniturbo (`physics/miniturbo.js`, numeros em `MINITURBO`)

**Carga:** a cada passo de drift, `charge += |deriva| * |v| * DT`, com deriva = `atan2(vL, vF)` (angulo
entre o nariz e a velocidade). Unidade: rad * m. Drift mais de lado e mais rapido carrega mais: curva
fechada (grampo) = turbo mais rapido; contra-esterco = mais lento; o sedan (deriva menor) carrega mais
devagar que o sport. Niveis: `thresholds = [9, 23, 41]` (azul, laranja, roxo); com o tuning atual o sport
no drift pleno chega em ~0,8 s / ~1,7 s / ~2,8 s e o sedan em ~1,1 s / ~2,3 s / ~3,8 s.

**A carga nao realimenta o drift:** so e lida ao terminar. Ate soltar, a trajetoria e identica a de
antes (teste confere), entao a sensacao do drift nao muda.

**Fim do drift** (em `updateDrift`, mesmas condicoes de antes):

| como terminou | resultado |
|---|---|
| soltou o botao (sem frear, no asfalto, vF >= `exitSpeed`) com carga >= nivel 1 | **boost** do nivel; `boostStarted = nivel` neste passo |
| soltou com carga 0 | sem boost |
| freou / saiu do asfalto / ficou abaixo de `exitSpeed` | cancela, sem boost |
| bateu (rail ou kart, impacto >= `minImpactSpeed`) | zera a **carga** na hora (`cancelMiniturbo`); o drift continua e recarrega do zero; um boost ja em andamento continua |

Em todos os casos a carga zera e `driftEnded = true` naquele passo (a pontuacao usa os dois eventos).

**Boost:** durante `boostTime` (`duration[nivel-1]`: 0,55 / 1,0 / 1,5 s) entra um empurrao extra no
longitudinal, com ou sem acelerador: `a += boostAccel[n] * max(0, 1 - (vF / (maxSpeed + speedBonus[n]))^2)`
(x `OFFROAD.accelFactor` na grama). O empurrao vai a zero em `maxSpeed + speedBonus`, e depois o arrasto
traz a velocidade de volta. Um boost fraco nao substitui um forte em andamento. Medido (acelerando,
sport/sedan): pico de +2 / +5 / +8 m/s acima da velocidade de cruzeiro nos niveis 1 / 2 / 3.

Estado em `KartState`: `miniturboCharge`, `miniturboLevel`, `boostLevel`, `boostTime`, e os eventos do
passo `boostStarted`, `driftEnded` (limpos por `clearStepEvents` junto com `hitWall`/`hitKart`).

**Visual** (`render/particles.js`, so le o estado): faiscas atras das rodas traseiras enquanto
`drifting && miniturboLevel >= 1`, na cor do nivel; chama no escapamento (atras da placa) durante o
boost. Pool unico de 900 pontos aditivos (ring buffer, sem alocar por frame), shader proprio com
tamanho/alfa por particula. `particles.clear()` apaga tudo (reiniciar a corrida).
