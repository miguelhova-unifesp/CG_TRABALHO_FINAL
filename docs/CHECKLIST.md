# Checklist da entrega final

Cada requisito -> onde esta no codigo -> como foi verificado. No fim: o que **nao** foi feito ou foi feito
diferente do pedido, e os valores de sensacao para testar jogando. Estado: `npm run lint && npm run test &&
npm run build` passam (360 testes em 20 arquivos).

Legenda de verificacao: **T** = teste automatico em `tests/`; **N** = verificado no navegador (Chrome headless,
capturas de tela e leitura do estado); **J** = precisa ser testado jogando (sensacao).

## Requisitos da entrega (checklist do professor)

### Movimentacao e controles

| requisito | onde | verif. |
|---|---|---|
| controles da jogabilidade | `core/input.js` (W/A/S/D e setas, Espaco, R, C, Esc/P, Enter, gamepad); tela "Controles" em `ui/menu.js` | T `input.test.js`, N |
| movimentacao do kart do jogador | `physics/kartPhysics.js` (`stepKart`): motor, freio, re, aderencia lateral, esterco, grama | T `physics.test.js` |
| acelerar, frear/re, esterçar | `physics/kartPhysics.js`, `core/input.js` | T |
| drift | `physics/kartPhysics.js` (`updateDrift`, aderencia baixa, lado travado, rampas); `docs/PHYSICS.md` | T `physics.test.js`, J |
| miniturbo/boost | `physics/miniturbo.js` + empurrao em `kartPhysics.js`; faiscas e chama em `render/particles.js`; barra no HUD | T `miniturbo.test.js`, `particles.test.js`, N, J |
| respawn | `race/respawn.js` (tecla `R` e automatico), integrado em `race/raceSim.js` | T `collisions.test.js` |
| trocar camera | `C` em `game.js`; 1a pessoa em `render/camera.js` (`createFirstPersonCamera`) + `kart/kartModel.js` (`setCockpitView`) | T `cameras.test.js`, N |
| pausar | `Esc`/`P` -> `race/race.js` (`togglePause`); sobreposicao em `ui/hud.js`; pausa sozinha com a aba em 2o plano | T `race.test.js`, N |
| controles respondendo bem | rampa de esterco so fora do drift (`INPUT.steerRampTime`), passo fixo de 60 Hz com render interpolado | T `input.test.js`, J |

### Interacoes e regras

| requisito | onde | verif. |
|---|---|---|
| kart x cenario: rails | `physics/collisions.js` (`collideWithRails`, usa o `offset` da `track/trackQuery.js`) | T `collisions.test.js` |
| kart x cenario: grama | `OFFROAD` em `config/tuning.js`, `kartPhysics.js` (menos motor/aderencia, mais arrasto) | T `physics.test.js` |
| kart x cenario: tunel | `track/tunnelMesh.js` (a parede fica atras do rail, que ja colide); camera de TV segue por tras la dentro | T `finalTrack.test.js`, N |
| kart x cenario: checkpoints | `race/lapTracker.js` (por arco na spline, em ordem) | T `race.test.js` |
| kart x kart | `physics/collisions.js` (`collideKarts`: capsulas, separacao + impulso, ordem fixa) | T `collisions.test.js` |
| deteccao de colisao/proximidade | capsulas no plano XZ; IA usa proximidade (`ai/aiDriver.js`, desvio) | T `collisions.test.js`, `ai.test.js` |
| regras: 3 voltas | `race/lapTracker.js`, `RACE.laps`; volta 1 comeca ao cruzar a linha | T `race.test.js` |
| regras: checkpoints | 16 checkpoints (`track/trackLayout.js`), so o esperado e para a frente conta; atalho/re/respawn nao contam | T `race.test.js` |
| regras: posicoes | `race/ranking.js`, `race/race.js` (tempo real, desempate deterministico) | T `race.test.js` |
| consequencias: perde combo/turbo ao bater | `physics/collisions.js` -> `cancelMiniturbo`; `race/score.js` zera o combo | T `miniturbo.test.js`, `score.test.js` |
| consequencias: penalidade fora da pista | `race/score.js` (`offTrackPerSecond`); menos aceleracao/aderencia em `kartPhysics.js` | T `score.test.js` |
| consequencias: respawn | `race/respawn.js`: tecla `R`, ou automatico (fora do asfalto, preso, contramao) | T `collisions.test.js` |

