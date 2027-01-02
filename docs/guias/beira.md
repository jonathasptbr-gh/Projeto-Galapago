# Beira — o chão, as pedras e as plantas da margem

O que cerca a água, do chão pintado à planta que boia. A forma da margem (leito, barranco, praia) e a receita de cada lado do rio estão nos [rios](rios.md#perfil-da-margem); a lâmina, na [água](agua.md).

## Chão da beira

O chão da margem é pintado em [`terreno_relevo_view.ts`](../../web/src/terreno_relevo_view.ts) e a grama recua em [`margem_grama.ts`](../../web/src/sim/mapa/margem_grama.ts), os dois a partir da `MargemViva`.

- **Pela altura, não pela distância:** a beira comum é vegetada até a água. Só a mancha de lama, o cascalho, a laje e a parede do barranco abrem o chão.
- **Fim da beira:** a cor some aos poucos antes dos 2 u (`FIM_DA_BEIRA`); a praia vai mais longe (`FIM_DA_PRAIA`), até a grama do banco.
- A margem viva é calculada também nos vértices encostados na faixa (`conta`); sem eles a terra baixa acabava em dentes de triângulo. Teste `orla_sem_dentes.test.ts`.
- **Lama de uma cor só**, com a mesma borda no chão e na casca de lama (`lamaBordaBeira`); a areia cede a ela onde a casca aparece (`areiaCede`), e à da chuva só rente à água. Rente à água, a do banhado e a da chuva têm a cor da beira.
- **A casca da chuva não cobre o gramado nem a terra nua** (`relevoCoberto`): a chuva só os escurece, e na terra molhada aparece só a marca da pata. A da beira e a do banhado seguem inteiras, com a cor do piso molhada entre a grama (`corDoPiso`).
- **Barranco:** camadas em tons próximos do próprio barro. Três camadas coloridas foram recusadas. As raízes são tufos 3D; pintadas, também foram recusadas.
- **Sem verde pintado:** onde a beira é verde, é planta, e o chão só leva a cor da grama onde a máscara a tem. Exceções: o musgo rente à nascente, o limo sob a água e a faixa abaixo.
- **Onde a grama se desfaz na lama,** o verde do chão se quebra em torrões (`lamaNua`), como na clareira de terra: degradê com fio por cima, não mancha lisa (operador).
- **Laje:** placas e fendas, mais escura onde molha. O capim nasce só nas fendas.

### Grama na beira

- **Mais alta perto da água:** cresce de `CRESCE_LONGE` até ~1 u da linha (`CRESCE_MAX`). Nenhum fio nasce na água.
- **A borda se desfaz, não é aparada** (operador; `sim/grama_borda.ts`): o gramado lê como cheio, empurrando a grama para fora. Aparada, alinhada ou deitada para dentro foi recusada, e canto de painel à vista também.
  - O painel da linha vira dois menores, de tamanho, altura e giro sorteados (`painelNaBorda`); painel e cerda tombam para fora, mais quanto mais perto dela. O pé fica em terra, e a ponta pode pender sobre a água.
  - Fios soltos seguem além da linha, do denso ao ralo, finos e baixos sobre a lama e com o pé da cor dela (`fiosSoltos`). Não nascem na água, na rocha (a da laje e a da serra), no cascalho cheio, sob a urze nem na cova. O passo neles soa a grama (`NOS_SOLTOS`).
  - Cada um tem painel do carpete a menos de `TAPETE_FORA` (dentro do gramado, `TAPETE_DENTRO`): a margem deixa grama em ilhas que o semeio não planta. A crista da onda eles leem exata, não na grade de 1 u.
  - **A [terra nua](arte.md#terra-nua) também é fim do gramado:** a trilha de bicho e a clareira têm a mesma borda, com o solto em moitinhas. Longe dela (`pertoDaTerra`) ninguém faz essa conta.
  - Na lama nua e no cascalho não nasce flor do cenário (`semGrama`): ficava solta, sem grama no pé.
- **Bebedouro:** mancha de lama sem causa ganha um trilho de grama gasta que desce do campo até a água.
- **Banco de cascalho:** a grama começa onde a praia pintada acaba (`meioDaPraia`), baixa na entrada.

**Armadilhas:**

- A grade de 1 u achata o rio estreito e chama de terra o meio dele. Rente à água vale a distância exata (`PERTO_EXATO`).
- `meioDaPraia` e `rochaDaLaje` repetem a borda que o shader do chão pinta. Mudar um lado só abre faixa de chão nu ou põe planta na rocha.

**Conferir:** ⚙ › TELEPORTE › LUGARES › **RIO**. Testes `fundo_da_margem` (a passagem para o fundo), `margem_chao`, `margem_altura`, `margem_cascalho_laje`, `margem_exuberante` e `margem_bebedouro`.

## Margem na montanha

Arquivos: `sim/mapa/margem_montanha.ts`, `sim/mapa/travessias_montanha.ts`, `sim/mapa/grupo_pedras.ts`, `sim/pedras_fundidas.ts`

`margemDaMontanha` diz, em cada ponto, quanto ele é margem e de qual dos três casos, sem fronteira entre eles; quem quer saber lê o campo `margem` da [cobertura](mundo.md#montanha).

| caso | onde | chão |
|---|---|---|
| pedra | o normal | zona larga de pedra de todo tamanho, maior na corrente forte e na queda; vence o gramado |
| suave | lago parado, rio plano com gramado e, de trecho em trecho, a margem de pedra | cascalho, por onde se chega à água |
| comum | platô com lago, baixo e plano | terra, lama e areia, como no resto do mapa |

- **Pedras** (`pedrasDaAgua`, em `pedras_montanha.ts`): a que passa de `BARRA_DE` barra, e entre duas delas sobra `VAO_LIVRE`: sempre há por onde beber. As menores ela pisa, e não fazem espuma.
  Na margem de pedra as pedras comuns da beira não nascem, fora o anel da nascente, e a moita rareia até sumir; na comum valem as da beira.
- **Rochas no meio da água:** ocasionais, mais comuns na corrente; na corredeira (`CHANCE_NA_CORREDEIRA`) são menores, para a água passar dos dois lados, e escolhem o lugar antes das da margem. O topo sai da água, barram e entram na lista de obstáculos, que lhes dá espuma e rastro.
- **A rocha na água,** dentro e fora da montanha: `quebrada` na água calma e na margem, `lavada` (quina comida) na corrente forte e no poço da cachoeira, e `calhau` na pedra média e na miúda.
  Quatro proporções por tipo de [rocha](mundo.md#montanha); as faces de cada uma são [só dela](arte.md#pedras-soltas), e as das menores que `MIUDA_UNICA` saem de um conjunto fixo.
  - Vizinhas do mesmo porte (grande ou média) quase nunca repetem a proporção: a de maior sorteio escolhe antes (`desenhoNaDisputa`).
  - A cor da instância leva a rocha da malha e o nível da água (`tintaDaPedraDaAgua`): o shader da rocha escurece até um palmo acima dele e põe limo na linha, menos na corrente forte.
  - Todas as de um chunk são uma malha só, montada no Worker (`fundirPedras`): uma chamada de desenho, com a tinta por vértice.
  - **Miúdas** (`grupoDePedras`): de 3 a 8 em volta da pedra do meio da água, da grande sozinha na margem, da travessia e da margem de onde ela parte, mais rio acima; uma em quatro fica no fundo. Não barram, não fazem espuma e ficam fora do caminho dela.
  - No lago, a rocha nasce a até `PERTO_NO_LAGO` da margem, quase sempre. Fora da montanha, o seixo da beira (até `PEDRA_MEDIA`) é o de sempre.
- **Travessias** (`travessiasDaMontanha`): de 2 a 5 pedras de topo chato, com vãos de até `VAO_PASSO`, que qualquer fase pula. Cada uma sai do eixo para um lado e tem altura, tamanho, giro e desenho próprios; se um vão passa do pulo, o desvio encolhe.
  Os lugares saem do rio e do chão liso; a encosta de pedra e os blocos se abrem no corredor de cada uma (`chegadaDaTravessia`), e dos dois lados se chega a pé.
  O dado traz as pedras em ordem e as duas margens, e nenhuma outra pedra que barre nasce perto delas. O corpo o recebe com os colisores do chunk (`colisoresDasTravessias`) e pula de uma a outra ([contato](criatura.md#contato-e-pulo-automático-r7)).

**Conferir:** ⚙ › TELEPORTE › **MONTANHA**, seguindo o rio; a travessia de pedras, no e2e `montanha.spec.mjs`. Testes `montanha_margem`, `pedras_do_rio_malha` e `travessia_pedras`.

## Plantas da beira

Arquivos: `sim/mapa/beira_plantas.ts`, `sim/mapa/plantas_beira.ts`, `sim/mapa/beira_mata.ts`, `sim/beira_malha.ts`

[`beira_plantas.ts`](../../web/src/sim/mapa/beira_plantas.ts) semeia pela linha d'água, não pela célula. O que é pequeno e numeroso é cartão da grama; só a taboa é malha (`beira_malha.ts`).

| planta | onde |
|---|---|
| ciperácea | beira baixa, atrás do junco |
| junco | raso de água lenta e, na terra, um passo da borda, também no rio que corre |
| taboa | poucas, no miolo das colônias: água parada e borda encharcada |
| nenúfar | lago, poça funda da várzea e remanso, além do junco |
| agrião | água rasa que corre, rente à beira, e o raso do olho-d'água |
| folhas boiando | água calma perto da mata |
| arbusto | campo e mata, atrás da beira |

- **Onde não nasce:** no meio da correnteza, na lama à vista e na rocha da laje. Na terra, barranco e banco de cascalho não têm junco, taboa nem ciperácea; no raso ao pé deles, o junco nasce.
- **O que boia não se toca:** só nasce na vaga da quadra e encolhe até caber (`raioDaVaga`); vaga apertada demais fica vazia. O cartão acompanha a inclinação do nível, até `BOIA_INCLINA_MAX`.
- **Taboa na proporção do junco:** folha fina e a ponta só um pouco acima dos juncos altos em volta. Mudou `JUNCO_ALTURA`, muda a malha junto.
  A folha é uma fita em arco, com a ponta redonda [recortada no pixel](flora.md#arbustos-plantas-de-chão-e-cogumelos); a haste, a espiga e a ponta são redondas e seguem um arco só, cada uma nascida por dentro da outra.
- Na cheia o que boia sobe junto (`uBeiraCheia`); sem isso ficaria sob a lâmina.
- **Junco em molhos:** cada touceira são `JUNCO_MOLHOS` molhos de 3 ou 4 planos, com eixos repartidos em volta do pé, que se cruzam e pendem juntos.
- Cada instância leva até dois planos (no molho de 3, a segunda leva um): `codificaPar` põe o segundo na cor, e o shader da grama repete a conta de `quadrosDoJunco`.
- **Mata até a água:** quanto mais perto dela (até `INCLINA_ALCANCE`), maior a chance de a árvore se curvar para a água (`inclinacaoDaArvore`). Um tronco caído pode deitar da curva de fora para dentro do rio (`troncosNaCurva`).
- **Mata ciliar:** `chanceCiliar`, em [`vegetacao.ts`](../../web/src/sim/mapa/vegetacao.ts), dá uma segunda chance de árvore junto da água: salgueiro até `SALGUEIRO_ATE`, arvoreta atrás.
  Só essas duas: cada espécie nova é mais um grupo de chamadas. O sorteio é próprio e não muda as outras árvores.
- **Dentro da [floresta longa](mundo.md#campo-bacias-e-biomas)** o chão molhado atrás da margem é mata, nas árvores e nos bichos (`biomaDaMata`): rio, córrego e lago ficam cercados de árvore. Abertos, só a trilha, a clareira e o pântano de água turva.
- **Moita de esconder na mata e no campo** (`moitasDaMata`) usa os mesmos cartões, longe da água.
- O desenho dos cartões e das espécies está na [flora](flora.md).

**Armadilhas:**

- Recusados para o junco: cartões em X, par que nunca se cruza, 14 hastes coladas e junco em terra seca.
- Junco mais denso se faz com mais molhos, não com mais hastes no cartão: coladas, elas liam como parede.
- Tudo sai de uma grade de mundo (`PASSO_BEIRA`) com sorteio por célula. Regra que olhe o vizinho já plantado quebra a divisa dos chunks.
- Dois tapetes de agrião no mesmo ponto liam como folha dobrada: é um por ponto.
- `codificaPar`, `planoDoPar`, `quadrosDoJunco` e o shader mudam juntos, senão o segundo plano sai do lugar e o pé dele aparece fora do chão.

**Conferir:** ⚙ › TELEPORTE › LUGARES › **LAGO** e **RIO**. Testes `margem_vegetacao`, `margem_beira_junco`, `margem_beira_mata`, `margem_molho_junco`, `margem_boia_molhos`, `margem_plantas` (mata ciliar) e `taboa`.

## Faixa de abrigo do junco

Arquivos: `sim/mapa/abrigo_junco.ts`

A água ao longo do junco escurece numa faixa (`FAIXA_JUNCO`), que liga a touceira à água e serve de esconderijo aos bichos pequenos (`juncoMaisPerto`).

- `faixaDoJunco` monta uma malha por chunk, só com os triângulos que a cor alcança (`largura`), desenhada depois da água e multiplicando a cor. Lê o junco do chunk vizinho: a divisa não corta a faixa.
- A `largura` é a da sombra na água aberta, fora das hastes; o esconderijo tem raio próprio e não depende dela.
- Só existe sobre a água, e na cheia sobe com o nível e cobre a terra alagada. `sombraJunco` a desliga no ARTÍSTICO e na etapa `grama-sem-sombra-junco`, que só entra com ela ligada.
- **Conferir:** testes `juncos_faixa` e `cheia_faixa_do_junco`.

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

**Conferir:** `tools/captura.sh --lobo X,Z --onda N --passo S` tira N quadros. `__GALAPAGO__.fixarTempoDaBeira(t)` congela o instante; `null` solta. Testes `beira_viva`, `beira_viva_flora`, `beira_viva_gargalo`, `costura_beira` e `glsl_agua` (a conta igual no shader).

**Armadilhas:**

- A posição ao longo do rio salta na foz: o vértice leva cosseno e seno dela, não o valor cru.
- O ritmo varia ao longo do rio. Interpolar a frequência dentro da onda faz a fase disparar com o tempo; misturam-se duas ondas de frequência fixa.
- O avanço morre no anel seco da malha (`beiraAnel`). Sem isso aparecia a borda reta dela.
- Uma onda só, com a margem inteira subindo junta, foi recusada: lia como maré.
