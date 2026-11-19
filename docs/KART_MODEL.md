# Modelo do kart

Codigo: `src/kart/kartModel.js` (hierarquia), `src/kart/kartShapes.js` (forma por tipo),
`src/kart/kartAnimation.js` (animacao procedural), `src/kart/kartRig.js` (geometria do volante e dos bracos).

## Hierarquia (identica para os 4 tipos - 21 nos)

```
root            Group  posicao/heading interpolados do KartState
├─ chassis      Group  rola e arfa (animacao procedural, so le o estado)
│  ├─ body      Mesh   carcaca (ExtrudeGeometry do perfil lateral, com bevel)
│  ├─ windows   Mesh   cabine em vidro escuro translucido
│  ├─ number    Mesh   placa traseira, CanvasTexture por instancia
│  ├─ wing      Mesh   aerofolio traseiro (lamina + placas + suportes); so visivel nos karts que o escolhem
│  ├─ exhaust   Mesh   escapamento na traseira; a chama do boost nasce na ponta dele
│  ├─ steeringColumn Mesh  coluna de direcao (fixa)
│  ├─ steeringWheel  Mesh  volante (aro + raios): gira com o esterco VISUAL das rodas da frente
│  ├─ armL, armR     Mesh  bracos: do ombro ate a mao no aro, orientados e escalados a cada frame
│  └─ driver    Group  posicao do banco por tipo
│     ├─ torso  Mesh
│     └─ head   Mesh   gira para onde o kart realmente vai
│        └─ helmet Mesh  2 materiais: casco (cor da instancia) + viseira
├─ steerFL      Group  pivo de esterco (rotation.y)
│  └─ wheelFL   Mesh   no de giro (rotation.x)
├─ steerFR      Group
│  └─ wheelFR   Mesh
├─ wheelRL      Mesh
└─ wheelRR      Mesh
```

(Eram 15 nos; a proposta descreve ~16 com aerofolio, escapamento, coluna, volante e bracos, que somados dao
21 por contar o volante e cada braco como um no.) Nos acessiveis por nome em `model.nodes`. As pecas novas sao
filhas do `chassis` (e nao do `driver`) para o volante e os bracos continuarem visiveis na 1a pessoa, onde
so o torso, a cabeca e o vidro somem (`setCockpitView`).

## Convencoes

- Origem no chao, no meio do entre-eixos. Frente = +Z, +X = esquerda.
- O cilindro do pneu tem o eixo "assado" em X (`rotateZ(pi/2)`), por isso o proprio Mesh e o no
  de giro. Rotacao positiva em X leva o topo da roda para +Z (rolar para frente).
- `steerFL/FR.rotation.y = state.steerAngle` (o angulo ja esta na convencao de yaw).
- Giro das rodas: `frontSpin`/`rearSpin += velocidade / wheelRadius * frameTime`, guardados em
  `model.anim` (visual, nunca no estado fisico). Fora do drift as duas usam `forwardSpeed`.
- **Rodas no drift** (`kartAnimation.js`, so le `KartState`): as rodas da frente vao do esterco
  fisico para o **contra-esterco**, apontando para a velocidade (angulo de deriva
  `atan2(vL, vF)`), misturado por `state.driftAmount` (mesma rampa da aderencia) e limitado a
  `STEERING.maxSteer` para o pneu nao entrar na carcaca. A frente rola com a velocidade na direcao
  da roda; a de tras gira `1 + KART_ANIM.driftWheelspin * driftAmount` vezes o que rolaria
  (patinando). Testes em `tests/kartAnimation.test.js`.

## Animacao do corpo (`kartAnimation.js`, `kartRig.js`; so le o `KartState`, regra 3)

Numeros em `KART_ANIM` e `KART_RIG` (`config/tuning.js`); o que acumula (filtros) fica em `model.anim`.

| parte | o que faz |
|---|---|
| **chassi: roll** | rola para FORA da curva: `rollGain x velocidade x taxa de guinada` (aceleracao lateral; a taxa vem de `heading - prevHeading` do passo fisico), limitado a `rollMax` (~4 graus). Maior no drift que na curva normal |
| **chassi: pitch** | aceleracao longitudinal medida entre frames (filtrada): a frente mergulha na frenagem (pitch +) e levanta na aceleracao, limite `pitchMax` (~2,6 graus). Um respawn nao vira tranco (aceleracao limitada a 40 m/s^2) |
| **volante** | `rotation.z = -esterco visual x steeringRatio` (3,2): vira a esquerda = anti-horario visto pelo piloto. No drift segue o **contra-esterco** das rodas da frente (o piloto vira o volante para onde as rodas apontam) |
| **bracos** | do ombro (banco + `shoulderUp`) ate a mao no aro ("10 e 2", `handAngle`), com o volante girado: `handPosition` (matematica pura em `kartRig.js`, testada) |
| **cabeca** | gira `headSlipGain x deriva + headSteerGain x esterco visual` (limite `headMax`, suavizada): olha para a direcao REAL do movimento e antecipa a curva |

