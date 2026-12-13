# Água — direção

> As etapas A0–A6 estão feitas e descritas no [guia da água](../guias/agua.md);
> a direção escolhida pelo operador em 2026-12-10 foi **cristalino**, reflexo
> **R2** (por tela) e brilho **B2** (cintilação na direção do sol), com os
> ajustes registrados no [roadmap](../ROADMAP.md#água--visual-e-fluidez-feito).
> Este texto vale para o que ainda vai nascer em volta da água e para ajustes
> de aparência.

## Alvo

- **Cristalino** nos lagos e rios: leito à vista no raso, cor pela
  profundidade, reflexo da cena e cintilação do astro de frente.
- **Pântano parado e turvo:** água opaca que espelha o céu, leito escondido;
  a cor e a absorção ficam em `estilo.json` (`agua.turva`,
  `agua.absorcao_turva`) para ajuste a pedido.
- Peças novas na água (plantas da F3, fauna de água) seguem a luz e o clima
  da cena e cabem nos cortes por perfil (ALTA/MÉDIA/BAIXA) só por uniforms.

## Fora do que existe

- **Gelo:** no inverno a água segue líquida. Congelar é decisão do operador
  (muda travessia e mecânica, não só aparência).
- Margens, várzea, pântano e plantas de água formam o bloco
  [rios, margens e pântano](../ROADMAP.md#rios-margens-e-pântano) (R1–R6).
- **Grama sob a poça** (achado da A7): a grama é instanciada na montagem do
  chunk e não lê a água da grade, então a poça de chuva no gramado fica quase
  toda escondida pelas lâminas — antes e depois da A7. Deitar ou encurtar a
  grama onde há água viva (uma amostra a mais por instância de grama, e uma
  textura da profundidade subindo quando a grade muda) é decisão de design e
  de custo do operador. A água em chão nu (cratera, aterro, margem) já aparece.

## Riscos e limites

- Celular: a cena tem ~460–550 chamadas de desenho e ~0,8–1,2 M triângulos
  (captura de 2026-12-10). Captura não mede FPS: o operador confere
  `?debug=1` no aparelho.
- A captura por software não mostra bem brilho e movimento; o acerto fino
  pede rodadas de vídeo/olho no celular.
- Sem gasto externo (texturas pagas, APIs) sem autorização.

## Tipos de margem (análise, 2026-12-13)

Pedido do operador depois da A8c: hoje quase toda margem é o mesmo perfil
(concha + faixa rasa + subida até o chão, com lama), e lê como "valeta".
O barranco agradou porque a grama vai até a borda dele. Possibilidades, todas
como parâmetros contínuos do mesmo perfil (`chaoCortado`: largura da faixa
rasa, largura e expoente da subida) mais o alcance da grama
(`pertoDaAguaNaArea`) e da lama (casca), escolhidos por lado do rio pelo
contexto e por um ruído largo, sem fronteira:

| tipo | forma | onde nasce | o que muda |
|---|---|---|---|
| **gramado até a água** | encosta mansa e larga, sem faixa de lama; a grama encolhe só nos últimos 0,1–0,4 u e alguns fios ficam na água rasa | campo e planície, chão pouco acima do rio (< ~0,4 u), trecho reto ou de remanso | subida larga e de expoente baixo; faixa de grama curta; lama só em manchas raras |
| **várzea / brejo** | faixa larga quase no nível, água espalhando em dedos rasos, juncos/taboa | baixada ao lado do rio, perto do lago e do pântano | faixa rasa de 2–4 u; poças fixas rasas; flora nova de brejo |
| **praia de cascalho** (existe na curva de dentro) | banco de seixos largo | curva de dentro | só ampliar: banco maior nas curvas fortes |
| **barranco** (A8c) | parede de terra, grama até a borda | curva de fora, canal encaixado | variar altura e camadas de terra; raízes expostas |
| **laje de pedra** | margem e leito de rocha, pequenos degraus d'água | serras (chão alto e íngreme), corredeiras | rocha no lugar da lama; pedras grandes; os degraus do nível viram quedinhas |
| **terraço** | dois níveis: um patamar baixo (várzea estreita) e, atrás, o barranco | rio médio e grande, vale largo | perfil com dois degraus em vez de um |
| **beira de mata** | árvore inclinada sobre a água, raízes na beira, folhas boiando | floresta | decoração da flora na beira; sombra na água |

Recomendação: começar pelo **gramado até a água**, que mais diversifica
com menos peça nova (só parâmetros do perfil, da grama e da lama), e pela
**várzea** perto do lago. Depois a laje de pedra nas serras. Cada lado do rio
ganharia uma "receita" contínua (como o `barranco` da A8c), levada ao chão
por mais canais do atributo `margemViva` (a receita e o gramado existem
desde a R1: [guia](../guias/agua.md#receita-de-margem-e-gramado-até-a-água-r1); cascalho e barranco variado
na R2: [guia](../guias/agua.md#praia-de-cascalho-e-barranco-variado-r2); várzea na R3:
[guia](../guias/agua.md#várzea--brejo-r3)). Decidido em 2026-12-13: todos
entram, na ordem do [roadmap](../ROADMAP.md#rios-margens-e-pântano)
(R1 gramado, R2 cascalho e barranco, R3 várzea, R4 pântano, R5 laje, R6 beira
de mata com a F3); o terraço fica na fila do bloco.

## Linha da margem e correnteza (análise, 2026-12-13)

Observação do operador depois da R1: a linha d'água do rio segue alinhada
demais, como um canal. A margem deveria ondular de leve — alargar e afinar,
fazer voltinhas e pequenas reentrâncias — pelas pequenas variações do
terreno da borda. E a correnteza deveria ser rápida no meio e ir parando
até a margem; riacho rápido de encosta forte oscila pouco na margem, rio
lento e largo oscila mais.

**O que existe hoje** (medido no código):

- A largura da lâmina já varia (A8, `fatorMargem` na
  [hidrografia](../../web/src/sim/mapa/hidrografia.ts)): dois ruídos de
  mundo de ondas ~10 u e ~5 u, ±42% da meia largura, um campo por margem.
  A amplitude é **a mesma em todo rio**, sem relação com declive, largura
  ou velocidade; num fio de 0,6–1 u de meia largura isso dá ±0,3–0,4 u
  numa onda de 10 u — pouco para o olho, que lê canal. Não há onda curta
  (1–3 u), que é o que faz a reentrância e o "dente" de terra.
- A correnteza desenhada (`fluxoVisual` em
  [agua_fluidez](../../web/src/sim/agua_fluidez.ts)) tem velocidade única na
  seção, pelo declive do nível; só a pluma da foz desacelera. O friso de
  espuma da beira já depende da velocidade (A8b), mas não há perfil
  centro → margem.

**Proposta** (para estudo, sem implementar):

1. **Amplitude pela energia do rio:** um índice de "calma" por ponto,
   `calma = (1 − correnteza normalizada) × largura relativa`, faz a
   amplitude do ruído da margem ir de ~±15% (riacho rápido de encosta: a
   água corta reto, margem firme) a ~±50% (trecho lento e largo, remanso,
   perto da foz e do lago). Contínuo ao longo do rio, sem quina.
2. **Uma oitava curta:** somar uma onda de ~2–3 u com amplitude pequena
   (≤ 0,25 u absolutos, também pela calma) para as reentrâncias e pontas de
   terra; limitada pela malha de 0,5 u (`MEIA_LAMINA_MIN`) para não virar
   dente. O contorno analítico (A5c) já desenha a linha entre os vértices,
   então a onda curta aparece sem refazer a malha.
3. **A margem segue o chão:** onde o terreno da borda sobe um pouco (ruído
   do relevo), a água recua; onde baixa, ela entra — amarrando a onda à
   altura do chão em vez de um ruído solto. Combina com a receita de
   margem (R1): gramado e várzea ondulam mais, barranco e laje menos.
4. **Perfil de velocidade na seção:** a velocidade desenhada cai do eixo
   para a beira (≈ `1 − (d/meia largura)²`, chegando a ~0 na linha d'água);
   as linhas de fluxo e a espuma andam rápido no meio e quase param na
   margem, e as reentrâncias viram remansos parados. Só desenho: o
   `velocidadeCorrenteza` da regra (travessia, respingos) não muda.

**Riscos:** a largura mexe no contorno, então o censo da A5c, a travessia
e o vau precisam passar de novo; os fios d'água (riacho fino) não podem
estreitar abaixo de `MEIA_LAMINA_MIN`; a junção e a foz já usam máximo suave
e podem pedir ajuste. Teste lógico mede a amplitude por trecho; a leitura de
"canal" contra "rio natural" é de olho, no aparelho.

## Revisão de naturalidade (análise, 2026-12-13)

Pedido do operador depois da R3: os contornos e arredores de rios e lagos
ainda leem artificiais (enseadas, barrancos, gramado perto da água, excesso
de bordas de lama). A análise, feita no código, aponta três causas e o
bloco [margens naturais](../ROADMAP.md#margens-naturais-agora) (N1–N6) as
ataca antes da R5 e da R6.

**Causas:**

1. **Tudo pela distância horizontal à água.** Terra molhada (~1,35 u),
   terra úmida (até 2 u) e grama que encolhe (0,3–1,8 u) são faixas
   paralelas à linha d'água, de largura quase fixa — leem como contorno
   desenhado. Na natureza a umidade segue a **altura acima da água** (e o
   solo): faixa de centímetros no barranco, larga e recortada no plano.
2. **Água imposta ao relevo.** O rio é a reta nascente → lago com duas
   senoides (o relevo não o desvia; onde o chão sobe, ele corta canal de até
   2,6 u; onde baixa aquém do lago, o nível sobe de volta). O lago é um disco
   cavado (±18% de ruído) com foz em trombeta, que lê como estuário.
3. **Tipos de margem por ruídos independentes** (9 a 16 u), não por causa:
   a margem troca de tipo a cada 10–15 u, em retalhos.

**O que a natureza faz** (referência da "realidade ilustrada"):

- **Lama é exceção**: faixa de oscilação do nível (até a cheia), água lenta
  que deposita, bebedouro e trilha de bicho, beira de lago em seca. A beira
  comum é **vegetada**, e a vegetação perto da água é **mais alta e densa**:
  gramado baixo → capim alto e ciperáceas → junco e taboa no raso parado →
  nenúfar no remanso → nada na correnteza. É ela que borra a linha d'água.
- **Seção assimétrica na curva**: o fundo encosta na margem de fora (poço
  azul), a de dentro é rasa e sobe devagar sobre o banco; entre as curvas,
  rasos com corredeira. Banco e erosão ficam um pouco rio abaixo do ápice.
- **Energia do rio** (declive × tamanho) decide o tipo: rio forte tem pedra,
  cascalho, barranco e margem firme; rio lento tem lama fina, várzea, juncos
  e margem que ondula.
- **Planície**: junto ao rio, um dique marginal um pouco mais alto; atrás, a
  baixada encharcada; lagoas alongadas e paralelas ao rio, muitas em
  crescente (meandro abandonado), ligadas a ele em poucos pontos — não dedos
  perpendiculares em pente.
- **Lago**: a beira é a curva de nível do terreno no nível d'água (braços
  nos vales que chegam, pontas nos espigões, raso largo no lado manso); na
  foz, o rio deposita um **delta** que avança no lago.
- **Rio no vale**: segue o fundo do vale, que tem a escala dele; baixada no
  caminho vira lagoa ou brejo de passagem; corte fundo só em serra (garganta
  de pedra). O meandro tem onda de ~10–14 larguras do rio e é assimétrico.
- **Mata ciliar**: em campo aberto o rio se vê de longe pela faixa de mata
  de galeria ou de arbustos; na curva de fora o barranco derruba árvores
  (troncos na água).

**Planos anteriores revistos:** o terraço sai da fila (na escala de 1–5 u
lê como degrau; entra o dique + baixada da N5); a "margem que ondula e
correnteza na seção" entra na N2; o núcleo da F3 (capim alto, ciperácea,
junco, taboa) sai da R6 e vira a N3, antes da laje; a R4 (banhado) fica, e
a N1 tira dela a lama permanente à vista (o chão fica úmido sob vegetação),
a N3 a cobre de plantas e a N5 a refaz como baixada atrás do dique.

## Beira exuberante (observação, 2026-12-13)

Do operador, depois da etapa do chão da beira (print no aparelho, curva de
rio com praia de cascalho, lama e grama):

- Ainda há muita variação de cor sem suavizar as fronteiras: na print, a
  lama escura da casca de relevo, a terra úmida mais clara do chão em volta
  dela, o cascalho amarelado da praia e a grama se encontram em bordas duras.
  Hipótese a medir: a casca (`relevo_view`) pinta a lama sem as camadas do
  `chao_view` (detalhe, umidade, tinta), então a mesma `#5b4733` sai mais
  escura nela que no chão logo ao lado.
- A grama deve ficar gradualmente **maior** conforme se aproxima do rio, no
  lugar do tapete baixo: o operador esperava musgo ou veludo e leu como
  grama rasa.
- Nas manchas de lama sem grama, uma "entrada" do lado do campo com a grama
  baixa, como o ponto de descida por onde se costuma chegar à água. Ideia,
  não regra de ferro.
- Mais adiante, a vegetação exuberante em volta do rio cresce com a flora
  diversificada (N3, R6).

Virou a etapa CB2 do [roadmap](../ROADMAP.md#margens-naturais-agora).

## Chão da beira: cor, lama e tufos (análise, 2026-12-13)

> Executada em 2026-12-13: o que existe está no [guia da água](../guias/agua.md#chão-da-beira-grama-lama-e-tufos).

Pedido do operador depois da N2 (três prints no aparelho): tufos verdes na
água, tufinhos soltos sobre a lama, e cores demais no chão — do verde do
limo ao laranja e aos marrons da lama. Preferência: onde o chão seria verde,
**grama** (nem que seja um tapete de cartões em miniatura, cheio o bastante
para não ver o solo); a lama deve variar pela **textura e pela saliência**,
não pela cor.

**Causas** (lidas no código):

1. **Tufos na água.** (a) O gramado da R1 deixa fios entrarem até
   `GRAMADO_DENTRO` (0,45 u) na água, e a N1 semeia a célula d'água rente à
   beira; num fio d'água de ~1,2 u de largura isso cobre ~3/4 do canal. A
   N2 só corrigiu o erro da amostra de 1 u, não a regra. (b) As "plantas
   baixas dentro" do olho d'água (A8b, `decorDaMargem`) são de propósito,
   mas leem como arbustos de terra plantados na água.
2. **Tufinhos soltos na lama.** A grama tem dois limiares
   ([grama_lote](../../web/src/sim/grama_lote.ts)): o tapete de cartões some
   abaixo de `CARPETE_SOME` (0,8) e os fios só abaixo de `GRAMA_SOME` (0,3).
   Na faixa 0,3–0,8 — a transição da lama com causa (`naLama`), a beira
   rente (`GRAMA_RENTE`) e o recuo do banco — o solo fica nu com fios
   curtos e isolados por cima: os "tufos aleatórios".
3. **Cores do chão** ([terreno_relevo_view](../../web/src/terreno_relevo_view.ts)):
   o chão da beira empilha ~8 cores independentes — base do bioma (verde
   saturado onde a grama rareia), terra úmida (`uTerraMolhada` × 1,18),
   limo/musgo em manchas (`uMusgo`, sob a grama da beira, no brejo e na
   nascente), encharcado (× 0,82), brejo (× 0,8), lama (`uTerraMolhada` com
   `tomBioma` 0,82–1,18), barranco (`uBarranco`), camadas (`uCamada`) e
   praia — cada uma com o seu ruído de 0,01 a 1,7 ciclos/u. O resultado são
   retalhos de verde, marrom, castanho e laranja. A lama já tem a **casca de
   relevo** da C4 ([relevo_view](../../web/src/relevo_view.ts): malha que
   levanta e recebe luz), mas o chão embaixo dela varia sobretudo pela cor.

**Proposta** (para aprovar):

- Sem fios dentro d'água fora do raso parado (várzea, banhado, remanso): no
  rio, a grama para na linha d'água; as plantas do olho d'água saem para a
  borda (o junco e a taboa da N3 ocupam o raso depois).
- Fios e tapete com o mesmo limiar: onde a grama some, some inteira (borda
  recortada por um ruído, não fios soltos); onde fica, tapete cheio.
- O verde pintado no chão sai: sob a grama, terra neutra coberta pelo
  tapete denso (o carpete ganha cobertura onde hoje o chão "fazia" o verde);
  limo/musgo vira grama baixa ou fica só no leito sob a água e no musgo da
  nascente, rente às pedras.
- Lama de uma cor só (família `uTerraMolhada`, um pouco mais escura rente à
  água), com a variação pela casca de relevo e pelo grão (normal perturbada,
  brilho de molhado nas poças rasas), não por manchas de tom; o laranja e os
  castanhos ficam só no corte do barranco.

**Riscos:** densidade de grama (FPS no aparelho: o tapete mais cheio custa
cartões); a N1 mede a lama à vista pela cor; os testes de grama da R1/N1
(fios na água, grama até a beira) mudam de número. Cabe como etapa própria
antes da N3 (ou como o começo dela, que já é a vegetação da beira).

## Beira de junco: densidade e custo (observação, 2026-12-13)

Do operador, depois da [N3](../guias/agua.md#vegetação-da-beira-n3) (no
aparelho; avaliação geral, não ao pé da letra):

- A **ciperácea não se distingue da grama**: precisa de cores bem diferentes
  do capim.
- **Mais junco**, junto da ciperácea e na água perto dela: vegetação mais alta
  e fina que a grama comum, com a mesma função de **preencher** as margens.
- Nas **margens do rio, mesmo com pouca correnteza**, a borda pode ter essa
  vegetação (a N3 deixou só a grama comum em trechos de rio e córrego).
- Junco e taboa estão interessantes, mas **ralos dentro d'água**: o junco vive
  em molhos e grupos densos que fecham a área, quase um gramado; poucas taboas
  e muito mais juncos.
- **Desempenho**: o jogo ficou pesado. Rever se as plantas precisam ser
  objetos 3D: cartões (billboards) como os da grama devem sair muito mais
  baratos; ver se algo na forma feita desperdiça desempenho.

Medido na N3 (janela 5×5 do `--lobo 131,190`): ~400 touceiras de 54–221
triângulos (junco ~190, ciperácea ~210), +54 mil triângulos na flora (+7%) e
+55 grupos de instância (um `InstancedMesh` por malha por chunk, material do
sub-bosque com vento e dupla face). A grama da mesma janela tem ~127 mil
cartões (4 triângulos) e ~76 mil fios. Um cartão cruzado de junco custaria ~4–8
triângulos contra ~190 da malha: a densidade pedida só cabe por esse caminho.

Virou a etapa N3b do [roadmap](../ROADMAP.md#margens-naturais-agora).

Feito na N3b ([guia](../guias/agua.md#beira-de-junco-densidade-e-custo-n3b)).

## Beira de mata: arbustos, flutuantes e mata ciliar (observação, 2026-12-13)

Observação do operador depois da R6 ([guia](../guias/agua.md#beira-de-mata-e-resto-da-f3-r6)):

- **Arbustos em painéis ficaram muito ruins.** Testar muito mais painéis
  por moita, com desenho de folhas vazado ou furado (a luz passa entre as
  folhas), não só girando o eixo: deslocar também o centro de cada painel,
  para a moita ter volume. Se o resultado não ficar decente, partir para
  modelo 3D (de preferência um arbusto leve, instanciado como a flora). Hoje
  cada moita tem 1–2 cartões cruzados e uma copa deitada (a coluna do atlas
  é uma silhueta cheia).
- **O que boia não segue a inclinação do rio.** O cartão plano (folhas,
  agrião; o nenúfar do remanso também) fica no nível do ponto onde nasceu,
  na horizontal; o rio desce ao longo da correnteza (`declive`), então
  metade do cartão fica sob a lâmina e metade acima. Causa provável: falta
  inclinar o cartão no sentido da correnteza (ou ler o nível nos cantos).
  Junto do B2 (a ondulação corta o que boia).
- **A mata da beira deve ser mata de verdade.** Em volta da água, além dos
  arbustos e da vegetação rasteira, árvores e mata volumosa: matas e
  florestas crescem justamente perto da água, pela irrigação (é a mesma
  razão da grama mais alta rente à água, CB2). Hoje a margem (G2) é mata
  ciliar rala (0,1 árvore por célula, calibrada no orçamento de triângulos
  da janela inicial) e a R6 não pôs árvore nova. O custo pede medida: o
  operador já achou o jogo pesado na N3b.

Virou a etapa R6b do [roadmap](../ROADMAP.md#rios-margens-e-pântano).
