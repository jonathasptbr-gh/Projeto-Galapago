# Água — a lâmina e o que mexe nela

A lâmina desenha, com o mesmo material, a água fixa dos rios e lagos e a simulada das poças e da cheia. Espuma e rastro saem dela mesma; só os respingos são malha à parte.

| assunto | guia |
|---|---|
| onde há água, nível, cachoeira, chuva e cheia | [rios](rios.md) |
| chão, pedras e plantas da margem; a beira que ondula | [beira](beira.md) |
| peixes e sapos | [fauna](fauna.md#peixe-e-sapo) |
| lama, neve e chão molhado | [clima](clima.md#superfície-do-chão) |

## Lâmina

Arquivos: `agua_relevo_view.ts`, `agua_menor.ts`, `agua_reflexo_corpo.ts`, `agua_espelho.ts`, `agua_caustica.ts`

[`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts) desenha tudo com um material (`materialAguaRasa`).

A lâmina fixa tem uma malha por chunk (`laminaDoCampo`, no Worker); a da grade, uma malha só em volta da câmera. O que cada modo liga sai de `perfilDoModo` ([`qualidade.ts`](../../web/src/qualidade.ts)).

| | NATURAL | [ARTÍSTICO](#água-plana) |
|---|---|---|
| refração do leito | sim | não |
| cáustica | sim | não |
| reflexo | plantas, bichos, animal e céu | nenhum |
| ondulação da margem | sim | sim |

### Em menos pixels

A cor da água sai num alvo com **1/3** do lado da tela, no NATURAL e no ARTÍSTICO, sem opção em ⚙ (operador). O resto da cena segue em 720p.

Vale para rio, lago, poça e cheia. Fica de fora a água das quedas, que tem outro material.

A cor da água é `A + K × fundo`, e só essa conta, no fim, precisa do fundo. Por isso são três passos ([`agua_menor.ts`](../../web/src/agua_menor.ts)), na primeira lâmina do quadro, depois da cópia da cena:

1. **`agua_prof`:** a profundidade da cena vai ao alvo menor, a mais longe de cada bloco. A pedra só apaga a água onde o bloco inteiro é pedra, e a cor dela nunca entra no alvo.
2. **`agua_menor`**, a gêmea da lâmina: o programa inteiro da água, sem ler o fundo nem recortar a margem. Grava A, K e, na terceira cor, o desvio da refração e a distância à margem.
3. **A lâmina de sempre**, no pixel cheio e com a profundidade da cena: lê os três com filtro, lê o fundo desviado e recorta a margem pela distância.

- **A borda fica no pixel cheio:** pedra, planta, animal e queda cortam a água pela profundidade da cena. A linha da margem sai da distância filtrada e pode andar menos de um pixel.
- **Junto da linha** mudam de cor uns poucos pontos (até ~60 na tela), a até 3 pixels dela: é o alcance do filtro, um pixel do alvo menor.
- **Um material, uma gêmea:** `materialAguaRasa` cria as duas, e todos os chunks dividem o material. A malha que chega andando já vem certa.
- **Os programas** saem no boot (`aquecerAguaMenor`); os do outro modo, no toque do MODO.
- **No ARTÍSTICO** o alvo leva outra coisa: os campos dos desenhos da [água plana](#água-plana), que a lâmina corta no pixel cheio.
- O alvo se refaz com o tamanho da cena a cada giro, e o velho se solta no começo do quadro (`prepararAguaMenor`).

**Conferir:** `node bench/agua_menor.mjs` (`--modo artistico`), em `web/`: pixels pintados, o que muda na imagem e fora da água (tem de ser 0), com fotos; teste `agua_menor.spec.mjs`.

**Armadilhas:**

- **Conta nova que mistura ou cobre `outgoingLight`** depois da refração tem de mexer em `kFundo` também: sem isso o fundo aparece por cima dela. O `agua_menor.test.ts` cobra.
- As cores do alvo vão multiplicadas pela cobertura, e quem compõe divide pelo alfa filtrado: o pixel vazio não pesa e a beira não escurece.
- O passe da profundidade é um triângulo sem atributo: `renderBufferDirect` não sobe geometria. Com um quadrado comum ele não desenha nada e, sem erro nem mudança na imagem, a água roda atrás de tudo.
- O desvio cabe até 0,8 de inclinação da onda (`DESVIO_MAX`), que a corredeira usa; K, até 1,7 (`K_MAX`), na cáustica.
- O quadro se conhece pelo contador do three, não por `copiado`: a etapa `agua-copia` segura `copiado`, e a água não pode parar junto.

### Água plana

Arquivos: `agua_plana.ts`

No [modo ARTÍSTICO](render.md#modo-artístico), a lâmina e as cachoeiras têm outra cor, com a mesma malha, a mesma margem e o mesmo movimento. As cores estão em `estilo.json` › `artistico`.

- **Lâmina** (`COR_DA_AGUA_PLANA`): três faixas de borda nítida pela profundidade, quase da mesma cor (operador).
  - Linha branca na margem (na linha d'água que se vê, `planaMargem`, não na da malha) e espuma de borda nítida em volta da pedra, na corredeira e atrás de quem nada.
  - A água barrenta tem cor própria. De noite escurece com o lugar.
- **O que sai:** fundo refratado, cáustica, espelho, brilho do sol e a mancha macia dos juncos (`perfilDoModo`, `OTIM.sombraJunco`). Sem a cópia da cena, a névoa da cachoeira não se apaga perto da pedra.
- **Nítida em 1/3:** cada desenho (faixas, risco, margem, espuma) é um campo, a distância até a borda dele. O alvo menor guarda os campos e a luz; a lâmina os lê com filtro, e `planaPinta` corta a borda e pinta no pixel cheio.
  - A cor pronta em 1/3 borrava as bordas (ensaio recusado). Desenho novo entra como campo, nunca como cor já cortada, e mais largo que um pixel do alvo com a câmera longe: a marola fina da margem fica de fora, porque vira pontilhado, e os anéis da chuva e das pedras são grossos.
- **Riscos:** no rio, claros e compridos no rumo da corrente, andando com ela; na água parada, poucas meias-luas que nascem e somem no lugar.
  - O risco vem pronto numa textura (`pixelsDoRisco`), deitada nos dois rumos fixos (`RUMOS`) mais perto da corrente do ponto, em duas fases: quatro leituras. Cada trecho do rio está numa hora do ciclo.
- **Cachoeira** (`corDaQuedaPlana`): branca, com os fios num tom claro só. A luz é a da lâmina (`planaLuz`), sem sombra nem relevo, para as duas se emendarem na borda.
- **Peixe** (`PEIXE_PLANO`): só escurece a água embaixo, mais de noite, e assim segue o tom dela também na barrenta; corpo e cauda, sem sombra, dorsal nem peitorais.
- **A chave** (`AGUA_PLANA`, `definirAguaPlana`) é do material: no NATURAL nada disto entra no programa. Os programas compilam no toque do MODO.

**Armadilha:** o risco num rumo fixo do mundo fica atravessado no rio (recusado pelo operador); no rumo exato de cada ponto, estica em manchas.

**Conferir:** ⚙ › MODO, em TELEPORTE › **LAGO** e **CACHOEIRA**; a corredeira, como em [Correnteza e espuma](#correnteza-e-espuma); teste `agua_plana.test.ts`.

### Corpo e fundo

- **Cores** (`agua` em [`estilo.json`](../../dados/estilo.json), operador): cada água tem a rasa, a funda e a absorção, com que o fundo se perde canal a canal na profundidade. Pouco reflexo, para o fundo aparecer.
  - **A clara** vale no rio, na cachoeira e nos lagos de plantas, pedra e areia; **a de lodo**, esverdeada, e **a de folhas**, cor de chá, só no lago delas. `tintaAgua` diz por vértice quanto há de cada uma, e `aguaCores` mistura.
  - **A poça** tem a dela, mais azul e com mais reflexo: rasa demais, a clara não se veria. A água turva usa outra curva.
  - **A cheia**, e a cratera ao lado da água, levam a cor do rio ou do lago mais perto, que passa à da poça de 1 a 4 u da beira (`campoDaCorDoRio`).
- **Refração:** antes da primeira lâmina do quadro, `copiarFundoAgua` copia a cor da cena para um alvo auxiliar. Só o que o chão marcou como leito (`ALFA_LEITO`) se desloca; animal, tronco e margem ficam no lugar.
- A profundidade só se copia com a névoa de uma cachoeira à vista (`temNevoaDeQueda`): é ela que a lê.
- **O fundo é o leito:** a lama do banhado e a da chuva, como a da beira, param até ~0,35 u água adentro (`relevoLamaEntra`). Mais fundo, apareciam em manchas de borda reta e escureciam o lago.
- A poça sobre terra não tem leito marcado: absorve, mas não desloca o fundo.
- **Sem a refração** (só na medição ou num desenho fora do alvo da cena), a água mistura por alfa, com a absorção média.
- **Cáustica:** uma rede de luz no raso, mais fraca no fundo e junto da crista do rastro; some na água turva. Lê uma textura de células que se repete sem emenda (`agua_caustica.ts`).
- **Conferir:** ⚙ › TELEPORTE › LUGARES › **LAGO**, no raso; testes `agua_menor` (a refração e a cor que o fundo atravessa) e `agua_medicao` (a cáustica).

### Fundo vivo

Arquivos: `sim/mapa/fundo_lago.ts`, `sim/mapa/fundo_vivo.ts`, `sim/fundo_malha.ts`, `fundo_vivo_view.ts`

- **Um fundo por lago** (`fundoDoLago`), pelo voto da volta a 4 u da beira: serra dá pedra, mata folhas, campo plantas. Banhado só ganha com 70% (`LODO_DE`): quase todo lago tem um setor dele. Pântano é lodo; o lago do alto da montanha, que não é bacia, é pedra.
- **Qual fundo há em cada ponto** (`fundosEm`): o peso de cada um, que some rio acima. A areia toma a foz, a praia da curva de dentro e o banco de cascalho, só na água mansa.
- **O fundo de cada lago vem do Worker com a janela** (`fundosNaArea`, `receberFundos`): o voto lê a rocha em volta, e no pé da montanha, feito no quadro, ele engasgaria o jogo.
- O leito e a lâmina o recebem por vértice (`CANAL_DO_FUNDO`). No leito, folhas, plantas, pedra e areia têm cor própria (`LEITO_DO_FUNDO`), e o lodo é a lama da várzea. O vértice seco encostado na água leva a média dos molhados em volta: sem isso a cor do rio entrava em cunhas pela beira.
- **O que nasce em cada um** (`CHANCE`), em manchas, numa malha por chunk feita no Worker:
  - **lodo:** lama escura, troncos, galhos, alga, e lentilha na beira;
  - **folhas:** folhas caídas em montes, galhos e um tronco ou outro;
  - **plantas:** fitas e folhas largas que balançam devagar, com fundo limpo entre elas;
  - **pedra:** grupos de uma pedra maior e até três menores, sempre debaixo d'água, seixos, e laje rachada no leito, em manchas; planta e seixo não nascem por dentro delas; no lago fundo as pedras crescem;
  - **areia:** poucos seixos, um galho ou uma planta.
- **Folha e seixo são cartões** que seguem o chão canto a canto; planta e pedra, formas simples. Só tronco, galho e pedra fazem sombra.
- **O que está na água se pinta compensado** pela água de cima, na cor dela (`fundo_vivo_view`), só pela altura sobre o leito: vale também na cheia. O alvo da cena tem 8 bits, então com muito reflexo a madeira escura clareia.
- Ele se desenha antes da lâmina: por isso a câmera da água se põe antes da cena (`ligarReflexoDaAgua`).
- **Troncos por lago** (`troncosDoLago`): no lodo, nenhum a quatro, e na mata, até dois, pelo sorteio e pelo tamanho do lago, a `ENTRE_TRONCOS` uns dos outros e de tipos diferentes: encostado, à flor d'água, toco ou afundado (este não na água turva).
- **O que sai da água sustenta** (`troncoQueSustenta`): é [ponte](criatura.md#contato-e-pulo-automático-r7) para quem segue o tronco ou cai do pulo nele; quem o cruza nadando passa reto, na altura da água. A cheia que o cobre desfaz a ponte; toco e afundado não são. Não abriga nem cria larva.
- **Bicho que nada** trata o tronco e a pedra como beira a pique (`bordaComBarreiras`): o peixe em fuga dá a volta e o sapo se esconde neles. O que nasceu onde depois se montou uma pedra passa para a água ao lado (`tirarDasPedras`), e dali quase sempre vai embora: o lugar dele acabou.
- **No Artístico** só se monta o que sai da água, a casca dos troncos e dos tocos, sem galho (`FundoVivo.fora`). O que sustenta e o que barra é igual nos dois modos.
- Testes `agua_cores`, `fundo_vivo`, `fundo_vivo_fundos`, `fundo_lago_worker`, `fundo_vivo_sementes` (trinta sementes; com `CONTAGEM=1` diz o que há em cada lago), `fundo_vivo_view` e `tronco_do_lago`.

### Reflexo

- **Rios e lagos refletem árvore, planta baixa, junco, bicho e o animal do jogador; poças e cheia, só o céu e o animal** (operador). O resto é o céu pintado.
- **O espelho de plantas** (`agua_espelho.ts`): antes da cena, como a sombra, o que reflete se desenha de cabeça para baixo num alvo de um terço do lado da tela, com o vento dele, a copa simples da sombra e uma luz só.
  - **Um alvo para todas as águas:** na câmera ortográfica, subir a água só desloca a imagem refletida. O alvo se desenha para o nível mais baixo da tela, e cada lâmina soma o deslocamento dela. Na câmera próxima vale o nível do meio, e os outros saem aproximados.
  - O alfa guarda a altura do que reflete. A primeira leitura a estima e a onda entorta a segunda nessa medida: o pé do junco quase não balança. A força cai de 80% no pé para 40% na copa (`FORCA`, escolha do operador): inteira, o salgueiro vira mancha verde.
  - **Não refletem** grama, o que boia (nenúfar, vitória-régia), chão, pedra, paredão, a água das quedas nem inseto (`grupoDoEspelho`).
  - **Ritmo** (`espelho.cada`): girando, todo quadro; andando, um sim e um não; parado, um em quatro; um salto da câmera refaz já. Andando, o alvo de um quadro atrás cai no lugar certo.
  - **Só entra o que pode cair em água à vista** (`JanelaDaAgua`), e a mesma planta de todos os chunks vai numa chamada (`Lote`), sem vértice repetido (`gemeaDeSombra`). O que cai fora do alvo sai.
  - **A copa vai da base para o topo** (`doAvesso`), porque aqui se olha de baixo: na [ordem da tela](arvores.md#copa-de-ramos-e-billboards), quase dobraria o pixel trabalhado.
  - **A conta dura** até a câmera girar, andar 2 u para onde ia (`ANDAR`) ou 0,25 u para outro lado (`DESVIO`); parada, a janela é a do alvo. Só se reenvia o que mudou.
  - O animal do jogador ficaria um passo atrás no alvo: entra pelo passe dele, refeito em todo quadro.
  - Nada tapa o reflexo: o morro não esconde o que está atrás. Por isso a planta com a base mais de `PAREDAO` acima da água não se reflete nela: estaria no alto de um paredão.
  - Com o rio de cima e o poço na mesma tela, ela vai ao alvo com a altura da base no alfa (negativo), e cada água decide por ela. A água bem abaixo do nível de referência fica só com o céu.
  - Os programas dele compilam no boot e com cada chunk novo (`aquecerEspelho`).
- **O animal na poça e na cheia** (`agua_reflexo_corpo.ts`): as malhas dele, e só elas, se desenham outra vez, espelhadas no nível da água, num alvo do tamanho dele na tela.
  - A lâmina lê o alvo uma vez por pixel, só no retângulo do reflexo. Ele aparece inteiro, também o que a câmera não vê (a barriga), sem planta junto.
  - O espelho fica na projeção: o corpo não se move, e a luz, a sombra e o programa são os do quadro. O que está sob a água é cortado.
  - Só com água ao pé dele (`aoPeDe`). Perto de rio ou lago, o mesmo alvo serve à lâmina deles.
  - A poça mais de 0,3 u acima dele e atrás não o mostra (`POCA_ACIMA_DELE`): o raio dela sobe, e ele está embaixo.
  - O que estiver entre ele e a água não tapa o reflexo: uma pedra ou planta rente ao corpo não aparece na frente dele.
- **Na cheia, rios e lagos inteiros também só refletem o céu e o animal:** a lâmina da grade os cobre (`pesoCheia`, já com 2,5 cm) até a água baixar, e o espelho não desenha nada. O mesmo vale para o trecho de rio em volta de uma cratera.
- **Sol e lua:** o brilho usa uma onda capilar própria (`aguaCapilar`), que só inclina a luz. Os vértices não se movem por ela.
- Numa câmera ortográfica todo ponto vê o astro no mesmo ângulo: sai um campo de cintilações, não uma estrada de sol.

**Conferir:** ⚙ › TELEPORTE › **LAGO**, numa margem com árvores, e **CACHOEIRA**, no poço; teste `agua_reflexo.spec.mjs`.

### Acertos da água

- a lâmina da grade é turva no pântano (`turbidezDoRelevo`): a cratera e a faixa alagada não ficam cristalinas;
- na cheia, a corrente da foz segue no lago (as bocas entram no fluxo da grade);
- na cheia, o recorte da malha cobre qualquer giro da câmera (`giro` em `regiaoDaCamera`): sem leito seco ao girar depressa;
- os anéis de chuva só aparecem com pingo no ar (`densidadeAneisChuva`).

**Conferir:** ⚙ › TELEPORTE › **PÂNTANO** e abrir uma cratera na água; teste `agua_desenho_grade.test.ts`.

### Opções de medição

As [etapas da GPU](medicao.md#etapas-da-gpu) que mexem na água, medida como a opção a deixa:

- `agua-contato` tira o contato, os anéis e o rastro; `agua-movimento`, a marola, a espuma e os pingos.
- `agua` esconde tudo; `agua-luz`, `agua-reflexo-ceu`, `agua-sem-refracao` e `agua-sem-pocas` tiram uma parte.
- `agua-reflexo-ceu` tira o espelho de plantas, a leitura dele e o animal; `agua-sem-refracao` leva junto a cópia da cena, que só ela lê, e só existe com a água cheia; em menos pixels, `agua-luz` deixa a refração, e sem nada a tirar (ARTÍSTICO) ela não entra.
- **Com a mesma imagem:** `agua-copia` tira a cópia da cena e o passe do animal; `agua-espelho`, o desenho do espelho de plantas.
- Durante o teste o espelho se refaz em todo desenho, como a sombra, e com a conta de quem gira (`espelho.comoGirando`). A diferença de `agua-espelho` é um redesenho inteiro; andando, ele sai quadro sim, quadro não.
- `agua-reflexo-ceu` e `agua-espelho` só entram com rio ou lago (`algumRioOuLago`): na cheia, nenhum.

**Armadilhas:**

- **Nunca ler a profundidade do alvo em que se desenha:** é um laço de leitura e escrita. A cópia é outro alvo, e só no NATURAL, porque copiar no meio do quadro quebra o passe em blocos do celular.
- **A vista espelhada não passa por `updateMatrixWorld`:** o three a decompõe, e a imagem sai trocada da esquerda para a direita. Por isso o espelho parte a vista à mão.
- A grade do alvo do espelho fica presa ao mundo (`apontarEspelho`): solta, um terço dos pixels do reflexo mudaria a cada passo.
- Ruído de água usa hash inteiro (`aguaHash`). O hash por seno dava cortes retos no aparelho.
- Alvo da cena com MSAA deixa a névoa da cachoeira sem a profundidade; alvo de tamanho diferente da cópia desliga a refração e o animal.
- Não há gelo: no inverno a água segue líquida.

**Conferir:** ⚙ › MEDIÇÃO E TESTES › **TESTE DE LIMITES**; teste `agua_medicao`.

## Linha d'água e poças

Arquivos: `sim/agua_margem.ts`, `sim/agua_poca.ts`

**Quem decide a beira do rio e do lago é o contorno**, não o encontro da lâmina com o chão. A distância com sinal até a margem (`distanciaMargem`) parte do contorno analítico, com halo, e a lâmina fixa e o chão usam o mesmo número.

A lâmina da grade tem margem própria: onde a profundidade cruza `LIMIAR_MARGEM_POCA` (`obraMargemDaGrade`).

- **Lâmina fixa:** a malha passa um anel além da água, e o shader recorta pela distância.
- **Custo da beira:** o recorte, a ondulação e a espuma da margem só se calculam a menos de `LONGE_DA_MARGEM` dela, e o pixel recortado para ali (`discard`). Mudou o recuo ou a largura da espuma? Rever a constante (`glsl_agua.test.ts` cobra).
- **Lâmina da grade:** cobre poças, trecho solto e cheia. `criarPocas` monta a malha em pedaços, dentro de `ORCAMENTO_POCAS_MS` por quadro, na região da câmera.
  - Na chuva ela não se refaz sem parar: só quando a lâmina anda `MUDANCA_POCAS`, quando muda a região, a cheia ou o relevo, ou a cada `IDADE_POCAS`.
- **Poça sem bolha:** a profundidade desenhada segue a simulada com atraso (`relaxarProfundidade`): a poça cresce, não pipoca. `suavizarProfundidade` só arredonda a beira.
- Na troca de janela a malha da grade sai inteira num quadro só. Editar o relevo recomeça a obra; mudar a região da câmera, no máximo uma vez por obra.
- **Cheia:** `zonaDaCheia` e `profundidadeCheia` estendem a lâmina sobre a terra baixa ligada ao rio. A terra alagada junto do rio fica coberta em qualquer nível, da subida até a margem secar (`coberturaNaCheia`).
- **Lama:** onde o chão tem lama no splat (no fundo também, embora ali não se veja), as duas lâminas sobem o mesmo tanto mais `FOLGA_LAMA_AGUA`. A conta repete a de `relevo_view.ts`, e `aguaSobeNaLama` é o espelho dela: mudar uma pede mudar as outras.
- **Ordem:** lâmina fixa, da grade e, por cima, a faixa do junco.

**Armadilhas:**

- **Não recortar a lâmina fixa onde o nível encontra o chão.** O perfil deixa o chão abaixo do nível na beira e na praia submersa: a linha entraria 0,5–0,8 u terra adentro e os dentes da malha voltariam.
- A suavização tem limite. Sem ele, um rio fundo ao lado empurrava a linha cerca de 1 u para a terra.
- Enquanto a malha da grade é montada, a profundidade não pode mudar: o gerador copia fluxo, chão e cheia no começo. Editar o relevo recomeça a obra.
- O teto do recuo e a margem saem do mesmo array com halo. Calcular depois do recorte dava um degrau na divisa dos chunks.

**Conferir:** ⚙ › TELEPORTE › LUGARES › **LAGO** e **CAMPO**, com ⚙ › **CLIMA** em TEMPESTADE; testes `agua_margem`, `agua_margem_continua`, `agua_cheia_profundidade` e `agua_grade_no_relevo`.

## Correnteza e espuma

Arquivos: `sim/agua_fluidez.ts`, `agua_corredeira.ts`

Pluma, riscos e espuma são só desenho. `velocidadeCorrenteza` não: ela também dá a velocidade das células fixas da simulação e a corrente dos peixes. A correnteza não empurra o animal; o que freia é a profundidade.

- **Velocidade desenhada** cresce com o declive entre `CORRENTEZA_MIN` e `CORRENTEZA_MAX` (`velocidadeCorrenteza`). Acima de `CORREDEIRA_INICIO` aparece a espuma de corredeira.
- **Riscos** seguem a corrente em duas fases que se revezam, para o desenho não esticar. São a parte mais cara do pixel (16 sorteios de ruído).
- **Corredeira** (R48): onde o rio desce depressa, a lâmina faz ondas, sobe na cara da pedra, sem a cobrir, e afunda atrás dela, com branco nas cristas e na esteira.
  - No tronco comprido, só a esteira de sempre (o toco curto que sai da água conta como pedra, `bravaTemPedra`).
  - A força (`fluxoDaCorredeira`) sai do declive e morre no poço, na foz, na borda da cachoeira e junto da margem. Com ela cheia, as cristas tomam o lugar dos riscos lisos.
  - O desenho mora no lugar do rio (`AguaFixa.brava`: ao longo e de lado), por vértice, em `corredeiraAgua`: as cristas ficam atravessadas na corrente em qualquer curva. Onde esse lugar salta (confluência, dois braços), `corredeiraDoCampo` zera a força.
  - O vértice sobe com a mesma onda que o pixel ilumina. É a malha da lâmina, sem chamada nem triângulo a mais; a água das regras (nado, travessia, nível) não muda.
- **Pluma:** a corrente do rio entra no lago em leque e morre ali (`fluxoVisual`).

A espuma é branca (`ESPUMA_BRANCA`, `ESPUMA_BRILHO`). Aprovada pelo operador.

**Armadilhas:**

- A espuma em camada separada foi recusada: saía amarelada, corria contra o rio e quebrava o V.
- Não girar o ruído pela direção da corrente: em coordenada de mundo, um grau de diferença entre vértices desloca o desenho em metros e o estica em manchas.

**Conferir:** fotos de uma corredeira, com `node bench/agua_menor.mjs --ir corredeira --saida <pasta>`, em `web/` depois do `pnpm build` (em ⚙ falta o botão). Testes `corredeira` (ondas e espuma) e `agua_fluidez` (velocidade e pluma).

## Rastro e obstáculos

Arquivos: `sim/agua_corte.ts`, `sim/agua_esteira.ts`, `sim/agua_rastro.ts`, `agua_correnteza.ts`, `sim/altura_corpo.ts`

- **Rastro:** o corpo solta um epicentro a cada `PASSO_EPICENTRO`, pela velocidade relativa à água: parado na corrente também faz V. Os peixes usam a mesma lista. O tempo é o do passo da física (`tempoDoPasso`), igual a 60, 90 ou 120 Hz.
- **Altura dela:** na troca de apoio (chão, tronco-ponte, pedra de travessia) o corpo vai até a altura nova em ~`TROCA_APOIO_S`, sem salto (`AlturaDoCorpo`).
- **V do animal:** dois braços contínuos. `rastroNaTela` acha em cada epicentro o ponto em que o círculo da onda toca cada braço, e o shader liga os vizinhos. A ação (mergulho, pouso, peixe) é um anel.
- **Obstáculo** (`LACO_OBSTACULOS`): a espuma da pedra e do tronco quase some na face em que a corrente bate e alonga rio abaixo; dois braços do V saem dos ombros da seção. Na água parada, a linha de contato e os anéis.
- **Custo do obstáculo:** o vértice lista as pedras ao alcance do triângulo (`PEDRAS_DO_VERTICE`) e o pixel percorre só essas, não as 12. Mudou o alcance do desenho? Rever `ALCANCE_MAX_PEDRA` e `aguaAlcanceDaPedra` (`agua_pedras_perto.test.ts` cobra).
- Tudo usa a espuma e a inclinação da própria lâmina: nenhuma malha nem chamada a mais. A pedra de escombro de cratera não conta (desenhava círculos parados).
- **Só o que a água corta marca** (`obstaculosNoCorte`): nada em cima de pedra ou tronco submerso, ou quase (`LIMIAR_AFUNDADO`), nem sob o tronco-ponte ou a pedra do barranco que não chega à água.
- **O corte** (`sim/agua_corte.ts`) sai da forma das malhas: a altura e o fundo de cada pedra (`FORMA_PEDRA`) e o eixo e o raio do tronco (`PERFIL_TRONCO`; na antiga da espécie, `fusteDaAntiga`). O tronco partido são dois cortes. Malha nova ou refeita pede medida nova ali.
- O nível é o da água **desenhada**, ponto a ponto (`aguaDesenhadaSobe`): o rio desce, a cheia e a casca de lama sobem. Onde o tronco afunda, a marca some aos poucos.
- `fervuraSubmersa` não tem desenho: diz qual pedra está submersa, e essa não marca a lâmina.
- **Quantos aparecem:** até `MAX_EPICENTROS_AGUA` e `MAX_OBSTACULOS_AGUA`; a ponta velha do V se apaga antes de sair da lista (`pesoNoCorte`).

**Conferir:** ⚙ › TELEPORTE › **RIO**, com ela a nado e ao lado de pedra e de tronco na água; **LAGO**, a nado na água parada. Testes `agua_rastro_fixo`, `agua_corte`, `esteira_na_agua` e `altura_corpo`.

**Armadilha:** o ruído da espuma não anda por `ponto − v·t`: onde a velocidade muda de um lado ao outro do rio, minutos depois ele estica em riscos. `aguaQuebra` o leva em duas fases que se revezam. Defeito do rastro já escapou do render por software: aprovar só no aparelho.

### Retoques da água

Arquivos: `sim/boia_rastro.ts`, `poca_grama.ts`

Nenhum dos dois põe malha nem chamada a mais.

- **Vitória-régia reage:** nenúfar, agrião e folhas caídas, presos por um talo, tombam e afundam na borda tocada, giram um pouco e voltam balançando no lugar (`corpoNaBoia`: a mola é do lugar tocado; a folha longe dela não faz a conta). Afastar a folha inteira foi recusado.
- **Com as ondas** elas também sobem e descem: as dos epicentros (`ondasDaBoia`), do animal, do peixe e do sapo.
- **Poça no gramado:** a grama e a flor encurtam onde há poça de chuva, até a água aparecer; a densidade não muda. A profundidade desenhada vai a uma textura de um byte por célula, que só sobe à GPU quando muda. Custa uma leitura por vértice da grama, e só com poça na janela.

**Conferir:** ⚙ › TELEPORTE › **LAGO**, nas vitórias-régias, e **CAMPO**, na chuva, nas poças do gramado. Teste `agua_retoques.test.ts`.

## Respingos

Arquivos: `sim/agua_respingos.ts`, `agua_respingos_view.ts`

- Cada pata respinga na descida, ao tocar a água ou o leito; subir só a rearma. O peito respinga por distância andada, quando a água o alcança.
- Só com deslocamento real: nem no ar, nem no seco, nem parado, nem atacando, nem depois de teleporte.
- As gotas são uma chamada de desenho, com teto (`MAX_RESPINGOS`).
- A luz da gota vem do céu (`luzGotas`).

**Armadilha:** a velocidade se mede entre deslocamentos reais, não entre quadros. Dividir pelo tempo do quadro dobrava a velocidade a 120 Hz e a gota subia demais (`agua_respingos.test.ts`).

**Conferir:** ⚙ › TELEPORTE › LUGARES › **LAGO** ou **RIO**, andando no raso; teste `agua_respingos`.

### Respingos da chuva

Arquivos: `sim/agua_respingos_chuva.ts`, `agua_respingos_chuva_view.ts`

Chovendo, a água fica viva de pixels que saltam e caem, por cima dos anéis de gota da lâmina. Os números são a seção `respingos_chuva` de [`agua.json`](../../dados/agua.json).

- **Quantidade** (`gotasNoLadrilho`): por área de água, cresce com a chuva; sem pingo no ar, nenhuma.
- **Só onde há água, e na altura dela:** as malhas das lâminas (rio e lago; poças e cheia) já têm altura e distância à margem por vértice. `CampoDaLamina` as copia para uma textura da janela, que o shader lê por gota. 
- **Cheia e margem:** onde a grade ainda não cobre o rio, vale a lâmina fixa. Perto da margem o salto encolhe, e na beira não nasce nenhum.
- **Presos ao mundo:** os pingos moram em ladrilhos fixos do mundo (`LADO_LADRILHO`), cada um com o próprio sorteio (`lugarDoPingo`).
- **Quais ladrilhos:** os que têm água e a câmera vê, na altura da lâmina deles, até `MAX_LADRILHOS`.
- **Custo:** uma chamada com instâncias, salto feito no shader e nenhuma leitura da cena. A lista de ladrilhos só sobe quando muda.
- **Cópia da água:** só se refaz quando a malha troca (na cheia, até duas vezes por segundo), em pedaços de `VERTICES_POR_PEDACO`, um por quadro; até acabar vale a de antes, e o quadro da troca de janela não copia nada.

**Conferir:** ⚙ › TELEPORTE › **LAGO**, com ⚙ › **CLIMA** em GAROA e em TEMPESTADE; testes `agua_respingos_chuva.test.ts` (regra e cena) e `e2e/respingos_chuva.spec.mjs` (cada gota do shader contra a regra).

**Armadilhas:**

- A conta do lugar e a da textura existem duas vezes, na regra e no shader: mudar uma pede mudar a outra (o e2e as compara).
- A lâmina sobe com a casca de lama e com a ondulação da margem só no shader dela. O respingo não acompanha: nasce até alguns centímetros abaixo da lâmina, que não o esconde.
