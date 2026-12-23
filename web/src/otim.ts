/**
 * CHAVES DAS OTIMIZAÇÕES DO QUADRO.
 *
 * Cada chave escolhe entre dois caminhos do desenho e é lida no ponto de uso;
 * o valor daqui é o padrão do jogo. Podem escrevê-las as etapas do TESTE DE
 * GPU (`teste_gpu_jogo`), os botões de ⚙ › TESTES DA VERSÃO e SOMBRA (TESTE),
 * o censo de visibilidade (`visibilidade.ts`) e a captura
 * (`__GALAPAGO__.otim`). Marcas: [reserva] caminho alternativo pronto que
 * nasce desligado; [escolha] opção visual que um botão liga; [medição] só
 * uma etapa do TESTE DE GPU a desliga, para medir o custo; [decisão: …] espera
 * a linha citada do roadmap, seja decisão, bug ou lote (o guardião dos docs confere que ela existe).
 */
export const OTIM = {
  /**
   * L3.3: a flora de cada bloco de 2×2 chunks vai ao passe de sombra numa
   * malha só de sombra por espécie (`sombra_blocos`): as mesmas instâncias,
   * geometria e materiais, concatenadas. Entra só quando confere com os
   * originais vistos e quando as chamadas poupadas pagam os triângulos que o
   * corte tiraria. Desligada: uma chamada por espécie e por chunk, como antes.
   */
  blocosSombra: true,
  /**
   * L3.4 [P2]: a câmera da sombra encaixada na grade de texels do mapa
   * (`sombra_encaixe`), com a fase presa a uma âncora de 16 u perto do foco:
   * andando, a borda das sombras não cintila com o passo do foco. Ligada por
   * decisão do operador (no aparelho a sombra melhora um pouco e a qualidade
   * fica igual); o botão SOMBRA NA GRADE em SOMBRA (TESTE) troca. Desligada:
   * a câmera no foco contínuo.
   */
  encaixeTexel: true,
  /**
   * L3.5 [P1]: o mapa de sombra estático fica guardado (`sombra_cache`) e só
   * é redesenhado quando algo muda (cena na região, sol além do atraso
   * tolerado — 1 px do buffer por padrão, 0,5 px no botão SOMBRA GUARDADA em
   * SOMBRA (TESTE) —, foco, vista fora da região, uniforme da profundidade,
   * o teto de quadros, sol baixo); nos outros quadros só o lobo é redesenhado
   * num retângulo do mapa (remendo). Ligada por decisão do operador (no
   * aparelho, sem perda de qualidade nem diferença de FPS percebida); o botão
   * também a desliga. Desligada: o mapa inteiro todo quadro.
   */
  cacheSombra: true,
  /**
   * AC2: com `cacheSombra`, o mapa guardado fica preso ao mundo (na pose do
   * redesenho) e o foco andando não o derruba: o redesenho desenha a vista com
   * folga em volta e, andando, só a faixa que entra é desenhada
   * (`sombra_tela`). Desligada: o foco andou, o mapa é redesenhado inteiro.
   */
  sombraPresaAoMundo: true,
  /**
   * L5 (lote 6 da ALTA): o passe de sombra desenha só no retângulo do mapa
   * que a vista pode ler (a caixa da vista entre o chão visto e o topo de quem
   * projeta + 3 u, com a folga do filtro), em vez dos 68 × 92 u do mapa
   * 4096² inteiro. O clear continua no mapa inteiro; fora do retângulo fica
   * "aceso", e nenhum ponto lido cai lá. Corta fragmentos (o recorte das
   * copas), não vértices. Desligada: o mapa inteiro, como antes.
   */
  tesouraSombra: true,
  /**
   * L5b: no passe sem cache (andando), a malha cuja esfera fica inteira fora
   * do retângulo da tesoura sai do passe: nenhum fragmento dela passaria. Tira
   * vértices (os blocos de sombra contam os cortados, como no corte da vista).
   * Só com `tesouraSombra`. Desligada: todas as que o corte da vista deixou.
   */
  corteNaTesoura: true,
  /**
   * Lote 6: no passe de sombra, a malha sem índice (a flora) desenha uma gêmea
   * indexada só com os atributos que o programa de profundidade lê, sem
   * vértices repetidos, os triângulos na mesma ordem (`sombra_indexada`):
   * troncos ~4× menos vértices, samambaias ~2×. Desligada: a geometria
   * original (um vértice por canto de triângulo).
   */
  sombraIndexada: true,
  /**
   * Lote 6 [medição] (decisão 5 do operador): na tela, a flora (`flora:*`)
   * desenha a gêmea indexada com todos os atributos que o programa da tela
   * lê, sem vértices repetidos (o billboard da copa T3 de 6 vira 4; troncos
   * chapados quase não mudam). Troca no `onBeforeRender` da cena; a sombra e
   * o fim do desenho devolvem as originais. Só a contagem de triângulos com
   * pixel (`tools/captura/id_triangulos.mjs`, o id é `gl_VertexID / 3`) a
   * desliga. Desligada: a geometria original.
   */
  floraIndexadaTela: true,
  /**
   * Lote 9b: na tela, cada malha de flora desenha só as instâncias cuja
   * esfera (com a folga do vento, do pêndulo, da passagem e das frondes) toca
   * a vista, na mesma ordem (`recorte_flora`): uma geometria do recorte com
   * os atributos de instância compactados e o `count` cortado, trocados no
   * `onBeforeRender` da cena depois da gêmea indexada. A sombra vê todas.
   * Desligada: todas as instâncias do chunk, como antes.
   */
  recorteFloraTela: true,
  /**
   * Lote 12: a caixa da câmera da sombra sai da pegada da vista no aspecto
   * real da tela, em toda a faixa de zoom, com giro e sol livres
   * (`caixa_sombra`), e o mapa mantém a densidade de texel do perfil (o mesmo
   * desfoque em unidades de mundo); refeita quando o aspecto muda. Desligada:
   * ±34 × ±46 u e o mapa quadrado do perfil, como antes.
   */
  caixaSombraPelaTela: true,
  /**
   * Lote 12: o mapa de sombra em profundidade de 16 bits (`DepthTexture`
   * `UnsignedShortType`, feita por nós antes do three; ele a reaproveita). A
   * câmera da sombra é ortográfica (profundidade linear): 179 u em 65 536
   * degraus = 0,003 u, bem abaixo do `bias` (0,07 u). Desligada: 24/32 bits.
   */
  sombraD16: true,
  /**
   * Lote 12: o material de profundidade de quem não recorta por alfa (as
   * variantes: chão, rochas, malhas comuns; e os da árvore quando a malha não
   * tem `alphaTest`) roda um fragmento vazio: a cor do mapa nunca é lida.
   * Quem recorta (copa T3, cartões com `alphaTest`, planos de corte) mantém o
   * fragmento. Desligada: o fragmento do three (empacota a profundidade).
   */
  sombraFragmentoVazio: true,
  // --- Grama ---
  /**
   * L2.2: pré-passe de profundidade dos cartões. Uma gêmea de cada malha de
   * cartão (mesma geometria, mesmo buffer de instância, `renderOrder` −2) grava
   * só a profundidade com o MESMO vértice e o mesmo teste de alfa; o cartão
   * pinta depois com `EqualDepth` e sem gravar profundidade. O chão e as
   * camadas de cartão escondidas deixam de ser sombreados. Os dois programas
   * têm `invariant gl_Position` (sem isso o EQUAL abre furos pontilhados).
   * Desligada: sem gêmea, cartão em `LessEqual` e sem `invariant` (o de antes).
   * Ligada por padrão desde 2026-12-16 (operador): no aparelho (S24 Ultra,
   * 0.1.38, TESTE DE GPU na mata) o pré-passe poupou 14,9 ms do quadro medido
   * (−22 %), com os 8 blocos entre 3 e 21 ms — a grama é limitada por
   * fragmento também no celular. Sem furos vistos pelo operador.
   */
  prepasseCartoes: true,
  /**
   * AC1: o pré-passe de profundidade nas copas T3 (o do L2.2 na folhagem
   * recortada, ~30 % da GPU). Uma gêmea de cada malha de copa (filha dela, a
   * mesma geometria, `count`, buffer de instância e esfera lidos na hora,
   * `renderOrder` −2) grava só a profundidade com o MESMO vértice (vento,
   * brisa, pêndulo, curva, queda, billboard) e os mesmos `discard` (dither da
   * oclusão e recorte do atlas); a copa pinta depois com `EqualDepth` e sem
   * gravar profundidade, os dois com `invariant gl_Position`
   * (`copa_t3_view.comPrepasseT3`). A sombra não muda (material próprio).
   * Desligada: sem gêmea, copa em `LessEqual` e sem `invariant` (o de antes).
   * Ligada por padrão: no SwiftShader a imagem com e sem é a mesma; o ganho
   * se mede no aparelho (TESTE DE GPU, etapa `copas-sem-prepasse`).
   */
  prepasseCopasT3: true,
  /**
   * AC3: espessura mínima da lâmina da cerda NA TELA (`grama_view`,
   * `comLaminaMinima`): o vértice de lado que ficaria a menos de 1 px de
   * largura é empurrado até 1 px (contínuo no zoom) e a cor puxa para a média
   * do gramado na fração que a lâmina não cobriria, para não engordar. O
   * cartão (e o pré-passe dele) não muda. Desligada: o vértice de antes.
   */
  laminaMinima: true,
  /**
   * AC7: o cartão do carpete (e a gêmea do pré-passe) desenha o CONTORNO
   * (`grama_textura.CARTAO_CONTORNO`, um quadrilátero que cobre todo alfa acima
   * do corte nos mips 0..4) em vez do quadrado inteiro: os mesmos 4 vértices
   * e 2 triângulos por plano, 74 % da área — menos pixel vazio rasterizado e
   * descartado. Troca só a faixa do índice (`grama_view.comCartaoAjustado`).
   * Desligada: o quadrado, como antes.
   */
  cartaoAjustado: true,
  /**
   * AC7b [reserva]: o cartão de ramo e o billboard do miolo das copas T3 viram o
   * polígono ajustado ao alfa da célula (`flora_t3.bin` › `contornos`,
   * `copa_t3_view.ajustarCartoesT3`): ramo 4 vértices e 2 triângulos no lugar
   * de 3 e 1, com 79 % da área; tufo 6 e 4 no lugar de 4 e 2, com 84 %. A
   * gêmea do pré-passe e a sombra leem a mesma geometria. A troca refaz os
   * atributos da copa (guardados das duas formas: a volta não sobe nada).
   * Trocar só por `flora_detalhada.definirCartaoAjustadoCopas`. Desligada:
   * o triângulo e o quadrado inteiros, como antes.
   * AC7c (operador, 2026-12-17, TESTE DE GPU no S24 da 0.1.125): desligada
   * por padrão — o contorno não poupou nada medível (−0,2 ms [−1,8 a 0,65])
   * e punha +93 mil triângulos no quadro, quase dobrando o passe de sombra.
   * O código e o botão ficam; a etapa `copa-com-cartao-ajustado` mede ligar.
   */
  cartaoAjustadoCopas: false,
  /**
   * AC8: ordem dos opacos (`ordem_opacos`). Depois da ordem do three
   * (`renderOrder`, id do material, distância), cada trecho da lista é partido
   * de forma estável: quem grava profundidade sem `discard` (chão, plantas sem
   * recorte, frutos, lobo) vai antes de quem grava com `discard` (troncos e
   * rochas com o dither da oclusão, galhos, beira, casca do relevo), para o
   * LRZ e o early-Z da Adreno pouparem o fragmento escondido. Quem não grava
   * profundidade (a cor dos pré-passes em `EqualDepth`) fica no lugar e fecha o
   * trecho; `renderOrder` (pré-passes −2, água, céu) e transparentes não
   * mudam. Ligada: no SwiftShader a imagem com e sem é a mesma; o ganho se
   * mede no aparelho (TESTE DE GPU, etapa `opacos-sem-ordem`). Desligada: a
   * ordem do three.
   */
  ordemOpacos: true,
  /**
   * AC5: `mediump` no fragmento da grama, da copa T3 e do chão, nome a nome
   * (`fragmento_mediump`): cor, pesos de mistura, luz difusa e o fator da
   * névoa em 16 bits; posição, UV, sombra, profundidade da névoa, hashes e
   * tudo o que decide um `discard` em `highp`. Só o fragmento muda. Ligada: no
   * SwiftShader (que calcula em 32 bits) a imagem é a mesma (0 px) e, com o
   * arredondamento do fp16 emulado, 99,3 % dos pixels ficam com a mesma
   * luminância, a média igual e o resto em pontos soltos de 1–4 níveis (um
   * degrau do alvo RGBA8 linear), sem faixa; o ganho se mede no aparelho
   * (TESTE DE GPU, etapa `sem-mediump`).
   * Desligada: o fragmento de antes, todo `highp`.
   */
  mediumpFragmento: true,
  /**
   * AC14 [medição]: a copa T3 soma no vértice o balanço do vento por árvore
   * (o de hoje). Só o TESTE DE GPU desliga (etapa `copas-sem-vento`): o teto do
   * que o vento calculado uma vez por árvore pouparia
   * (`flora_sombra_medicao`).
   */
  copaVentoNoVertice: true,
  /**
   * B50c [medição]: o campo de vento das árvores (`sim/vento_arvores`, o AC14
   * nº 1) avança a cada quadro na CPU e sobe a textura. Só o TESTE DE GPU
   * desliga (etapa `arvores-campo-parado`): o campo congela no último quadro
   * (as árvores param no lugar), e o negativo é o custo dele.
   */
  campoVentoArvores: true,
  /**
   * AC14 [medição]: a copa T3 lê a sombra do sol com as 5 amostras do PCF (o
   * de hoje). Só o TESTE DE GPU desliga (etapa `copas-sombra-1-amostra`): uma
   * amostra, como a grama (D-L5).
   */
  copaSombraCincoAmostras: true,
  /**
   * RT2: a copa deitada da caída recente com ~50 % das folhas da árvore em pé
   * (`COPA_DEITADA.folhas`); desligada, os ~70 % do B49c. [escolha]
   * [decisão: Chaves de desempenho ainda abertas]: botão COPA CAÍDA em ⚙ › TESTES DA VERSÃO (troca ao vivo,
   * `definirCopaCaidaRala`).
   */
  copaCaidaRala: true,
  /**
   * AG1b [escolha, desligada] [decisão: Retoques da água]: CONTORNO NA LINHA D'ÁGUA — a espuma, o anel e o
   * V do rastro (ANTIGO) nascem na seção do objeto na linha d'água (pedra =
   * domo cortado no nível, tronco = o trecho que cruza a água, objeto inteiro
   * submerso sem contorno), com a força pela parte de fora. Desligada, o
   * programa e os uniforms são os de hoje. O botão em TESTES DA VERSÃO liga.
   */
  aguaContornoLinha: false,
  /**
   * CB5 [escolha, desligada] [decisão: ACERTOS DA ÁGUA]: a lâmina da grade fica turva no
   * pântano (cratera, aterro e cheia), a cheia guarda a corrente da foz no lago
   * e cobre o giro da câmera, e o tempo sem pingo no ar não põe anéis de chuva
   * na água. O botão em TESTES DA VERSÃO liga.
   */
  aguaAcertos: false,
  /**
   * R20 [escolha, desligada] [decisão: Retoques da água]: a espuma da pedra e do tronco
   * alonga rio abaixo e quase some na face em que a corrente bate; quem está
   * quase todo debaixo d'água não marca nada. Botão ESPUMA NA CORRENTEZA.
   */
  aguaEspumaPedra: false,
  /**
   * DS9 [escolha, desligada] [decisão: Retoques da água]: o V da pedra, do tronco e do
   * animal em dois braços contínuos, com a espuma e a ondulação da própria
   * lâmina. Botão V DO RASTRO.
   */
  aguaRastroV: false,
  /**
   * R33 [escolha, desligada] [decisão: Retoques da água]: o nenúfar, o agrião e as folhas
   * caídas se afastam do animal e sobem e descem com as ondas dele. Botão VITÓRIA-RÉGIA REAGE.
   */
  boiaReage: false,
  /**
   * DS10 [escolha, desligada] [decisão: Retoques da água]: a grama encurta dentro da poça de
   * chuva, e a poça aparece no gramado. Botão POÇA NO GRAMADO.
   */
  pocaNaGrama: false,
  /**
   * AC16 [medição] [decisão: Poças refletindo só o céu]: a lâmina das poças e da cheia (a da chuva, que cobre o
   * chão todo) marcha o raio do reflexo por tela como lagos e rios (o de
   * hoje). Só o TESTE DE GPU desliga (etapa `agua-pocas-so-ceu`): as poças
   * refletem só o céu pintado.
   */
  aguaPocasComRaio: true,
  // --- Passe final ---
  /**
   * AC4: nitidez (RCAS do FSR 1) dentro do passe final, contra o amolecido da
   * tela ampliando os 720p (`nitidez.ts`; força em `?nitidez=`). Só no modo
   * Normal. Desligada: o passe final de antes (a mesma imagem, byte a byte).
   */
  nitidezFinal: true,
  // --- R5/B40: juncos da beira ---
  /**
   * B40 [medição]: a faixa escura da água ao longo da touceira de junco
   * (`grama_view`, malha `sombra-junco`, uma chamada por chunk com junco na
   * água). Só a etapa `grama-sem-sombra-junco` do TESTE DE GPU a desliga,
   * para medir o custo dela.
   */
  sombraJunco: true,
};
