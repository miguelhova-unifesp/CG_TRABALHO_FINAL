# Decisoes de design

Formato: data - decisao - motivo.

## 2026-10-29 - 2 tipos de carcaca, 1 hierarquia

**Decisao:** os karts "sport" (baixo, traseira arredondada, cabine recuada) e "sedan" (alto,
quadrado, cabine centralizada) usam exatamente a mesma arvore de 15 nos (`src/kart/kartModel.js`).
O que muda por tipo e so o perfil lateral da carcaca/cabine e algumas medidas
(`src/kart/kartShapes.js`); entre-eixos vem de `KART_TYPES` em `tuning.js`. Cor e numero sao
por instancia (regra 8).

> **Atualizado (2026-11-18):** a arvore passou a ter 21 nos e os tipos sao 4 (sport, sedan, gol, ford); ver as entradas "Tipos gol e ford" e "Modelo extra".

**Motivo:** a animacao procedural, a camera e a fisica podem tratar qualquer kart igual
(mesmos nomes de nos, mesmos pivos). Trocar o tipo e trocar dados, nao codigo.

## 2026-10-29 - Frente = +Z local, +X local = esquerda

**Decisao:** confirmado frente = +Z. `heading` e a rotacao em +Y (positivo vira a esquerda).
`KartInput.steer = +1` e direita, entao direita gera yaw negativo.

**Motivo:** e a convencao do `Object3D.lookAt` do three (objetos nao-camera apontam +Z para o
alvo) e `rotation.y = heading` leva +Z para `(sin h, 0, cos h)` sem sinais extras. A
consequencia (+X = esquerda, por ser sistema destro com Y para cima) fica documentada para
ninguem inverter a direcao por engano.

## 2026-10-29 - Aderencia lateral como UM parametro (decaimento exponencial)

**Decisao:** a cada passo, a velocidade lateral do kart e multiplicada por `exp(-lateralGrip * DT)`.
Sem modelo de pneu (slip angle, Pacejka).

**Motivo:** um numero so (1/s) controla "quanto o kart escorrega", e independe do passo. O drift
vai funcionar baixando esse numero; a grama ja faz isso com `OFFROAD.gripFactor`.

## 2026-10-29 - Rodas fora do no chassis

**Decisao:** as rodas sao filhas de `root`, irmas de `chassis`.

**Motivo:** quando o chassi ganhar rolagem/arfagem procedural, a carcaca inclina e as rodas
continuam no chao.

## 2026-11-05 - Texturas geradas por script deterministico (nao CC0)

**Decisao:** todas as texturas PNG de `public/textures/` saem de `scripts/generate-textures.js`
(`npm run textures`), com ruido de valor periodico e o `createRng` de `core/rng.js` com seed fixa.
`pngjs` entrou como devDependency so para gravar/ler PNG nos scripts.

**Motivo:** origem e licenca triviais de documentar (feitas no projeto), mesmo arquivo em qualquer
maquina (2 execucoes dao PNGs identicos byte a byte), e o atlas do kart pode ser desenhado
exatamente sobre os retangulos de `kart/kartUV.js` (um layout so para UV e desenho).

## 2026-11-05 - UV da pista por comprimento de arco, com tile inteiro na volta

**Decisao:** em cada faixa gerada da spline, `u` vai de 0 (borda esquerda) a 1 (direita) e
`v = s / tile`, sendo `s` o arco acumulado da linha media *daquela faixa* (centro para o asfalto,
meio da zebra, meio do rail). O tile e ajustado para `L / round(L / nominal)`: a linha de
fechamento tem `v` inteiro e, com `texture.repeat` inteiro, emenda com `v = 0` sem salto.
Asfalto com 4 colunas na largura (`TRACK_GEN.asphaltColumns`).

**Motivo:** `v` por parametro da curva (t) esticaria a textura conforme o espacamento dos pontos de
controle; por arco a densidade ao longo do tracado e constante. Faixa de largura constante numa
curva nao desenrola sem distorcao: a borda a distancia `d` do centro fica com escala `1 - k*d`
(no grampo de raio 9,7 m: 38% na borda interna, 162% na externa). Dar a cada borda o seu proprio
arco evitaria isso mas cisalharia a textura ate `2*pi*largura` (~75 m) por volta. Aceitamos o
fator `1 - k*d` (invisivel no asfalto isotropico, visivel no checker) e documentamos. As colunas
reduzem a "dobra" da interpolacao afim em quads trapezoidais nas curvas fechadas.

## 2026-11-05 - Um atlas para o kart, tingido pela cor do material

