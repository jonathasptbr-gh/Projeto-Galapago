# Rios que levam às montanhas: o ensaio em mapa

Estado: aberto
Destino: a regra aprovada vai a [rios](../../guias/rios.md) no lote que a construir; as [decisões](../../conceito/montanha.md#os-rios-levam-às-montanhas-decidido-pelo-operador) estão no conceito. As montanhas a cada ~1500 u já estão [no jogo](../../guias/mundo.md#montanha).

**O pedido:** subir um rio sempre leva a uma montanha. Uma montanha a cada ~1500 u; uns rios atravessam lagos, outros vão direto; 1 em cada 4 nascentes fora das montanhas, em riacho fino e curto que deságua num maior; no encontro, o da montanha é o mais largo, de água clara e com pedra no leito.

**O que existe:** só o ensaio, em `web/bench/rios_montanha/`, que lê o relevo de verdade e não muda o jogo. Os mapas ficam no ramo `claude/rios-montanha-imagens`.

## Hoje e a regra nova

Oito sementes, quadro de 4000 × 4000 u em volta do começo.

| | hoje | regra nova |
|---|---|---|
| nascentes na montanha | 1 a 2% | 76 a 78% (em regiões inteiras; no quadro, 67 a 78%) |
| subindo sempre pelo mais largo, a partir de um rio de montanha, chega a uma | – | 100% |
| subindo de qualquer água corrente, chega a uma | 1 a 2% | 88 a 92%; o resto é riacho de fora, que acaba na própria nascente |
| comprimento, da nascente ao fim | 150 u (o maior, 354) | 1150 u (o maior, 2416); riacho de fora, 135 |
| rio no quadro | 115 a 121 km | 42 a 48 km |
| distância até água corrente | 35 u (a pior, 155) | **110 u (a pior, 533)** |

Números do meio são medianas. "Na montanha" é onde ela soma 9 u ou mais ao chão.

Prova larga, em 60 sementes e 960 regiões: nenhum rio cruza outro, sobe ou morre no seco, e a ordem de visita não muda o resultado.

Parte disso a regra garante por construção: descer sempre, três nascentes em cada quatro na montanha, o riacho de fora mais fino. Os cruzamentos e os cortes são medida de verdade.

Duas revisões tentaram quebrar a regra. A última achou um cruzamento em ~4300 regiões, já corrigido.

## A regra

1. **Malha de montanhas.** Um nó a cada 1500 u, com variação; o primeiro é a montanha de hoje, no mesmo lugar. A malha gira para o começo do jogo cair no meio de quatro montanhas, a 776 u ou mais de todas. Entre duas, 1060 u ou mais.
2. **Região.** As quatro montanhas em volta fecham uma casa. A divisa passa pelos cumes, e por isso nenhum rio a atravessa: cada região se calcula sozinha, em qualquer ordem. A água dela acaba num lago grande ou pântano perto do meio; na do começo, num lago junto ao jogador.
3. **Caminho.** De 3 a 5 nascentes por encosta descem pelo vale mais barato e se juntam ao rio que já existe. Cada bacia de 256 u sorteia se o rio atravessa o lago dela ou passa ao largo. O chão ganha uma rampa de 4,5 u da divisa ao meio, para a planície ter queda.
4. **Nascentes de fora.** Uma para cada três da montanha, de 80 a 260 u de comprimento; só deságuam em rio de montanha e nunca passam da largura dele.
5. **Largura.** Cresce a cada encontro, até ~5,6 u de lâmina na foz.
6. **Nível.** Medido no chão da linha pronta, só desce, e é um só dentro do lago.

## O que ainda não está bom

- **Gargantas:** na planície o leito corta 3 u ou mais do chão em 10% do caminho, 14 u no pior. Na montanha, mais de 10 u em 1 a 2%, e 46 u no pior ponto: um cânion raro.
- **Encontro contra a corrente:** 1 em cada 8 afluentes chega meio de frente.
- **Nascente colada:** 1 em cada 100 nasce a menos de 25 u de outro rio.
- **Lago:** em 2 a 5%, o rio entra e sai do mesmo lado; em 2 a 4%, há degrau de mais de 1 u na entrada.
- **Trecho quase reto:** até 234 u com menos de 3 u de desvio; o normal é até 140.
- **Água na tela, FPS e aparelho:** nada medido. O mapa é desenho do ensaio, não imagem do jogo.

## O que hoje depende de bacia fechada

| parte | o que quebra | tamanho |
|---|---|---|
| nível dos lagos | cada lago tem o seu, sem escada entre eles; passa a vir da região | grande |
| rio entre bacias | quem busca a divisa vira corda reta, calado; todo rio começa em nascente e acaba em lago ou afluente | grande |
| lago com saída | ganharia delta, boca e pluma onde a água sai | médio |
| lago e pântano grandes | fundo, contorno e anel são feitos para os pequenos; a várzea pede fim no lago | médio |
| chuva e cheia | continuam, se cada trecho morar na sua bacia | pequeno |
| trilhas | nascem do plano da montanha, que lê a água dela: a região dos rios tem de estar pronta antes | médio |
| recanto | ainda não há código dele: nada a quebrar | – |
| bichos, som e névoa | leem a água no ponto: aguentam | quase nada |
| começo do jogo | precisa contar a saída do lago | pequeno |
| testes | 130 a 150 arquivos de 551, uns 25 com coordenada fixa de água | grande |

## Plano

Cada etapa se publica sozinha, sobe a `VERSAO_GERADOR` e se reverte sozinha. Antes de cada uma que muda a vista, imagem de um lugar só.

| etapa | o que o jogador ganha | risco | custo |
|---|---|---|---|
| 1. Rios que atravessam regiões | subir o rio leva à montanha; rios ainda ao largo dos lagos, fim em lago grande ou pântano | **alto** | **grande** |
| 2. Lagos com saída | metade das bacias no caminho passa a ser atravessada | médio | médio |
| 3. Água clara e pedra pela origem | no encontro se vê qual rio seguir | baixo | pequeno a médio |
| 4. Nascente do tamanho do rio (R47) | a nascente da montanha e a de fora se distinguem | baixo | médio |

**1. Rios que atravessam regiões.** A região calcula só as **portas**: onde o rio passa de uma bacia a outra, com nível, largura, direção e origem (2 por bacia, até 8). Ela fica pronta antes do plano da montanha, que lê a água. Cada bacia traça o próprio trecho entre portas, com a máquina de hoje.

- *Custo:* 170 a 270 ms por região no contêiner (530 no pior), num Worker, uma vez; no celular, falta medir.
- *Risco:* o nível. Erro na porta é degrau ou água no ar, por isso o teste das portas entra antes do desenho.
- *Testes:* é aqui que a maior parte dos de água se refaz.

**2 a 4** usam o que a etapa 1 já entrega: o nível único do lago, a origem e a largura de cada trecho. As cores e a pedra pedem imagem e medida de FPS.
