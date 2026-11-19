# Pista

Codigo: `src/track/`. Regra 5: tudo sai dos pontos de controle em `trackData.js`.

## Fluxo

```
trackData.js (pontos [x, z], largura, trecho do tunel)
  -> trackGeometry.buildTrackSamples()   CatmullRomCurve3 fechada, centripetal, amostras igualmente
                                         espacadas (~TRACK_GEN.sampleSpacing m) + curvatura
  -> trackMeshes.createTrackMeshes()     asfalto, zebras, guard rails, grama (+ UVs)
  -> tunnelMesh.createTunnel()           paredes + teto no trecho do tunel, luminarias, PointLights
  -> finishLine.createFinishLine()       faixa quadriculada em s = 0 + portico
  -> scenery.planScenery/createScenery   arvores, chevrons, cones, arquibancada (RNG com seed)
  -> trackLayout.createTrackLayout()     waypoints, checkpoints, respawns, grid (sem malha)
  -> trackQuery.createTrackQuery()       surfaceAt(x, z) -> asfalto/grama, s, offset (fisica, voltas, IA)
```

`TrackSamples` guarda arrays planos (`px, pz, tx, tz, lx, lz, dist, curvature`): tangente unitaria,
vetor "esquerda" = tangente girada +90 graus em Y = `(tz, -tx)` e curvatura com sinal (1/m, + =
esquerda). `samplePose(samples, s, lateral)` interpola uma pose (x, z, heading) em qualquer arco.

## Malhas (`trackMeshes.js`)

Todas sao faixas com (count + 1) linhas: a ultima repete a primeira em posicao, para o loop
fechar com UV continuo.

| malha | geometria | UV |
|---|---|---|
| asfalto | `asphaltColumns` colunas na largura, y = `asphaltY` | u 0..1 na largura, v = arco da central / tile (~12 m) |
| zebras | 1 faixa de `curbWidth` colada em cada borda | u 0..1, v = arco do meio da zebra / tile (~2 m: 1 bloco vermelho + 1 branco) |
| guard rails | 3 faces por lado (frente, topo, tras), face a `railOffset` do centro | u = posicao no perfil / perimetro, v = arco do meio do rail / tile (~2 m) |
| grama | plano unico cobrindo a caixa da pista + `grassMargin` | planar no mundo: u = x / `grassTile`, v = -z / `grassTile` |

- `offsetArcLength(samples, d)`: arco acumulado da linha deslocada `d` metros para a esquerda.
- `fitTileLength(L, nominal)`: tile real = `L / round(L / nominal)`, para a volta ter um numero
  inteiro de tiles. A linha de fechamento fica com v inteiro e, com `texture.repeat` inteiro, emenda
  com v = 0 sem salto.
- Triangulos orientados pela normal pedida (o builder confere no 1o quad e inverte se preciso).
- Distorcao conhecida: na borda a distancia `d` do centro a escala ao longo da pista e `1 - k*d`
  (grampo da pista de teste: 0,38 na borda interna). Ver `docs/DECISIONS.md`.
- Zebras sao so visuais (contam como grama em `surfaceAt`). Os **rails colidem** desde a entrega
  final: `physics/collisions.js` usa o `offset` e a normal (`lx`, `lz`) da consulta (ver PHYSICS.md).
- **Tunel** (`tunnelMesh.js`): no trecho `TrackData.tunnel` (arco em m). 6 faces em fita (paredes
  internas, teto, paredes externas, cobertura) + 3 quads em cada portal. Parede interna a
  `tunnel.wallOffset` (8,4 m, atras do rail). UV: v = arco da linha media da face / `tunnel.uvTile`
  (4 m), u = metros no perfil / 4 m (textura `concrete_color`/`concrete_normal`, 1 painel por tile).
  Luz: sombra do sol pelo teto/paredes, luminarias emissivas a cada `lampSpacing` e `lights` PointLights.
- **Linha de chegada** (`finishLine.js`): quad da largura do asfalto, `finishLine.length` m centrado em
  s = 0, 6 mm acima do asfalto com `polygonOffset`; portico com a viga quadriculada nas 2 faces.
