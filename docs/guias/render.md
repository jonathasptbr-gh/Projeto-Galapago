# Render — como o quadro é desenhado e o que o barateia

A regra das otimizações: imagem e mecânica ficam iguais; sai só trabalho que não aparece.

Otimização decidida fica fixa; a que uma [etapa da GPU](medicao.md#etapas-da-gpu) mede, que um botão escolhe ou que fica de reserva tem chave em `OTIM`. A lista das abertas está em [medição](medicao.md#chaves-de-desempenho).

## O quadro

Arquivos: `render.ts`, `otim.ts`, `ordem_opacos.ts`, `glsl_comum.ts`, `remendo.ts`, `subir_atributo.ts`, `contexto_gl.ts`, `uniformes_sem_lixo.ts`

`Pipeline.render` ([`render.ts`](../../web/src/render.ts)) desenha nesta ordem:

1. **Sombra e cena** num alvo próprio (8 bits em sRGB, que a GPU converte: em linear a noite vira manchas; sem `samples`), com a [origem flutuante](mundo.md#precisão-longe-da-origem).
2. **Passe em meia resolução:** feixes de luz e tilt-shift. Os feixes leem a matriz e o mapa de sombra depois do passe dela; com os do quadro anterior, o feixe desalinha da copa quando a câmera anda.
3. **Passe final** na tela, nesta ordem: FXAA, nitidez, mistura do tilt-shift, bruma, névoa baixa, feixes, cor.
4. **Cena por cima** (`cenaPorCima`): o pontilhado do caminho e o marcador do destino.

O alvo da cena e a tela não têm `clear` próprio: o fundo da cena e o `autoClear` já limpam. O céu é o último dos opacos e só pinta onde nada foi desenhado. **Uniformes:** vetor, cor e matriz vão por `tirarLixoDosUniformes`: os valores do three, sem o lixo dele.

**Ordem dos opacos** (`ordemOpacos`, [`ordem_opacos.ts`](../../web/src/ordem_opacos.ts)): depois do `sort` do three, cada trecho se parte de forma estável.

- Classe 0, na frente: grava profundidade sem `discard` (sub-bosque, arbusto, lobo, tufos).
- Classe 1: grava com `discard` (troncos, rochas, galhos, frutos, flores da grama, beira, casca do relevo). O `discard` se lê no fragmento compilado, com os `#if` resolvidos.
- Classe 2: não grava profundidade (a cor dos pré-passes). Não sai do lugar e fecha o trecho: num empate exato de profundidade a ordem decide o pixel.
- `renderOrder` fixa o resto: −2 os pré-passes, depois a cena, o chão, a água e, no fim dos opacos, o céu. O chão (`ORDEM_CHAO`), de fragmento caro, vem depois do que o cobre (lajes, moitas, pedras e a casca); com `LessDepth`, no empate ganha quem já está no pixel.
- **A lista do quadro é a do nível 0** (`renderLists.get(cena, 0)`): a água em 1/3, o reflexo do animal e a névoa da queda leem a mesma. Um erro no meio do desenho não desfaz a pilha do three; o gancho conta os níveis a partir dela, e o quadro seguinte sai inteiro (`lista_em_uso.test.ts`).

**Remendar material:** `encadearRemendo` ([`remendo.ts`](../../web/src/remendo.ts)) roda o remendo anterior primeiro e soma um sufixo à chave do programa. Sem isso, dois materiais remendados em ordens diferentes disputariam o mesmo programa.

Não o use depois de um remendo cuja chave muda em jogo (`mediump`, medição): ele a congela. Os pré-passes encadeiam à mão por isso.

**Volta do contexto WebGL** ([`contexto_gl.ts`](../../web/src/contexto_gl.ts)): o sistema pode tirar a GPU do jogo e devolvê-la vazia. O three refaz o que é dele e troca o objeto `shadowMap` inteiro.

- O que o jogo cria uma vez só, ou pinta só quando muda, se registra em `aoVoltarContexto`.
- O passe de sombra só se envolve por `envolverPasseDeSombra`: direto no `shadowMap.render`, o invólucro some na volta.

**Conferir:** testes `ordem_opacos`, `ordem_do_chao`, `lista_em_uso` e `contexto_gl` (a volta do contexto).

## Silhueta do lobo

Arquivos: `silhueta_lobo.ts`, `sistemas/silhueta.ts`

Quando o relevo ou uma pedra alta (matacão, pináculo, arco) entra na frente do lobo (`chaoTapa` e `pedraTapa`, três pontos do corpo), ele aparece por cima em cor clara, sem cortar o terreno.

São as malhas dele no mesmo esqueleto, com `GreaterDepth`, trazidas 0,9 u para a câmera: sem isso o corpo se veria através de si mesmo.

Apagada, não se desenha. Planta não a acende, e a copa se abre pelo cone de oclusão.

**Conferir:** teste `silhueta`, em várias sementes e zooms.

## Névoa de perto

Arquivos: `nevoa_perto.ts`

**Regra do operador:** aproximar deixa a imagem mais nítida, nunca mais enevoada. Na altura de partida nada muda.

- O caminho na névoa baixa tem piso no pitch de partida (`NEVOA_PISO_SENO`): deitar a câmera não a engrossa. A névoa da hora e a bruma caem até `FORCA_PERTO`, e a névoa da cena começa `EMPURRA_CENA_PERTO` mais longe.
- A neblina de verdade (chuva, tempestade, neblina, pântano) vale inteira de perto. Só o véu fraco de todo dia (`NEBLINA_FRACA_ATE`) alivia.

**Conferir:** teste `nevoa_perto`.

## Modo e resolução

Arquivos: `qualidade.ts`

O menu tem um botão só, **MODO** (`galapago-modo`; `?modo=natural|artistico` vence):

- **NATURAL** (padrão): o desenho inteiro.
- **ARTÍSTICO (EM CONSTRUÇÃO)**: o mesmo desenho com a copa em massa, a sombra simples e a água plana ([abaixo](#modo-artístico)). Os cortes que faltam estão no [conceito](../conceito/estilo.md#cortes-do-modo-artístico).

O perfil é um só (`PERFIL` em [`qualidade.ts`](../../web/src/qualidade.ts)); `perfilDoModo` e `ladoDoMapaDeSombra` dizem o que o ARTÍSTICO troca nele. O passe em meia resolução compila no boot (`Pipeline.aquecer`). Não há queda automática de resolução pelo FPS.

**Resolução travada em 720p** (regra do operador: não descer abaixo): o lado **menor** do desenho tem no máximo `LADO_MENOR_MAX` pixels, na proporção da tela (`dprTravado`). A tela pequena, que já desenha menos, fica com o dela. O `resize` refaz a conta a cada giro ou mudança de janela.
A meia unidade no cálculo faz o `Math.floor` do three dar 720, não 719. Só a [cor da água](agua.md#em-menos-pixels) sai num alvo menor (operador).

**Conferir:** ⚙ › IMAGEM E DESEMPENHO › **MODO**; testes `qualidade` e `resolucao_720p` (a trava).

## Nitidez e FXAA

Arquivos: `nitidez.ts`

A tela amplia os 720p e a imagem amolece. O passe final corrige sem passe novo, com 4 leituras por pixel (`nitidezFinal`):

- **RCAS** do FSR 1 (AMD, MIT): afasta o pixel da média da cruz em volta, limitado pelo mínimo e pelo máximo dos vizinhos (sem halo) e menor onde parece ruído. Conta na cor comprimida `c/(1+c)`, porque a cena é HDR.
- Força fixa em 1, o RCAS cheio (`FORCA_NITIDEZ`, escolha do operador).
- **FXAA** entra abaixo de `dpr` 2, junto com a nitidez: o jogo em 720p usa os dois (escolha do operador).
- Vale nos dois MODOS.

**Conferir:** teste `nitidez`.

## Precisão no fragmento

Arquivos: `fragmento_mediump.ts`

`mediumpFragmento` põe em `mediump` (fp16), **nome a nome**, o fragmento da grama, da copa T3 e do chão. Não há `precision mediump float` geral. Entra por último na cadeia de remendos e só troca o qualificador; o vértice não muda. As listas estão no [arquivo](../../web/src/fragmento_mediump.ts).

- **`mediump`:** cor e peso de mistura em [0, 1], uniform de cor que só o fragmento declara, varying de cor e o Lambert do three.
- **`highp`:** posição, UV, coordenada e profundidade da sombra, profundidade da névoa, entrada de hash e ruído, distâncias da beira, peso de borda de bioma, a `normal` (o brilho da copa a eleva a potência alta) e tudo o que decide `discard`, porque o pré-passe recorta com o mesmo texto.
- **Para ver a precisão no SwiftShader,** que calcula tudo em 32 bits: `__GALAPAGO__.mediump.emulacao.bits` arredonda a mantissa (10 = fp16, 8 = pessimista). Só captura.

**Conferir:** teste `fragmento_mediump`: que nome vai em cada precisão.

## Modo Artístico

O mesmo quadro do NATURAL, na mesma resolução e com a mesma cor em cada estado do mundo (estação, chuva, neve, noite) e o passe final; só a copa, a sombra e a água são dele. Os números estão em `estilo.json` › `artistico`.

- **Copa em massa** ([copa](flora.md#copa-de-ramos-e-billboards)): os mesmos cartões, com a luz e a cor da copa inteira no lugar das de cada folha. A neve também: pega de cima para baixo, e não folha a folha.
- **Sombra simples:** o mapa tem a densidade de 2048, um quarto da área do Natural, com filtro mais largo no mundo e sem chegar ao preto. É menor sem tremer: em 1024 com o filtro largo do ensaio, a sombra dela andando tremia cinco vezes mais que a do Natural; em 2048 com filtro 3, 1,2 vez.
- **[Água plana](agua.md#água-plana):** três faixas de cor, espuma branca nítida e riscos no rumo da corrente, sem fundo refratado nem reflexo.
- **Trocar o MODO** (`cicloModo`): os programas da copa e da água compilam no toque, num desenho a mais que leva todas as espécies (`porFloraDeAquecer`), e ficam guardados; o seguinte, limpo, é o que a tela mostra.
  - O mapa de sombra troca de tamanho, e o velho e as gêmeas das copas saem da memória. Na volta, o Natural é o de antes, sem compilar nada.
- A vista próxima segue ortográfica (`CAMERA_PROXIMA.cabe`), até o operador decidir.

**Conferir:** ⚙ › IMAGEM E DESEMPENHO › **MODO**; testes `qualidade`, `copa_em_massa` e `agua_plana`.

## Sombra do sol

Arquivos: `sombra_tela.ts`, `sombra_cache.ts`, `sombra_blocos.ts`, `sombra_juntas.ts`, `sombra_e*.ts`, `sombra_indexada.ts`, `sombra_a*.ts`, `sombra_chao.ts`, `sombra_contorno.ts`, `sombra_faixa.ts`, `sombra_mistura.ts`, `caixa_sombra.ts`, `copa_sombra_simples.ts`

O mapa tem a densidade de 4096 no NATURAL (regra do operador) e a de 2048 no [ARTÍSTICO](#modo-artístico) (`ladoDoMapaDeSombra`). **A caixa** ([`caixa_sombra.ts`](../../web/src/caixa_sombra.ts), `caixaSombraPelaTela`) sai da pegada da vista no aspecto real da tela, com giro e sol livres, em volta do centro da tela.

- O texel no mundo é fixo, e o mapa cresce com a caixa: quem a dimensiona é a vista íntima. São duas faixas de zoom (`FAIXAS_SOMBRA`), com sobreposição contra o vaivém da pinça: a caixa única redesenharia o mapa maior em todo zoom.
- **A caixa anda** (`passoDaCaixa`): com topo ou chão além de `ALTURA_ACIMA` e `ALTURA_ABAIXO`, a vista passa do mapa de um lado e sobra mapa do outro. Ela vai, em texels inteiros, até caber o lido e mais `FOLGA_BORDA_U`. Vista maior que o mapa: só até a borda dela, e andando redesenha.
- **Os dois mapas ficam vivos:** o da outra faixa nasce no boot e a troca só aponta `shadow.map` para ele. Girar o aparelho ou mudar a janela refaz na hora o mapa em uso; o da outra faixa, só com a tela assentada.
- Profundidade de 16 bits (`sombraD16`; a câmera é ortográfica, e o degrau fica bem abaixo do `bias`) e sem cor, que ninguém lia ([`sombra_alvo.ts`](../../web/src/sombra_alvo.ts) a tira do alvo do three). Quem não recorta por alfa compila um fragmento vazio (`sombraFragmentoVazio`).

**O que entra no passe** ([`sombra_tela.ts`](../../web/src/sombra_tela.ts)):
- **Corte pela vista:** no passe inteiro (sem mapa guardado), fica fora o objeto cuja sombra, varrida no sentido da luz, não alcança o volume da câmera.
  - Com o mapa preso ao mundo esse corte não vale, porque a vista vai andar: só a tesoura corta. O rastro para no chão mais baixo que a vista enxerga (`rastroAteOChao`); com sol rasante ou fora do chão montado, vai até o fundo da câmera da sombra.
- **Chão** ([`sombra_chao.ts`](../../web/src/sombra_chao.ts)): o passe desenha o avesso do chão, então o chunk sem nenhum triângulo de costas para o sol não grava nada e sai; conta o maior declive em 32 rumos contra o sol do redesenho, com 2° de folga.
- **Tesoura** (`tesouraSombra`, `corteNaTesoura`): o passe limpa o mapa inteiro e desenha só no retângulo que a vista pode ler; a malha inteira fora dele sai.
- **Contorno** ([`sombra_contorno.ts`](../../web/src/sombra_contorno.ts), `contornoSombra`): a vista lê um polígono com cerca de metade desse retângulo. Ele vira até 6 planos paralelos à luz, e a malha ou a instância que não o alcança sai. A malha junta (moitas da beira, pedras da água) vai em fatias ([`sombra_faixa.ts`](../../web/src/sombra_faixa.ts)).
  - Vale no mapa guardado e, sem folga, no passe sem ele. Da copa que ele atravessa, sai no vértice cada cartão inteiro fora (`CORTE_NO_VERTICE`; a cortina do salgueiro fica).
  - Sai também quem está depois da vista, além de um lado dela que a luz atravessa para fora (`fecharDepoisDaVista`): a sombra se afasta da tela. O mapa fica incompleto nos dois casos: quem passar a ler a sombra de um ponto fora da tela tem de alargá-los.
- **Blocos** (`blocosSombra`): cada 2×2 chunks tem, por malha de flora, pedra do chão, terreno e moita da beira ([`sombra_juntas.ts`](../../web/src/sombra_juntas.ts)), uma só de sombra, usada quando as chamadas poupadas pagam os triângulos a mais. O que muda se remonta depois do passe (`ORCAMENTO_MS`).
- **Gêmea indexada** (`sombraIndexada`): a flora de triângulos soltos leva no passe uma cópia indexada do que o programa lê, sem a folha caída (`folha_caida.ts`; na tela também). O passe lê a lista por chunk (`tipoProjetor`; `blocoSombra` e `sombraDinamica` se marcam antes de entrar na cena).
- **Copa simples** ([`copa_sombra_simples.ts`](../../web/src/copa_sombra_simples.ts)): um cartão de ramo em cada `RAMOS_POR_CARTAO`, maior e puxado para o centro, com o mesmo recorte do atlas. Miolo e cortinas do salgueiro ficam inteiros. Fixa e aprovada: a sombra continua rendada.
- Com sol ou sombra em intensidade 0 e os feixes sem ler o mapa, o passe inteiro é pulado. Quantas amostras cada material lê está em `sombra_amostras.ts`: a grama, as folhas e as pedras do chão leem uma (o comparador já filtra 2×2); o resto, as 5 do PCF.

**Mapa guardado** (`cacheSombra`, [`sombra_cache.ts`](../../web/src/sombra_cache.ts)): o mapa sem o lobo fica guardado e só o retângulo dele se redesenha (o remendo).
- **Dois mapas que se misturam** ([`sombra_mistura.ts`](../../web/src/sombra_mistura.ts), `sombraMisturada`; operador): a cada ~0,13 s nasce um, se algo pede, e até o seguinte o peso passa do de antes a ele. A sombra anda sem salto, um pouco atrás do sol. O relógio é o tempo, não o quadro.
  - **Quem pede:** o sol (`ATRASO_MAX_PX`), um uniforme da profundidade, a cena da região, a vista perto da borda. Todos esperam o relógio. A conferência da cena vai no meio do intervalo, longe do quadro que desenha: a mudança que ninguém avisa entra em até ~0,25 s.
  - **Na hora, sem mistura** (`cacheSombra.secos`): a vista que sai do mapa novo, o sol que salta, a troca de mapa, o `invalidarSombra` sem objeto e o de antes que deixa de cobrir a vista, se o salto passar de `SALTO_MAX_PX`.
  - **A vista que sai não salta a sombra** (`naLuzDaTela`): o mapa nasce com a luz na direção em que a sombra aparecia, e o seguinte, no relógio, traz o sol de agora. Girando rápido, a vista sai de novo antes disso: sobra um salto menor, com mais de 8 mapas por segundo.
  - **Vista maior que o mapa** (cachoeira, cume): o foco que anda até `TOLERANCIA_BORDA_U` espera o relógio. Chão além do fundo do mapa (`fundoDemais`) não conta: refazê-lo não ajuda.
  - **Quem lê:** `shadow.map` é o novo, e `MISTURA_DA_SOMBRA` traz o de antes. As leituras são as de um mapa só, repartidas: 5 no material, 1 na grama, os 4 passos dos feixes. A luz da noite, no vértice, lê os dois. O lobo se redesenha nos que pesam, sem olhar os outros projetores (`encherLista`).
  - Cada mapa traz o par dele (`parDoMapa`), criado no boot: ~204 MB nas duas faixas de zoom.
- **Altura da sombra:** mede-se por pedaço da malha contra o chão em células ([`sombra_altura.ts`](../../web/src/sombra_altura.ts)); a do chunk se adianta na montagem dele (`adiantarMedida`), e a assinatura do redesenho não mede nenhuma.
- **Relógio acelerado:** mapa inteiro todo quadro, sem conferir. Com `sombraMisturada` desligada, também com sol baixo, uniforme andando ou sol que num quadro passa do atraso (ele se confere de novo a cada `SONDA_SOL` quadros).
- **Quem muda a sombra avisa:** uniforme novo de profundidade entra em `vigiarNaSombra`; troca que a cena não mostra chama `invalidarSombra`; o que se mexe todo quadro leva `userData.sombraDinamica` e vai pelo remendo. O vento não entra: a sombra da flora não balança.
- O e2e `sombra_teto.spec.mjs` compara cada mapa guardado, texel a texel, com o redesenho completo na pose dele (só o que está depois da vista pode diferir), e na tela, de dia, se grama, material e feixes acham o mapa que pesa (a luz da noite: `noite_lua.test.ts`).
- **Conferir:** ⚙ › TELEPORTE › MOMENTOS › **PÔR DO SOL**. Com o ACELERADOR acima de 1× a mistura não roda. `__GALAPAGO__.cacheSombra` conta redesenhos, remendos e motivos.
- **Preso ao mundo** (`sombraPresaAoMundo`): com o foco andando, o mapa fica na pose em que nasceu e cobre o contorno da vista com `FOLGA_MISTURA_U` em volta. Pede `cacheSombra`, `tesouraSombra` e `corteNaTesoura` ligadas. Sem a mistura, com o sol lento, cresce por faixas (`FOLGA_MUNDO_U`).

**Grade de texels** (`encaixeTexel`): a câmera da sombra anda até meio texel (mais o passo inteiro da caixa) para uma âncora perto do foco cair num canto. Andando, a borda da sombra não cintila (escolha do operador).

**Troca de janela** ([`sombra_esmaecer.ts`](../../web/src/sombra_esmaecer.ts)): com sol baixo, a sombra longa da faixa nova surgiria de uma vez no meio da tela.
- A flora e a sombra das moitas da faixa que entra vão ao passe com um material que descarta parte dos texels numa grade de Bayer, até `ESMAECER.duracaoS`, e só a partir do primeiro nível, porque no zero nenhum texel passa; a faixa que sai se apaga no mesmo tempo, num grupo só da camada de sombra.
- Boot e teleporte chegam inteiros. Durante a transição os níveis da grade (`NIVEIS_ESMAECER`) entram no próximo mapa da mistura, e só se o que esmaece cai na região dele; os blocos do chunk que esmaece dão lugar aos originais.

## Câmera próxima

Arquivos: `camera_vista.ts`, `sim/camera_proxima.ts`

Na pinça a perspectiva abre do zero, na partida, a `ABERTURA_GRAUS` na mínima: 20° deixa copa na frente, e 45° mostra o fim do mundo, com 2 a 3 vezes os triângulos. O Artístico segue na ortográfica (`CAMERA_PROXIMA.cabe`).

- **Medida nela, não no foco:** a câmera fica a `olho` unidades da criatura. No plano dela a tela mostra o mesmo que a ortográfica; tamanho, lugar na tela, limites, adianto e elasticidade são os mesmos, na corrida e com o celular deitado também.
- **Uma câmera só** (`CameraVista`): `olho` infinito é a ortográfica do three. Conta nova que use a direção da vista ou a profundidade trata as duas: o raio de um ponto da tela vem de `raioDoCanto`, e o do toque, de `screenToGround`.
- **Véu:** o mundo some na cor do horizonte antes de `ALCANCE`, ou antes da borda da janela do mapa (`fimDoVeu`); o plano de longe corta ali, e é isso que limita o custo na beira do paredão. A janela troca mais cedo (`MARGEM_PROXIMA`), e na descida a vista baixa até achar chão (`pitchComChao`).
- **Além do véu** (`alemDoVeu`): sem chão à vista, cristas de mata em alturas fixas; é desenho, entra com a pinça e some na neblina (`forcaDasSerras`). O pixel vazio pula antisserrilhado e nitidez, e o domo do céu não se desenha. Textura deitada no fundo do vale parece um lago.
- **Copa e tronco diante dela** somem pela distância à câmera (`faixaDoSumico`), por manchas presas ao mundo; a sombra fica. Arbusto e sub-bosque não somem. A [silhueta do lobo](#silhueta-do-lobo) olha a linha dele à câmera e para nela.
- **Toque:** longe da câmera ela aparece menor, e a folga do dedo cresce com a distância (`CameraRig.folgaDoPonto`).
- **Sombra:** o mapa guardado, o preso ao mundo e a tesoura valem iguais. O atraso do sol se mede no chão mais perto da câmera (`chaoMaisPerto`, lido no relevo), o maior da tela.

**Conferir:** `camera_proxima.test.ts` e o e2e `sombra_teto`.

## Folhagem recortada

Arquivos: `sim/fundo_textura.ts`

A grama tem muitas camadas por pixel e a copa T3 é toda recortada por alfa: o fragmento é o custo, também no celular. As malhas são da [flora](flora.md); aqui, só como são desenhadas.

- **Pré-passe de profundidade**, ligado no carpete (`prepasseCartoes`) e nas copas T3 (`prepasseCopasT3`): uma gêmea de cada malha grava só a profundidade, com o **mesmo vértice**, `invariant gl_Position` e os mesmos `discard`. A cor pinta depois em `EqualDepth`, sem gravar.
  - A gêmea da copa lê na hora a geometria, o `count` cortado e os buffers da copa. Com a copa ainda sem malha, fica invisível.
  - Mudou o vértice ou o `discard` da cor, muda o da gêmea.
- **Lâmina mínima** (`laminaMinima`, `comLaminaMinima` em [`grama_view.ts`](../../web/src/grama_view.ts)): a cerda com menos de 1 px serrilha e pisca. O vértice empurra os lados até 1 px e a cor puxa para a média do gramado na fração que a lâmina de verdade não cobre.
- **Cartão no contorno** (`cartaoAjustado`): o cartão do carpete é um quadrilátero em volta do desenho (`CARTAO_CONTORNO`), não o quadrado da textura, com os mesmos 4 vértices.
  - O contorno sai de `contornoDoCartao`, ferramenta de teste: refazer se a textura mudar. As duas formas moram no mesmo buffer.
  - Vento e passagem do cartão crescem em linha com `uv.y`: com potência, o contorno, que acaba abaixo de 1, desenharia outra forma que o quadrado.
- **Sem contorno escuro** (`preencherFundo`): o filtro mistura o vazio da textura à beira do desenho, então o vazio leva a cor do desenho mais perto, na mesma célula do atlas. O alfa não muda, e com ele recorte, sombra e pré-passe.
  - Toda textura de recorte da vegetação passa por aí, menos a flor, que já sai da conta com o fundo na cor dela. A arte não pinta a beira da folha; só a lâmina da grama a tem, bem leve (`CARTAO_PINTADO_TOM_BORDA`). `fundo_textura.test.ts`.
- **Estilo por instância:** a mancha de cor e a clareira de terra saem prontas do preparo do lote (`aEstilo`, `sim/grama_estilo.ts`), e as instâncias que a clareira apaga saem do lote.
- **Trechos:** cada chunk desenha a grama em até 8 pedaços contíguos, cada um com a sua caixa, na ordem original das instâncias. Trocar a ordem muda pixel nos empates de profundidade.

**Conferir:** testes `grama_prepasse`, `copa_t3_prepasse`, `grama_lamina_minima`, `cartao_ajustado`, `fundo_textura` e `grama_subbaldes`.

## Menos vértices e menos instâncias

Arquivos: `atributos_compactos.ts`, `recorte_chunks.ts`, `recorte_instancias.ts`, `recorte_flora.ts`, `recorte_grama.ts`, `percurso_cena.ts`, `folha_caida.ts`, `esfera_curvada.ts`, `limites_geometria.ts`

- **Por chunk** (`recorte_chunks.ts`): o chunk cuja caixa fica fora da vista sai do percurso da câmera; o passe de sombra vê todos. `__GALAPAGO__.recorteChunks.conferir` conta divergências: tem de dar 0. A matriz do objeto congelado não se confere.
- **Por instância da flora** (`recorteFloraTela`): a malha cortada pela borda da vista desenha só as instâncias cuja esfera, com folga, toca a vista. A sombra tem corte próprio, o contorno. Nos dois, a árvore curvada da beira usa a esfera dela (`esfera_curvada.ts`), não a do chunk.
  - A folga cobre o que o vértice anda com vento, pêndulo e passagem (`raioDeRecorte`): movimento novo pede revê-la. Câmera parada não testa; cópia e subida só quando a seleção ou a fonte muda. A malha na borda sem nenhuma instância na vista sai da lista da tela (`trocarNoQuadro`).
- **Por instância da grama** (`recorte_grama.ts`, na mesma chave): igual, na ordem original e idêntica no pré-passe e na cor, com a `FOLGA_DINAMICA` e o sopro do pulo. A escolha leva `MARGEM_RECORTE_GRAMA` a mais e só se refaz quando a vista a come. `__GALAPAGO__.recorteFlora.grama` conta.
- **Dos frutos** (`frutos_view.ts`): cada camada desenha só os frutos perto da vista (`FOLGA_RECORTE_FRUTO`), na ordem do calendário. Estes cortes, o índice e o passe de sombra leem uma lista por chunk (`percurso_cena.ts`), refeita quando algo entra ou sai dele (`recorteFlora.percurso.conferir`).
- **Índice na tela** (`floraIndexadaTela`): a flora desenha a gêmea com índice quando repete vértice bastante para pagar. Tronco tem normal por face, não repete e fica igual.
- **Atributos compactos** (`REGRAS_COMPACTAS`): posição e pesos em f16, normal em int8, cor em uint8 linear e UV em uint16, todos lidos pelo mesmo shader. Vale para flora (com a copa T3) e grama e exige recarregar.

**Conferir:** testes `recorte_chunks`, `recorte_flora`, `recorte_grama`, `frutos_recorte`, `percurso_cena`: o corte desenha o mesmo que a força bruta; `atributos_compactos`: o erro e os bytes.

## Chão de pedras

Arquivos: `lajes_view.ts`, `sim/mapa/lajes_montanha.ts`, `sim/mapa/laje_malha.ts`, `sim/mapa/kit_rocha.ts`, `sim/mapa/montanha_pedra.ts`, `sim/mapa/malha_pedra.ts`, `chao_pedras_view.ts`, `sim/mapa/chao_pedras.ts`, `sim/pedra_cartao.ts`, `sim/pedra_laje.ts`, `sim/pedras_soltas.ts`

Onde não há gramado, o chão da [montanha](mundo.md#montanha) é rocha firme coberta de cascalho miúdo, com uma ou outra pedra destacada, pequena. Só há lá e, pouco, na [serra](mundo.md#serra). Não barra nem muda o chão; no jogo só mexe no ritmo do passo, no deslizamento.

- **Chão firme** (`lajeDoChao`): lajes rentes de contorno irregular, com fenda fina e falhada. É uma textura de normal, tom e fenda que o shader do terreno lê no chão de pedra: a luz mostra o relevo, o chão continua plano, e nada nele se mexe.
- **Blocos assentados** (`lajes_montanha.ts`): os da [serra](mundo.md#serra), que seguem pelo pé da montanha, com beira quebrada, no plano do chão e acima de todo vértice dele; o cascalho fica nas frestas. Nenhum é cópia de outro. Os da montanha são chão e se desenham por `malha_pedra.ts`.
  - Não barram: o corpo passa por cima, na altura do topo (`alturaDaLajeEm`), e a troca de laje é suavizada (`AlturaDoCorpo`). Em cima delas não há chute nem rastro no cascalho, nem grama.
  - Uma malha por chunk, feita no Worker (`malhaDasLajes`), com o material do paredão, molhada pela chuva, com poça, musgo embaixo e neve no alto. A que uma cratera alcança sai.
- **Lote:** `pedrasDoChunkAosPoucos` sorteia por célula de mundo e vai dentro do lote da grama (`LoteGrama.pedras`): nasce no Worker com ela, é refeito com ela depois de uma cratera e sai com ela.
- **Onde:** onde a [cobertura](mundo.md#montanha) é de pedra, esparsa na terra e quase nenhuma no gramado, sem fronteira. Fora da água, salvo o seixo; acima de ~45° a pedra rareia, e na parede (~54°) fica só a que prendeu. Em volta da cachoeira quase não há.
- **Zonas:** miúda no patamar e na trilha, lasca na encosta, um pouco mais grossa ao pé do paredão (`CARTAO_PEDRA`, `tipoDoCartao`). Metade dos desenhos de cada tipo é rala (`RALO`): a mancha rala mostra a rocha, com pedrinhas espalhadas.
- **Seixo:** pedra redonda, na zona da [margem](beira.md#margem-na-montanha) (`margemDaMontanha`): pavimento nas entradas suaves, miúdo entre as pedras na margem de pedra, nenhum na comum. Molhado e escuro junto da lâmina, segue por baixo dela no raso (`RASO`), e não há na queda d'água.
- **Cartão:** dois triângulos com um punhado de pedras. O atlas (`atlasDasPedras`) guarda a normal e o tom de cada pedra, não a luz: o sol da hora ilumina cada face, e a neve cai na de cima.
- **Profundidade do cartão:** ele vira para a câmera, mas na profundidade segue a encosta, um pouco à frente dela: não afunda na subida nem flutua na descida. O desenho traz a sombra de contato (tom 0), escura em toda hora. Cada cartão tomba um pouco (`TOMBA`), para o desenho não repetir a linha.
- **Pedra destacada** (`PEDRAS`, `RAIO_PEDRA`): menos de dez por tela, um pouco mais ao pé do paredão.
  - Uma malha só, em 24 posições (`trocarEixos`) e com largura e altura próprias; projeta sombra, que [esmaece](#sombra-do-sol) na troca de janela. O cartão só recebe. No mesmo chunk nenhuma atravessa outra, e o pedrisco se arruma em volta delas (`LIVRE`).
  - Na margem de pedra não há nenhuma: ali as maiores são as da [montanha](mundo.md#montanha).
- **Rastro:** por onde ela passou o cascalho fica ralo e a rocha aparece mais escura; nada abre para os lados. Cada cartão tem o seu limiar de pegada (`LIMIAR`): ao passar dele, encolhe de uma vez, no lugar. Some com a pegada.
- **Pedra jogada** (`PedrasSoltas`): cada pata que toca o chão joga cascalho para **trás** do passo, com pouca abertura (`ABRE`). É um chute seco: sai rápido, dá até `QUIQUES` quiques, o atrito (`ATRITO`) a para em cerca de 1 s, até na encosta, e ela fica onde parou até sumir (`VIDA_SOLTA`).
  - Correndo, muitas e longe; andando, quase nenhuma; parada, nada. A destacada sai às vezes e anda pouco (`DESTACADA`). A que já estava no chão sob a pata é jogada de novo. No máximo `MAX_SOLTAS`, numa malha só.
- **Deslizamento:** subindo encosta solta (`CEDE`), de tempos em tempos poucas pedras miúdas (`PEDRAS_DESLIZE`) escorrem morro abaixo, e o passo perde até `ATRASO_DESLIZE` por `DURA_DESLIZE` s. Não derruba, não prende e não acontece descendo.
- **Custo:** dois trechos de cartões, uma malha de pedras e uma de lajes por chunk; etapas da GPU `chao-pedras` e `lajes`. Os programas compilam no boot (`pedrasDeAquecer`).

**Conferir:** testes `chao_pedras`, `chao_pedras_view`, `pedras_soltas` e `lajes_montanha`, em várias sementes.

## Trabalho que o quadro não faz
Arquivos: `matrizes_fixas.ts`, `sim/altura_da_rota.ts`

- **Escondido quando não pinta nada:** estrelas de dia, flores fora da primavera, casca do relevo no chunk sem neve nem lama (`podeNoRetangulo`; junto da água, só os triângulos onde cabe a lama da beira: `lamaDaBeiraNaFrente`), fogo, rota e poças vazias. O programa deles já compilou no [boot](web.md#boot).
- **Matrizes:** a cena e os contêineres dos chunks não recalculam a matriz (`congelarFixo`), e o three só desce no chunk quando algo entra ou sai dele (`fecharRamo`). Quem mover um congelado chama `updateMatrix` e `updateMatrixWorld` dele; `__GALAPAGO__.conferirMatrizes()` tem de dar 0.
- **Remendo do three** (`web/patches/`): descartar uma malha só visita as geometrias dela, e atributo só se confere se trocado por `setAttribute` ou `deleteAttribute`. Se o three subir de versão, refazer com `pnpm patch`, ou tirar, se `three_remendo.test.ts` disser que ele se consertou.
- **Chão vivo:** a superfície anda um quarto da grade por passo (`passoEmPartes`); a textura sobe no fim da volta, se um byte mudou, e a pisada na hora. Ruído de névoa, clareira e espuma só se calcula onde o resultado não é zero.
- **Material do chão** (`NO_QUADRADO`): beira (e nela praia, laje, corte e leito), montanha, paredão e parede de terra só se calculam onde aparecem; onde o leito cobre tudo, a terra não (`terraAqui`); na casca, a lama da beira e a pegada. O que as duas camadas leem é uma conta só (`JA_LIDOS`).
- **Vento no vértice:** rajadas e sopros vivos vêm juntos no começo do uniforme (`sim/vagas.ts`) e o laço para no primeiro vazio; a passagem testa um círculo por grupo de amostras antes de cada uma.
- **Água analítica:** câmera, rota, marcadores e respingos só chamam `aguaFixaEm` onde o teto do nível (`tetoNivelAguaEm`) passa do chão. A rota guarda a de cada ponto e relê só o que a troca, a laje ou a edição alcança (`AlturaDaRota`); correnteza e pata lembram o último.
- **Por quadro, sem refazer:** fogo apagado não monta o ambiente; os obstáculos da água se achatam por janela; poça de janela seca não refaz a malha vazia; marcador escondido não lê o chão.

**Conferir:** testes `matrizes_fixas`, `altura_da_rota`, `ordem_do_chao` e `three_remendo`.

## Armadilhas do desenho

O que foi medido ou estudado e recusado; o que depende do navegador ou do three diz o que faria rever.

- **Sombra:** 2048, 3072 e a copa opaca, recusados pelo operador no aparelho. **Refazer menos vezes sem misturar** dá um tranco a cada mapa (1,6 a 2,2× a mudança de um quadro). **Pedra em baixa resolução** rende menos de 1 ms. **Sol que para mais alto** encurta a sombra do entardecer.
- **Trocar o mapa de sombra soltando o antigo** aloca muita memória no meio da pinça e trava a GPU: os dois ficam vivos. **Mapa com a pose do foco:** a cada passo reamostra a borda da sombra das copas; preso ao mundo, ela para quieta.
- **Copa no contorno:** poupa área recortada, mas não mediu ganho no aparelho e quase dobra os triângulos das copas na tela e no pré-passe (a sombra usa a copa simples e não muda). Retirada.
- **Cartão com mais vértices** (octógono, ramo de 5, tufo de 7): a área a mais poupada não paga o vértice. **Pré-passe sem `invariant`** abre furos pontilhados; vale só para folhagem recortada com fragmento caro.
- **Pixel e pintura por filtro** (esteve no Artístico e saiu): cena em 1/3 ampliada em pixels e pintada num passe. Sombra, vértices e chamadas não caem com o alvo menor, e o Kuwahara apaga a chuva; alpha-to-coverage estraga o fundo da água.
- **Aquarela e chão pintado** (descartados pelo operador): o papel fica parado na tela enquanto o mundo anda; o chão pintado quase não poupa e deixa uma ilha de cartões em volta do lobo.
- **Ampliar com EASU:** exigiria o passe final na resolução da tela e não ganhou do RCAS.
- **Nada de "longe":** no zoom largo a câmera é ortográfica e, de perto, o véu corta o fundo; LOD por distância e cascata de sombra não poupam nada; o tamanho só muda com o zoom. Impostor de árvore perde vento, estação, queda, frutos e fogo.
- **O que a copa cobre fica:** câmera inclinada e copa rendada mostram a grama, o sub-bosque e o tronco de baixo ([oficina](../../tools/flora/README.md#armadilhas-apagar-o-que-a-copa-esconde)).
- **Malha grossa de tronco, sub-bosque e rocha só na sombra:** não se paga. Tirar tudo isso do mapa poupa menos de 1 ms por quadro no aparelho: no outono é mais da metade dos triângulos e um décimo da área. **Copa em tufos na sombra** muda a mancha no chão.
- **Normal por derivada no tronco:** pouparia vértices, mas a normal por vértice também move a leitura da sombra (`normalBias`), a neve na casca (`vNeveUp`) e a curva da beira.
- **WebGPU e TSL, não agora:** não barateiam a GPU, que é o limite, e pedem reescrever todo `onBeforeCompile` e o pós. Rever se o multi-draw-indirect chegar ao Chrome Android sem flag, ou se o three resolver a [queda de fps no celular](https://github.com/mrdoob/three.js/issues/30560).
- **MSAA no alvo da cena:** no WebGL2 do Chrome resolve por blit, caro em GPU de ladrilhos. **Occlusion query e Hi-Z:** resposta quadros atrasada, e de cima quase nada tapa um chunk inteiro.
- **O Chrome Android quase nunca tem** o cronômetro de GPU (daí as [etapas da GPU](medicao.md#etapas-da-gpu)), a compilação em paralelo (daí o aquecimento no boot) nem a instância com base; `WEBGL_multi_draw` poupa só CPU.
- **`OffscreenCanvas` num Worker:** cena, toque e HUD por mensagem; só se a thread principal voltar a travar, ou se um aparelho provar bem mais de 60 nele e o jogo tiver folga. Isolamento cross-origin e WASM: nada pede.
- **Adreno:** o vértice roda ao menos duas vezes (binning e ladrilho); `discard` desliga o early-Z da chamada; o sentido da profundidade não muda no meio do passe.
- **`pow`, `sqrt` e `log` de base negativa** dão NaN ou lixo conforme o aparelho: a base leva `max`, `clamp` ou `abs`. Teste `glsl_dominio`.

**Conferir:** o teste `glsl_dominio` procura a base sem limite; o recusado, no git.
