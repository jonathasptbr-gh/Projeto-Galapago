# Mapa global — o que falta (GL2 a GL7)

Estado: decidido-não-implementado

Andar para longe do início leva ao frio: mata mista, conífera, tundra e gelo. **O frio vira um lugar aonde se chega andando**, não só uma estação.

**Já existe:** a temperatura de cada lugar ([clima](../guias/clima.md)), os modelos das espécies frias, fora do mapa ([flora](../guias/flora.md)), e o ritmo de dia, estação e ano ([clima](../guias/clima.md)). Só o frio da criatura lê o lugar; o mundo desenhado é igual em toda latitude.

## Decisões do operador

Só mudam com ele (decisão do operador):

1. **Modelo D:** a temperatura vem da latitude e da altitude; a umidade de hoje escolhe mata, campo ou pântano dentro da faixa.
2. **Escala pela proporção real:** do início ao polo, a fração do ano que um humano levaria a pé do Equador ao Polo Norte: ~68% do ano, ~8,2 h de trote, ~100 mil células. O frio mais perto é a serra e o inverno.
3. **Altitude esfria na proporção do clima:** na faixa amena só o muito alto chega ao frio de verdade; a linha de neve sobe com a temperatura da faixa.
4. **Depois do polo, calota infinita:** deserto de neve, nevascas, sem alimento, para desestimular a exploração. Com uma **ilusão**: avançar parece não ter fim, mas voltar tira o jogador dali rápido.
5. **Gelo do lago:** anda-se por cima; **gelo fino quebra** (borda, degelo, frio fraco) e a criatura cai na água fria.
6. **Flora fria completa:** várias espécies por faixa (bétula, abeto, líquen, salgueiro-anão…) e chão próprio de tundra.

## As faixas

As duas direções do eixo `z` esfriam igual. A fronteira é uma língua, e a serra leva o frio para dentro da faixa vizinha.

| faixa | do equador ameno (mil células) | ΔT no fim dela | o que se deve ver |
|---|---|---|---|
| **amena** (início) | 0–19 | 0 | o mundo de hoje, neve só no inverno |
| **temperada fria** | 19–44 (começa a ~1,5 h de trote) | −9 °C | mais conífera, menos frutífera, inverno mais longo |
| **boreal** | 44–69 | −17 °C | conífera dominante, mais turfeira, lago congelado no inverno |
| **tundra** | 69–100 | −25 a −30 °C | sem árvore, arbusto baixo, musgo e líquen, neve do outono à primavera |
| **calota** | 100 em diante | −30 °C | neve o ano todo, lago congelado, quase sem rio |

Regra de ouro: na faixa amena a latitude não esfria nada; só a altitude pesa, pouco nas colinas e até −9 °C no topo da serra.

## O que falta

- **GL2 — Clima pelo lugar.** Hoje a temperatura do clima é uma só para o mundo.
  - O mostrador, a chuva e a neve leem a temperatura de onde a criatura está; a altitude entra ponto a ponto no chão: com o mesmo céu, chove no vale e neva na serra.
  - **Neve de equilíbrio:** o trecho novo da janela nasce sem neve; no frio ele já nasce branco, por uma função pura da temperatura média e da estação. Na calota a neve é permanente.
- **GL3 — Flora por faixa.** Densidade e espécies seguem a faixa; os nichos estão em `flora_especies.json`, chave `frias`. A conífera de hoje fica ao lado do abeto (operador).
  - A linha de árvore passa a ser a temperatura, no lugar do nível fixo `LINHA_ARVORE`. Proposta a confirmar: verão médio de ~10 °C, que na amena cobre de árvore a serra de hoje até o topo.
  - Tundra sem árvore, com chão e cor de grama próprios.
  - A mata boreal densa de abeto pesa mais que a conífera de hoje: medir antes de fixar a densidade.
- **GL4 — Água fria e gelo.** Hoje a água segue líquida em qualquer frio.
  - Lago congelado no inverno da boreal e o ano todo na calota: a placa, o andar por cima e o gelo fino que quebra. A queda usa o molhado e o frio que a criatura já tem.
  - Turfeira mais comum no frio; rio menor ou ausente na calota.
  - Entra como opção desligada, como toda mudança na água (regra do operador).
- **GL5 — Calota infinita.** A decisão 4. Ideia para a ilusão: além da borda, o relevo repete uma faixa estreita, e a distância de volta nunca cresce.
- **GL6 — Sol pela latitude** (opcional). Dia longo no verão do frio, sol baixo no inverno: o sol vira bússola. Hoje a latitude do céu é fixa (`latitude_graus`, −30) e o norte é `−z`.
- **GL7 — Faixas quentes** (futuro). Estepe, deserto e savana. O eixo de hoje só esfria, então pede rever o modelo.

**Quem usa depois:** a fauna lê a faixa como lê o bioma, a migração vale/serra segue a altitude fria, a zona sazonal é faixa × estação; no frio o fruto atrasa e o fogo tem menos o que queimar.

## Relevo fora da montanha (RT8, aprovado)

O mapa é plano e liso demais. Floresta, campo e serra ganham:

| forma | tamanho | como |
|---|---|---|
| **colina** | 3–8 u de altura | morro suave, com topo e outro lado; uma a cada uma ou duas telas |
| **barranco** | 1–3 u | degrau de terra na beira de rio e na encosta; o baixo se pula, o alto se contorna |
| **ravina** | 2–4 u de fundo | vala estreita que desce para o rio, com um fio de água na chuva; abrigo e passagem |
| **desnível** | até 1 u | o chão deixa de ser liso em toda parte |

- **Passagem:** sempre há caminho a pé e nada prende. Perto do início, mais suave.
- **Água:** o rio só desce, no fundo do vale, com o chão ao lado mais alto (a regra da montanha e a parte do B84 fora dela).
- **Planta e chão** acompanham a forma, com raiz e terra à mostra no barranco. A serra baixa ganha os degraus da [decisão 9](montanha.md#decisões-para-o-operador).
- **Entra** numa opção desligada, para comparar. Fixar muda o mapa e perde as crateras salvas; a vida continua.
- **Cavernas, tocas e túneis** vêm depois, com conceito próprio.

## Lugares aprovados (LC2, LC6, LC9 e LC13 a LC16)

Serra e pântano refeitos, mata fria, taiga, turfeira e vale cárstico: a ficha de cada um está no [estudo dos biomas](../estudos/liberdade-biomas/README.md), fonte até o item entrar. O vale pede conceito com o operador antes.
**Bolsões frios:** a serra e a montanha estreiam as peças das faixas frias, em manchas; o vizinho entra primeiro no chão, depois na moita, por fim na árvore.

## Perguntas abertas

1. O rio que corre também congela, ou só o lago (GL4)? E como a criatura bebe onde tudo é gelo?
2. O caminho de ~8,2 h de trote até o polo deve caber numa vida só, ou é para poucas (GL5)?
3. Como repetir o relevo além do polo sem quebrar "a mesma semente, o mesmo mundo" e o save (GL5)?
4. O frio cresce para o norte e para o sul: para que lado fica o sol de cada um (GL6)?