- **Cenario** (`scenery.js`, constantes em `SCENERY`): `planScenery` e puro e deterministico (seed);
  arvores a mais de `treeMinOffset` da linha central e fora da arquibancada, chevrons por fora e cones
  por dentro das curvas com raio < `signMaxRadius`, arquibancada a esquerda da reta principal.

## Consulta de superficie

`surfaceAt(x, z, hint, out)` preenche `onAsphalt`, `index` (segmento), `lateral` (distancia ate a
linha central), `offset` (a mesma distancia com sinal, + = esquerda), `s` (arco da projecao no
segmento, em [0, L)) e `lx`, `lz` (vetor esquerda unitario do segmento = normal do rail). Distancia ate o segmento mais proximo da linha central. Busca local a partir do indice do
passo anterior (`state.trackIndex`, janela `TRACK_GEN.surfaceSearchWindow`); se a busca local
der "fora do asfalto", refaz a busca completa (evita minimo local errado perto de outro trecho).
Nao aloca nada.

## Dados de corrida (`trackLayout.js`, numeros em `TRACK_LAYOUT` e `GRID`)

| dado | como sai da spline |
|---|---|
| waypoints (160) | `samplePose` a cada L / 160 m na linha central + curvatura da amostra mais proxima (IA) |
| checkpoints (16) | arcos L * k / 16; o 0 e a linha de chegada (s = 0) |
| respawns | a cada ~`respawnSpacing` m (20), no centro, alinhados com a tangente |
| grid (4 vagas) | fileiras de 2 atras da linha: `firstRow` + fileira * `rowGap`, esquerda `stagger` m mais atras, `lateralOffset` do centro |
| tunel | arco e indices das amostras cobertas |

## Pista final (`FINAL_TRACK`)

25 pontos, ~1.230 m, largura 12 m, ~590 amostras. Sentido horario visto de cima, largada em s = 0
(1o ponto, sentido +Z):

| trecho | s aprox. (m) | raio minimo |
|---|---|---|
| reta principal (largada/chegada) | 1160 .. 150 | - |
| curva ampla a direita (~136 graus) | 150 .. 400 | ~55 m |
| 3 "S" encadeados (dir, esq, dir) | 420 .. 530 | 16-20 m |
| entrada e grampo de 180 graus (a esquerda) | 690 .. 770 | ~14,6 m (a mais fechada) |
| reta de volta + 2 curvas a direita para o leste | 770 .. 980 | ~23 m |
| reta de baixo com o tunel | 995 .. 1115 (tunel) | - |
| curva final para a reta | 1140 .. 1160 | ~33 m |

Testes em `tests/finalTrack.test.js`: comprimento, raio minimo > rail + 4 m, folga entre trechos
distantes, fita do rail sem dobrar, waypoints/checkpoints/respawns/grid, UV do tunel, cenario fora
da pista. A pista de teste (`TEST_TRACK`, 11 pontos, ~515 m) continua nos testes antigos.

## Respawn (`race/respawn.js`, numeros em `RESPAWN`)

Mesma regra para jogador e IA, aplicada pela simulacao (`race/raceSim.js`) depois da fisica:

- **progresso alcancado** = indice do ultimo ponto de respawn passado andando para frente; avancos de
  mais de `maxSkip` pontos de uma vez (atalho) e andar para tras nao mudam o indice;
- **gatilhos**: tecla `R` (pedido manual), fora do asfalto por `offTrackTime`, tentando andar sem sair
  do lugar por `stuckTime`, andando para tras ao longo da pista por `wrongWayTime`;
- o kart volta **parado** no ponto alcancado, com o heading da tangente; se outro kart estiver a menos
  de `clearRadius`, vai `sideOffset` m para um lado (ou o outro).

## Corrida: voltas, checkpoints, posicoes e fim (`race/`, numeros em `RACE`)

Codigo: `race/lapTracker.js` (voltas), `race/ranking.js` (posicoes), `race/race.js` (maquina de estados),
`race/raceSim.js` (simulacao sem DOM: fisica + IA + colisoes + respawn). Testes: `tests/race.test.js`.

