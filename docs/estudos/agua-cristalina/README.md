# Água cristalina: quanto custa e como ficaria

Estado: aberto
Destino: o feito vai à [água](../../guias/agua.md), e esta pasta sai com a última etapa.

O operador quer uma água transparente como a de um jogo de referência. As imagens dele não entram aqui: são de outro jogo, e o repositório é público. Nada deste estudo está no jogo.

**O que a referência tem:** água sem brilho, que vai do claro na beira ao azul-petróleo no fundo; pedras, plantas e cardume submersos, com sombra nítida; e traço branco fino e quebrado na beira.

Atrás de quem nada, duas dobras de água de borda clara e uma trilha de espuma em cacos.

## Decidido pelo operador

- **Entra em quatro etapas**: cores; traço branco no lugar do espelho de plantas; rastro novo; fundo vivo.
- **O lago comum não precisa afundar.** O fundo dele é que varia: no banhado, lama com troncos, galhos e algas; nos outros, outros fundos. Afundar os lagos saiu da lista.
- **O rastro novo entra**, como na [folha 9](9_rastro.jpg).
- **Os cinco fundos servem**, como na [folha 8](8_fundos.jpg): lodo, folhas, plantas, pedra e areia. **O lodo está aprovado em imagem** (ramo `claude/cm2-fundo-lodo`), com poucos troncos e variados; publica com as cores (etapa 1).
- **No tronco meio de fora se sobe:** apoio e ponte, sem barrar quem nada.

## Imagens

Semente 42, primavera, 11 h, em 720p, o mesmo lugar em cada folha: [lago](1_lago.jpg), [lago fundo da montanha](2_lago_fundo.jpg), [rio](3_rio.jpg), [margem](4_margem.jpg), [ampliado](5_ampliado.jpg), [noite e cheia](6_noite_e_cheia.jpg), [reflexo das plantas](7_reflexo.jpg), [fundos do lago raso](8_fundos.jpg), [rastro](9_rastro.jpg).

- **HOJE:** o `main` com o conserto do B129, tirado do ramo dele, ainda não publicado.
- **LEVE:** só cores, transparência, menos reflexo, leito mais claro e espuma mais fina.
- **COMPLETO:** LEVE mais pedras, plantas e peixes no fundo e o traço branco, sem espelho de plantas nem riscos da correnteza. Nas folhas 1, 4, 6 e 7 o lago comum está com 1,8 u, o que não vai entrar; na 8, com os 0,32 u de hoje.
- Na ampliada a câmera andou um pouco para o lado entre uma versão e outra.

## O que se achou

- **A cor vem da fundura.** No lago comum (0,32 u) a água fica verde-água clara; o azul-petróleo aparece nos lagos da montanha (1,4 u).
- **No raso, quem dá o caráter é o fundo:** a cor do leito e o que há nele mudam o lago inteiro, sem mexer no mundo nem no nado.
- **O reflexo apaga o fundo.** Com ele baixo, o espelho das plantas [quase não se vê](7_reflexo.jpg), e continua custando o mesmo.
- **O objeto submerso não precisa de leitura nova na água:** ele se pinta já compensado pela água que terá por cima.
- **O rastro já existe no jogo**, em V, com anel no pulo e no mergulho. Falta o desenho: a conta de onde ele passa é a mesma.

## Os fundos do lago raso

Um por lago, em manchas, escolhido pelo que há em volta; junto da foz, a areia do rio entra em qualquer um.

| fundo | onde | o que tem | água |
|---|---|---|---|
| lodo | banhado e pântano | lama escura, troncos meio de fora, galhos, algas, lentilha-d'água na beira | esverdeada, menos clara |
| folhas | dentro da mata | folhas caídas, galhos, um tronco ou outro | cor de chá |
| plantas | campo aberto | fitas e folhas largas em manchas, areia entre elas | clara |
| pedra | serra e laje | pedras baixas, seixos, laje rachada | clara |
| areia | foz, praia, banco de cascalho | areia ondulada, poucos seixos e galhos | a mais clara |

No pântano de água turva, só o que chega perto da superfície aparece: tronco, alga e lentilha.

## O rastro de quem anda na água

