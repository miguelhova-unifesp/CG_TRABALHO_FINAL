# Kart racing

Jogo de corrida de kart em 3D que roda no navegador, feito com [Three.js](https://threejs.org/).
É o projeto final da disciplina de Computação Gráfica da UNIFESP.

Grupo: Guilherme Ferro e Miguel Hova.

## Sobre o jogo

São 4 karts numa pista de uns 1.230 m, 3 voltas. Você controla um deles e os outros 3 são da IA,
cada um com um tipo de carro diferente.

A ideia principal do jogo é o drift. Enquanto você segura a derrapagem numa curva, um miniturbo
vai carregando (são 3 níveis) e, quando você solta, o kart ganha um impulso. A pontuação vem da
posição final, da volta mais rápida e, principalmente, dos drifts.

Algumas coisas que fizemos no projeto:

- A física é nossa, sem usar cannon-es, rapier ou outra engine. A simulação roda em passo fixo de
  60 Hz e a renderização interpola entre um passo e outro.
- A pista inteira sai de uma spline (`CatmullRomCurve3` com 25 pontos de controle). Asfalto, zebras,
  guard rails, túnel, chegada, cenário, waypoints, checkpoints e pontos de respawn são gerados a
  partir dela. Pra mudar a pista é só mexer nos pontos.
- O kart é um modelo hierárquico com 21 nós e animação procedural: rodas, esterço, chassi que
  inclina, volante, braços e a cabeça do piloto. Os 4 karts usam a mesma geometria base e mudam
  o tipo (perfil e medidas), a cor, o número, o aerofólio e o capacete.
- A IA dirige "como um jogador": ela gera os mesmos comandos que o teclado (acelerar, frear, virar,
  drift) e não mexe na física diretamente. Ela segue os waypoints, ajusta a velocidade de acordo
  com a curva e faz drift nas curvas mais fechadas. São 3 personalidades diferentes.
- A simulação é determinística (RNG com seed + passo fixo), então a mesma configuração gera sempre
  a mesma corrida. Tem teste pra isso. O replay guarda snapshots dos 4 karts num buffer circular.
- As colisões também são nossas: cada kart é uma cápsula no plano XZ e colide com os guard rails e
  com os outros karts.

## Como rodar

Precisa do [Node.js](https://nodejs.org/) 20.19 ou mais novo (dá pra ver com `node --version`) e de
um navegador com WebGL2 (qualquer Chrome, Firefox, Edge ou Safari atual).

```bash
git clone <url-do-repositorio>
cd projeto_final
npm install
npm run dev
```

O navegador deve abrir sozinho em <http://localhost:5173>. Se não abrir, é só acessar o endereço.

## Como jogar

1. No menu, escolha o carro (clicando ou com `←`/`→`). Se quiser, mude a cor, o número e o aerofólio.
   Depois aperte `Enter` ou "Começar corrida". Os outros 3 carros viram seus adversários. O botão
   "Controles" mostra as teclas.
2. Tem uma contagem (3, 2, 1, VAI!) e ninguém sai do lugar antes dela acabar.
3. São 3 voltas. Pra fazer drift, segure `Espaço` e vire. A barra do HUD vai mudando de cor
   (azul, laranja, roxo) conforme o miniturbo carrega. Solte o `Espaço` pra usar o boost. Se frear,
   bater ou sair do asfalto, perde a carga.
4. Quando você cruza a linha na 3ª volta aparece a bandeirada, depois um replay do final (dá pra
   pular com `Enter` ou `Esc`) e a tela de resultado, com a classificação, os tempos de volta, a
   pontuação e o seu recorde. `Enter` corre de novo com o mesmo carro e `Esc` volta pro menu.

### Controles

| Ação                                   | Tecla        |
|----------------------------------------|--------------|
| Acelerar                               | `W` ou `↑`   |
| Frear / ré (quando está quase parado)  | `S` ou `↓`   |
| Virar à esquerda                       | `A` ou `←`   |
| Virar à direita                        | `D` ou `→`   |
| Drift (segurar e virar)                | `Espaço`     |
| Respawn                                | `R`          |
| Trocar câmera (3ª / 1ª pessoa)         | `C`          |
| Pausar                                 | `Esc` ou `P` |
| Confirmar                              | `Enter`      |

Também dá pra jogar com controle: analógico esquerdo vira, RT/A acelera, LT/B freia, RB/X faz drift,
Y é respawn, LB troca a câmera e Start pausa.

No teclado a direção tem uma pequena rampa (0,12 s) pra não ficar tão brusca. Durante o drift a
rampa é desligada, porque com ela o drift ficava com uma resposta atrasada.

### Regras

- Cada volta tem 16 checkpoints, que precisam ser passados em ordem. Cortar caminho, andar de ré ou
  usar o respawn não conta. A primeira volta começa quando você cruza a linha de largada.
- A posição de cada kart é atualizada em tempo real pelos checkpoints e pelo progresso no trecho atual.
- Depois que você termina, os adversários têm até 30 s pra terminar também. Quem não terminar
  recebe um tempo estimado. Você ganha se chegar em 1º.
- O respawn pode ser manual (`R`) ou automático: 4 s fora do asfalto, 3 s preso ou 2,5 s de ré. O
  kart volta parado no último ponto de respawn que ele passou. A IA segue a mesma regra.
- Bater no guard rail ou em outro kart faz perder velocidade, zera a carga do miniturbo e o combo.
- Na grama o kart acelera menos, tem menos aderência e você perde pontos.

### Pontuação

| O quê                         | Como funciona                                                  | Pontos                          |
|-------------------------------|----------------------------------------------------------------|---------------------------------|
| Posição final                 | tabela fixa                                                    | 1000 / 600 / 350 / 150          |
| Volta mais rápida da corrida  | bônus                                                          | +200                            |
| Drift                         | ângulo × velocidade × tempo, multiplicado pelo combo           | uns 36 pts/s no sport           |
| Combo                         | sobe 1 a cada drift com miniturbo e sem bater, zera ao bater   | ×1 até ×5                       |
| Batida                        | no rail / em outro kart (batidas seguidas em 0,6 s contam 1)   | −30 / −40                       |
| Fora do asfalto               | por segundo                                                    | −15/s                           |

Durante a corrida os pontos aparecem no HUD (com aquele popup tipo "+174 DRIFT x3") e no final
tem o detalhamento. A explicação completa está em [docs/SCORING.md](docs/SCORING.md).

### Os carros

| Carro     | Como ele é                                                                                  |
|-----------|---------------------------------------------------------------------------------------------|
| Sport     | baixo e ágil, acelera mais que todos e derrapa bastante. Bom pra aprender o drift            |
| Sedan     | mais aderente e previsível, drift mais contido, mais lento na reta                           |
| Gol       | entra no drift com pouca velocidade e carrega o turbo rápido, mas é o mais lento na reta     |
| Ford      | picape baixa, a mais rápida na reta, mas acelera devagar. Drift estável e turbo lento        |

Os números de cada carro (`maxSpeed`, `engineAccel`, `lateralGrip` e os multiplicadores do drift)
estão em `src/config/tuning.js`. Mais detalhes em [docs/PHYSICS.md](docs/PHYSICS.md).

## O que está pronto

Tudo abaixo está implementado e tem 360 testes automáticos (20 arquivos):

- física: aceleração, freio, ré, aderência, grama, drift, miniturbo e colisões;
- a pista final, com reta de largada, curva aberta, sequência de "S", grampo de 180°, túnel e curva
  final, além da chegada, cenário, waypoints, checkpoints e respawn gerados pela spline;
- os 4 tipos de carro, cada um com um drift diferente, usando o mesmo modelo;
- IA dos adversários, corrida completa (menu, contagem, voltas, posições, bandeirada, resultado),
  pontuação, recordes salvos no `localStorage` e replay;
- menu com preview 3D do carro, HUD com mini-mapa, câmera em 3ª e 1ª pessoa, pausa e suporte a controle;
- texturas PNG (asfalto, grama, zebra, guard rail, concreto, linha de chegada e o atlas do kart) com
  UVs gerados, um modo debug de texturas/luz e o capacete com faixa e número desenhados via
  `CanvasTexture`.

O que ficou de fora e as limitações conhecidas estão em [docs/CHECKLIST.md](docs/CHECKLIST.md).

## Modo debug (texturas e luz)

Fica desligado por padrão. Pra ligar, aperte `` ` `` (no teclado ABNT2 é a tecla do apóstrofo, do
lado do `1`) ou abra `http://localhost:5173/?debug`. Ele só muda a renderização, a física continua
a mesma. As teclas aparecem num painel no canto superior esquerdo e podem ser trocadas em
`DEBUG_VIEW.keys` no `tuning.js`.

| Ação                                                          | Tecla   |
|---------------------------------------------------------------|---------|
| Liga/desliga o modo debug                                     | `` ` `` |
| Alterna entre a textura real e um xadrez de UV numerado       | `T`     |
| Com/sem textura (mantendo a luz)                              | `M`     |
| Com/sem iluminação                                            | `L`     |
| Liga/desliga a luz hemisférica                                | `1`     |
| Liga/desliga o sol (e a sombra)                               | `2`     |
| Painel com os layouts UV (dá pra baixar em PNG)               | `U`     |
| Câmera de inspeção                                            | `I`     |
| Próximo alvo da inspeção (jogador, sedan, emenda, grampo)     | `V`     |
| Esconde/mostra o painel (pra tirar print)                     | `H`     |

Na câmera de inspeção, arrastar com o botão esquerdo gira em volta do alvo, a roda do mouse dá zoom
e o botão direito move a câmera. Dá pra continuar dirigindo enquanto isso. Mais detalhes em
[docs/TEXTURES.md](docs/TEXTURES.md).

## Comandos

| Comando               | O que faz                                                          |
|-----------------------|--------------------------------------------------------------------|
| `npm run dev`         | servidor de desenvolvimento (porta 5173)                           |
| `npm run dev:lan`     | igual, mas acessível por outros aparelhos da rede                  |
| `npm run build`       | gera o build em `dist/`                                            |
| `npm run preview`     | serve o `dist/` na porta 4173 pra testar o build                   |
| `npm run test`        | roda os testes (Vitest)                                            |
| `npm run lint`        | roda o ESLint                                                      |
| `npm run textures`    | gera de novo as texturas em `public/textures/`                     |
| `npm run uv-layouts`  | exporta as imagens dos layouts UV pra `docs/img/`                  |

O build usa caminhos relativos, então o `dist/` funciona em qualquer servidor estático (GitHub Pages,
itch.io...). Abrir o `index.html` direto do disco (`file://`) não funciona por causa das restrições
do navegador, então use o `npm run preview` ou outro servidor.

## Modelagem do kart

O kart é todo feito em código, sem nenhum arquivo de modelo (`.glb`, `.obj`). As peças são geradas
a partir de curvas 2D e de primitivas do Three.js. O código fica em [`src/kart/`](src/kart/) e a
documentação mais detalhada em [docs/KART_MODEL.md](docs/KART_MODEL.md).

### Hierarquia

O kart é uma árvore de 21 nós (`Object3D`). Cada nó só guarda a transformação em relação ao pai, e a
matriz de mundo de um nó é o produto das matrizes dele e de todos os ancestrais:

```
M_mundo(roda) = M_root · M_steerFL · M_wheelFL
cada M_local  = T · R · S
```

Então mover o `root` move o kart inteiro, e girar um nó só afeta os filhos dele:

```
root            posição e direção do kart (vêm da física)
├─ chassis      inclina nas curvas e nas freadas
│  ├─ body      carcaça
│  ├─ windows   vidros
│  ├─ number    placa com o número
│  ├─ wing      aerofólio (opcional)
│  ├─ exhaust   escapamento (de onde sai a chama do boost)
│  ├─ steeringColumn / steeringWheel   coluna e volante
│  ├─ armL, armR   braços
│  └─ driver    piloto
│     ├─ torso
│     └─ head   olha pra onde o kart está indo
│        └─ helmet
├─ steerFL → wheelFL    pivô do esterço → giro da roda
├─ steerFR → wheelFR
├─ wheelRL
└─ wheelRR
```

Algumas decisões que tomamos aqui:

- As rodas da frente têm dois nós: `steerF*` gira em Y (esterço) e o `wheelF*`, dentro dele, gira em
  X (rolagem). Como o filho é aplicado depois do pai, a roda gira em volta do próprio eixo já
  esterçado. Com uma rotação de Euler num nó só as duas rotações acabariam se misturando.
- As rodas não ficam dentro do `chassis`, e sim direto no `root`. Assim, quando o chassi inclina na
  curva, as rodas continuam no chão.
- A origem do modelo fica no chão, no meio do entre-eixos, que é o mesmo ponto que a física simula.
  Assim é só copiar a posição e a direção do estado físico pro `root`.
- Usamos Y pra cima e a frente do kart em +Z local (que é a convenção do `lookAt` do Three.js). Por
  causa disso o +X local aponta pra esquerda.

### Carcaça e cabine

A carroceria é desenhada como um perfil lateral (`Shape`) com retas e curvas de Bézier (quadráticas e
cúbicas) pro bico, a traseira e o vidro de trás. Depois esse perfil é extrudado (`ExtrudeGeometry`)
na largura do kart:

- `curveSegments: 16` define em quantos segmentos cada curva é quebrada antes de virar triângulo;
- um bevel de 5 cm (3 segmentos) arredonda as arestas, senão o carro fica com cara de caixa;
- depois da extrusão a geometria é girada e transladada nos próprios vértices (`rotateY`,
  `translate`), pro eixo X da `Shape` virar o Z do kart. Assim o nó fica sem transformação nenhuma.

A cabine é feita do mesmo jeito, com outro perfil e um pouco mais estreita.

Os quatro tipos (sport, sedan, gol e ford) só mudam os dados desses perfis e algumas medidas
([`kartShapes.js`](src/kart/kartShapes.js)). A hierarquia e os nomes dos nós são os mesmos, então
animação, câmera e física funcionam igual pra qualquer um.

### Rodas e piloto

- Pneu: `CylinderGeometry` com 24 segmentos. O cilindro é criado em pé (eixo Y) e girado `π/2` em
  Z nos vértices pra ficar com o eixo em X, assim o próprio `Mesh` já é o nó que gira. Ele tem dois
  materiais: um pra banda de rodagem e outro pras laterais.
- Torso: um cilindro com raio diferente em cima e embaixo (vira um tronco de cone).
- Cabeça: uma esfera.
- Capacete: uma esfera cortada, com o ângulo polar indo só até `0,78π`, o que deixa ele aberto
  embaixo. Pra fazer a viseira, a gente calcula o centro de cada triângulo e os que caem na parte da
  frente vão pra um segundo grupo, com um material escuro. Fica uma malha só com dois materiais.

O número de segmentos de cada peça foi escolhido pelo tamanho que ela aparece na tela. O pneu
precisa de mais pra parecer redondo, o torso ficou com 12.

### Materiais e texturas

- Todas as peças usam `MeshStandardMaterial` (PBR), ajustando `roughness` e `metalness`. A pintura
  é meio metálica (0,4) e pouco rugosa, então tem brilho. Pneu e macacão são quase foscos.
- O vidro é transparente (`opacity: 0.55`) com `depthWrite: false`, senão ele esconde o piloto no
  depth buffer. Por isso ele também não faz sombra.
- A viseira é `DoubleSide`, porque dá pra ver a parte de dentro da esfera.
- Carcaça, pneu, macacão e pele usam um único PNG (`public/textures/kart_atlas.png`), cada um na sua
  região. As áreas que recebem cor são claras e a cor do material multiplica a textura, então os 4
  karts usam a mesma imagem. A tampa do pneu tem raios desenhados porque um pneu liso girando parece
  parado. O pneu também tem `normalMap` e `roughnessMap`. Os UVs estão explicados em
  [docs/KART_MODEL.md](docs/KART_MODEL.md).
- A placa de número e o capacete são desenhados num `<canvas>` (`CanvasTexture`), um pra cada kart.
  O capacete tem a cor do kart, uma faixa e o número.
- As texturas de cor estão em sRGB (senão ficam desbotadas), com anisotropia no máximo da GPU e mipmaps.
- A placa fica 5 mm atrás da traseira da carcaça pra não dar z-fighting.

### Um modelo pra quatro karts

As geometrias ficam em cache por tipo e são compartilhadas, assim como os materiais que não mudam
(vidro, pneu, pele, viseira). Cada kart só cria o que é dele: o material da pintura, o material e a
textura do capacete e a textura do número. Assim os vértices sobem pra GPU uma vez só. O `dispose()`
de cada kart libera só o que é dele.

### Luz e sombra

- Uma luz hemisférica (azul vindo de cima, verde vindo do chão) como luz ambiente.
- Uma luz direcional fazendo o papel do sol, com shadow map de 2048×2048 e uma câmera ortográfica de
  50 × 50 m que segue o jogador, assim a resolução da sombra fica onde importa.
- Bias negativo na sombra pra evitar shadow acne.
- Tone mapping ACES Filmic.

### Animação

A animação ([`kartAnimation.js`](src/kart/kartAnimation.js)) só lê o estado da física, nunca escreve
nele.

- A física roda a 60 Hz e o monitor pode ter outra taxa, então a cada frame a posição e a direção
  do `root` são interpoladas entre o passo anterior e o atual usando o `alpha` do acumulador.
- O ângulo das rodas que vem da física vai direto no `rotation.y` dos `steerF*`.
- O chassi inclina pra fora na curva (aceleração lateral = velocidade × taxa de guinada) e abaixa a
  frente quando freia. O volante acompanha o esterço das rodas (inclusive o contra-esterço do drift),
  os braços vão do ombro até o volante e a cabeça vira pra direção em que o kart está indo de fato.
- O giro das rodas usa rolamento sem deslizamento, `ω = v / r`: a cada frame o ângulo aumenta
  `(v / r) · Δt`. Esse ângulo fica guardado no modelo, não no estado da física.

## Estrutura

```
src/
  main.js       # ponto de entrada
  game.js       # junta tudo: renderer, cena, menu, corrida, replay, resultado
  core/         # loop, entrada (teclado/controle), RNG
  config/       # tuning.js, com todos os números do jogo
  track/        # pista gerada pela spline
  physics/      # física do kart, drift, miniturbo, colisões
  kart/         # modelo do kart e animação
  ai/           # IA dos adversários
  race/         # voltas, ranking, estados da corrida, pontuação, respawn, replay, recordes
  render/       # câmeras, luzes, materiais, partículas, modo debug
  ui/           # menu, HUD, resultado, mini-mapa
tests/          # testes (Vitest)
docs/           # documentação de cada parte
```

Na pasta [`docs/`](docs/) tem a documentação de cada parte: física ([PHYSICS.md](docs/PHYSICS.md)),
pista e corrida ([TRACK.md](docs/TRACK.md)), IA ([AI.md](docs/AI.md)), modelo do kart
([KART_MODEL.md](docs/KART_MODEL.md)), pontuação ([SCORING.md](docs/SCORING.md)), ajuste de valores
([TUNING.md](docs/TUNING.md)), texturas ([TEXTURES.md](docs/TEXTURES.md)), as decisões que tomamos
([DECISIONS.md](docs/DECISIONS.md)) e o checklist da entrega ([CHECKLIST.md](docs/CHECKLIST.md)).