**Decisao:** `kart_atlas.png` (1024x1024) tem um retangulo por peca (`ATLAS_RECTS`). A carcaca usa
projecao em caixa por triangulo (eixo dominante da normal) a 256 px/m nas 3 projecoes; pneu,
capacete, torso e cabeca remapeiam o UV parametrico da primitiva para o seu retangulo. As areas
pintaveis sao claras e o `MeshStandardMaterial.color` de cada kart multiplica o atlas. 8 px de
margem entre pecas, preenchida com a propria borda (ou com o lado oposto, nas pecas que dao a volta).

**Motivo:** regra 8 (uma geometria, uma textura para os 4 karts); a variacao continua sendo so cor e
numero. Densidade fixa em px/m = mesmo detalhe em qualquer peca da carcaca, nos 2 tipos. A banda
tem um numero inteiro de garras (`TREAD_LUGS`) para a emenda do cilindro ser continua.

## 2026-11-05 - Zebras e guard rails so visuais

**Decisao:** zebras (1 m, coladas na borda) e guard rails (face a 7,5 m do centro, 0,8 m de altura)
sao malhas geradas da spline, sem efeito na fisica: a zebra conta como grama em `surfaceAt`, e o
rail nao colide.

> **Revisado (2026-11-18):** o guard rail passou a colidir; so a zebra continua visual. Ver "Colisao por capsula".

**Motivo:** esta entrega e de texturas; colisao e zebra com aderencia propria sao escopo de
`physics/`. Os 7,5 m cabem no grampo (raio 9,7 m) sem a fita dobrar - o teste confere isso.

## 2026-11-05 - Modo de demonstracao so troca materiais no render

**Decisao:** `render/demoMode.js` escuta T/L/C/V/H e so troca `material.map` (checker),
`mesh.material` (espelho `MeshBasicMaterial`) e a camera usada no `renderer.render`. As luzes da
entrega de iluminacao nao mudaram: a sombra continua seguindo o jogador.

**Motivo:** nao tocar em physics/ai/race nem no determinismo; o modo e removivel sem efeito no jogo.

## 2026-11-11 - Modo debug desligado por padrao, teclas em tuning.js

