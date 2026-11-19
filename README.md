# Kart racing

Jogo de corrida de kart em 3D feito com [Three.js](https://threejs.org/)

## Sobre o jogo

Corrida de kart em 3D, no navegador (Three.js, WebGL2): **1 pista de ~1.230 m**, **4 karts** (o jogador e 3
adversários com IA, cada um com um tipo de carro diferente) e **3 voltas**. A mecânica central é o **drift**:
segurar a derrapagem nas curvas carrega um **miniturbo** em 3 níveis que dá um impulso na saída, e os
pontos da partida vêm da posição final, da volta mais rápida e, principalmente, de drifts bem concluídos.

Projeto final de Computação Gráfica (UNIFESP). Grupo: Guilherme Ferro e Miguel Hova.

Alguns pontos técnicos do projeto:

- **Física própria**, sem engines prontas (cannon-es, rapier etc.), com simulação em passo fixo
  de 60 Hz e renderização interpolada entre os estados.

- **Pista gerada a partir de uma spline** (`CatmullRomCurve3`, 25 pontos de controle): asfalto, zebras, guard
  rails, túnel, linha de chegada, cenário, 160 waypoints, 16 checkpoints e pontos de respawn saem dos mesmos
  pontos. Para mudar a pista, mude os pontos.

- **Modelo hierárquico do kart** (21 nós), com animação procedural: rodas, esterço, chassi que rola e arfa,
  volante e braços que seguem o esterço visual e a cabeça que olha para onde o kart vai.
  Os 4 karts usam a mesma geometria e variam só tipo (perfil e medidas), cor, número, aerofólio e capacete.

- **IA que "dirige como o jogador"**: os adversários geram os mesmos comandos do teclado
  (acelerar, frear, virar, drift), sem mexer direto na física e sem trapaça. Perseguição pura nos waypoints,
  velocidade pela curvatura e drift nas curvas fechadas, com 3 personalidades.

- **Simulação determinística** (RNG com seed, passo fixo): a mesma configuração dá a mesma corrida, bit a bit
  (testado). O replay grava *snapshots* do estado dos 4 karts num buffer circular.

- **Colisões próprias** (cápsulas no plano XZ): guard rails e kart contra kart, com consequências no combo e
  no miniturbo.

## Como jogar

```bash
npm install
npm run dev        # abre http://localhost:5173
```

1. No **menu**, escolha o carro (clique ou `←`/`→`), a cor, o número e o aerofólio (opcionais) e aperte
   `Enter` ou **Começar corrida**. Os outros 3 tipos viram os adversários. **Controles** mostra as teclas.
2. A **contagem** (3, 2, 1, VAI!) trava todo mundo na largada: ninguém se move antes do "VAI".
3. Dirija 3 voltas. **Drift:** segure `Espaço` e vire; o miniturbo carrega com o ângulo de deriva e a velocidade
   (azul → laranja → roxo na barra do HUD). **Solte o `Espaço`** para disparar o boost do nível atual. Frear,
   bater ou sair do asfalto cancela o turbo.
4. Cruzou a linha na 3ª volta: **bandeirada**, o **replay** do final (pule com `Enter`/`Esc`) e a **tela de
   resultado**: VITÓRIA (1º lugar) ou DERROTA (com a posição), classificação, tempos por volta, pontuação por
   categoria e o recorde pessoal. **Reiniciar** (`Enter`) repete com o mesmo carro; **Menu** (`Esc`) volta à escolha.

### Regras da corrida

- **Voltas por checkpoint:** os 16 checkpoints são validados por progresso ao longo da spline, **em ordem** e
  para a frente; atalho, andar de ré e respawn não contam. A volta 1 começa ao cruzar a linha de largada.
- **Posições em tempo real** por (checkpoints validados = voltas + último checkpoint, progresso no trecho).
- **Fim:** depois que o jogador termina, os adversários seguem até terminar ou por 30 s; quem não terminar
  recebe um tempo estimado, para a classificação fechar. **Vitória** = terminar em 1º; **derrota** = qualquer
  outra posição.
- **Respawn** (`R`, ou automático: 4 s fora do asfalto, 3 s preso, 2,5 s de ré na pista): volta parado ao
  último ponto de respawn já alcançado, alinhado com a pista. A mesma regra vale para a IA.
- **Colisões:** guard rail (perde velocidade, quica e escorrega) e kart contra kart (troca de impulso).
  Bater zera a carga do miniturbo e o combo.
- **Fora do asfalto:** menos aceleração e menos aderência (e perde pontos).

### Pontuação

| fonte | regra | valor |
|---|---|---|
| posição final | tabela | 1º 1000 · 2º 600 · 3º 350 · 4º 150 |
| volta mais rápida da corrida | bônus | +200 |
| drift | ∝ ângulo de deriva × velocidade × tempo, somado ao terminar o drift, vezes o combo | ~36 pts/s no sport |
| combo de drift | sobe 1 a cada drift concluído **com miniturbo e sem bater**; zera em batida | ×1 a ×5 |
| batida | rail / kart | −30 / −40 (com intervalo de 0,6 s) |
| fora do asfalto | por segundo | −15/s |

A pontuação aparece no HUD durante a corrida (com o popup "+174 DRIFT x3") e é detalhada no final. Detalhes e
motivos em [docs/SCORING.md](docs/SCORING.md).

### Os 4 carros

| carro | personalidade |
|---|---|
| **Sport** | baixo e ágil: o que mais acelera e o que mais derrapa de lado; bom para aprender o drift |
| **Sedan** | aderente e previsível: curva firme, drift contido, mais lento na reta |
| **Gol** | hatch compacto: entra no drift com pouca velocidade e carrega o turbo rápido; o mais lento na reta |
| **Ford** | picape baixa: o mais rápido na reta, acelera devagar; drift estável e longo, turbo lento |

Cada tipo tem os 3 parâmetros (`maxSpeed`, `engineAccel`, `lateralGrip`) e um bloco de multiplicadores de drift
em `config/tuning.js` (ver [docs/PHYSICS.md](docs/PHYSICS.md)).

### Estado atual

Implementado e testado (360 testes automáticos em 20 arquivos):

- física própria: aceleração, freio, ré, aderência, grama, **drift**, **miniturbo** (3 níveis) e **colisões**;
- **pista final** com reta de largada, curva ampla, "S" encadeados, grampo de 180°, **túnel** e curva final;
  linha de chegada, cenário procedural, waypoints, checkpoints e respawn gerados da spline;
- **4 tipos de carro** com drifts diferentes, sobre o mesmo modelo hierárquico;
- **IA** dos 3 adversários (3 personalidades), **corrida completa** (menu, contagem, voltas, posições,
  bandeirada, resultado, reiniciar), **pontuação**, **recordes pessoais** (`localStorage`) e **replay**;
- menu com preview 3D, HUD completo com mini-mapa, tela de resultado, câmera 3ª/1ª pessoa, pausa e gamepad;
- texturas PNG (asfalto, grama, zebra, guard rail, concreto, linha de chegada, atlas do kart) com UVs
  gerados, um modo debug de texturas e luz (ver [Modo debug](#modo-debug-texturas-e-luz)) e capacete com
  faixa e número desenhados em `CanvasTexture` por kart.

Limitações conhecidas (e o que não foi feito) em [docs/CHECKLIST.md](docs/CHECKLIST.md).

### Pré-requisitos

- [Node.js](https://nodejs.org/) **20.19 ou mais recente** (inclui o `npm`)
- Um navegador com suporte a WebGL2 (Chrome, Firefox, Edge ou Safari atuais)

Para conferir a versão instalada:

```bash
node --version
```

### Controles

| Ação                          | Teclas          |
|-------------------------------|-----------------|
| Acelerar                      | `W` ou `↑`      |
| Frear / dar ré (quase parado) | `S` ou `↓`      |
| Virar à esquerda              | `A` ou `←`      |
| Virar à direita               | `D` ou `→`      |
| Drift (segurar + virar)       | `Espaço`        |
| Respawn (último ponto alcançado) | `R`          |
| Câmera 3ª pessoa / 1ª pessoa (no capacete) | `C` |
| Pausar                        | `Esc` ou `P`    |
| Confirmar (menu, resultado)   | `Enter`         |

Gamepad (opcional): analógico esquerdo esterça, RT/A acelera, LT/B freia, RB/X faz o drift, Y respawn,
LB câmera, Start pausa. O teclado esterça com uma rampa curta (0,12 s) fora do drift; com o `Espaço`
segurado o esterço continua digital, como no ajuste original do drift.

### Modo debug (texturas e luz)

Desligado por padrão. Liga com `` ` `` (crase: no teclado ABNT2 é a tecla do apóstrofo, à
esquerda do `1`) ou abrindo `http://localhost:5173/?debug`. Só afeta a renderização; a física
continua igual. As teclas aparecem no painel do canto superior esquerdo e podem ser trocadas em
`DEBUG_VIEW.keys` (`src/config/tuning.js`).

| Ação                                                              | Tecla |
|-------------------------------------------------------------------|-------|
| Ligar/desligar o modo debug (desligar volta tudo ao normal)       | `` ` `` |
| Texturas reais / xadrez de UV numerado                            | `T`   |
| Com / sem texturas, mantendo a iluminação                         | `M`   |
| Textura + iluminação / só textura (sem luz)                       | `L`   |
| Ligar/desligar a luz hemisférica                                  | `1`   |
| Ligar/desligar o sol (e a sombra)                                 | `2`   |
| Painel de layouts UV (pista, kart, pneu, capacete) com "baixar PNG" | `U` |
| Câmera de perseguição / câmera de inspeção                        | `I`   |
| Próximo alvo da inspeção (jogador, sedan, emenda, grampo)         | `V`   |
| Esconder/mostrar o painel (para screenshots)                      | `H`   |

Na câmera de inspeção: arrastar com o botão esquerdo orbita, a roda dá zoom e o botão direito
desloca. O kart continua dirigível e a câmera o acompanha. Detalhes e checklist de capturas para
o relatório em [docs/TEXTURES.md](docs/TEXTURES.md).

## Outros comandos

| Comando             | O que faz                                                        |
|---------------------|------------------------------------------------------------------|
| `npm run dev`       | servidor de desenvolvimento com recarga automática (porta 5173)  |
| `npm run dev:lan`   | igual ao anterior, mas acessível por outros aparelhos na rede    |
| `npm run build`     | gera a versão de produção na pasta `dist/`                       |
| `npm run preview`   | serve a pasta `dist/` localmente (porta 4173) para testar o build |
| `npm run test`      | roda os testes automatizados (Vitest)                            |
| `npm run lint`      | verifica o código com ESLint                                     |
| `npm run textures`  | regenera as texturas PNG em `public/textures/` (determinístico)  |
| `npm run uv-layouts`| exporta imagens do layout UV (kart, capacete e pista) para `docs/img/` |

### Publicando o build

`npm run build` gera arquivos estáticos com caminhos relativos, então o conteúdo de `dist/` pode
ser colocado em qualquer servidor estático (GitHub Pages, itch.io etc.). Abrir o `index.html`
direto pelo sistema de arquivos (`file://`) não funciona por restrições do navegador; use
`npm run preview` ou outro servidor.

## Modelagem do kart e do piloto

Todo o kart é construído **em código**, sem arquivos de modelo externos (`.glb`/`.obj`): as
malhas são geradas a partir de curvas 2D e de primitivas paramétricas do Three.js. O código está
em [`src/kart/`](src/kart/) e os detalhes em [docs/KART_MODEL.md](docs/KART_MODEL.md).

### Modelagem hierárquica (grafo de cena)

O kart é uma árvore de 21 nós (`Object3D`). Cada nó guarda só a sua **transformação local**
(translação, rotação e escala em relação ao pai). A matriz de mundo é a composição das matrizes
de todos os ancestrais:

```
M_mundo(roda) = M_root · M_steerFL · M_wheelFL
cada M_local  = T · R · S
```

Por isso, mover o `root` leva o kart inteiro junto, e girar um nó afeta só a sua subárvore:

```
root            posição e direção do kart (vêm da física)
├─ chassis      rola e arfa (animação procedural)
│  ├─ body      carcaça
│  ├─ windows   cabine de vidro
│  ├─ number    placa com o número
│  ├─ wing      aerofólio traseiro (opcional por kart)
│  ├─ exhaust   escapamento (a chama do boost nasce aqui)
│  ├─ steeringColumn / steeringWheel   coluna e volante (gira com o esterço visual)
│  ├─ armL, armR   braços do ombro até a mão no volante
│  └─ driver    piloto, posicionado no banco
│     ├─ torso
│     └─ head   olha para onde o kart realmente vai
│        └─ helmet
├─ steerFL → wheelFL    pivô de esterço → giro da roda
├─ steerFR → wheelFR
├─ wheelRL
└─ wheelRR
```

Escolhas feitas na hierarquia:

- **Pivôs separados para cada eixo de rotação.** As rodas dianteiras têm dois nós: `steerF*`
  gira em Y (esterço) e, dentro dele, `wheelF*` gira em X (rolagem). Como a matriz do filho é
  aplicada depois da do pai, a roda gira em torno do próprio eixo *já esterçado*, e as duas
  rotações não se misturam (o que aconteceria com uma rotação de Euler num nó só).
- **Rodas fora do `chassis`.** Elas são filhas do `root`, irmãs do `chassis`. Quando a carroceria
  inclinar nas curvas, a carcaça rola e as rodas continuam apoiadas no chão.
- **Origem no chão, no meio do entre-eixos.** O ponto de referência do modelo é o mesmo ponto que
  a física simula, então basta copiar posição e direção do estado físico para o `root`.
- **Sistema de coordenadas:** destro, Y para cima, frente do kart = +Z local (a convenção do
  `lookAt` do Three.js), o que deixa +X local apontando para a esquerda.

### Carcaça e cabine: extrusão de perfis 2D

A carroceria é desenhada como um **perfil lateral** (`Shape`) no plano, com segmentos de reta e
curvas de **Bézier quadráticas e cúbicas** (bico, traseira arredondada, vidro traseiro
"fastback"). Esse perfil é **extrudado** (`ExtrudeGeometry`) na largura do kart:

- `curveSegments: 16` controla a **tesselação**, ou seja, em quantos segmentos de reta cada curva
  é aproximada antes de virar triângulos;
- o **bevel** (chanfro de 5 cm em 3 segmentos) arredonda as arestas, para a silhueta não ficar
  com cara de bloco;
- depois da extrusão, a geometria é girada e transladada **direto nos vértices** (`rotateY`,
  `translate`), para que o eixo X da `Shape` vire o eixo Z do kart e a peça fique centrada.
  Isso "assa" a orientação na malha, e o nó fica com transformação identidade.

A cabine usa a mesma técnica, com um perfil próprio e um pouco mais estreita que a carcaça.

Os **quatro tipos de kart** (*sport*, *sedan*, *gol* e *ford*) mudam só os dados desses perfis e algumas medidas
([`kartShapes.js`](src/kart/kartShapes.js)). A hierarquia, os nomes dos nós e os pivôs são
idênticos, então a animação, a câmera e a física tratam qualquer kart da mesma forma.

### Rodas e piloto: primitivas paramétricas

- **Pneu:** `CylinderGeometry` com 24 segmentos radiais. O cilindro nasce com o eixo em Y e é
  girado `π/2` em Z nos vértices, ficando com o eixo em X. Assim o próprio `Mesh` é o nó de giro.
  O pneu usa **dois materiais** (multi-material por grupos): banda de rodagem e tampas laterais.
- **Torso:** cilindro com raios diferentes em cima e embaixo, que vira um tronco de cone.
- **Cabeça:** esfera (`SphereGeometry`).
- **Capacete:** esfera **parcial**. O ângulo polar vai só até `0,78π`, o que deixa o capacete
  aberto embaixo. A viseira é separada **reclassificando os triângulos**: para cada triângulo do
  buffer de índices, calcula-se o centroide, e os que ficam na faixa frontal (z alto, y perto do
  centro) vão para um segundo grupo de desenho, com o material escuro e reflexivo da viseira.
  Fica uma malha só, com dois materiais, sem modelar uma peça separada.

A quantidade de segmentos de cada primitiva foi escolhida pelo tamanho da peça na tela: o pneu
precisa de mais segmentos para a silhueta parecer redonda, e o torso fica com 12.

### Materiais e texturas procedurais

- **Iluminação física (PBR):** todas as peças usam `MeshStandardMaterial`, controlado por
  `roughness` e `metalness`. A pintura é semi-metálica (0,4) e pouco rugosa, o que gera brilho
  especular. Pneu e macacão são quase totalmente difusos.
- **Vidro:** material transparente (`opacity: 0.55`) com `depthWrite: false`, para não esconder o
  piloto no depth buffer. Por isso o vidro também não projeta sombra.
- **Viseira:** `DoubleSide`, porque a esfera aberta deixa a face interna visível.
- **Atlas de textura:** carcaça, pneu (banda e tampa com raios), macacão e pele leem
  um único PNG (`public/textures/kart_atlas.png`), cada peça no seu retângulo. As áreas pintáveis
  do atlas são claras e a cor do material de cada kart multiplica a textura, então os 4 karts
  usam a mesma imagem. Os raios na tampa continuam lá porque um pneu liso girando parece parado.
  O pneu também tem `normalMap` e `roughnessMap` no mesmo layout do atlas (garras e raios em
  relevo, aro mais brilhante). Detalhes dos UVs em [docs/KART_MODEL.md](docs/KART_MODEL.md).
- **Placa de número** e **capacete** desenhados em `<canvas>` (`CanvasTexture`), um de cada por
  kart: o capacete leva a cor do kart, uma faixa de corrida e o número nos lados e na nuca.
- Texturas de cor em sRGB, para as cores não saírem desbotadas; anisotropia máxima da GPU e
  mipmaps em todas.
- **Z-fighting:** a placa fica 5 mm atrás da traseira da carcaça (calculada pelo *bounding box*).
  Dois planos na mesma profundidade fariam os pixels "brigarem" no depth buffer.

### Um modelo, quatro karts

As geometrias ficam em **cache por tipo** e são compartilhadas por todos os karts daquele tipo,
assim como os materiais neutros (vidro, pneu, pele, viseira). Cada kart cria só o que é dele: o
material de pintura (cor da carcaça), o material e a textura do capacete e a textura do número. Isso economiza memória
de GPU, porque os buffers de vértices sobem uma vez só. O `dispose()` de cada kart libera apenas
os recursos próprios dele.

### Iluminação e sombras

- **Luz hemisférica:** azul vindo do céu e verde vindo do chão, como luz ambiente.
- **Luz direcional (sol):** projeta sombra por **shadow mapping**, com mapa de 2048×2048 e uma
  câmera ortográfica de 50 × 50 m que acompanha o jogador. Isso concentra a resolução da sombra
  onde a câmera está olhando.
- **Bias negativo** na sombra, para evitar o *shadow acne* (listras de autossombreamento).
- **Tone mapping** ACES Filmic no renderer.

### Animação procedural

A animação ([`kartAnimation.js`](src/kart/kartAnimation.js)) **só lê** o estado da física, nunca
escreve nele:

- **Interpolação:** a física roda a 60 Hz fixos e o monitor pode ter outra taxa. A cada frame, a
  posição e a direção do `root` são interpoladas linearmente (`lerp`) entre o passo físico
  anterior e o atual, usando a fração `alpha` do acumulador. O movimento fica suave em qualquer
  taxa de quadros.
- **Esterço:** o ângulo das rodas vindo da física vai para `rotation.y` dos pivôs `steerF*`.
- **Chassi, volante, braços e cabeça:** o chassi rola para fora da curva (aceleração lateral = velocidade ×
  taxa de guinada) e mergulha na frenagem; o volante gira com o esterço visual das rodas (no drift, o
  contra-esterço), os braços vão do ombro à mão no aro e a cabeça gira para a direção real do movimento
  (ver [docs/KART_MODEL.md](docs/KART_MODEL.md)).
- **Giro das rodas:** usa a condição de **rolar sem deslizar**, `ω = v / r`. A cada frame, o
  ângulo acumulado aumenta `(v / r) · Δt` e é aplicado em `rotation.x` das quatro rodas. Esse
  acumulador é visual e fica no próprio modelo, fora do estado da física.

## Estrutura do projeto

```
src/
  main.js       # bootstrap (carrega o CSS e cria o jogo)
  game.js       # orquestrador: renderer, cena, menu, corrida, replay e resultados
  core/         # loop com passo fixo, entrada (teclado/gamepad), RNG com seed
  config/       # tuning.js: TODOS os números de física, IA, pontuação, câmeras e animação
  track/        # pista gerada da spline: malhas, túnel, chegada, cenário, waypoints, checkpoints
  physics/      # física do kart: modelo, drift, miniturbo, colisões
  kart/         # modelo hierárquico, formas por tipo, UV, animação procedural, volante/braços
  ai/           # adversários: perseguição pura, velocidade por curvatura, drift
  race/         # simulação sem DOM, voltas, ranking, estados, pontuação, respawn, replay, recordes
  render/       # câmeras (3ª/1ª pessoa/TV), luzes, materiais, partículas, modo debug
  ui/           # menu, HUD, resultado, mini-mapa, CSS
tests/          # testes automatizados (Vitest)
docs/           # documentação detalhada de cada sistema (+ CHECKLIST.md da entrega)
```

A documentação de cada sistema fica em [`docs/`](docs/): física ([PHYSICS.md](docs/PHYSICS.md)),
pista e corrida ([TRACK.md](docs/TRACK.md)), IA ([AI.md](docs/AI.md)), modelo do kart
([KART_MODEL.md](docs/KART_MODEL.md)), pontuação ([SCORING.md](docs/SCORING.md)), ajuste de
valores ([TUNING.md](docs/TUNING.md)), texturas ([TEXTURES.md](docs/TEXTURES.md)), o registro de decisões
de design ([DECISIONS.md](docs/DECISIONS.md)) e a checklist final ([CHECKLIST.md](docs/CHECKLIST.md)).


## Como rodar

```
# 1. Baixe o código
git clone <url-do-repositorio>
cd projeto_final

# 2. Instale as dependências
npm install

# 3. Inicie o servidor de desenvolvimento
npm run dev

```

O navegador abre automaticamente em <http://localhost:5173>. Se não abrir, acesse esse endereço
manualmente.