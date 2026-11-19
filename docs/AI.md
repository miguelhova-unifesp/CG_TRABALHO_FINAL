# IA dos adversarios

Codigo: `src/ai/aiDriver.js` (o motorista), `src/race/raceSim.js` (chama a IA antes da fisica a cada
passo), numeros em `AI` e `AI_PROFILES` (`src/config/tuning.js`). Testes: `tests/ai.test.js`.

## Regra 4: a IA dirige como o jogador

A IA recebe o **mesmo** `KartInput` que o teclado preenche, `{ throttle, brake, steer, drift }`, e e
chamada uma vez por passo de 60 Hz, imediatamente antes da fisica (`raceSim.step`). Ela **le** o
`KartState` (posicao, heading, velocidade, drift) e o progresso na pista (`s`, `offset`, de cada kart), e
**so escreve o input**. Garantias:

- `src/ai/` nao pode importar `physics/` nem `three`: regra do ESLint (`eslint.config.js`). Nao ha
  como mexer em posicao, velocidade ou aderencia.
- Os adversarios nao tem nenhum bonus: mesma fisica, mesmos limites de motor/aderencia/drift do tipo
  de carro. Nada de rubber-band.
- Teste: a IA nao altera o estado que le e o input sai sempre em faixas validas.
- Determinismo (regra 6): o unico "acaso" e o erro de esterco, do RNG com seed (`AI.seed + vaga do grid`).
  Mesma configuracao = mesma corrida, bit a bit (teste).

## O que ela calcula a cada passo

```
1. planejamento de velocidade   v_limite = min sobre os proximos 22 waypoints de
                                  sqrt( v_curva[k]^2 + 2 * freada * distancia_ate_k )
2. outros karts                 em coordenadas da pista (arco a frente, diferenca de lado)
3. ponto de mira                waypoint a (lookBase + lookGain * v) metros a frente, deslocado de lado
4. curvatura pedida             perseguicao pura: k = 2 sen(alfa) / d
5. drift                        liga/desliga com histerese
6. comandos                     esterco, acelerador, freio, botao de drift
7. recuperacao                  preso -> re
8. erro de esterco              ruido suave com seed
```

### 1. Velocidade-alvo pela curvatura (freia antes das curvas)

`v_curva[k]` e a maior velocidade com que a **direcao normal do tipo** ainda faz a curvatura do
waypoint `k`. Vem da propria fisica: o esterco cai com a velocidade,
`k_max(v) = tan(maxSteer / (1 + (v / steerFalloffSpeed)^2)) / entre-eixos`, e a IA acha por bisecao a
maior `v` com `k_max(v) * cornerMargin >= |curvatura|` (tabela calculada uma vez por IA). O limite de
cada waypoint e trazido ate o kart pela freada que o perfil conta ter: `v^2 = v_curva^2 + 2 a d`. O
acelerador persegue `min(topSpeed * maxSpeed, v_limite)` e o freio so entra se a velocidade passar
`v_limite` por mais de `brakeBand` (1,2 m/s). Assim o boost do miniturbo nao e "freado" em reta: so se
freia por causa de curva.

### 2. Perseguicao pura

O ponto de mira esta na linha de waypoints (160, da spline) a `ld = lookBase + lookGain * v`
(limitado a 5-32 m), com o desvio lateral do perfil (`lineOffset`, que diminui ate 0 nas curvas
fechadas) mais o desvio de outros karts, sempre dentro do asfalto (`edgeMargin`). Pelo arco ate o ponto,
`k = 2 sen(alfa) / d`, e o esterco do input e `-atan(k * entre-eixos) / esterco_maximo(v)`. No drift
a direcao de referencia e a da **velocidade** (a trajetoria real), nao a do nariz.

### 3. Drift nas curvas fechadas e aproveitamento do miniturbo

O drift tem uma faixa de curvatura que nao depende da velocidade: a trajetoria tem curvatura
`cos(deriva) * tan(esterco) / entre-eixos`, entre o esterco neutro (arco mais aberto) e o interno
(mais fechado), cada um escalado pelo `steerScale` do tipo. A IA usa o drift numa curva quando:

- a direcao normal obrigaria a ir abaixo de `slowCurveFraction` (80%) da velocidade maxima, **e**
- a curvatura esta dentro da faixa do drift do tipo (entre `driftMinScale` x neutro e
  `driftCurvatureScale` x interno).

Curvas mais abertas que isso ficam na direcao normal (com freada); as mais fechadas que o drift faz
so podem ser feitas freando. Isso depende do tipo: no grampo (raio ~15-20 m) sport, sedan, gol e ford
drifam; o ford ainda carrega pouca deriva e o gol entra mais cedo.