- **As duas dobras do V:** cada uma entorta o que está no fundo, escurece por dentro e tem um fio claro em cada borda.
- **A trilha de espuma:** quase cheia atrás do animal, depois em cacos, que somem em ~3 s.
- **Os anéis** do pulo, do mergulho e dos peixes ganham a mesma dobra.
- No raso, a pata que só molha faz pouco rastro, como hoje. A gota que salta é outro item (R51, no [Estacionamento](../../conceito/README.md#estacionamento)).

## Custo

**Contado aqui** (`bench/custo_fragmento.mjs`, estação `lago`, 720 × 1444, com o espelho refeito no quadro). O peso é estimativa de contas por pixel, em % do quadro de hoje; não é tempo.

| lago | chamadas | triângulos | peso no pixel | peso no vértice |
|---|---|---|---|---|
| HOJE | 278 | 490 mil | 100% | 100% |
| LEVE | 278 | 487 mil | +0,1% | −1% |
| COMPLETO, sem o rastro novo | 256 | 417 mil | −1,6% | −19% |
| o mesmo, com espelho | 285 | 497 mil | +1,0% | −1% |
| COMPLETO com o rastro, ela nadando (contra HOJE nadando) | 256 | 415 mil | +0,3% | −19% |
| fundo de lodo, folhas, plantas, pedra, areia | 254 a 259 | 485 a 736 mil | −1,6 a +0,7% | −16 a 0% |

| peça, no lago | efeito | trabalho | arquivos |
|---|---|---|---|
| cores, reflexo, leito claro | nenhum | 1 sessão | `estilo.json`, `agua_relevo_view.ts`, `terreno_relevo_view.ts` |
| tirar o espelho de plantas | −25 chamadas, −82 mil triângulos, −2,6% no pixel | com o traço, 1 sessão | `agua_espelho.ts`, `main.ts` |
| traço branco | +2,5% no pixel, um alvo a mais no desenho em 1/3 | (acima) | `agua_menor.ts`, `agua_correnteza.ts` |
| rastro novo | +2% no pixel, no mesmo alvo do traço; nenhuma chamada nem triângulo | 1 sessão | os do traço |
| fundo vivo, montanha e lago comum | +8 chamadas, com a sombra; tapa chão que se pintaria | 3 sessões | peça nova por chunk, regra em `sim/`, `terreno_relevo_view.ts` |

- **O traço e o rastro contam hoje em todo pixel de água.** Limitá-los à beira e à volta do animal baixa os dois.
- **Triângulos dos fundos, a não repetir:** o ensaio desenha a janela inteira, também fora da vista, com formas pesadas: até 220 mil. O teto do lote são os 82 mil que o espelho libera: corte por chunk, alga e planta mais simples, folha e lentilha em cartão.
- **Já medido no S24:** o espelho custa 3,4 ms no lago (14%), 6 em `pedras` e 2,8 nos vagalumes, refeito em todo quadro; andando ele se refaz em metade deles, parado em um de quatro ([tabela](../desempenho-navegador/README.md)).
- **Só o S24 responde:** quanto pesa o alvo a mais na memória da placa, e a sombra dos objetos.
- **O menor teste que decide:** no commit do traço, uma peça `agua-traco` no teste de desempenho, rodada em `lago` e `pedras`, já quente, ao lado de `agua-espelho`, que já existe.

## Onde conflita

| onde | o que fazer |
|---|---|
| cheia e rio cheio | o fundo escurece na faixa alagada ([imagem](6_noite_e_cheia.jpg)): acertar a cor da lâmina da cheia junto |
| água turva e chuva | continuam turvas |
| poças | ficam como são |
| cachoeira e corredeira | mantêm a espuma própria; o traço não entra no branco |
| noite | funciona; as pedras do fundo ficam bem à vista, talvez claras demais |
| Artístico | a água dele fica como é, de cor sólida (operador): do fundo vivo só se monta ali o tronco que sai da água, e o rastro de quem nada segue o de hoje, que combina com ela; o rastro novo é só do Natural |
| tronco meio de fora | o rastro o contorna |

## Etapas

Cada uma num merge que se reverte sozinho:

1. **Cores e transparência.** O operador aprovou as cores do ensaio, vistas sobre os fundos novos (terceira coluna das folhas de fotos do ramo `claude/cm2-fundos`): são elas que entram.
2. **Traço branco no lugar do espelho de plantas.** O que sai paga o resto.
3. **Rastro novo**, que usa o alvo da etapa 2.
4. **Fundo vivo:** os cinco fundos e os lagos da montanha prontos no ramo `claude/cm2-fundos` (o lodo, aprovado pelo operador, dentro dele); sai junto com a etapa 1.
   - Folhas [de cima](10_lodo.jpg), [de perto](11_lodo_perto.jpg) e [de noite](12_lodo_noite.jpg): o lodo. Dos troncos vale a folha [dos três lagos](13_lodo_tres_lagos.jpg): menos e mais variados.
   - [Folhas](14_folhas.jpg), [plantas](15_plantas.jpg), [pedra](16_pedra.jpg) e [areia](17_areia.jpg): dois lagos de cada; e [o tronco no Artístico](18_tronco_artistico.jpg).
   - A terceira coluna das folhas de fotos, menos na da noite e na dos três lagos, usa as cores do ensaio, só no navegador da foto: elas são da etapa 1.

## O ensaio

[`ensaio.patch`](ensaio.patch) é protótipo, sobre o commit `e2ce9cba` (ramo `claude/agua-b129`); a versão final entra fixa, sem chave. [`captura.mjs`](captura.mjs) tira as fotos; [`video.mjs`](video.mjs), os quadros dela andando.

```bash
git apply docs/estudos/agua-cristalina/ensaio.patch
(cd web && pnpm exec vite build)
node docs/estudos/agua-cristalina/captura.mjs /tmp HOJE,COMPLETO,LODO '[{"n":"margem","x":55,"z":684.5,"zoom":0.62}]'
node docs/estudos/agua-cristalina/video.mjs /tmp COMPLETO '{"x":-926,"z":-140,"zoom":0.75,"quadros":64,"rota":[[-933,-139],[-926,-142.5],[-918,-138.5]]}'
```

- `?agua=leve` e `?agua=completo` ligam cada versão; `&fundo=lodo|folhas|prado|pedra|areia` escolhe o fundo do lago raso; `&sem=fundo,objetos,traco,rastro,espelho` tira peças do COMPLETO (em `sem=espelho`, o espelho volta).
- **A não repetir:** os objetos só nascem na janela da abertura, os peixes e as plantas ficam parados, e a cor da água de cada fundo vale para o mundo inteiro.
- **Não conferido:** o rastro na corrente e no raso, outras estações, chuva, neve, pântano, cachoeira, Artístico e o aparelho. A suíte de testes não rodou com o ensaio; o typecheck e o build passam.