### Voltas e checkpoints (por progresso na spline, nao por caixa de colisao)

Os 16 checkpoints sao arcos igualmente espacados (`TrackLayout.checkpoints`); o 0 e a linha de chegada
(s = 0). Cada kart tem um `LapTracker` que, a cada passo, olha o arco `s` que o respawn ja calcula:

- so conta o checkpoint **esperado** (`next`), cruzado **para frente** (andar para tras ou cruzar
  checkpoints fora de ordem nao conta);
- 1o cruzamento da linha (saindo do grid, que fica atras dela) = comeca a volta 1; cada cruzamento
  seguinte da linha, depois de passar por todos os checkpoints, completa uma volta; 3 voltas = fim;
- o instante do cruzamento e interpolado dentro do passo (tempo de volta exato, nao multiplo de 1/60);
- avanco de arco maior que `RACE.maxStepArc` (10 m) em um passo e descontinuidade (respawn, atalho):
  so ressincroniza, nao valida checkpoint. Quem leva um respawn para tras volta a passar pelos
  checkpoints ja validados sem que eles contem de novo;
- depois de terminar nao conta mais nada.

### Posicoes em tempo real

Ordem: quem terminou (pelo tempo de chegada) a frente; depois **(checkpoints validados, progresso no
trecho)** - os checkpoints validados ja carregam voltas e ultimo checkpoint, o progresso e a distancia
desde o ultimo validado; empate exato: quem validou o ultimo checkpoint antes; ultimo recurso: indice
do kart (deterministico). No grid a ordem sai da distancia ate a linha (progresso negativo): a pole
(vaga 0) largada na frente.

### Maquina de estados

```
menu --start()--> countdown (3, 2, 1) --VAI--> racing --jogador cruza a linha--> finished
  ^                                              |                                  |
  +----------- toMenu() -------------------- maxRaceTime ----- todos terminam / finishTimeout
                                                 v                                  v
                                              results <-----------------------------+
                                                 +--restart()--> countdown
```

- **Contagem:** `raceSim.locked`: todos os inputs saem zerados (jogador e IA) - ninguem se move antes do
  "VAI". 3 s (`countdownSeconds`), "VAI" fica `goDisplay` s na tela. O relogio da corrida (`state.time`,
  contador de passos) so anda depois do "VAI".
- **Pausa** (`togglePause`, Esc/P): congela tudo (contagem, corrida, bandeirada). A renderizacao usa
  `alpha = 1` quando nada avanca, para o kart nao vibrar entre 2 passos.
- **Bandeirada (`finished`):** o jogador cruzou a linha pela 3a vez. O kart dele passa a ser dirigido por uma
  IA (`attachDriver`), a corrida dos outros continua. Fecha quando todos terminam, em `finishTimeout`
  (30 s) depois da chegada do jogador, ou em `maxRaceTime` (420 s) se o jogador nunca terminar.
- **Classificacao final:** quem nao terminou recebe um tempo **estimado** = tempo atual + distancia que
  falta / velocidade media (piso `estimatedMinSpeed` 5 m/s), marcado `estimated`. Ordena por tempo de
  chegada. **Vitoria** = jogador em 1o; **derrota** = qualquer outra posicao (guarda a posicao).
  Tambem sai a **volta mais rapida** da corrida (kart, volta, tempo) e a melhor volta de cada um.
- **Reiniciar** (`restart`): `sim.reset()` volta karts, inputs, registros de respawn e IAs (recriadas
  com a mesma seed) ao grid, zera trackers/relogio/resultado: a nova corrida repete a anterior se os
  inputs forem os mesmos (teste). Nada e recriado (sem vazar memoria).
- Eventos por passo (`state.events`): `go`, `lap`, `finish` - o HUD, o placar e o replay leem daqui.

A interface (menu, HUD, resultado, replay) esta em `ui/` e `game.js`; ver `docs/DECISIONS.md` (2026-11-18, interface).