### Pontuacao

| requisito | onde | verif. |
|---|---|---|
| coerente com o objetivo | posicao (1000/600/350/150), volta mais rapida (+200), drift com combo, penalidades: `race/score.js`, `docs/SCORING.md` | T `score.test.js` |
| atualizada durante a partida | `race/race.js` atualiza a cada passo; eventos por `race.on()` | T `score.test.js` |
| visivel no HUD | `ui/hud.js` (pontos, combo, drift em andamento) e popup "+174 DRIFT x3" | N |
| detalhada no fim | `race/score.js` (`finalizeScore`) -> `ui/results.js` (por categoria) | T, N |

### Objetivo e conclusao

| requisito | onde | verif. |
|---|---|---|
| vitoria (1o) / derrota (posicao) | `race/race.js` (`finalize`), `ui/results.js` | T `race.test.js`, N |
| bandeirada + tela de resultado | fase `finished` -> replay -> `results`; `ui/hud.js` ("BANDEIRADA!"), `ui/results.js` | T, N |
| reiniciar a partida | `race.restart()` (grid, voltas, relogio, placar, particulas, replay) sem recarregar a pagina; "Menu" descarta e recria os karts (`dispose`) | T `race.test.js`; N (memoria da GPU constante em 3 reinicios + 2 menus + 4 sessoes) |

### Extras da entrega final

| requisito | onde | verif. |
|---|---|---|
| IA dos 3 adversarios competindo | `ai/aiDriver.js`, `AI_PROFILES`; `docs/AI.md` | T `ai.test.js` (3 voltas sem respawn, em todos os tipos e perfis) |
| menu para comecar e escolher o carro | `ui/menu.js`, preview 3D em `game.js`, barras de `ui/carInfo.js` | T `uiHelpers.test.js`, N |
| 2 carros novos (`gol` e `ford`) | `kart/kartShapes.js`, `KART_TYPES` em `config/tuning.js` | T `kartTypes.test.js`, `kartUV.test.js`, N |
| mapa final | `track/trackData.js` (`FINAL_TRACK`), `track/*` | T `finalTrack.test.js`, N |

## O que o enunciado pediu, por secao

| secao | resultado | principais arquivos |
|---|---|---|
| 1. Mapa | feito: ~1.232 m, 25 pontos, reta, curva ampla, "S", grampo de 180 graus, tunel, curva final; 160 waypoints, 16 checkpoints, respawns, chegada, cenario com seed; rails sem dobrar (teste) | `track/trackData.js`, `trackLayout.js`, `tunnelMesh.js`, `finishLine.js`, `scenery.js` |
| 2. Colisoes e interacoes | feito | `physics/collisions.js`, `race/respawn.js`, `race/lapTracker.js` |
| 3. Miniturbo | feito: 3 niveis, boost ao soltar, faiscas e chama; **nenhum valor de `DRIFT` mudou** | `physics/miniturbo.js`, `render/particles.js` |
| 4. Mais 2 carros | feito: 4 tipos com drifts diferentes; UV/atlas/testes e CLAUDE.md atualizados | `kart/kartShapes.js`, `config/tuning.js` |
| 5. IA | feito: perseguicao pura, velocidade por curvatura, drift, 3 personalidades, desvio, recuperacao | `ai/aiDriver.js`, `docs/AI.md` |
| 6. Corrida e regras | feito: estados, contagem, grid 2x2, voltas, posicoes, vitoria/derrota, fim com estimativa | `race/race.js`, `lapTracker.js`, `ranking.js` |
| 7. Pontuacao | feito (`docs/SCORING.md` escrito) | `race/score.js` |
| 8. Menu, HUD e telas | feito: menu, HUD com mini-mapa, resultado, recorde no `localStorage`, replay | `ui/`, `game.js`, `race/records.js`, `race/replay.js` |
| 9. Controles | feito: `C` camera, `Esc`/`P`, `Enter`, `R`, rampa de esterco, gamepad; tecla do debug movida para `I` | `core/input.js`, `render/camera.js` |
| 10. Modelo extra | feito: aerofolio, escapamento, coluna, volante, bracos; roll/pitch, volante, bracos e cabeca animados | `kart/kartModel.js`, `kartAnimation.js`, `kartRig.js` |
| Documentacao | feito: `AI.md` e `SCORING.md` escritos; `TRACK.md`, `PHYSICS.md`, `TUNING.md`, `KART_MODEL.md`, `DECISIONS.md`, README e CLAUDE.md atualizados | `docs/`, `README.md`, `CLAUDE.md` |

