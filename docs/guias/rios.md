# Rios — rios, lagos, água simulada e chuva

Todo rio e lago nasce de uma regra pura do lugar e da semente. A chuva e as edições do relevo somam a isso uma água simulada em volta do animal. Aqui fica onde há água, em que nível e como ela se move.

| assunto | guia |
|---|---|
| como a água aparece: lâmina, espuma, rastro, respingos | [água](agua.md) |
| chão, pedras e plantas da margem; a beira que ondula | [beira](beira.md) |
| a forma do terreno, a janela e as edições | [mundo](mundo.md) |
| subir, descer e pular no relevo | [mundo](mundo.md#andar-no-relevo) |
| umidade, lama e chão pisado | [clima](clima.md#superfície-do-chão) |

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

- **O nível:** na montanha, o que cai `CAI_A_PRUMO` ou mais (0,5 u, ao entrar num lago do alto) cai num segmento só do rio, já ao pé da nascente; a corredeira e a foz ficam em rampa.
  A que não passa de `MENOR_CACHOEIRA` é só uma rampa curta, sem cortina. Nas outras, o nível muda de uma vez na borda (`BORDA_DA_QUEDA`): em cima, plano até a soleira; embaixo, o do poço (`pocoDaQueda`), mais fundo quanto maior a queda.
- **O declive** do rio não conta a queda vizinha.
- **A parede** só é a prumo até `PAREDE_ATE` da água, para os lados; dali em diante vira encosta (`naEncosta`), sem muro de lado a lado do vale.
- **O traçado** (`tracoDaQueda`) é o dado de que o resto sai: a borda, os **fios** (de onde caem, por onde passam e onde quebram) e as **batidas** (degrau ou poço). Quem mudar o caminho da água muda só ele.
  - Cada fio é uma folha feita de **colunas**, e cada coluna acha o próprio caminho na pedra: larga da quina da laje que está ali (`quina`), pousa no degrau só onde há degrau, dobra na quina dele e desvia do que é mais alto; empoça no máximo `VENCE` acima do ponto mais baixo por onde já passou.
  - Onde duas colunas se afastam mais que `ROMPE`, a pedra partiu a folha: nasce uma coluna rente de cada lado, a malha se abre entre elas e a água se desfia.
  - O quanto a folha encosta na pedra e a normal mudam aos poucos entre colunas vizinhas (`PASSA`): um salto ali faz dentes no desenho. A folha não passa por dentro da rocha, fora um canto isolado entre duas linhas.
  - A queda pequena cai inteira; a de `COM_DEGRAUS` de altura ou mais (a média) quebra em **degraus**, de número, altura e lado sorteados, que são topos de blocos da [rocha da queda](mundo.md#montanha).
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
- **Seção assimétrica:** o fundo encosta no lado de fora da curva, com poço ali e raso entre as curvas. A profundidade do rio não passa de `PROF_MAX_RIO`, fora o poço da cachoeira e o lago do alto: sem cheia, quase só neles se nada (a lagoa cortada por outro rio pode passar um pouco).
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
| barranco | lado de fora da curva; no canal encaixado e na garganta, os dois (no encaixado, menos o de dentro da curva); nunca na montanha | parede de terra com raízes (na laje, rocha) |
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

**Conferir:** ⚙ › TELEPORTE › LUGARES › **RIO**, **LAGO** e **PÂNTANO**.

Testes por assunto: `hidrografia` e `margem_rio_no_vale` (traçado), `margem_laje_garganta`, `margem_lago_delta` e `margem_dique_lagoas` (lagoas), `margem_receita`, `bacias_worker`, `bocas_janela`.
E `agua_margem_continua.test.ts` (quinas da margem), `agua_nivel_rente.test.ts` (trecho preso entre paredes) e `hash_agua.test.ts` (byte a byte; `GRAVAR_HASH=1` imprime os valores, só para regravar mudança aprovada).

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

- `fluxo` é vazão nas células livres e velocidade nas fixas, menos na nascente do trecho solto, que é fixa e leva vazão. O passo muda o objeto no lugar: quem guarda copia x e y.
- A ordem do conjunto ativo muda a soma em ponto flutuante. Reordenar quebra a igualdade entre janelas.
- O rio logo abaixo do trecho solto segue fixo: um aterro não o seca.

**Conferir:** abrir uma cratera (um toque no meio do caminho e, com o tiro solto, outro) ao lado de um rio, em ⚙ › TELEPORTE › LUGARES › **RIO**. Testes `agua`, `rio_interativo`, `agua_cratera` e `corpo_na_agua`.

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

**Conferir:** `__GALAPAGO__.simularChuva(intensidade, segundos)` adianta a chuva; `tools/captura.sh --cheia F` abre com rios e lagos em F da cheia (só o nível, sem encharcar o solo). Testes `chuva_agua`, `agua_chuva_janela`, `agua_solo_absorve`, `agua_cheia` e `agua_tempestade`.

**Armadilhas:**

- O corpo acompanha a cheia (`jogo.chao.doCorpo` lê a grade), mas a câmera e `jogo.chao.visivel` (marcadores, caminho) leem o nível fixo, até `cheia_max` mais baixo.
- A chuva cai em pulsos: cada célula, 1 vez a cada `CICLO_CHUVA` passos. `SECO` alto apaga a película entre dois pulsos, e a chuva comum nunca empoça.
- Despejar a chuva da bacia numa célula só criava "nascentes"; por isso `encherBacia`.
- A microdepressão conta para baixo do chão (`fundo`). Somada por cima, a poça virava uma plataforma.
- A faixa nova usa a **mediana** do filme, não a média: uma poça funda alagava a faixa toda.
- Sem o escoamento da gota, uma folha de 3 cm cobria tudo e a malha passava de 40 mil triângulos.
