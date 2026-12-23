# Câmera com perspectiva — o zoom que não parece perto

Estado: aberto
Destino: decisão do operador; o que for feito vai ao [guia da criatura](../../guias/criatura.md#câmera) e ao [guia do desenho](../../guias/render.md).

**A perspectiva ajuda? Sim, mas leve e só de perto: 25° no fim da pinça, com as árvores diante dela sumindo (opção D).**

## Por que hoje parece longe

- A câmera é ortográfica, a 60 u dela em qualquer zoom. A pinça só recorta um pedaço menor da vista: é uma lupa, não uma aproximação.
- Tudo tem a mesma escala. A grama na beira de baixo da tela e a do alto têm o mesmo tamanho, e o olho lê isso como uma foto tirada de longe.
- A −23°, toda copa nos 60 u entre a câmera e ela pode entrar no quadro. É a árvore "na frente" que o operador estranhou; o furo só abre um buraco nela.

## O que foi comparado

Altura da pinça 6 (a mínima), inclinação −23°, ela do mesmo tamanho no plano do foco.

| opção | o que é |
|---|---|
| **A** | hoje |
| **B** | ortográfica; some a copa e o tronco cujo pé já ficou abaixo da tela |
| **C** | perspectiva de 20°, 30° e 45° no fim da pinça, sem sumir nada além do furo de hoje |
| **D** | perspectiva de 25° com o sumiço de B |

Na C e na D o zoom de partida é o de hoje, igual: a câmera só começa a chegar ao aproximar, e o ângulo abre aos poucos. Na D ela sai de 60 u ou mais e termina a 13,5 u.

Cenas: campo, mata, margem com salgueiro, paredão (de frente, de costas e na beira), noite, mata com o celular deitado, corrida em 3 instantes e a pinça em 5 alturas.

## O que as imagens mostram

- **B** limpa a mata, mas a imagem continua chapada. No campo e na margem quase não muda. No paredão de costas, a pedra tapa a criatura inteira, como hoje.
- **C** dá a proximidade: a planta de baixo cresce, o fundo recua, aparecem troncos e mata ao longe. No paredão de costas a pedra fica atrás da câmera, e ela aparece.
- **C a 20°** ainda deixa copa na frente. **A 30°** limpa quase tudo, mas a vista chega ao limite da janela carregada. **A 45°** mostra céu e o fim do mundo carregado, e a cena vai a 2 ou 3 vezes os triângulos.
- **D** tem quase toda a profundidade da C de 30°, com a frente limpa e folga até a borda.
- **Pinça:** nas 5 alturas ela não muda de escala. No meio (12) uma copa ainda cobre o canto: o sumiço precisa entrar mais cedo que no protótipo.
- **Corrida:** o caminho se lê nas quatro. Na C e na D ela cresce quando o adianto a leva para a beira de baixo: na D, ~20% mais alta que hoje no instante 1 e ~45% no 2 (medido na imagem). A medida é a do centro da tela; tem de passar a ser a dela, já na etapa 1.
- **Noite e deitado:** o mesmo resultado; a noite não piora.

## Tabela

| | A | B | C 30° | D 25° |
|---|---|---|---|---|
| proximidade | — | pouca | muita | muita |
| árvore na frente | sim, com furo | não | quase não | não |
| fundo ÷ frente (tamanho) | 1 | 1 | menor ainda que D | ~1/3 |
| chão visto atrás dela, no plano | ~9 u | ~9 u | ~25 u | ~19 u |
| borda da janela (a troca começa a 24 u) | longe | longe | no limite | 5 u de folga |
| código | — | pequeno | grande | grande |

Cena sem a sombra, em mil triângulos / chamadas, com o celular em pé:

| cena | A | B | C 20° | C 30° | C 45° | D |
|---|---|---|---|---|---|---|
| campo | 208 / 91 | 208 / 92 | 229 / 101 | 327 / 133 | 633 / 262 | 269 / 114 |
| mata | 354 / 151 | 363 / 147 | 390 / 167 | 525 / 199 | 705 / 285 | 443 / 185 |
| margem | 217 / 98 | 217 / 98 | — | 392 / 173 | — | 277 / 134 |
| paredão, de frente | 156 / 62 | 156 / 62 | 145 / 60 | 144 / 58 | 147 / 60 | 144 / 58 |
| corrida, 3 instantes | 210 a 321 / 99 a 129 | igual a A | — | 404 a 436 / 152 a 170 | — | 371 a 389 / 139 a 159 |
| beira do paredão | 176 / 80 | — | — | 518 / 185 | — | 422 / 151 |

- Referência: o campo no zoom de **partida** já custa 289 / 144. De perto, a D fica abaixo disso no campo. A beira do paredão é o pior caso: 2,4 vezes, com o vale escondido atrás da borda sendo enviado.
- Um redesenho inteiro da sombra custa parecido nas opções (47 a 114 mil, 45 a 82 chamadas; a de 45° chega a 148 mil).
- **Grama:** a densidade não muda. A lâmina da frente cresce ~1,4 vez e a do fundo encolhe a menos da metade; pode cintilar mais no alto da tela.
- **Sem medida daqui:** FPS, calor, cintilação e enjoo. O contêiner não tem GPU, e as imagens são paradas.

## O que não é câmera

- **Altura do olhar:** testada a −18° (com 25°). Dá mais proximidade, mas vê ~36 u de chão, além da troca de janela. Só com a janela maior ou névoa que feche o fundo.
- **Céu e horizonte:** no plano, a D não os mostra. Na beira do paredão a ortográfica de hoje já mostra céu, e a D mostra o mesmo.
- **Pelagem:** ela é facetada, sem pelo. Mais perto, isso aparece mais; é pele, para depois do esqueleto.
- **Arbusto e sub-bosque** não têm furo. Diante dela, tapam hoje e tapam um pouco mais com a perspectiva. É a etapa 3.
- **Desfoque:** o tilt-shift funciona na perspectiva, com o fundo mais desfocado. Não precisa de mudança para testar.
- **Pinça mais curta** (abaixo de 6): barata, mas só amplia; não foi testada.

## O que quebra

P: até ~20 linhas. M: um arquivo com teste novo. G: conta nova e prova. "Feito" = já está no protótipo.

| arquivo | o que supõe | conserto |
|---|---|---|
| `controls.ts` | distância fixa e projeção | M, feito; faltam P em `manterNaVista`, `limitesDaVista`, `calmaDoGiro` e `manterNaJanela`, que usam a conta plana |
| `sim/camera3d.ts` | o adianto na corrida pela conta plana | M, falta: o tamanho dela constante fora do centro |
| `sombra_cache.ts`, `sombra_tela.ts` | o mapa guardado só aceita vista ortográfica | **G, falta.** Sem isso a sombra é refeita inteira todo quadro, também parado |
| `caixa_sombra.ts` | a caixa sai da pegada ortográfica | nada para começar: a caixa cobre a D no plano; conferir na beira do paredão. Depois pode encolher |
| `render.ts` | profundidade linear e raios paralelos (névoa, feixes, desfoque) | M, feito |
| `agua_relevo_view.ts` | idem, no reflexo, no brilho e no recorte das poças | M, feito |
| `main.ts` | pegada da câmera nos 4 cantos; névoa contada da câmera | P, feito |
| `oclusao_view.ts` | o furo até a câmera | P, feito; falta entrar mais cedo na pinça |
| `ar_vento_view.ts`, `vento_visivel_view.ts`, `agua_respingos_view.ts`, `nuvem_cratera_view.ts` | tamanho do ponto sem distância | P, feito (dividir por `w`; na ortográfica nada muda) |
| `estilo_imagem.ts` (Pixel e Artístico) | a grade de pixels presa à ortográfica | G; deixar esses modos na câmera de hoje |
| recortes de chunk, flora e frutos, `origem_render.ts`, `ceu_view.ts` | usam a matriz da câmera | nada |
| toque e traço (`screenToGround`) | usa o raio da câmera | nada na conta; no alto da tela o mesmo dedo cobre ~2,3 vezes mais chão, e o traço longe fica menos preciso |

## Riscos

- **Enjoo ou tranco:** girar com a câmera perto varre depressa a planta da frente. Só o aparelho diz; o tremor do esbarrão também precisa ser visto.
- **Estilo:** o jogo perde de perto o ar de maquete e ganha o de estar no chão. De longe, nada muda.
- **Preço:** a sombra guardada é a otimização que mais depende da ortográfica.

## Plano da D

Cada etapa entra atrás de **CÂMERA PRÓXIMA** (⚙ › TESTES DA VERSÃO), desligada por padrão.

1. **Jogável no celular:** a câmera da D, ela do mesmo tamanho também na corrida, o sumiço das copas e o mapa de sombra guardado valendo na perspectiva. A sombra entra já aqui: sem ela, o FPS que o operador visse seria falso. Ele olha: proximidade, enjoo ao girar, traço no alto da tela.
2. **Movimento:** limites e giro com a conta certa, sumiço mais cedo na pinça.
3. **Frente limpa:** arbusto e sub-bosque colados na câmera também somem.
4. **Custo:** caixa de sombra menor e o vale escondido na beira do paredão, se o aparelho pedir.

**Se a resposta for não:** a B sozinha é barata e resolve a árvore na frente na mata, sem dar proximidade.

**Protótipo:** ramo `claude/prototipo-camera`, sem publicar; `?camera=a|b|c20|c30|c45|d|d18`. Nele a sombra ainda é refeita todo quadro.