## Regras de arquitetura (continuam valendo)

1. Passo fixo de 60 Hz: `core/loop.js`; `physics/`, `ai/`, `race/`, `track/` nao usam relogio (ESLint). **OK**
2. Fisica propria: nenhuma engine na `package.json`. **OK**
3. Fluxo em uma direcao; `kart/` so le o estado (teste confere que nada e escrito). **OK**
4. IA = jogador: so escreve `KartInput`; `src/ai/` nao pode importar `physics/` nem `three` (ESLint, verificado). **OK**
5. Pista da spline: tudo gerado dos 25 pontos de controle. **OK**
6. Determinismo: RNG com seed (`core/rng.js`); mesma configuracao = mesma corrida (testes de fisica, IA, corrida, pontuacao). **OK**
7. Numeros em `config/tuning.js`, agrupados e com unidade. **OK** (ver "Valores de sensacao" abaixo)
8. Um modelo, quatro karts: sem `.glb`/`.obj`; variacao por dados. **OK**
- Sem `new Vector3()` no loop de fisica/IA: temporarios reutilizados. **OK**
- `dispose()` do que e recriado (karts, texturas de capacete/numero, particulas, buffer do replay, materiais do modo debug). **OK**

## O que NAO foi feito, ou foi feito diferente do pedido

1. **Replay: termina na bandeirada, nao nos "ultimos ~10 s antes do resultado" literais.** O buffer e circular de
   10 s, mas a gravacao para 2,5 s depois que o jogador cruza a linha. Motivo: o resultado so aparece depois de os
   adversarios terminarem (ate 30 s) e o replay mostraria os adversarios, nao a chegada do jogador. Registrado em
   `DECISIONS.md`; e so `REPLAY.tail`. Quem nao terminou (tempo maximo) vai direto ao resultado.
2. **Gamepad: implementado, mas nunca testado com um controle fisico.** So o mapeamento (analogico, gatilhos,
   zona morta) esta coberto por teste (`input.test.js`); foi pedido como opcional.
3. **A interface (DOM/CSS) nao tem teste automatico.** Os testes cobrem a logica por tras (barras do menu, mini-mapa,
   formatacao, entradas do grid, recordes, replay). A UI foi verificada no Chrome headless com capturas de tela, o
   que achou 5 erros reais (preview borrado, escurecimento do menu sobre o preview, camera de TV atras da parede do tunel, bracos como hastes e com a textura errada), todos
   corrigidos. Nao foi testada em outros navegadores, em tela touch nem em uma GPU real (so renderizacao por
   software), entao **o desempenho (fps) em hardware real nao foi medido**.