- **Entrada:** quando a curva de drift esta a menos de `v * driftEntryWindow * perfil.drift` metros a
  frente, com velocidade acima do minimo de drift do tipo, aperta o botao com o esterco todo para o lado
  da curva (isso define o lado do drift).
- **Dentro:** acelerador a fundo, nunca freia (frear cancela o drift). Escolhe, entre o contra-esterco
  e o esterco interno, o angulo que da a curvatura pedida (inverte a funcao do drift na fisica) e
  segue o ponto de mira.
- **Saida:** solta o botao quando a curva a frente fica mais aberta que `driftExitScale` x a curvatura
  minima de drift, ou quando o lado da curva troca (nos "S" solta e entra de novo no outro lado).
  Soltar com a carga em nivel >= 1 dispara o **miniturbo** na reta seguinte: e assim que ela o aproveita.
  Com `perfil.drift = 0` nunca usa drift.

### 4. Variacao entre os 3 adversarios (personalidades, `AI_PROFILES`)

| parametro | agressivo | equilibrado | cauteloso | efeito |
|---|---|---|---|---|
| `cornerMargin` | 0.90 | 0.82 | 0.72 | fracao da direcao normal que usa nas curvas |
| `topSpeed` | 1.00 | 0.97 | 0.93 | fracao de `maxSpeed` que persegue |
| `brakeDecel` | 17 | 15 | 13 | freada que conta ter (maior = freia mais tarde) |
| `lookBase` / `lookGain` | 5 / 0.30 | 6 / 0.35 | 7 / 0.40 | distancia de mira |
| `lineOffset` | +1.0 m | -1.0 m | 0 | desvio lateral da linha |
| `steerNoise` | 0.05 | 0.03 | 0.02 | erro de esterco (RNG com seed) |
| `drift` | 1.2 | 1.0 | 0.8 | 0 = nunca; maior = entra mais cedo |
| `avoidance` | 1.6 m | 2.4 m | 3.2 m | quanto desvia de outro kart |

O perfil e independente do carro (no jogo, os 3 adversarios usam os 3 tipos que o jogador nao escolheu,
com os perfis na ordem). Com o mesmo carro (sport, 3 voltas): agressivo 147 s, equilibrado 149 s,
cauteloso 155 s.

### 5. Desvio de outros karts

Em coordenadas da pista (nao no referencial do kart, que se confunde nas curvas): o kart mais proximo
a frente (ate `avoidRange` = 30 m) ou ao lado (ate `avoidBeside` = 2,6 m atras), com diferenca de lado
< `avoidWidth` = 2,5 m, desloca o ponto de mira para o lado oposto (ate `avoidance` m, a `avoidRate`
m/s). Se ele esta bem a frente e alinhado, nao passa da velocidade dele (`followGap` = 7 m).

### 6. Recuperacao

- Tentando andar (`throttle > 0`) a menos de `stuckSpeed` por `stuckTime` (0,8 s): engata a **re**
  por `reverseTime` (1,4 s), com o esterco invertido (na re o yaw inverte) para apontar o nariz ao ponto.
- Virado para o lado errado (>~109 graus com a pista) e devagar: gira o nariz de frente para a pista.
- Se ainda assim ficar presa, vale a regra de respawn de `race/respawn.js`, **a mesma do jogador**
  (a IA nunca se teleporta sozinha). Nos testes e nas simulacoes completas isso nunca aconteceu.

## Resultados medidos (`tests/ai.test.js`)

- 3 IAs juntas (sedan, gol, ford; 3 perfis) na pista final: terminam 3 voltas em ~158-163 s, 0 respawns,
  0 batidas no rail, 3-6 toques entre karts; sport sozinho/agressivo: 147 s. Teste exige < 210 s.
- Cada um dos 4 tipos sozinho, com os 3 perfis: 3 voltas, 0 respawns.
- Com drift: carregam o grampo quase sem perder velocidade (>75% da velocidade da reta); sem drift
  (perfil `drift = 0`) freiam e passam a < 60% dela.
- Parado no meio da reta: passa sem encostar. De frente para o rail, de costas, atravessado na grama:
  volta sozinha em ~1,4 s de re, sem respawn.
- Mesma seed = mesma corrida; vaga (seed) diferente = outra corrida.

## Limitacoes conhecidas

- A linha e a do centro da pista (com desvio lateral fixo), nao a linha de corrida otima (fora-dentro-
  fora); ela nao tenta o "corte" das curvas.
- Os toques entre karts (ultrapassagens, curvas com 2 lado a lado) acontecem: a IA desvia, mas nao
  "negocia" com outra IA.
- A IA usa o drift do mesmo jeito em todas as voltas: so aproveita o miniturbo que sai naturalmente
  do fim de cada curva, nao segura o drift alem da curva para chegar ao nivel 3.
