# Pontuacao

Codigo: `src/race/score.js` (regras, puro e sem alocar), integrado em `src/race/race.js` (atualiza a cada
passo e fecha no fim da corrida). Numeros em `SCORE` (`src/config/tuning.js`). Testes:
`tests/score.test.js`. Cada kart tem o seu placar; o HUD mostra o do jogador. So **le** o estado fisico
(regra 3) e roda em passos de DT (determinismo: mesma corrida = mesma pontuacao, ponto a ponto).

## Resumo

| fonte | regra | valor atual |
|---|---|---|
| **posicao final** | tabela por posicao | 1o 1000, 2o 600, 3o 350, 4o 150 |
| **volta mais rapida** | bonus para quem fez a menor volta da corrida | +200 |
| **drift** | `driftRate x \|deriva\| x velocidade x tempo`, somado ao terminar o drift, vezes o combo | `driftRate` = 3 |
| **combo de drift** | sobe 1 a cada drift concluido **com miniturbo e sem bater**; zera em batida | x1 .. x5 |
| **batida** | rail / outro kart: perde pontos (com cooldown) e zera combo e drift em andamento | -30 / -40 |
| **fora do asfalto** | perde pontos por segundo | -15/s |

`total = max(0, posicao + volta mais rapida + drift - multas)`.

## Drift

Enquanto o kart derrapa (`KartState.drifting`), a cada passo:

```
pontos += driftRate * |deriva| * |v| * DT        deriva = atan2(vL, vF): angulo entre o nariz e a velocidade
```

Ou seja, proporcional ao angulo e a velocidade (drift mais de lado e mais rapido rende mais; o lado,
esquerda ou direita, nao importa). Num drift pleno do sport (35 graus a 22 m/s) sao ~36 pontos/s.

Os pontos ficam "pendentes" e so sao somados quando o drift **termina** (`driftEnded`, evento da fisica):

| como terminou | pontos | combo |
|---|---|---|
| soltou o botao com carga de miniturbo >= nivel 1 (`boostStarted > 0`) | pendente x **combo atual** | **sobe 1** (ate `maxCombo`) |
| frenou, saiu do asfalto, ficou lento, ou soltou sem carga | pendente x 1 | nao muda |
| bateu durante o drift | o pendente se perde; o que vier depois e novo | **zera** |
| respawn no meio do drift | o pendente se perde | nao muda |

Drifts que somaram menos de `minDriftPoints` (10) nao viram pontos nem popup. O que o jogador ve ao
concluir um drift e o popup **"+174 DRIFT x3 (turbo 1)"**: pontos ja multiplicados, o multiplicador usado e o
nivel do miniturbo. O combo "bem concluido" e justamente o que o miniturbo da (a mecanica central).

## Penalidades

- **Batida** (`hitWall` / `hitKart`, impacto acima de `COLLISION.minImpactSpeed`): -30 no rail, -40 em kart.
  Zera o combo e o drift em andamento sempre; a multa so e cobrada se passou o `collisionCooldown` (0,6 s)
  desde a ultima: raspar o rail varios passos seguidos custa **uma** multa. Popup vermelho
  "-30 BATIDA NO RAIL" / "COMBO PERDIDO".
- **Fora do asfalto**: -15 por segundo (acumula em decimais e arredonda no fim).
- O respawn em si nao custa pontos (ja custa tempo).

## Durante a corrida e no fim

- **Ao vivo** (HUD): `max(0, drift somado - multas)`, mais o combo atual e o drift em andamento
  ("Pontos 216  Combo x4  (drift +58)"). Posicao e bonus so entram no fim, quando a posicao final
  existe.
- **Para de contar** para um kart assim que ele termina a corrida (a bandeirada so o rola).
- **No fim** (`RaceResult`): cada linha da classificacao traz `score` com `position`, `positionPoints`,
  `fastestLapBonus`, `driftPoints` (+ quantos drifts, com turbo, combo maximo), `wallHits`/`kartHits`/
  `collisionPenalty`, `offTrackTime`/`offTrackPenalty`, `penalties` e `total`. O bonus da volta mais
  rapida vai para exatamente um kart. `playerScore` e o do jogador. A tela de resultado detalha por
  categoria.
- Eventos para a UI (`race.on(fn)`): `{ type: 'drift', points, multiplier, level, well, kart }`,
  `{ type: 'penalty', kind, points, kart }`, `{ type: 'combo-lost', kart }`.

## Ordem de grandeza (corrida completa das IAs, `tests/score.test.js` e simulacao)

| | posicao | volta rapida | drift | multas | total |
|---|---|---|---|---|---|
| sport (agressivo, 9 turbos, combo x5) | 1000 | 200 | ~1.3-1.6k | -0 a -110 | ~2.4-2.8k |
| sedan / ford / gol | 600 / 350 / 150 | - | ~300-400 | -0 a -80 | ~400-860 |

O drift pesa tanto quanto ganhar a corrida (como a proposta quer: o drift e a mecanica central), mas
**vencer sem derrapar** (~1.000-1.200) ainda perde de quem derrapa bem e fica em 2o (~600 + 1.500).
O ford nunca chega ao turbo nos drifts rasos que a IA faz: o combo dele fica em x1, coerente com o turbo
lento do tipo.

## Recorde pessoal

`race/records.js`, no `localStorage` (chave `kartRacing3d.records.v1`): **melhor tempo de corrida**, **melhor volta** e
**melhor pontuacao**. O tempo e a volta so valem se o jogador terminou (tempo estimado nao conta); a pontuacao
vale sempre. A tela de resultado marca "NOVO RECORDE!" em cada um que foi batido. Todo acesso ao armazenamento
tem `try/catch`: modo privado, armazenamento bloqueado/cheio, JSON corrompido ou valores invalidos nao quebram
o jogo (o recorde passa a valer so na sessao e a tela avisa que nao foi possivel salvar). Testes em
`tests/records.test.js`.

## Ajuste

Ver `docs/TUNING.md` (bloco `SCORE`). Para o drift pesar mais ou menos: `driftRate`; para combo mais
ou menos facil de encher: `maxCombo`; para punir mais as batidas: `wallPenalty`, `kartPenalty`.