4. **Numero de nos do kart: 21, nao ~16.** A proposta fala em ~16; o numero depende de contar o volante e cada braco
   como um no (`KART_MODEL.md`).
5. **A IA nao usa a linha de corrida otima** (fora-dentro-fora): segue o centro com um desvio lateral fixo. Ela nao
   segura o drift alem da curva para chegar ao nivel 3 do miniturbo, e o `ford` nunca chega ao turbo nos drifts rasos
   dela. Entre adversarios acontecem toques (1-6 por corrida nos testes): ela desvia, mas nao "negocia".
6. **O grampo em drift e facil:** os 4 tipos o fazem em drift a ~27 m/s e quem derrapa ganha ~10 m/s de quem freia, porque
   a fisica do drift quase nao perde velocidade (`speedRetention`). E consequencia da fisica entregue antes, nao foi
   ajustada. Se ficar facil demais: `DRIFT` (`speedRetention`, `steerInner`) ou o raio do grampo em `trackData.js`.
7. **Primeira pessoa:** os bracos ficam grandes na tela porque a camera esta colada no capacete (ajuste:
   `FIRST_PERSON.eyeAboveHead`). A camera nao rola junto com o chassi.
8. **Fora de escopo (nao pedido):** audio, multijogador, salvar/compartilhar replay, ranking online, touch. Os recordes
   ficam so no `localStorage` do navegador (se estiver bloqueado, valem so na sessao e a tela avisa).
9. **Commits:** nenhum commit foi feito pelo assistente (regra do projeto); o historico e o de voces.
10. A `TEST_TRACK` (pista de teste de 11 pontos) continua em `trackData.js` so para os testes antigos.

## Valores de sensacao para testar jogando

Nada abaixo e verificavel so por teste; todos estao em `src/config/tuning.js` (explicados em `docs/TUNING.md`).
**Nenhum valor de `DRIFT`, `STEERING` ou `PHYSICS` foi alterado** nas fases 1 a 10.

| sistema | blocos/valores | o que observar |
|---|---|---|
| esterco do teclado | `INPUT.steerRampTime` (0,12 s; so fora do drift) | esterco mole demais/duro demais fora do drift; o drift deve estar igual ao de antes |
| colisoes | `COLLISION.wallRestitution/wallFriction/kartRestitution/minImpactSpeed`, capsulas em `KART_TYPES` | rail quica demais? kart parece entrar no rail? |
| respawn | `RESPAWN.offTrackTime/stuckTime/wrongWayTime` | tempos ate o respawn automatico |
| miniturbo | `MINITURBO.thresholds/duration/boostAccel/speedBonus`, `PARTICLES` | quanto leva cada nivel; o "chute" do boost (nivel 1 pode parecer fraco) |
| carros | `KART_TYPES.gol` e `.ford` (3 parametros + `drift`) | cada um tem "drift diferente"? (`chargeRate` do ford, `minSpeedScale` do gol) |
| IA | `AI_PROFILES` (`topSpeed`, `cornerMargin`, `drift`...), `AI` | dificuldade; se bater no rail em drift, baixar `AI.driftCurvatureScale` |
| corrida | `RACE` (`playerSlot` = vaga 1, tempos da contagem e do fim) | largar em 2o esta bom? |
| pontuacao | `SCORE` (`driftRate`, `maxCombo`, multas, tabela) | o drift vale tanto quanto ganhar? |
| animacao | `KART_ANIM` (`rollGain`, `pitchGain`, `headMax`...), `KART_RIG` | roll/pitch exagerado ou imperceptivel |
| camera/replay | `FIRST_PERSON`, `TV`, `REPLAY.tail` | enquadramento da camera de TV e da 1a pessoa |

## Como conferir tudo

```bash
npm install
npm run lint && npm run test && npm run build   # 360 testes
npm run dev                                      # jogar (http://localhost:5173)
npm run textures && npm run uv-layouts           # regenera as PNG e os layouts UV (deterministicos)
```