**Decisao:** o modo de demonstracao de texturas virou "modo debug": comeca desligado
(`DEBUG_VIEW.enabledByDefault = false`), liga com `` ` `` ou `?debug` na URL, e todas as teclas
ficam em `DEBUG_VIEW.keys`. Desligar o modo restaura texturas, luzes e camera.

**Motivo:** o jogo normal nao deve ter painel nem teclas extras ativas; para o relatorio basta uma
tecla. Teclas configuraveis num lugar so (regra 7), sem conflito com W/A/S/D, setas, Espaco e R.

## 2026-11-11 - Liga/desliga de cada luz por light.visible

**Decisao:** `createLights` passou a devolver `hemi` e `sun`; o modo debug alterna
`light.visible`. Nenhum parametro de luz mudou.

**Motivo:** o three tira luzes invisiveis do calculo (e o sol invisivel tambem para de gerar
sombra), entao da para comparar a contribuicao de cada luz sem criar/remover objetos nem tocar na
configuracao da entrega de iluminacao.

## 2026-11-11 - "Sem textura" usa cor lisa aproximando a media da textura

**Decisao:** a tecla `M` tira `map`, `normalMap` e `roughnessMap` e troca a cor do material por
`userData.untexturedColor` (tabela `UNTEXTURED_COLOR` em `render/materials.js`; pintura e capacete
usam a cor do kart). No xadrez de UV a cor vai para branco.

**Motivo:** varios materiais tem `color` branca e a cor vem toda da textura (pneu, macacao, zebra);
sem textura ficariam brancos e a comparacao "com x sem textura" mediria a cor, nao a textura. No
xadrez, a tinta do kart escurecia as celulas e atrapalhava ler os numeros.

## 2026-11-11 - Capacete com UV proprio e CanvasTexture por kart

**Decisao:** o capacete saiu do atlas: usa o UV parametrico da esfera e um material proprio por
kart com `createHelmetTexture` (cor do kart, faixa de corrida, numero nos lados e na nuca). Canvas
de 512 x 200 px (`HELMET_TEXTURE_SIZE`), proporcao = volta no equador / arco do topo a borda.
A posicao de frente/lados/nuca no UV (`HELMET_LAYOUT`) e testada contra a geometria.

**Motivo:** pedido da entrega (desenho por kart). Continua valendo a regra 8: mesma geometria para
todos, so o desenho do canvas muda, como a placa de numero. Com texel quadrado no equador o numero
nao sai achatado; perto do topo a longitude comprime (inevitavel numa esfera), por isso la so ha
faixas ao longo dos meridianos.

## 2026-11-11 - Relevo do pneu no layout do atlas

**Decisao:** `kart_atlas_normal.png` e `kart_atlas_roughness.png` tem o mesmo layout do atlas, com
relevo/rugosidade so nos retangulos `tread` e `hub` (resto plano, rugosidade 1). So os materiais do
pneu usam esses mapas. Gerados sem ruido, a partir da mesma geometria do desenho de cor.

**Motivo:** o pneu ja le o atlas, entao os mapas reaproveitam os UVs sem textura nova por peca. O
relevo das garras deixa a roda girando visivel com o sol de lado. A pintura continua lisa de
proposito (carro de brinquedo estilizado).

## 2026-11-11 - Layout UV exportado no navegador, alem do script Node

**Decisao:** `render/uvLayout.js` desenha os triangulos de cada malha no espaco UV, sobre a propria
textura, num canvas com a proporcao real em metros; o painel (`U`) baixa cada um como PNG. O
`scripts/export-uv-layouts.js` continua gerando as imagens de `docs/img/`.

**Motivo:** a apresentacao pede mostrar as coordenadas UV dentro do jogo, incluindo o capacete (que
so existe como CanvasTexture no navegador). O script continua util para o relatorio sem abrir o jogo.

## 2026-11-11 - Sem tunel nesta entrega

**Decisao:** nao foi criado tunel. A interacao luz x textura e mostrada com os toggles de cada luz,
o guard rail metalico e a sombra dos karts no asfalto.

> **Revisado (2026-11-18):** a entrega final tem tunel. Ver "Tunel: decisao 'sem tunel' de 2026-11-11 revista".

**Motivo:** o tunel e uma malha nova gerada da spline (escopo de pista), fora do que esta entrega
pede; decisao do grupo.

## 2026-11-11 - Drift arcade por aderencia baixa, lado travado

**Decisao:** o drift (Espaco + direcional) baixa a aderencia lateral (`DRIFT.gripFactor`, com rampa
de entrada/saida em `driftAmount`), trava o lado na entrada (`driftDir`) e troca a direcao por 3
angulos fixos (dentro/solto/contra) sem queda com a velocidade. Parte do modulo da velocidade que a
aderencia tiraria volta para a frente (`speedRetention`). Cancela ao soltar, frear, sair do asfalto
ou ficar abaixo de `exitSpeed`; um novo drift exige soltar e apertar o botao (`driftLatch`).

**Motivo:** segue a decisao de 2026-10-29 (drift = baixar `lateralGrip`), sem modelo de pneu. Lado
travado + direcional so abrindo/fechando e o controle classico de kart arcade: da para segurar o
drift a curva toda sem rodar. Sem `speedRetention` o grip baixo matava a velocidade lateral e o drift
virava freio (~10 m/s^2 de perda nas simulacoes). A rampa evita o "tranco" da saida. Com o botao
solto `driftAmount = 0` e a fisica e identica a anterior. `driftTime` fica no estado para o
miniturbo. Tudo em `KartState`, deterministico (teste de replay com drift).

## 2026-11-11 - Contra-direcao visual das rodas no drift

**Decisao:** no drift as rodas da frente mostram o angulo de deriva (apontam para a velocidade) em
vez da direcao fisica, que aponta para dentro da curva. Mistura por `driftAmount`, limite em
`STEERING.maxSteer`. Rodas de tras com giro extra (`KART_ANIM.driftWheelspin`). `model.anim.wheelSpin`
virou `frontSpin` e `rearSpin`.

**Motivo:** o `steerAngle` do estado e o da bicicleta cinematica do drift (para dentro); mostrado
direto, o kart parece "virar contra" a derrapagem. Contra-direcao e o que se espera ver num drift.
Calculado so a partir do estado (regra 3, teste confere que nada e escrito); `driftAmount` ja tem a
rampa de entrada/saida, entao a roda nao "pula". O limite reaproveita a direcao maxima normal, que ja
era o maior angulo visual do pneu sem atravessar a carcaca.


## 2026-11-18 - Pista final: 25 pontos, ~1.230 m, grampo como curva mais fechada

**Decisao:** `FINAL_TRACK` (`track/trackData.js`) substitui a pista de teste no jogo: reta principal
de ~150 m (largada/chegada no 1o ponto, s = 0), curva ampla a direita (raio ~55 m), 3 "S" encadeados
(raio 16-20 m), grampo de 180 graus (raio ~14,6 m), reta de volta, tunel na reta de baixo e curva final
para a reta principal. `TEST_TRACK` continua no arquivo para os testes antigos. Amostras pela distancia
(`TRACK_GEN.sampleSpacing = 2.1 m`, ~590 na pista final) em vez de numero fixo.

**Motivo:** o tracado da proposta. O grampo e a curva mais fechada para ser "a" curva de drift; os S
ficam com ~20 m de raio ou menos para exigir drift ou freio. Testes conferem raio minimo > rail + 4 m
(fita do rail nao dobra) e folga > 2 x (parede do tunel) + 4 m entre trechos distantes (rails nao se
cruzam). Com amostras a ~2 m, a malha e a consulta de superficie tem a mesma resolucao da pista de teste.

## 2026-11-18 - Tunel: decisao "sem tunel" de 2026-11-11 revista

**Decisao:** a entrega final tem tunel (`track/tunnelMesh.js`), gerado da spline no trecho
`FINAL_TRACK.tunnel = [995, 1115] m`: paredes internas/externas, teto, cobertura e portais, com UV por
comprimento de arco como as outras faixas (v = arco da linha media da face / 4 m, u = metros no
perfil / 4 m) e uma textura de concreto nova (gerada por script, paineis de 4 x 4 m). Iluminacao: o
teto e as paredes projetam a sombra do sol, luminarias emissivas a cada 10 m no teto e 4 `PointLight`
sem sombra com `distance` de 18 m. O rail continua dentro do tunel (a parede fica 0,9 m atras dele).

**Motivo:** a proposta promete o tunel e a entrega final pede. Emissivo nao custa luz; poucas
PointLights com alcance curto iluminam os karts la dentro sem clarear a grama do lado de fora. A
colisao (proxima fase) e a do rail, que esta na frente da parede, entao o tunel nao precisa de fisica
propria.

## 2026-11-18 - Dados de corrida por comprimento de arco

**Decisao:** `track/trackLayout.js` gera, so a partir das amostras: 160 waypoints igualmente espacados
na linha central (com curvatura), 16 checkpoints (o 0 e a linha de chegada em s = 0), pontos de
respawn a cada ~20 m e o grid 2 x 2 escalonado atras da linha. A consulta de superficie
(`trackQuery.surfaceAt`) passou a devolver tambem `offset` (distancia com sinal, + = esquerda) e `s`
(posicao em arco), sem alocar.

**Motivo:** tudo que depende da pista (voltas, ranking, respawn, colisao com o rail, IA) usa o mesmo
par (s, offset), calculado uma vez por passo. Checkpoint por arco nao precisa de caixa de colisao e nao
falha com kart rapido.

## 2026-11-18 - Cenario procedural com InstancedMesh e seed

**Decisao:** `track/scenery.js` separa `planScenery` (puro, `createRng(SCENERY.seed)`, testado) de
`createScenery` (malhas). Arvores low poly sorteadas fora de `treeMinOffset`, chevrons por fora e cones
por dentro de cada curva com raio < 22 m (apice = maior curvatura do trecho), arquibancada de degraus
ao lado esquerdo da reta. Arvores, placas e cones sao `InstancedMesh` (1 draw call por tipo).

**Motivo:** "sem modelos externos" e "pista vem da spline": o cenario tambem acompanha a pista se os
pontos mudarem. 260 arvores em draw calls separados custariam mais que o resto da cena.

## 2026-11-18 - Colisao por capsula, rail por offset da pista, atrito de Coulomb

**Decisao:** cada kart e uma capsula (2 circulos, medidas em `KART_TYPES`). O rail usa o `offset` com
sinal que a consulta da pista ja calcula (nada de malha de colisao): penetracao = |offset| + raio -
`railOffset`. Resposta: separa, reflete a velocidade normal com restituicao 0,25 e tira da tangencial
`wallFriction x impulso`. Kart x kart: par de circulos mais proximo, separacao meio a meio e impulso com
restituicao (massas iguais), pares em ordem fixa. Batida so "conta" (`hitWall`/`hitKart`) com
velocidade normal >= 2 m/s. Isto revisa "Zebras e guard rails so visuais" (2026-11-05): o rail colide,
a zebra continua visual.

**Motivo:** o kart tem ~3 m x 1,9 m; um circulo so ou deixaria o nariz entrar no rail ou bateria de
lado longe dele. Com o atrito proporcional ao impulso, raspar o rail num angulo raso quase nao freia
(da para "encostar" no rail numa curva) e bater de frente perde quase toda a velocidade - a regra
"bater custa caro" sem um numero de perda fixo. O limiar evita zerar combo/turbo em raspadas.

## 2026-11-18 - Respawn e regra de corrida, igual para jogador e IA

**Decisao:** respawn fica em `race/respawn.js`, nao no `KartInput`: tecla `R` (pedido manual) ou
automatico (fora do asfalto 4 s, preso 3 s, para tras 2,5 s), sempre para o ultimo ponto de respawn
**ja alcancado** (so avanca para frente e no maximo 3 pontos de uma vez). A IA nunca pede respawn:
se ficar presa, tenta sair com inputs e a regra automatica a recoloca, como faria com o jogador.
`race/raceSim.js` e a simulacao sem DOM (fisica + colisoes + regras) usada pelo jogo e pelos testes.

**Motivo:** regra 4 (a IA so produz `KartInput`) sem acrescentar um campo de "teleporte" ao input. O
limite de avanco impede que um atalho ou um empurrao "alcance" pontos a frente. Simulacao headless =
o teste da IA completando 3 voltas e o de determinismo rodam exatamente o codigo do jogo.

## 2026-11-18 - Miniturbo: carga por deriva x velocidade, boost como empurrao extra

**Decisao:** a carga e `|deriva| * |v| * DT` durante o drift (3 limiares), lida so ao terminar o drift.
Soltar o botao andando normal com carga >= nivel 1 = boost (duracao e forca por nivel); frear, sair do
asfalto ou cair abaixo de `exitSpeed` cancela; bater zera a carga (o drift continua). O boost entra no
longitudinal como `boostAccel * (1 - (vF / (maxSpeed + speedBonus))^2)`, com ou sem acelerador, sem
mexer em aderencia, direcao ou na rampa do drift. Eventos por passo (`boostStarted`, `driftEnded`)
para a pontuacao e as particulas.

**Motivo:** o drift e a mecanica central: como a carga nunca volta para a fisica, a sensacao do drift
e a mesma de antes (teste compara a trajetoria com e sem carga). Deriva x velocidade premia o drift
bem feito (curva fechada, rapido) sem um cronometro fixo, e da ao sport e ao sedan ritmos diferentes
sem parametro extra. O empurrao que cai a zero em `maxSpeed + speedBonus` evita velocidade infinita e
deixa o arrasto devolver o kart ao normal sem um "corte" brusco. Soltar frenando cancela: frear nao
pode ser a forma barata de "guardar" o turbo.

## 2026-11-18 - Particulas: um pool de pontos aditivos com shader proprio

**Decisao:** `render/particles.js` usa um unico `Points` (900 particulas, ring buffer) com
`ShaderMaterial` (tamanho e alfa por particula, brilho aditivo, ponto redondo suave), em vez de sprites
ou malhas por faisca. Faiscas na cor do nivel nas 2 rodas traseiras; chama atras da placa no boost.

**Motivo:** nada e alocado por frame (regra do projeto) e e um draw call so para todos os karts. O
`PointsMaterial` do three nao tem tamanho/alfa por ponto, e a chama precisa encolher e sumir.

## 2026-11-18 - Tipos gol e ford; drift por tipo com multiplicadores (sport/sedan em 1)

**Decisao:** 2 tipos novos em `kartShapes.js` + `KART_TYPES`, mesma hierarquia de 15 nos (so perfil 2D +
medidas): `gol` (hatch curto, teto ate o fim, traseira quase vertical) e `ford` (picape baixa antiga:
capo longo, cabine curta recuada, cacamba rebaixada; escolhida por ter a silhueta em degrau, a mais
diferente dos outros). Cada tipo ganhou um bloco `drift` de multiplicadores sobre `DRIFT`/`MINITURBO`
(`gripScale`, `steerScale`, `chargeRate`, `retentionScale`, `minSpeedScale`); `sport` e `sedan` ficam
com todos = 1.
- gol: entra no drift a ~6 m/s (0.7x), mais de lado (0.9x grip), arco mais fechado, turbo 1.5x mais
  rapido; e o mais lento na reta (maxSpeed 26).
- ford: o mais rapido na reta (maxSpeed 32) mas o que menos acelera (11); drift estavel (grip 1.25x,
  retencao 1.25x, arco 0.9x) e turbo 0.95x.

**Motivo:** a proposta diz que os tipos tem "drifts funcionando de forma diferente" e a regra 7 manda os
numeros para o `tuning.js`. Multiplicadores (em vez de um `DRIFT` por tipo) mantem `DRIFT` como "o drift
base" e deixam claro em que cada tipo difere; sport e sedan em 1 garantem que nada que ja foi testado
jogando mudou (os testes de drift e miniturbo existentes passaram sem alteracao). O ford foi encurtado
(frente a 1,74 m) em vez de aumentar `BODY_FRAME`: ampliar a caixa mudaria a densidade do atlas e o
layout de `ATLAS_RECTS`. O raio do pneu do gol e 0.30 (e nao 0.28) para a densidade de textura da banda
ficar a menos de 10% dos 256 px/m (teste existente). O atlas ganhou um 2o par de farois mais alto (so
aparece nas frentes altas), o resto do atlas e das texturas saiu identico.

## 2026-11-18 - IA: perseguicao pura + velocidade por curvatura, drift pela faixa de curvatura do tipo

**Decisao:** `ai/aiDriver.js` (so le `KartState` + progresso na pista, so escreve `KartInput`):
perseguicao pura sobre os 160 waypoints, velocidade-alvo calculada da propria funcao de direcao da fisica
(freia pela cinematica `v^2 = v_curva^2 + 2ad`) e drift usado so nas curvas cuja curvatura esta na faixa
que o drift do tipo consegue (entre a direcao neutra e a interna, `cos(deriva) tan(d) / L`). Regra 4
imposta pelo ESLint: `src/ai/` nao importa `physics/` nem `three`. Respawn continua sendo regra de
corrida igual para todos (a IA so recupera com re). A IA e criada pela `raceSim` (campo `ai` da entrada),
que a chama antes da fisica; o jogador usa o mesmo caminho (`input` preenchido por fora).

**Motivo:** a primeira versao usava o drift em toda curva "lenta" e batia no rail: o drift nao faz curvas
mais abertas que a direcao neutra (R ~ 20-40 m, a trajetoria sai pela tangente) nem mais fechadas que o
interno, e o que a IA percebia como "curva a frente" estava fora dessa faixa. Atrelar a classificacao
(e a saida do drift) a faixa fisica do tipo zerou as batidas no rail nas 12 combinacoes tipo x perfil
testadas. O desvio de outros karts em coordenadas da pista (e nao no referencial do kart) porque, em
curva, um obstaculo a esquerda da linha pode aparecer a direita do nariz e a IA desviava para cima dele
(teste do kart parado achou isso).

## 2026-11-18 - Grampo em drift a velocidade cheia (consequencia da fisica, nao ajustada)

**Observacao:** com o tuning atual os 4 tipos fazem o grampo em drift a ~27 m/s com a IA (a curva mais
apertada tem raio ~14,6 m, mas a maior parte tem ~18-20 m, dentro da faixa do drift). A fisica do
drift nao perde velocidade (`speedRetention`), entao quem derrapa o grampo ganha ~10 m/s sobre quem freia.
**Para testar jogando:** se o grampo ficar "facil demais" para quem drifta, o ajuste esta em `DRIFT`
(`speedRetention`, `steerInner`) ou na pista (raio do grampo em `trackData.js`), nao na IA.

## 2026-11-18 - Voltas por checkpoint em arco, na ordem; a volta 1 comeca ao cruzar a linha

**Decisao:** `LapTracker` por kart sobre o arco `s` (o mesmo da consulta da pista), 16 checkpoints,
so valida o esperado e para frente; saltos acima de 10 m/passo (respawn, atalho) so ressincronizam.
O grid fica atras da linha: o 1o cruzamento comeca a volta 1 (nao completa uma volta), entao as 3 voltas
tem sempre ~1.232 m cada e o tempo de volta nao inclui a corrida ate a linha. O instante do cruzamento
e interpolado no passo.

**Motivo:** pedido do professor ("por progresso ao longo da spline, nao por caixa de colisao"): nao falha
com kart rapido, nao ha o que atravessar e o mesmo codigo vale para jogador e IA. Respawn nao conta
checkpoint e nao da atalho (o ponto de respawn so avanca 3 pontos por vez e o checkpoint esperado
nao muda). Tempos de volta exatos tornam o desempate e a "volta mais rapida" justos.

## 2026-11-18 - Fim da corrida: IA assume o jogador, tempo estimado para quem nao terminou

**Decisao:** ao cruzar a linha pela 3a vez o jogador "bandeirou": o kart dele passa a ser dirigido por
uma IA (perfil equilibrado) e a corrida segue ate os outros terminarem ou ate `finishTimeout` (30 s);
quem nao terminou recebe tempo = agora + distancia restante / velocidade media (piso 5 m/s). Se o jogador
nunca terminar, `maxRaceTime` (420 s) fecha a corrida com estimativas. A classificacao final e sempre
completa e ordenada pelo tempo de chegada; vitoria = 1o.

**Motivo:** o jogador nao pode ficar parado na linha (atrapalharia os outros e ficaria feio) nem esperar
a IA mais lenta de olhos abertos; a estimativa fecha a classificacao sem obrigar a esperar um kart preso.
O piso de velocidade evita divisao por ~0 para um kart parado.

## 2026-11-18 - Contagem travando os inputs na simulacao; pausa so congela

**Decisao:** na contagem `raceSim.locked = true` zera `throttle/brake/steer/drift` de todos os karts
antes da fisica (inclusive o da IA, que nem e chamada); a fisica continua rodando (colisoes e superficie
iguais). Pausa nao e um estado da maquina, e uma flag que faz `race.step()` nao fazer nada; o render usa
`alpha = 1` quando `race.running` e falso (menu, pausa, resultados).

**Motivo:** "ninguem se move antes do VAI" vale para a IA e para o teclado sem 2 caminhos de codigo, e o
estado dos karts na largada e exatamente o do grid (teste). Sem o `alpha = 1` o acumulador do loop
continuaria interpolando entre os 2 ultimos passos e o kart vibraria ~0,5 m na pausa.

## 2026-11-18 - Pontuacao: drift so vira pontos ao terminar; combo = drift com miniturbo e sem bater

**Decisao:** `race/score.js`, um placar por kart. O drift acumula `driftRate x |deriva| x v x DT` enquanto
derrapa e so e somado no `driftEnded`: x combo (e o combo sobe) se terminou com miniturbo (`boostStarted`),
x1 caso contrario; batida zera o combo e o drift em andamento e cobra multa com cooldown de 0,6 s; fora do
asfalto cobra por segundo; no fim entram os pontos da posicao e o bonus da volta mais rapida. A fisica
passou a expor 2 eventos por passo (`boostStarted`, `driftEnded`) justamente para isto. Os eventos da
pontuacao saem pelo mesmo canal da corrida (`race.on`) que as voltas e a chegada.

**Motivo:** a proposta pede "multiplicador de combo que sobe a cada drift bem concluido (terminou com
miniturbo, sem bater)". Somar so no fim e o que permite aplicar o multiplicador do momento e mostrar o
popup "+120 DRIFT x3"; zerar o pendente na batida (em vez de so o combo) evita que bater no meio do
drift e segurar ate o fim ainda rendesse combo. O cooldown existe porque a colisao com o rail pode durar
varios passos (raspar) e cada passo e uma "batida": sem ele a multa dependeria do angulo de raspagem. Os
valores deixam o drift valendo tanto quanto a posicao (nao so ganhar a corrida): ver docs/SCORING.md.
Pontuacao nao negativa porque um total negativo no placar so confunde.

## 2026-11-18 - Interface: HTML/CSS por cima do canvas, preview 3D no mesmo renderer, game.js orquestra

**Decisao:** menu, HUD e resultado sao HTML/CSS (`ui/`, uma folha `ui.css`), o mini-mapa e um `<canvas>` 2D
(pista desenhada uma vez, so os 4 pontos por frame). O preview 3D do carro no menu nao tem canvas nem
contexto WebGL proprios: o elemento `previewEl` e uma janela transparente e o `game.js` desenha ali uma cena
de vitrine (o proprio `createKartModel` girando num disco) com `setViewport` + `setScissor` do mesmo
renderer. Por isso o cartao do menu nao tem fundo: so os grupos (titulo, atributos, cor/numero) tem painel, porque
qualquer coisa translucida por cima da janela do preview a escureceria/borraria (o canvas fica por baixo do DOM).
`main.js` virou so o bootstrap; `game.js` orquestra as fases da interface (`menu -> race -> replay -> results`)
sobre a maquina de estados da corrida (`race/race.js`). O HUD so escreve no DOM quando o valor muda.

**Motivo:** pedido da entrega (menu com preview usando o proprio `createKartModel` e barras de atributos). 1 so
contexto WebGL = sem duplicar texturas/materiais compartilhados na GPU. As barras saem de `KART_TYPES` (nada
digitado a mao). O modo debug passou a mostrar o painel de teclas so quando ligado (o menu ja tem a tela de
controles); a tecla de inspecao do debug mudou de `C` para `I` (o `C` agora e a camera 1a/3a pessoa).

## 2026-11-18 - Replay por snapshots (buffer circular), terminando na bandeirada

**Decisao:** `race/replay.js` grava 1 quadro por passo de simulacao (x, z, heading, direcao, velocidade, velocidade
para frente, driftAmount, drifting, nivel do miniturbo, boost) dos 4 karts num `Float32Array` fixo (10 s x 60 Hz x
4 karts x 12 campos = ~115 KB), sem alocar. A gravacao para `REPLAY.tail` (2,5 s) depois que o jogador cruza a
linha, entao o replay mostra ~7,5 s ate a chegada + a bandeirada. A reproducao interpola entre quadros e
preenche objetos KartState-like que o modelo, a animacao das rodas e as particulas leem como qualquer kart. So
passa pelo replay quem terminou; quem nao terminou (tempo maximo) vai direto ao resultado. Camera de TV: tomadas
fixas ao lado da pista que trocam a cada 3 s, portico perto da linha de chegada e, no tunel (a camera ficaria atras
da parede), uma tomada de seguir por tras.

**Motivo:** snapshots em vez de re-simular por inputs: nao dependem de a fisica/IA reproduzirem bit a bit depois de
pausas, respawns ou reinicios (e nao custam uma 2a simulacao). Parar na bandeirada, e nao nos "ultimos 10 s
antes do resultado" literais, porque o resultado so aparece depois de os adversarios terminarem (ate 30 s) e o
replay mostraria os adversarios cruzando a linha, nao o momento do jogador. O caso do tunel apareceu na
verificacao no navegador: o replay comecava dentro dele e a camera lateral ficava atras do concreto.

## 2026-11-18 - Rampa de direcao do teclado so fora do drift

**Decisao:** com `Espaco` solto a direcao do teclado sobe/desce com rampa (`INPUT.steerRampTime` = 0,12 s; voltar ao
centro ou inverter e 2,5x mais rapido); com `Espaco` segurado continua digital (-1/0/+1) como antes.

**Motivo:** o pedido e direcao menos "digital" sem mexer na sensacao do drift. Entrar no drift exige
`|steer| >= minSteer` (0,3) no passo do aperto do botao: com a rampa isso levaria ~3 passos e a entrada ficaria
mais lenta; com o botao segurado a direcao sai direto a +-1, e tudo que o drift faz com o direcional (fechar/abrir
a curva, ver `DRIFT.steerInner/Outer`) continua instantaneo.

## 2026-11-18 - Modelo extra: 21 nos, pecas filhas do chassi, animacao so de leitura

**Decisao:** a hierarquia passou de 15 para 21 nos (mesma para os 4 tipos): aerofolio (`wing`), escapamento
(`exhaust`), coluna de direcao, volante e os 2 bracos, todos filhos do `chassis`. O aerofolio e uma opcao por
kart (menu: "Aerofolio"; padrao em `KART_LOOKS`), com a mesma geometria para todos (regra 8); o no existe sempre e
so a visibilidade muda. A animacao (`kartAnimation.js`) so le o estado: roll com a aceleracao lateral
(velocidade x taxa de guinada), pitch com a aceleracao longitudinal medida entre frames, volante seguindo a direcao
VISUAL das rodas (no drift, a contra-direcao), bracos do ombro ate a mao no aro (matematica pura em
`kartRig.js`) e cabeca para onde o kart realmente vai (deriva + direcao). A chama do boost passou a nascer na
ponta do escapamento.

**Motivo:** pedido da entrega (a proposta promete essas pecas e movimentos). Filhas do chassi (e nao do
piloto) porque na 1a pessoa so o torso, a cabeca e o vidro somem: o volante e as maos continuam na tela. O cubo do
volante e definido por tipo ACIMA do topo da carcaca, porque o piloto fica "dentro" do bloco da carcaca (de
outro jeito o volante e os bracos ficariam enterrados na pintura); os testes conferem isso nos 4 tipos. O
volante segue a direcao visual, e nao a fisica, para ser coerente com as rodas que o piloto "controla" (a direcao
fisica do drift aponta para dentro da curva, a das rodas e a contra-direcao). Angulos de roll/pitch pequenos
(max ~4 e ~2,6 graus): o chassi gira em torno da origem no chao e nao pode descolar das rodas, que sao filhas do
`root`. A verificacao no navegador achou 2 erros: bracos aparecendo como hastes verticais no preview do menu (a
pose inicial agora vem da criacao do modelo) e bracos com a textura do atlas inteiro (UV remapeado para o
retangulo do macacao, como o torso).
