# Água — rios, lagos, poças e a beira

Todo rio e lago nasce de uma regra pura do lugar e da semente. A chuva e as edições do relevo somam a isso uma água simulada em volta do animal, e a lâmina desenha as duas com o mesmo material.

- **Vento, passagem na vegetação, pegadas, umidade e chão pisado** estão no [clima](clima.md#superfície-do-chão). A forma do terreno, a janela e as edições, no [mundo](mundo.md).
- **Quem anda na água:** vau, nado e marcha estão no [mundo](mundo.md#andar-no-relevo); peixes e sapos, na [fauna](fauna.md#peixe-e-sapo).

## Rios e lagos

Arquivos: `sim/mapa/hidrografia.ts`, `sim/mapa/bocas_janela.ts`

[`hidrografia.ts`](../../web/src/sim/mapa/hidrografia.ts) descreve uma bacia por célula de `PASSO_BACIA` e responde a tudo sobre a água fixa em (x, z, semente), sem estado de janela. As constantes citadas moram ali.

### Bacia

- Cada bacia é fechada: um terminal, o rio principal e os afluentes que acham lugar. O terminal é um lago ou, com `CHANCE_PANTANO`, um pântano.
- `aguaEm` dá a água de um ponto: nível, direção, declive e tipo. Turvo, corrente, poça e queda não mudam nível nem travessia: servem ao desenho e, menos a queda, a onde nascem as plantas da beira.
- **Hierarquia:** o rio nasce com `RAIO_NASCENTE` e chega sozinho à foz com `RAIO_FOZ`. O afluente é mais fino, e cada confluência engrossa o rio aos poucos, além disso (`engrossar`).
- **Margem irregular:** cada lado tem o seu ruído, mais forte onde a água é calma. O ruído não estreita a meia lâmina abaixo de `MEIA_LAMINA_MIN`: a malha de 0,5 u desenharia dentes.
- **Junção:** os contornos se unem por máximo suave (`UNIAO`) e o nível de cima desce em rampa até o de baixo (`RAMPA_NIVEL`). O máximo puro deixa ponta de terra em quina e degrau na água.

### Traçado e nível

- **Rio no vale:** o caminho sai de uma busca na grade do relevo (`espinhaDoVale`), que cobra a subida bem mais que a distância. Sem caminho, vale a corda reta. O meandro anda em volta dessa linha.
- **O nível nunca sobe** rio abaixo. O rio enche até `ENCHE_PLANO` a baixada em vez de cavar; na serra enche pouco e corta garganta.
- **Baixada no caminho:** fechada e funda, vira lagoa; rasa, brejo aterrado até rente à água; aberta, planície aluvial com dique e lagoas. Nada disso perto da foz nem na nascente.
- Entre duas partes do mesmo rio vale a baixada mais perto. O aterro vem antes de qualquer corte, e uma lagoa não cobre outro rio mais baixo.
- **Baixada encaixada** (`baixadasEncaixadas`): a lagoa acaba onde o rio dela já desceu ou onde começa uma baixada mais baixa, e o aterro de cima desce em rampa até o de baixo. Na água, o fundo é o da lagoa que a dá, não o da vizinha.
- Onde essa rampa não cabe até o rio de baixo, o corte dele deixa parede na margem. Onde a lagoa da planície de baixo encosta na de cima, quem segura a água é a [margem firme](#perfil-da-margem).
- **Largura do vale:** `VALE_PLANO` fora da serra e `VALE` nela (`valeEm`).
- **Foz:** o rio alarga, vira no máximo `FOZ_VIRADA_MAX` e o meandro desliza de fase até casar com a margem. Assim não entra no lago torto nem em ângulo reto.

### Laje, quedas e garganta

- **Laje:** trecho íngreme de serra é rocha, com `rochaDaLaje` na margem e `fendaDaLaje` onde cresce capim. Toda garganta é laje. Não tem lama nem raiz.
- **Quedas:** o desnível junta em degraus entre `QUEDA_MIN` e `QUEDA_MAX`, com poço embaixo. A rampa fica abaixo da regra de falésia: o animal sobe a pé.
- **Saídas:** a garganta abre rampas de um lado e do outro a cada `PASSO_SAIDA` e pouco. Sem elas as paredes prendiam o animal por mais de 100 u.
- A saída se mede no mundo, pelo eixo dela. Medida pela fração do rio, a parede voltava no meio da rampa nas curvas.

### Cachoeira a prumo

Arquivos: `sim/mapa/traco_queda.ts`, `quedas_view.ts`

- **O nível:** na montanha, o que cai mais de `CAI_A_PRUMO` cai num segmento só do rio, já ao pé da nascente; a corredeira e a foz ficam em rampa. O nível muda de uma vez na borda (`BORDA_DA_QUEDA`): em cima, plano até a soleira; embaixo, o do poço (`pocoDaQueda`), mais fundo quanto maior a queda.
- **O declive** do rio não conta a queda vizinha.
- **A parede:** vai da soleira ao poço em `PAREDE_ATE`; longe da água vira encosta (`naEncosta`), sem muro de lado a lado do vale.
- **O traçado** (`tracoDaQueda`) é o dado de que o resto sai: a borda, os **fios** (de onde caem, por onde passam e onde quebram) e as **batidas** (degrau ou poço). Quem mudar o caminho da água muda só ele.
  - Cada fio é uma folha feita de **colunas**, e cada coluna acha o próprio caminho na pedra: larga da quina da laje que está ali (`quina`), pousa no degrau só onde há degrau, dobra na quina dele e desvia do que é mais alto; empoça no máximo `VENCE` acima do ponto mais baixo por onde já passou.
  - Onde duas colunas se afastam mais que `ROMPE`, a pedra partiu a folha: nasce uma coluna rente de cada lado, a malha se abre entre elas e a água se desfia.
  - O quanto a folha encosta na pedra e a normal mudam aos poucos entre colunas vizinhas (`PASSA`): um salto ali faz dentes no desenho. A folha não passa por dentro da rocha, fora um canto isolado entre duas linhas.
  - A pequena cai inteira; a partir de `COM_DEGRAUS` de altura ela quebra em **degraus**, de número, altura e lado sorteados, que são topos de blocos da [rocha da queda](mundo.md#montanha).
  - Onde o rio passa apertado (`passaApertado`: estreito, numa queda de `APERTA_DE` u ou mais) ela é uma **coluna**: um fio só, grosso, com um véu por fora, entre duas rochas de cada lado da borda (o gargalo, em `blocosDaQueda`), sem degraus. Ali o rio não alarga na borda, só no poço.
- **O desenho** (`QuedasView`): todas as quedas à vista numa malha de água e espuma e outra de gotas e névoa, duas chamadas ao todo. A malha vem pronta do Worker com o chunk; a junção só se refaz quando o conjunto à vista muda, e sem queda à vista nada se desenha nem se envia.
- **Ordem na malha:** nada ali grava profundidade; a soleira vem depois da folha na lista de triângulos, porque a folha começa por baixo dela.
- **A lâmina** é cortada na borda (`cortesNoChunk`): não há água esticada pela parede. A largura ali é uma conta só, `bordaDaQueda`, da folha, da soleira e da lâmina, que estreita até ela rio acima (`tetoNaBorda`, só desenho).
- **Plantas:** nada boia nem cria raiz onde a queda puxa a água nem onde ela bate (`naAguaBrava`).
- **O corpo:** a pé, a borda a segura. Pulando da borda ela **mergulha** (`Corpo.mergulho`): o bote se estica até a água funda do poço (`pocoAdiante`), cai o tempo da altura, de qualquer altura, e ela nada e sai pela margem.

**Conferir:** ⚙ › TELEPORTE › **CACHOEIRA** (um toque, a média em degraus; o seguinte, a coluna); testes `cachoeira_queda.test.ts`, `cachoeira_mergulho.test.ts` e `cachoeira_view.test.ts`, e e2e `cachoeira.spec.mjs`.

### Lagos, delta e lagoas

- **Lago pelo relevo:** o contorno recua onde o terreno sobe e avança onde desce (`contornoDoLago`). O raso vai de pouco menos de 1 u a cerca de 3 u; mais largo, o junco fecha o lago inteiro.
- **Delta:** o rio que chega ao lago avança um lóbulo de terra baixa com um canal estreito; em rio largo, uma barra divide a saída (`deltaDoRio`). No pântano não há: o lóbulo fecharia um lago de 5 u. A pluma de água corrente começa na ponta do delta.
- **Lagoas** da várzea, da planície e do banhado saem de uma forma só (`formaLagoa`): meia-lua com dique, ligada ou não ao rio. As da várzea se alternam de lado (`alternaEnseada`): uma de frente para a outra foi recusada.
- **Entre as rochas** da montanha não há lagoa: ao lado do rio ela pareceria rio cortado, ou um poço (`entreAsRochas`). Teste `montanha_pedra_rios.test.ts`.
- **Banhado:** anel em volta do pântano, setores em volta dos outros lagos e os brejos de passagem. Só a água da bacia de pântano é turva (`turbidezPantano`).
- Lama, umidade e névoa do banhado estão no [clima](clima.md#superfície-do-chão).

### Perfil da margem

`chaoCortado` molda o chão em volta da água:

- **Leito em concha** até a beira, que fica `LABIO` abaixo do nível, e uma praia submersa de `PRAIA_BEIRA`. Só depois o chão sobe.
- **Seção assimétrica:** o fundo encosta no lado de fora da curva, com poço ali e raso entre as curvas. A profundidade do rio não passa de `PROF_MAX_RIO`: fora da cheia, rio não obriga a nadar.
- **Beira mansa:** nos primeiros `BEIRA_MANSA` u o leito desce devagar (`DESCE_NA_BEIRA`), senão a malha do chão não chega à linha d'água e a lâmina acaba no ar. Teste `lamina_solta.test.ts`.
- **Vértice seco da lâmina:** leva a média dos vizinhos molhados (`laminaDoCampo`), para a beira descer com o rio.
- **Rio estreito:** a beira mansa contém o fundo de fora, e o banco de dentro fica mais raso (`BANCO_ESTREITO`). O poço é o mesmo; a meia distância da beira a água é mais rasa.
- **Parede:** baixa na água calma e alta com energia ou garganta (`paredeEm`). A energia vem do declive e do tamanho do rio (`energiaDoRio`).
- A curva lida é a de pouco acima no rio (`ATRASO_CURVA`), porque a correnteza cava depois dela. A curva zera na foz: ali não há barranco nem cascalho de curva.

`receitaEm` escolhe o que é cada lado do rio, trecho a trecho:

| receita | onde | o que muda |
|---|---|---|
| comum | sem outra causa | vegetada até a água |
| gramado | trecho reto e calmo, lado baixo, em campo ou planície | encosta mansa, grama inteira até a água |
| cascalho | lado de dentro da curva | praia larga de pedra miúda, sem grama |
| barranco | lado de fora da curva; no canal encaixado e na garganta, os dois | parede de terra com raízes (na laje, rocha) |
| várzea | perto do terminal | dique baixo, baixada encharcada e lagoas |

A laje não sai de `receitaEm`: vem do traçado (`lajeDoRioEm`) e cobre a receita que houver ali. Os pesos são contínuos e se misturam, sem fronteira.

`margemVivaDoRelevo`, do lado do relevo, entrega isso por vértice como `MargemViva`, que o chão, a lâmina e as plantas leem.

- **Lama em manchas** (`lamaDaBeira`): por ruído, e na borda das poças da várzea e do banhado. Rara no gramado; nenhuma no cascalho e na laje.
- `causaHidrica` (curva, água lenta, cascalho, várzea, banhado) não muda a lama: diz só se a mancha é um bebedouro, que é a sem causa.
- **A margem segue o chão:** a largura do rio recua no lado em que o chão sobe e avança no que ele baixa (`fatorDaMargem`), com menos da onda de ruído; a largura média fica igual. Vale fora da montanha e longe da foz. Teste `margem_segue_o_chao.test.ts`.
- **Margem firme:** a terra encostada na água segura o nível dela por 1 u e some no chão de sempre em 3 u (`margemFirme`). O nível é o da lâmina na beira, não o nominal do rio.
- Com ela, a lagoa de baixada encostada em outra mais alta recua até o pé da margem. Os rios não mudam; na montanha ela some aos poucos na saia. Teste `margem_firme.test.ts`, que mede a água acima da terra encostada com e sem ela.
- **Pedras e plantas da margem:** `decorDaMargem` põe o anel do olho-d'água, os seixos do banco e as raízes do barranco. Os seixos soltos da praia ficam acima da onda mais alta; os do banco, não.

### Memória e Worker

- `aguaEm` lembra a resposta numa grade de 0,5 u, em duas gerações. As bacias descritas ficam guardadas por semente até `BACIAS_MAX`; sai a mais antiga.
- **Bacias prontas:** o Worker descreve as que a janela pode pedir (com `MARGEM_BACIAS` de folga) e a cena as instala antes de usar a água. Vai o anel inteiro: as formas do relevo leem a água além do ponto pedido.
- Ainda se traça rio na thread principal no boot, sem Worker, quando a espera acaba (`EsperaBacias`) e em consulta longe da janela.
- **Bacia que não alcança não se descreve** (`limiteDaBacia`): o limite sai só dos sítios, sem traçar rio, e a caixa da bacia é cortada nele. Pular ou descrever dá o mesmo. Rio que saia mais que `FOLGA_CAIXA` da célula pede folga maior (`rocha_fria.test.ts`).
- **Bocas prontas:** [`bocas_janela.ts`](../../web/src/sim/mapa/bocas_janela.ts) traz do Worker a tabela das fozes em volta da janela; fora dela consulta na hora. Sem os dois, uma bacia nova custava 40–90 ms num quadro.
- `tetoNivelAguaEm` é um limite de cima barato do nível. Câmera, corpo e respingos o consultam para pular a conta inteira.

**Conferir:** ⚙ › TELEPORTE › **LAGO**, onde um riacho entra nele.

Testes do traçado: `agua_margem_continua.test.ts` (quinas da margem), `agua_nivel_rente.test.ts` (trecho preso entre paredes) e `hash_agua.test.ts` (byte a byte; `GRAVAR_HASH=1` imprime os valores, só para regravar mudança aprovada).

**Armadilhas:**

- **Fonte de água nova** em `calcularAguaEm` entra também em `tetoNivelAguaEm`, senão o corpo e a câmera não a veem (`agua_teto.test.ts`).
- A mesma consulta tem de dar o mesmo número fria ou guardada. Guardar em Float32 e devolver Float64 na primeira vez já quebrou isso (`agua_memo.test.ts`, `agua_ordem.test.ts`).
- Cortar um ruído contínuo por limiar dá poças minúsculas, que a malha de 0,5 u desenha como losangos. Lagoa pequena é forma com tamanho.
- As memórias ignoram o parâmetro `base`: com outro relevo, `aguaEm` devolve a resposta do anterior. Em teste, `esquecerBacias()` antes.
- O chão só desenha a margem até `MARGEM_MAX` da linha d'água: banco ou faixa mais larga sai cortada.
- Terraço em dois níveis na margem não entra: na escala de 1 a 5 u lê como degrau.
- Mudar um sorteio muda todos os mundos salvos; `hidrografia.test.ts` guarda os sais.

## Água simulada

Arquivos: `sim/agua.ts`, `sim/mapa/agua_solta.ts`

Dados: `agua.json`

A classe `Agua` ([`agua.ts`](../../web/src/sim/agua.ts)) é um campo de altura na grade da janela: chão, água e fluxo por célula. Só as células ativas gastam conta.

- **Rios e lagos entram como células fixas:** nível e vazão vêm da hidrografia e nunca secam; o que chega nelas some.
- **Movimento:** a água desce pela diferença de nível, com gravidade e atrito, e evapora. A água em corrente evapora menos.
- **Rio interativo:** perto de uma edição do relevo (até `MARGEM_SOLTURA` células além do selo) as células fixas viram água comum (`soltar`), alimentadas pela borda de cima ou do mesmo nível (`alimentar`); a de baixo só sorve. O rio cai na cratera ou contorna o aterro.
- **Riacho em diagonal:** as células dele só se tocam pelo canto. O trecho solto corre também pela quina (`ligarQuina`), e o que ficou sem fonte a montante guarda a célula mais alta como nascente (`soltarTrechos`): a cratera não o seca, ao vivo nem na recarga.
- **Troca de janela:** `copiarSobreposicaoDe` leva a água da parte comum, na mesma ordem das células ativas. Com chuva, `preencherFaixaNova` dá à faixa nova, e só a ela, o filme e a cheia de poça típicos do resto.
- **Vau e nado:** `fatorVau` freia com a profundidade; acima de `PROF_NADO` × o porte nada-se, na velocidade `FATOR_NADO`.
- **Fio estreito:** onde a célula é seca mas a lâmina passa pelo ponto, vale a fundura pelo contorno (`fundoDoFio`).
- **A lâmina sustenta quem nada:** falésia, encosta, altura do pulo e pouso contam da superfície, não do leito (`Mundo.agua`, `apoioEm`). Acima de meia fundura de nado já vale.
- Só a criatura com a habilidade de água deposita água, e o tiro não deposita.
- Este campo é local: não vai ao save. O que volta é o relevo editado ([mundo](mundo.md#edições-do-relevo-e-save)).

**Armadilhas:**

- `fluxo` é vazão nas células livres e velocidade nas fixas. O passo muda o objeto no lugar: quem guarda copia x e y.
- A ordem do conjunto ativo muda a soma em ponto flutuante. Reordenar quebra a igualdade entre janelas.
- O rio logo abaixo do trecho solto segue fixo: um aterro não o seca.

## Chuva e cheia

Arquivos: `sim/chuva_agua.ts`

Os números são a seção `chuva` de [`agua.json`](../../dados/agua.json); a vazão é `campo.chuva_vazao`, e os limites da gota são constantes de `agua.ts`.

- **Sem pingo no ar não chove:** nublado e neblina deixam um resto de precipitação abaixo de `CHUVA_SEM_PINGO`, que não molha nem impede de secar (`chuvaQueCai`).
- **O solo absorve primeiro:** o encharque sobe enquanto chove e desce depois. A fração que escorre cresce com ele, até `escoa_max`.
- **Escoamento:** a gota desce o terreno até um fundo, um rio ou `PASSOS_GOTA` passos. No fundo, `encherBacia` espalha o volume pela bacia inteira.
- **Poças rasas:** microdepressões por ruído (`capacidadeBolsao`), fora dos rios, guardam um pouco de chuva e secam depois. A cratera refaz as do chão dela (`refazerBolsoes`).
- **Teto da janela** (`tetoChuva`): a chuva guardada (`retido`) para em `teto` × a intensidade × as células de terra. Acima disso só molha. Uma baixada pode passar muito da média.
- **Cheia:** com o solo encharcado e chuva forte, rios e lagos sobem juntos até `cheia_max` e descem mais devagar (`atualizarCheia`). A simulação recebe o nível em degraus de `degrauCheia`.
- Na cheia a lâmina da grade cobre os rios e a fixa some (`pesoCheia`).

**Conferir:** `__GALAPAGO__.simularChuva(intensidade, segundos)` adianta a chuva; `tools/captura.sh --cheia F` abre com rios e lagos em F da cheia.

**Armadilhas:**

- O corpo acompanha a cheia (`jogo.chao.doCorpo` lê a grade), mas a câmera e `jogo.chao.visivel` (marcadores, caminho) leem o nível fixo, até `cheia_max` mais baixo.
- A chuva cai em pulsos: cada célula, 1 vez a cada `CICLO_CHUVA` passos. `SECO` alto apaga a película entre dois pulsos, e a chuva comum nunca empoça.
- Despejar a chuva da bacia numa célula só criava "nascentes"; por isso `encherBacia`.
- A microdepressão conta para baixo do chão (`fundo`). Somada por cima, a poça virava uma plataforma.
- A faixa nova usa a **mediana** do filme, não a média: uma poça funda alagava a faixa toda.
- Sem o escoamento da gota, uma folha de 3 cm cobria tudo e a malha passava de 40 mil triângulos.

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

**Conferir:** ⚙ › MODO, em TELEPORTE › **LAGO**, **CORREDEIRA** e **CACHOEIRA**; teste `agua_plana.test.ts`.

### Corpo e fundo

- **Absorção:** a cor do fundo se perde com a profundidade, canal a canal (`agua.absorcao` em [`estilo.json`](../../dados/estilo.json)). A água turva usa outra curva.
- **Refração:** antes da primeira lâmina do quadro, `copiarFundoAgua` copia a cor da cena para um alvo auxiliar. Só o que o chão marcou como leito (`ALFA_LEITO`) se desloca; animal, tronco e margem ficam no lugar.
- A profundidade só se copia com a névoa de uma cachoeira à vista (`temNevoaDeQueda`): é ela que a lê.
- **O fundo é o leito:** a lama do banhado e a da chuva, como a da beira, param até ~0,35 u água adentro (`relevoLamaEntra`). Mais fundo, apareciam em manchas de borda reta e escureciam o lago.
- A poça sobre terra não tem leito marcado: absorve, mas não desloca o fundo.
- **Sem a refração** (só na medição ou num desenho fora do alvo da cena), a água mistura por alfa, com a absorção média.
- **Cáustica:** uma rede de luz no raso, mais fraca no fundo e junto da crista do rastro; some na água turva. Lê uma textura de células que se repete sem emenda (`agua_caustica.ts`).

### Fundo vivo

Arquivos: `sim/mapa/fundo_lago.ts`, `sim/mapa/fundo_vivo.ts`, `sim/fundo_malha.ts`, `fundo_vivo_view.ts`

- **Um fundo por lago** (`fundoDoLago`), pelo voto da volta a 4 u da beira: serra dá pedra, mata folhas, campo plantas. Banhado só ganha com 70% (`LODO_DE`): quase todo lago tem um setor dele. Pântano é lodo. **Só o lodo se desenha**; os outros três seguem com o leito de hoje.
- **Lodo:** lama escura (o canal da várzea, na água), troncos, galhos, alga e lentilha na beira, numa malha por chunk feita no Worker. A areia da foz e a corrente o tiram.
- **O que está na água se pinta compensado** pela água de cima (`fundo_vivo_view`), só pela altura sobre o leito: vale também na cheia. O alvo da cena tem 8 bits, então com muito reflexo a madeira escura clareia.
- **Tronco não barra nem sustenta**; os bichos que nadam o tratam como beira (`bordaComTroncos`). No Artístico não há malha nem tronco para eles.

### Reflexo

- **Rios e lagos refletem árvore, junco, bicho e o animal do jogador; poças e cheia, só o céu e o animal** (operador). O resto é o céu pintado.
- **O espelho de plantas** (`agua_espelho.ts`): antes da cena, como a sombra, o que reflete se desenha de cabeça para baixo num alvo de um terço do lado da tela, com o vento dele, a copa simples da sombra e uma luz só.
  - **Um alvo para todas as águas:** na câmera ortográfica, subir a água só desloca a imagem refletida. O alvo se desenha para o nível mais baixo da tela, e cada lâmina soma o deslocamento dela. Na câmera próxima vale o nível do meio, e os outros saem aproximados.
  - O alfa guarda a altura do que reflete. A primeira leitura a estima e a onda entorta a segunda nessa medida: o pé do junco quase não balança. A força cai de 80% no pé para 40% na copa (`FORCA`, escolha do operador): inteira, o salgueiro vira mancha verde.
  - **Não refletem** grama, o que boia (nenúfar, vitória-régia), chão, pedra, paredão, a água das quedas nem inseto (`grupoDoEspelho`).
  - **Ritmo** (`espelho.cada`): girando, todo quadro; andando, um sim e um não; parado, um em quatro; um salto da câmera refaz já. Andando, o alvo de um quadro atrás cai no lugar certo.
  - **Só entra o que pode cair em água à vista** (`JanelaDaAgua`), e a mesma planta de todos os chunks vai numa chamada (`Lote`), sem vértice repetido (`gemeaDeSombra`). O que cai fora do alvo sai.
  - **A copa vai da base para o topo** (`doAvesso`), porque aqui se olha de baixo: na [ordem da tela](flora.md#copa-de-ramos-e-billboards), quase dobraria o pixel trabalhado.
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

**Conferir:** ⚙ › TELEPORTE › **CORREDEIRA** (outra por toque); teste `corredeira.test.ts`.

## Rastro e obstáculos

Arquivos: `sim/agua_corte.ts`, `sim/agua_esteira.ts`, `sim/agua_rastro.ts`, `agua_correnteza.ts`, `sim/altura_corpo.ts`

- **Rastro:** o corpo solta um epicentro a cada `PASSO_EPICENTRO`, pela velocidade relativa à água: parado na corrente também faz V. Os peixes usam a mesma lista. O tempo é o do passo da física (`tempoDoPasso`), igual a 60, 90 ou 120 Hz.
- **Altura dela:** na troca de apoio (chão, tronco-ponte, pedra de travessia, lâmina com a habilidade ÁGUA) o corpo vai até a altura nova em ~`TROCA_APOIO_S`, sem salto (`AlturaDoCorpo`).
- **V do animal:** dois braços contínuos. `rastroNaTela` acha em cada epicentro o ponto em que o círculo da onda toca cada braço, e o shader liga os vizinhos. A ação (mergulho, pouso, peixe) é um anel.
- **Obstáculo** (`LACO_OBSTACULOS`): a espuma da pedra e do tronco quase some na face em que a corrente bate e alonga rio abaixo; dois braços do V saem dos ombros da seção. Na água parada, a linha de contato e os anéis.
- **Custo do obstáculo:** o vértice lista as pedras ao alcance do triângulo (`PEDRAS_DO_VERTICE`) e o pixel percorre só essas, não as 12. Mudou o alcance do desenho? Rever `ALCANCE_MAX_PEDRA` e `aguaAlcanceDaPedra` (`agua_pedras_perto.test.ts` cobra).
- Tudo usa a espuma e a inclinação da própria lâmina: nenhuma malha nem chamada a mais. A pedra de escombro de cratera não conta (desenhava círculos parados).
- **Só o que a água corta marca** (`obstaculosNoCorte`): nada em cima de pedra ou tronco submerso, ou quase (`LIMIAR_AFUNDADO`), nem sob o tronco-ponte ou a pedra do barranco que não chega à água.
- **O corte** (`sim/agua_corte.ts`) sai da forma das malhas: a altura e o fundo de cada pedra (`FORMA_PEDRA`) e o eixo e o raio do tronco (`PERFIL_TRONCO`; na antiga da espécie, `fusteDaAntiga`). O tronco partido são dois cortes. Malha nova ou refeita pede medida nova ali.
- O nível é o da água **desenhada**, ponto a ponto (`aguaDesenhadaSobe`): o rio desce, a cheia e a casca de lama sobem. Onde o tronco afunda, a marca some aos poucos.
- `fervuraSubmersa` não tem desenho: diz aos botões qual pedra está submersa.
- **Quantos aparecem:** até `MAX_EPICENTROS_AGUA` e `MAX_OBSTACULOS_AGUA`; a ponta velha do V se apaga antes de sair da lista (`pesoNoCorte`).

**Conferir:** ⚙ › TELEPORTE › **RIO**, com ela a nado e ao lado de pedra e de tronco na água; **LAGO**, a nado na água parada.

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

## Chão da beira

O chão da margem é pintado em [`terreno_relevo_view.ts`](../../web/src/terreno_relevo_view.ts) e a grama recua em [`margem_grama.ts`](../../web/src/sim/mapa/margem_grama.ts), os dois a partir da `MargemViva`.

- **Pela altura, não pela distância:** a beira comum é vegetada até a água. Só a mancha de lama, o cascalho, a laje e a parede do barranco abrem o chão.
- **Fim da beira:** a cor some aos poucos antes dos 2 u (`FIM_DA_BEIRA`); a praia vai mais longe (`FIM_DA_PRAIA`), até a grama do banco.
- A margem viva é calculada também nos vértices encostados na faixa (`conta`); sem eles a terra baixa acabava em dentes de triângulo. Teste `orla_sem_dentes.test.ts`.
- **Lama de uma cor só**, com a mesma borda no chão e na casca de lama (`lamaBordaBeira`).
- **Barranco:** camadas em tons próximos do próprio barro. Três camadas coloridas foram recusadas. As raízes são tufos 3D; pintadas, também foram recusadas.
- **Sem verde pintado:** onde a beira é verde, é planta. Exceções: o musgo rente à nascente e o limo sob a água.
- **Laje:** placas e fendas, mais escura onde molha. O capim nasce só nas fendas.

### Grama na beira

- **Mais alta perto da água:** cresce de `CRESCE_LONGE` até `CRESCE_MAX` vezes a `CRESCE_PERTO` da linha, e encurta de novo rente a ela. Nenhum fio nasce na água.
- **Bebedouro:** mancha de lama sem causa ganha um trilho de grama gasta que desce do campo até a água.
- **Banco de cascalho:** a grama começa onde a praia pintada acaba (`meioDaPraia`), baixa na entrada.

**Armadilhas:**

- A grade de 1 u achata o rio estreito e chama de terra o meio dele. Rente à água vale a distância exata (`PERTO_EXATO`).
- `meioDaPraia` e `rochaDaLaje` repetem a borda que o shader do chão pinta. Mudar um lado só abre faixa de chão nu ou põe planta na rocha.

## Margem na montanha

Arquivos: `sim/mapa/margem_montanha.ts`, `sim/mapa/travessias_montanha.ts`, `sim/mapa/grupo_pedras.ts`, `sim/pedras_fundidas.ts`

`margemDaMontanha` diz, em cada ponto, quanto ele é margem e de qual dos três casos, sem fronteira entre eles; quem quer saber lê o campo `margem` da [cobertura](mundo.md#montanha).

| caso | onde | chão |
|---|---|---|
| pedra | o normal | zona larga de pedra de todo tamanho, maior na corrente forte e na queda; vence o gramado |
| suave | lago parado, rio plano com gramado e, de trecho em trecho, a margem de pedra | cascalho, por onde se chega à água |
| comum | platô com lago, baixo e plano | terra, lama e areia, como no resto do mapa |

- **Pedras** (`pedrasDaAgua`, em `pedras_montanha.ts`): a que passa de `BARRA_DE` barra, e entre duas delas sobra `VAO_LIVRE`: sempre há por onde beber. As menores ela pisa, e não fazem espuma. As pedras comuns da beira não nascem ali, fora o anel da nascente; a moita da beira também não.
- **Rochas no meio da água:** ocasionais, mais comuns na corrente; na corredeira (`CHANCE_NA_CORREDEIRA`) são menores, para a água passar dos dois lados, e escolhem o lugar antes das da margem. O topo sai da água, barram e entram na lista de obstáculos, que lhes dá espuma e rastro.
- **A rocha na água,** dentro e fora da montanha: `quebrada` na água calma e na margem, `lavada` (quina comida) na corrente forte e no poço da cachoeira, e `calhau` na média. Quatro proporções por tipo de [rocha](mundo.md#montanha), e as faces de cada uma são [só dela](arte.md#pedras-soltas).
  - Vizinhas não repetem a proporção, salvo entre uma queda e a margem ou outra queda: a de maior sorteio escolhe antes (`desenhoNaDisputa`).
  - A cor da instância leva a rocha da malha e o nível da água (`tintaDaPedraDaAgua`): o shader da rocha escurece até um palmo acima dele e põe limo na linha, menos na corrente forte.
  - Todas as de um chunk são uma malha só, montada no Worker (`fundirPedras`): uma chamada de desenho, com a tinta por vértice.
  - **Miúdas** (`grupoDePedras`): de 3 a 8 em volta da pedra do meio da água, da grande sozinha na margem, da travessia e da margem de onde ela parte, mais rio acima; uma em quatro fica no fundo. Não barram, não fazem espuma e ficam fora do caminho dela.
  - No lago, a rocha nasce a até `PERTO_NO_LAGO` da margem, quase sempre. Fora da montanha, o seixo da beira (até `PEDRA_MEDIA`) é o de sempre.
- **Travessias** (`travessiasDaMontanha`): de 2 a 5 pedras de topo chato, com vãos de até `VAO_PASSO`, que qualquer fase pula. Cada uma sai do eixo para um lado e tem altura, tamanho, giro e desenho próprios; se um vão passa do pulo, o desvio encolhe.
  Os lugares saem do rio e do chão liso; a encosta de pedra e os blocos se abrem no corredor de cada uma (`chegadaDaTravessia`), e dos dois lados se chega a pé.
  O dado traz as pedras em ordem e as duas margens, e nenhuma outra pedra que barre nasce perto delas. O corpo o recebe com os colisores do chunk (`colisoresDasTravessias`) e pula de uma a outra ([contato](criatura.md#contato-e-pulo-automático-r7)).

**Conferir:** ⚙ › TELEPORTE › **MONTANHA**, seguindo o rio; a travessia de pedras, no e2e `montanha.spec.mjs`.

## Plantas da beira

Arquivos: `sim/mapa/beira_plantas.ts`, `sim/mapa/plantas_beira.ts`, `sim/mapa/beira_mata.ts`, `sim/beira_malha.ts`

[`beira_plantas.ts`](../../web/src/sim/mapa/beira_plantas.ts) semeia pela linha d'água, não pela célula. O que é pequeno e numeroso é cartão da grama; só a taboa é malha (`beira_malha.ts`).

| planta | onde |
|---|---|
| ciperácea | beira baixa, atrás do junco |
| junco | raso de água lenta e um passo para a terra |
| taboa | poucas, no miolo das colônias: água parada e borda encharcada |
| nenúfar | lago, poça funda da várzea e remanso, além do junco |
| agrião | água rasa que corre, rente à beira, e o raso do olho-d'água |
| folhas boiando | água calma perto da mata |
| arbusto | campo e mata, atrás da beira |

- **Onde não nasce:** no meio da correnteza, na lama à vista e na rocha da laje. Barranco e banco de cascalho não têm junco, taboa nem ciperácea.
- **O que boia não se toca:** só nasce na vaga da quadra e encolhe até caber (`raioDaVaga`); vaga apertada demais fica vazia. O cartão acompanha a inclinação do nível, até `BOIA_INCLINA_MAX`.
- **Taboa na proporção do junco:** folha fina e a ponta só um pouco acima dos juncos altos em volta. Mudou `JUNCO_ALTURA`, muda a malha junto.
- Na cheia o que boia sobe junto (`uBeiraCheia`); sem isso ficaria sob a lâmina.
- **Junco em molhos:** cada touceira são `JUNCO_MOLHOS` molhos de 3 ou 4 planos, com eixos repartidos em volta do pé, que se cruzam e pendem juntos.
- Cada instância leva dois planos: `codificaPar` põe o segundo na cor, e o shader da grama repete a conta de `quadrosDoJunco`.
- **Mata até a água:** quanto mais perto dela (até `INCLINA_ALCANCE`), maior a chance de a árvore se curvar para a água (`inclinacaoDaArvore`). Um tronco caído pode deitar da curva de fora para dentro do rio (`troncosNaCurva`).
- **Mata ciliar:** `chanceCiliar`, em [`vegetacao.ts`](../../web/src/sim/mapa/vegetacao.ts), dá uma segunda chance de árvore junto da água: salgueiro até `SALGUEIRO_ATE`, arvoreta atrás.
- **Dentro da [floresta longa](mundo.md#campo-bacias-e-biomas)** o chão molhado atrás da margem é mata, nas árvores e nos bichos (`biomaDaMata`): rio, córrego e lago ficam cercados de árvore. Abertos, só a trilha, a clareira e o pântano de água turva.
- Só essas duas: cada espécie nova é mais um grupo de chamadas. O sorteio é próprio e não muda as outras árvores.
- **Moita de esconder na mata e no campo** (`moitasDaMata`) usa os mesmos cartões, longe da água.
- O desenho dos cartões e das espécies está na [flora](flora.md).

**Armadilhas:**

- Recusados para o junco: cartões em X, par que nunca se cruza, 14 hastes coladas e junco em terra seca.
- Junco mais denso se faz com mais molhos, não com mais hastes no cartão: coladas, elas liam como parede.
- Tudo sai de uma grade de mundo (`PASSO_BEIRA`) com sorteio por célula. Regra que olhe o vizinho já plantado quebra a divisa dos chunks.
- Dois tapetes de agrião no mesmo ponto liam como folha dobrada: é um por ponto.
- `codificaPar`, `planoDoPar`, `quadrosDoJunco` e o shader mudam juntos, senão o segundo plano sai do lugar e o pé dele aparece fora do chão.

## Faixa de abrigo do junco

Arquivos: `sim/mapa/abrigo_junco.ts`

A água ao longo do junco escurece numa faixa (`FAIXA_JUNCO`), que liga a touceira à água e serve de esconderijo aos bichos pequenos (`juncoMaisPerto`).

- `faixaDoJunco` monta uma malha por chunk, só com os triângulos que a cor alcança (`largura`), desenhada depois da água e multiplicando a cor. Lê o junco do chunk vizinho: a divisa não corta a faixa.
- A `largura` é a da sombra na água aberta, fora das hastes; o esconderijo tem raio próprio e não depende dela.
- Só existe sobre a água, e na cheia sobe com o nível e cobre a terra alagada. `sombraJunco` a desliga no ARTÍSTICO e na etapa `grama-sem-sombra-junco`, que só entra com ela ligada.

## Beira viva

Arquivos: `sim/beira_viva.ts`, `beira_viva_view.ts`

A linha d'água tem recorte miúdo e anda devagar para dentro e para fora. É ondulação natural, não maré.

- **Uma conta só:** [`beira_viva.ts`](../../web/src/sim/beira_viva.ts) é a regra e `BEIRA_VIVA_GLSL` a repete. Chão e lâmina leem os mesmos uniforms, então a faixa molhada acompanha a água.
- **Micro-relevo** (`microRelevoEm`): parado, desloca a linha média por centímetros. A receita da margem dá amplitude e grão.
- **Ondulação** (`ondulacaoEm`): três ondas ao longo da corrente, com períodos desiguais: passam grupos maiores e menores, e trechos vizinhos não sobem juntos. Lago e remanso ondulam menos.
- **Avanço** depende da inclinação do chão, até `AVANCO_MAX`: praia rasa anda, parede quase não.
- **Recuo** vai até `RECUO_MAX` ou pouco menos que a meia largura da água, o que for menor (`tetoDoRecuo`): o fio estreito da garganta não se parte.
- **Recém-molhado:** a faixa que a água acabou de deixar fica escura por alguns segundos.
- **Plantas de terra, grama e seixos da praia** nascem além da onda mais alta (`ondaAltaEm`). O junco ocupa a faixa que ela molha; os seixos do banco de cascalho podem molhar.
- **Só desenho e plantio:** nível da água, travessia e respingos não mudam com a ondulação.
- A casca de lama segue o micro-relevo (`relevoBeiraViva`, em `relevo_view.ts`), mas não a ondulação. Mudar a conta pede conferir os três: chão, lâmina e casca.
- Na cheia a ondulação para; o micro-relevo fica.

**Conferir:** `tools/captura.sh --lobo X,Z --onda N --passo S` tira N quadros. `__GALAPAGO__.fixarTempoDaBeira(t)` congela o instante; `null` solta.

**Armadilhas:**

- A posição ao longo do rio salta na foz: o vértice leva cosseno e seno dela, não o valor cru.
- O ritmo varia ao longo do rio. Interpolar a frequência dentro da onda faz a fase disparar com o tempo; misturam-se duas ondas de frequência fixa.
- O avanço morre no anel seco da malha (`beiraAnel`). Sem isso aparecia a borda reta dela.
- Uma onda só, com a margem inteira subindo junta, foi recusada: lia como maré.