Pausa (`frameTime = 0`) congela a pose (os filtros nao andam). O modelo ja sai da criacao com a pose inicial
(volante reto e bracos nas maos, `poseSteering`): os bracos sao cilindros de comprimento 1 e, sem isso,
apareceriam como hastes verticais onde a animacao nunca roda (o preview do menu).

Posicoes por tipo em `kartShapes.js`: `wing` (centro do aerofolio), `exhaust` (lado e altura do escapamento) e `hub`
(cubo do volante, **acima do topo da carcaca**, porque o piloto fica "dentro" do bloco da carcaca). Testes
(`tests/kartRig.test.js`) conferem em todos os tipos que o volante fica acima da carcaca e dentro da cabine, que os
suportes do aerofolio tocam o topo da traseira e que o comprimento do braco fica razoavel em todo o curso do volante.

## Por tipo (kartShapes.js)

| | sport | sedan | gol | ford |
|---|---|---|---|---|
| perfil | baixo, bico afilado, traseira em bezier | alto, frente/traseira quase verticais, porta-malas | hatch curto: capo curto, teto ate o fim, traseira quase vertical | picape antiga: capo longo e alto, cabine curta e recuada, cacamba rebaixada (perfil em degrau) |
| cabine | recuada, vidro traseiro "fastback" | centralizada, teto reto | longa, vidro traseiro quase vertical | curta, recuada, cola na cacamba |
| comprimento da carcaca | ~3,0 m | ~3,3 m | ~2,95 m | ~3,5 m |
| largura da carcaca | 1.30 m | 1.36 m | 1.28 m | 1.36 m |
| raio do pneu | 0.30 m | 0.32 m | 0.30 m | 0.34 m |
| entre-eixos (tuning) | 2.1 m | 2.2 m | 2.0 m | 2.5 m |

So perfis 2D + medidas; nada de logos. O `ford` foi encurtado (1,74 m a frente) para caber, com o
chanfro, na caixa `BODY_FRAME` da projecao do atlas (teste em `tests/kartUV.test.js` e
`tests/kartTypes.test.js`). Os faroizinhos do atlas ganharam um 2o par mais alto, que so aparece nas
frentes altas (sedan, gol, ford).

Geometrias sao cacheadas por tipo e compartilhadas; `dispose()` do modelo libera so o que e da
instancia (material de pintura, material/textura do numero e do capacete). `disposeKartGeometries()` libera o cache.

## Texturas e UV (`kartUV.js`)

Um atlas compartilhado, `public/textures/kart_atlas.png` (1024x1024), com um retangulo por peca
(`ATLAS_RECTS`, 8 px de margem). Layouts em `docs/img/uv_kart_<tipo>.png` (sport, sedan, gol, ford).

| peca | UV |
|---|---|
| carcaca (`body`) | projecao em caixa por triangulo, eixo dominante da normal: lateral (z, y), topo (z, x), frente/tras (x, y); 256 px/m em todas (`BODY_FRAME` cobre os 4 tipos) |
| pneu | banda: u = volta inteira (16 garras inteiras = emenda continua), v = largura; tampas: UV radial do cilindro no retangulo do cubo |
| torso, cabeca | UV parametrico da esfera/cilindro remapeado para o retangulo (polo com u limitado a [0,1]) |
| capacete | **fora do atlas**: UV parametrico da esfera (u = longitude, v = 1 no topo), `CanvasTexture` por kart (`HELMET_*` em `kartUV.js`) |
| cabine (vidro), viseira | sem textura |
| placa de numero | `CanvasTexture` por instancia (inalterada) |

A pintura usa o material `paint` da instancia (`map` = atlas, `color` = cor do kart): o atlas e
claro nessas areas e a cor multiplica. Pneu, macacao e pele sao materiais compartilhados com o
mesmo atlas e cor branca; o pneu tambem usa `kart_atlas_normal.png` e `kart_atlas_roughness.png`
(mesmo layout, relevo so na banda e na tampa).

O capacete tem material proprio por kart (cor branca, `map` = `createHelmetTexture` em
`render/materials.js`): base na cor do kart, faixa de corrida do topo ate a nuca, faixa escura no
equador e o numero em disco branco nos 2 lados (u = 0 e 0.5) e na nuca (u = 0.75). A viseira
(u = 0.25) e o 2o grupo de material. Canvas de 512 x 200 px: proporcao da volta no equador sobre o
arco do topo a borda, para o texel ser quadrado no equador (perto do topo a longitude comprime,
como em qualquer esfera; por isso o desenho la so tem faixas ao longo dos meridianos).
