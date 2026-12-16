# Roadmap

> Lista única do que fazer, montada pelo questionário do operador em
> 2026-12-04, expandida com a estrutura narrativa em 2026-12-05 e revisada
> em 2026-12-13. O operador aprova um item; o agente executa até o fim
> (código, teste, guia, commit e publicação) e só para em decisão de design,
> gasto ou mudança de escopo. Ordem por dependência; o operador pode trocar.

**Foco:** construir o mundo que vai formar a criatura (ver
[conceito](CONCEITO.md)) e sustentar as três camadas narrativas
([estudo](ESTUDO-CONCEITO-NARRATIVO.md)).

**Tudo é procedural** (operador, 2026-12-13): o mapa nasce por chunks
conforme o jogador explora, então todo item de mundo é uma **regra** que se
repete com variação — mais lagos, rios e regiões diversas aparecem à medida
que ele avança, seguindo os padrões estabelecidos aqui. Nada é feito para um
lugar fixo; teste prova a regra (procurando o caso pela regra em várias
sementes e janelas), não uma coordenada.

**Pedidos no meio do caminho** (operador, 2026-12-13): observação sobre a
etapa recém-entregue vira **uma rodada de ajuste** dentro dela; desejo novo
entra no **fim da fila** do bloco, nunca no meio; retoque cosmético vai para
a calibragem visual (item 21). Cada linha diz o que entrega em uma frase; o
detalhe mora no guia ou no conceito.

---

## Frentes em paralelo

Mantida pela sessão de gerência (operador, 2026-12-13). Cada frente é uma
sessão própria; duas frentes nunca mexem no mesmo sistema ao mesmo tempo.
Toda sessão faz `git pull --rebase` antes do push em `main` e, no roadmap,
mexe só na linha do próprio item.

| frente | agora | depois, em ordem | não pode andar junto com |
|--------|-------|------------------|--------------------------|
| Água (sequencial) | — (R7 publicado: c45e978, 09db807, 7e15553, cb55927, 6558b31, 0fc63b8, eaf0c69) | GL4 (depois do GL2) | outra frente em `água`/hidrografia |
| Beira e flora | — (GL3a publicado em 1d9315a e 8fca124; L18 em a37ca7f) | GL3 (depois do GL1) | outra frente em flora ou na camada da beira |
| Vento | — (V3 e V3b publicados: 67b8383, afb239a, 2c5a3e2, 47544da) | — | outra frente no vento ou na passagem da vegetação |
| Chão da beira | — (L11 ee3f1dd e L14 32ee4f6 publicados) | — | a R5 nas receitas de margem (o P1 não mexe nelas) |
| Testes | — (L16 publicado em 5510ad3 e d3003b9) | — | — (só deixa testes mais baratos) |
| Revisão (RV) | — (nenhuma sessão viva). Onda 1 e quase toda a onda 2 publicadas: ver a tabela "Plano" em [Revisão depois da Fase 1](#revisão-depois-da-fase-1-agendada-pelo-operador). Sombra das copas: a simples foi rejeitada e revertida (c2ba29a) | 1) virada suave da grama e do chão, a partir do branch `claude/virada-grama-chao` (b52da68); 2) onda 3: água e beira (B6, B14) → arrumação → documentação | um lote por sessão; nunca duas no mesmo sistema |
| Desempenho da ALTA | lotes 1 (3a4d39c), 2 grama (4d0738f) e 3 sombra (6c405ba) publicados; encaixe da sombra (P2) e sombra guardada (P1, 0,5 px) ligados por decisão do operador (2855853), com botões em ⚙ → SOMBRA (TESTE) para o operador comparar. Lote 4 (carregamento ao correr, fila por chunk) publicado em 2026-12-15 (até 4039857, versão 0.1.18): no aparelho, 10 trocas sem faltar chunk e a troca em 1,7–3,6 ms; a herança fora do quadro deixou de pesar e saiu das sobras. Lote 5 (TESTE DE GPU, 3c726e9, desde 0.1.7) rodado no aparelho na 0.1.18: parado, o quadro é limitado pela GPU (~52 ms com leitura de pixel, 12 ms de envio na CPU); sombra 30 %, flora 25 % (copas 19 %), resolução 1× economiza só 27 % → o custo é mais geometria que pixel; itens com diferença negativa (água, luz da água, feixes, mapa 2048) são ruído ou efeito colateral da chave. Andando (registro de 109 s, 19 trocas): 88 % dos quadros a 60 fps; os trechos a 43–50 fps coincidem com mais geometria na tela (370–430 mil triângulos contra 200–280 mil a 60 fps) | abertos pelo operador (2026-12-15), em sessões próprias e em paralelo. **Lote 6** GPU: 1ª parte publicada (4d15deb, 0.1.20: tesoura e corte no passe de sombra, −24 a −30 % de triângulos no passe, imagem idêntica; chaves `tesouraSombra`, `corteNaTesoura`); fechado em 0.1.27 (be9fcbd): `sombraIndexada` (vértices únicos da sombra −33 %), `testeGpuIntercalado` (ABBA; o −30 do mapa 2048 era o teste refazendo o 4096²), `recorteFrutos` (tela 259 → 232 mil triângulos na mata), `floraIndexadaTela` (−3,5 % de vértices; troncos 0 % por terem normal por face), tudo com imagem idêntica. **Lote 7** CPU publicado e fechado (8281b9a e c7cae33, até 0.1.21: `fogoRapido`, `orcamentoPrevisto`, `jobsMenores`, `pegadaAlta`, `prep_ultimo` no registro, `aquecerJanelaInteira` — 1º quadro sem buffers nem programas novos, boot sobe 28 MB em vez de 9 —, `aquecerTroca`); pico de 64 ms não reproduzido na simulação; `subirGramaNaMontagem` sem dados; sobram 4–5 alvos de render criados nos 2 primeiros quadros (`render.ts`). Aparelho na 0.1.23 (2026-12-15): TESTE DE GPU intercalado sem os negativos espúrios (resta o mapa 2048, efeito da chave); lote 6 poupa 7,9 ms por quadro com a sombra redesenhada (faixa 7,5–8,9); numa mata de 560–700 mil triângulos o quadro vai a 26–36 fps e a GPU é o limite (flora 36 %, sombra 27 %, copas 21 %, grama 19 %, chão 15 %); trocas e herança da 1ª troca a 1–4 ms e `prep_extras` ≤ 4,8 ms (lote 7 confirmado); continuam a trava de 1,15 s na abertura (mesmos 1148 ms de antes, agora com 56 buffers e 0 programas, quase toda fora do JS) e um `prep_passo` de 53 ms pelo caminho normal (sem `prep_ultimo`), que o registro perdeu por guardar só os 40 últimos quadros lentos. **Lote 8** CPU publicado e fechado (53ef751, 0.1.28): a trava de 1,15 s da abertura era em grande parte erro de medida (o 1º quadro contava o fim do boot atrás da tela), `telaAteSegundoQuadro` e seção `abertura` no registro; `aquecerFlora` tira do 1º chunk de cada espécie a criação da geometria (não explica 53 ms; suspeitos: coleta de lixo ou núcleo lento no aparelho); registro com os 10 piores quadros por intervalo, trabalho e preparo, com `pico_job` e `gc_grande`. Registro da 0.1.28 no aparelho: abertura confirmada como medida (atraso do 1º rAF 1,2 s, espera da GPU 41 ms, atrás da tela); os picos de 59–76 ms são o job `relevo` de chunk montado fora do campo da janela (gerado do zero: ~87 ms/chunk no Node); CPU de `render` subiu para ~11 ms (suspeitos do lote 6, repassado ao lote 9). **Lote 11** CPU publicado e fechado (80f0eff, 0.1.29): nenhum chunk era montado fora do campo; o pico era `pesosJogo` calculando a frio as bacias da hidrografia na thread principal em chunk com lago (200–275 ms no Node). Agora o Worker manda os pesos com a margem (`pesosDoWorker`), mundo idêntico por hash; na simulação o job `relevo` máximo caiu de 61 para 2,6 ms; falta o registro no aparelho em zoom 25 passando por lagos. [Estudo GEO](ESTUDO-GEOMETRIA.md) (DECISÃO 5, 2026-12-15): índice e vértice enxuto no passe principal entram no lote 6; **lote 9** (o que a câmera nunca vê + malhas próprias da sombra) medido em 2026-12-15 (324bab6, eb411d7; só ferramentas, jogo igual): o corte offline do tronco não rende (96–100 % fica, a copa T3 é rendada) e a sombra das copas não tem o que cortar sem mudar a forma; na mata, dos 96 mil triângulos de flora da tela só 14 mil ganham pixel e **41 % são instâncias inteiras fora da vista** (cada chunk desenha todas as suas); o CPU da troca indexada caiu de 0,24–0,33 para 0,11–0,17 ms por quadro (6eb0779, 0.1.30) e `recorteFrutos` custa 0,05–0,08 ms; o resto dos ~11 ms é o percurso da cena do three. Lote 9 fechado sem o **9b** (recorte por instância da flora na tela, −41 % dos triângulos de flora na mata, −25 % no zoom ×2): a sessão passou do ritmo e deixou o roteiro (gêmeas de `instanceMatrix`/`instanceColor`/`aCurva`, originais de volta no passe de sombra, em `sombra_blocos.ts` e `fogo_view.ts`, ordem por subcélula em `montarTipada`, folga das esferas); espera o "sim" do operador. [Estudo WEB](ESTUDO-WEB-GRAFICO.md) entregue (b54320d): ficar no WebGL2 (WebGPU não barateia vértice nem pixel aqui); ~43 % da GPU escala com a resolução; ordem sugerida: colher capacidades no registro → sombra em D16 com fragmento vazio e medir `prepasseCartoes` → 9b e lote 10 → atributos quantizados → ordem dos opacos → vento/mediump só com medida. **Fila** (operador, 2026-12-15, uma sessão por vez, cada próxima só com o "sim" depois da ENTREGA da anterior): **lote 9b** (publicado e fechado: baa46d9 e b19e147, 0.1.34; `recorteFloraTela`: a tela desenha só as instâncias de flora cuja esfera com folga toca a vista, a sombra vê todas; imagem idêntica no SwiftShader, parado, com vento e girado; flora na tela −28 % na mata e −18 % no zoom ×2 — a folga de segurança custa a diferença para os −41/−25 % — com 0,04–0,06 ms de CPU; falta o TESTE DE GPU e o registro andando na mata no aparelho) → **lote 12** (publicado, 3c3cd20; DECISÕES 11 e 12): `caixaSombraPelaTela` — a caixa é dimensionada pela vista mais exigente (zoom 6, pitch −32°, copa a ~20 u na borda de baixo), não pela 18,75, então o mapa não encolhe: 4608×3904 em retrato e 4672×3904 em paisagem, mesmo texel, e fecha o corte latente da caixa antiga (folga mínima −8,3 → −4,4 u); `sombraD16` (profundidade D16 + cor R8: −80 MB de mapa); `sombraFragmentoVazio`; etapas ABBA `sombra-caixa`, `sombra-d24`, `sombra-frag` e `grama-prepasse` no TESTE DE GPU; seções `capacidades` e `sombra` no registro; imagem igual no SwiftShader (≤ 0,14 % de pixels por reamostragem); aparelho na 0.1.38 (2026-12-16): mata a 60 fps em 99,2 % dos quadros parado (415 mil triângulos) e 99,8 % andando no zoom 6, sem faltar sombra; no TESTE DE GPU flora 46 %, grama 35 %, copas 30 %, sombra 19 %, chão 13 %; o 9b e o fragmento vazio sem ganho de GPU medível (o custo da mata é pixel, não triângulo fora da tela), D16 inconclusivo (fica pelos −80 MB); o **pré-passe da grama** poupou 14,9 ms (−22 %, os 8 blocos de 3 a 21 ms) e **passou a ser padrão** (operador, 2026-12-16, 0.1.40); slider **RESOLUÇÃO** em ⚙ (a02d230, 0.1.41: 50–100 % do `dpr` do perfil), no lugar de baixar a resolução só nas bordas do tilt-shift, que o WebGL não permite; **trocado no mesmo dia pela resolução travada em 720p** no lado menor, na proporção da tela (operador: não descer abaixo de 720p; S24 em pé 720 × 1470 no lugar de 822 × 1678, −23 % de pixels, estimados ~−10 % de GPU; MÉDIA e BAIXA seguem com o delas; [guia](guias/web.md#resolução-travada-em-720p)). **Economia de bateria** (operador, 2026-12-16): todos os registros do aparelho até a 0.1.40 foram feitos com o modo de economia do S24 ligado (tela presa a 60 Hz: nenhum trecho passa de 60,1 fps); a partir da 0.1.41 (registro 02:22, outra semente, resolução 85 %) ela está desligada, e trechos chegam a 67 fps. As proporções antigas do TESTE DE GPU continuam valendo; os ms absolutos não se comparam com os novos . Travadas no zoom (operador, 0.1.50): a troca de faixa da caixa da sombra (0.1.46) realocava o mapa (~107 MB) no meio da pinça; agora os dois mapas nascem no boot e a troca só aponta para o outro (+46 MB fixos na ALTA retrato; no SwiftShader, 6 trocas: 12 alocações e ~440 MB → nenhuma). Sombra na troca lua↔sol (28d41d8, 0.1.42): no crepúsculo com a lua oposta, a luz misturada girava 177° num minuto de jogo e a sombra longa varria o chão; agora ela some enquanto a luz está a mais de 1,5–8° do astro dominante. **Meta de desempenho** (operador, 2026-12-16): ~250 mil triângulos e menos de 150 chamadas de desenho por quadro (pensada para celular médio; hoje, na ALTA do S24: 270–730 mil e 130–320; 60 fps até ~580 mil). Triângulo é indicador: o limite real é pixel sobreposto (grama 14–24 camadas por pixel). **Fila única para depois — otimizações que não mexem na resolução** (operador, 2026-12-16, que juntou as alavancas de pixel às outras; nenhuma começa sem o "sim"; dividida em 4 frentes paralelas na "Fila em paralelo", logo abaixo desta tabela; as de pixel ficaram para trás porque a leitura da 0.1.23, "mais geometria que pixel", levou os estudos a mirar triângulos, e a 0.1.38 mostrou o contrário), na ordem de ganho esperado: 1) **pré-passe nas copas T3** (etapa nova no TESTE DE GPU; mesma exceção da grama, que ganhou 22 %: folhagem recortada com fragmento caro; copas 30 % da GPU); 2) **`mediump` no fragmento** da grama, da copa e do chão (item 8 do [estudo WEB](ESTUDO-WEB-GRAFICO.md); até 2× de ALU no Adreno; risco médio de faixas e sombra errada, conferir variável a variável); 3) **estudo de cartões ajustados ao contorno** (mais triângulos, menos pixel vazio); 4) **sombra presa ao mundo** (o lote 10 reduzido, em espera: andando, só a faixa que entra é desenhada; sombra 19 % da GPU); 5) **sombra a cada 2 quadros parado**, sem mudar a forma (proposta aberta desde o D-L3); 6) **ordem dos opacos** (item 3 do estudo WEB; ganho provavelmente pequeno); 7) **atributos de vértice compactos** (item 4 do estudo WEB; −5 a −15 % do tempo de vértice); 8) **nitidez no reescalonamento** (tipo FSR 1, sem IA: filtro de borda e nitidez no passe final, para os 720p parecerem a resolução de antes); 9) **lote do modo Artístico** (operador, 2026-12-16; enfileirado, não agora; detalhe na linha "Estilo de imagem (PX)"): Pixel 1/3 + achatar em manchas (Kuwahara) + poucos tons com sombra colorida + xBR, e cortar os processos pesados que não aparecem numa pintura; 10) **grama serrilhada no Natural** (era a DECISÃO 17; operador, 2026-12-16, enfileirado, não agora: no zoom afastado em 720p cada pixel cobre 0,0128 u, a lâmina de geometria tem 0,07 u na base e afina a zero, os cartões têm lâminas de ~2 px cortadas a seco pelo `alphaTest`): espessura mínima na tela, contínua com o zoom (recomendada, sem custo de GPU que se meça), e o MSAA 4× com alpha-to-coverage medido no TESTE DE GPU como alternativa; a grama em duas etapas saiu junto com o chão pintado do ESTILO2. Para a meta de 250 mil triângulos em celular médio, o caminho é densidade e LOD, não resolução. **Em espera** (operador, 2026-12-16): **lote 10** reduzido à sombra presa ao mundo (o LOD pelo zoom perdeu valor com a câmera mais curta); DECISÃO 14 (pico de 57 ms de `bocasDoRelevo` a frio na thread principal ao entrar na água em célula nova de 32 u: 1 quadro em 161 s; o Worker mandaria as bocas com os pesos, como no lote 11); DECISÃO 16, escolhida para depois: **sombra que entra e sai no tempo** — no pôr/nascer do sol, casters de uma faixa nova da janela fazem sombra longa que surge no meio da tela (a janela garante só ~11 u além da tela em pé, ~1 u no PC deitado); a sombra da faixa nova entra em ~1 s e a da faixa que sai se apaga antes de descarregar (~10 materiais, passe da sombra e carregamento); esvair a ponta pela distância foi descartado (cortaria sombras de dia) | outra frente no streaming, na sombra ou na grama |
| Configurações (painel ⚙) | — (feito, 2026-12-15: d734fd9, 0528893; 5 categorias recolhíveis, tocar fora fecha, painel no topo com rolagem; guia em [criatura](guias/criatura.md#painel-de-opções-)) | — | mexer em `index.html`, `hud.ts` ou `style.css` do painel |
| Controles no computador e câmera | — (feito, 2026-12-15: 3e70058, 1ac0967, ac47618, 0697424; WASD anda direto, Espaço pula, Shift corre, botão direito gira a câmera, roda dá zoom, o mouse não faz gesto no canvas; zoom de 6 a 18,75 com partida na máxima e pitch de ≈ −50,8° a ≈ −32,1°; guia em [criatura](guias/criatura.md)). **Vista íntima** (operador, 2026-12-16): o pitch vai em reta de ≈ −50,8° (18,75, a de partida, igual) a −23° (6), passo constante em toda a pinça (0.1.46 deitava só de 12 a 6, até −26,1°; o operador pediu mais suave e um pouco mais deitado), e o animal desce em reta com a pinça até o terço de baixo da tela (quadro deslocado até 0,4 da meia altura na 6; gradual desde a altura de partida, pedido do operador em 2026-12-16), mostrando mais à frente. A caixa da sombra passou a duas faixas de zoom (`longe` 14–18,75: mapa 15,4 M texels em pé, −15 %; `perto` 6–15: 35,7 M), para só a vista íntima pagar o mapa maior. **Névoa de perto** (operador, 2026-12-16): a névoa baixa não engrossa mais com a câmera deitada e névoa da hora, bruma e névoa da cena aliviam com a aproximação — o zoom máximo fica mais nítido que a partida ([arte](guias/arte.md#o-visual-do-jogo), estudo em `docs/estudos/nevoa_perto/`) | — (operador, 2026-12-15: no computador o port serve só para testes de desempenho e movimentação; tiro, cavar e outras ações não ganham teclas por enquanto, e a gerência não pergunta disso) | mexer em `controls.ts`, `teclado.ts`, `mouse.ts` ou nos gestos |
| Versão visível | — (feito, 2026-12-15: 798e8bc, a1dad3f, 7fe35b6; 0.S.P no canto do jogo, nas opções, na abertura e no registro, com aviso de versão nova; guia em [web](guias/web.md)) | — | mexer na contagem ou no carimbo do build (`web.yml`, `vite.config`) |
| Estilo de imagem (PX) | — (feito: opção IMAGEM nas configurações — Normal / Pixel 1/3 / Automática, 3ea1328; [estudo](ESTUDO-PX-ESTILO.md)). [Estudo ESTILO2](ESTUDO-ESTILO2.md) entregue em 2026-12-16 (pixel 1/3 com xBR, aquarela em 1/2, chão pintado; protótipo atrás de `?estilo2=`). **Direção do operador (2026-12-16):** o xBR é o caminho viável; aquarela e chão pintado saem (estética estranha) e o código deles saiu do jogo no mesmo dia; `?estilo2=xbr` continua para comparar. Seletor de qualidade com **dois** níveis, não três versões do mesmo 3D: **Natural** — a qualidade máxima, só com as alavancas de otimização, sem cortar nenhum recurso — e **Artístico** — o objetivo é ser uma **pintura**: Pixel 1/3 com xBR puxado para pintura simplificada (manchas de cor chapadas, contraste forte, contornos de forma bem definidos; referências do operador sem herdar o tom rosado), efeitos próprios e corte de processos pesados que nem apareceriam no resultado (ex.: o movimento detalhado da grama). O Artístico não se preocupa com realismo, mas toda **mecânica de gameplay** tem de funcionar e ser visível — ex.: as frutas se destacam e não podem passar despercebidas; essa lista será reforçada quando a gameplay estiver mais definida. O lote do Artístico está na fila única de otimizações (item 9), não agora (operador, 2026-12-16), aguarda a escolha do operador | afinar os degraus do Pixel 1/3 (1,5°/1°/10%) se o operador pedir depois do teste | gancho mínimo no `render.ts` |
| Clima | — (item 5 publicado: 0daff76, a305698, d625b7c, 448ca58, fc9db7e) | 5b revisão da neve (aguarda a lista do operador) → GL2 | outra frente no clima, calendário ou céu |
| Mapa e relevo | — (plano MB publicado em 3e72220; decisões junto com a neve 5b) | M0 (opção escolhida) | outra frente na geração do mapa (`sim/mapa/`); o M0 só estuda |

**Fila em paralelo** (operador, 2026-12-16: depois que o limite semanal zerar, até **4 sessões ao mesmo tempo**; cada frente começa com o "sim" do operador e a próxima da mesma frente só depois da ENTREGA da anterior). A fila única (linha "Desempenho da ALTA") dividida por sistema, para duas sessões nunca mexerem no mesmo arquivo:

| frente | dona de | ordem |
|---|---|---|
| A · Sombra | `sombra_tela.ts`, `caixa_sombra.ts`, `sombra_blocos.ts` | 4) sombra presa ao mundo (lote 10 reduzido) → 5) sombra a cada 2 quadros parado → DECISÃO 16 (sombra que entra e sai no tempo), se o operador liberar |
| B · Grama | `grama_view.ts` e o shader da grama | 10) grama serrilhada (espessura mínima na tela) → 2) `mediump` na grama → 3) estudo de cartões ajustados ao contorno |
| C · Copas e flora | os shaders e a montagem da flora e das copas T3 | 1) pré-passe nas copas T3 → 2) `mediump` na copa → 7) atributos compactos da flora (a parte da grama e do chão só depois que a frente B fechar) |
| D · Passe final e CPU | `render.ts`, `chao_view.ts` | 8) nitidez no reescalonamento → 6) ordem dos opacos → 2) `mediump` no chão → DECISÃO 14 (bocas no Worker), se o operador liberar |

Primeira leva: 4, 10, 1 e 8, uma por frente. O **9) modo Artístico** vem depois das quatro frentes, sozinho: ele mexe no passe final, na grama e na flora e corta processos de todos os sistemas, e o visual dele parte do Natural já pronto. Arquivos de todos (`main.ts`, `otim.ts`, o TESTE DE GPU): só ganchos curtos, `git pull --rebase` antes do push e nunca reescrever o trecho de outra frente. Cada lote que precisa de medida no aparelho traz a sua etapa ABBA no TESTE DE GPU; o operador mede uma ENTREGA por vez.

**Gerência ativa** (operador, 2026-12-15): a sessão da otimização da ALTA assumiu a gerência; o critério de imagem do operador passou a ser **mesma qualidade visual**, não o mesmo pixel. **Estado em 2026-12-16 (0.1.52, antes da primeira leva):** nenhuma sessão filha viva (estudo ESTILO2, névoa do zoom perto e travada da sombra no zoom entregues e arquivadas). Publicado no dia: câmera do zoom perto com pitch e deslocamento lineares (0.1.46–0.1.48), névoa mais leve de perto (0.1.50), sombra em duas faixas de zoom sem alocar na troca (0.1.51), aquarela e chão pintado retirados (0.1.52). Regras de pé: o PC só testa desempenho e movimento; pré-passe da grama padrão; resolução travada em 720p no lado curto; meta de ~250 mil triângulos e < 150 chamadas; nenhum lote sem o "sim". Esperando o operador: testar a pinça do zoom na 0.1.51+; o "sim" para a primeira leva da "Fila em paralelo" (4, 10, 1 e 8) quando o limite semanal zerar; DECISÃO 14 e 16 seguem em espera. **Direção** (operador, 2026-12-16): conceito, rumo e teoria vão para uma sessão de direção aberta e instruída pelo próprio operador, ao lado da gerência e não acima dela; o que ela fechar chega à gerência pelo operador, e a gerência só transforma em lotes e DECISÕES. Estimativa grosseira (gerência, 2026-12-16, não medida): a fila do Natural poupa 20–35 % da GPU por quadro; o Artístico ficaria em 35–55 % do Natural otimizado.

**Retomada da gerência** (estado ao encerrar a gerência de 2026-12-14; para uma gerência nova): **nenhuma sessão filha viva** (todas arquivadas). Regras do operador no [protocolo](PROTOCOLO-AGENTES.md): mensagens marcadas **DECISÃO / ENTREGA / AVISO / ESTADO**, sem fila escondida (2026-12-15); **uma sessão = um lote**, publica, relata e para; sessões em paralelo sem teto fixo, desde que nunca nos mesmos arquivos (operador, 2026-12-15); **código primeiro** (provar por leitura e contadores exatos; render por software só para uma captura pontual). Pendências do operador: (a) testar no aparelho a sombra rendada de volta (c2ba29a) e decidir a proposta de redesenhar o mapa de sombra a cada 2 quadros **sem mudar a forma**; (b) conferir no aparelho: opção IMAGEM, boot e trocas da geração, nuvem da cratera e o B32; (c) a **lista da neve** (5b), junto das **10 decisões da montanha** (plano MB). Próxima sessão a abrir (já aprovada): **virada suave da grama e do chão**, partindo do branch `claude/virada-grama-chao` (o `claude/virada-grama-chao-pendente` é cópia idêntica, pode ser apagado). Depois, a onda 3 da RV, um lote por sessão.

---

## Bugs

Relatados pelo operador; a gerência registra e agrupa em **lotes** (mesmo
sistema ou mesma causa provável), e cada lote é uma sessão. O lote sai da
tabela quando é publicado — o git guarda o resto. Bug que bloqueia o jogo
passa na frente de qualquer item.

**Bug × retoque** (operador, 2026-12-14): entra aqui só o que **quebra a
leitura ou a função** (planta na rocha, animal preso, pegada fora da pata,
corte reto, coisa flutuando). **Retoque de gosto** (um pouco mais grosso,
espaçado, outra cor ou outra força) vai para a lista do
[item 21](#fase-5--polimento-finalização-e-otimização), atacada em pacote
quando um bloco fecha — não rodada a rodada.

### Retoques para o item 21

| # | retoque | onde |
|---|---------|------|
| R2 | o fruto das moitas da F2 balança com a brisa da copa (V3b) sem a redução de balanço da moita — pode mexer um pouco mais que a planta; conferir no aparelho (relato do item 3) | flora F2, frutos |

### Bugs abertos

| # | bug | onde aparece | lote | estado |
|---|-----|--------------|------|--------|
| B32 | cratera em terra aparece cortada por uma borda reta por alguns quadros, até a próxima troca de janela (suspeita: máscara da grama da janela, anterior ao M-L9) | cratera, grama | — | a confirmar no aparelho (achado da sessão M-L9) |

**Lotes:** O L12 fechou: o operador conferiu o B25 no aparelho (2026-12-14).

---

## Água — visual e fluidez (feito)

A0–A8c feitas entre 2026-12-10 e 2026-12-13: contorno, transparência,
reflexo R2, brilho B2, foz, fluidez, respingos, água da grade, chuva, poças,
cheia (A7e) e borda da cheia (A7f), rios orgânicos e margem com corpo. O que
existe e cada decisão do operador estão no [guia](guias/agua.md); a direção,
no [conceito](conceito/agua.md).

---

## Margens naturais (Agora)

Revisão de naturalidade pedida pelo operador em 2026-12-13, depois da R4:
contornos e arredores da água ainda leem artificiais (faixas de lama
paralelas à beira, gramado que some perto da água, lago em disco, rio que
corta o relevo). Entra **antes** da R5 e da R6. Causas e referência natural
na [análise](conceito/agua.md#revisão-de-naturalidade-análise-2026-12-13).

| # | etapa | o que entrega | depende de |
|---|-------|---------------|------------|
| N1 | ~~**Beira pela altura e vegetação como padrão**~~ feito ([guia](guias/agua.md#beira-pela-altura-e-vegetação-como-padrão-n1)) | terra molhada, lama e grama da beira passam a seguir a altura acima da água (faixa de centímetros no barranco, larga no plano), a beira comum vira vegetada até a água, a lama só aparece com causa (água lenta, faixa da cheia, bordas das poças), o lago ganha receita de margem pelo declive do lado e o banhado fica úmido sem lama à vista em toda parte | — |
| N2 | ~~**Energia do rio e seção assimétrica**~~ feito ([guia](guias/agua.md#energia-do-rio-e-seção-assimétrica-n2)) | índice de energia (declive × tamanho) escolhe as receitas no lugar dos ruídos soltos; o fundo encosta na margem de fora nas curvas e há rasos entre elas; banco e barranco rio abaixo do ápice e banco na maioria das curvas de rio médio; inclui a margem que ondula e a correnteza na seção ([análise](conceito/agua.md#linha-da-margem-e-correnteza-análise-2026-12-13)) | N1 |
| CB | ~~**Chão da beira: grama, lama e tufos**~~ feito ([guia](guias/agua.md#chão-da-beira-grama-lama-e-tufos)) | etapa própria pedida depois da N2 ([análise](conceito/agua.md#chão-da-beira-cor-lama-e-tufos-análise-2026-12-13)): nenhum fio na água corrente, fios e tapete com o mesmo limiar (sem tufos soltos na lama), sem verde pintado no chão da beira e lama de uma cor, variando pela casca de relevo | N2 |
| CB2 | ~~**Beira exuberante: grama alta e descidas de lama**~~ feito ([guia](guias/agua.md#beira-exuberante-grama-alta-e-descidas-de-lama-cb2)) | pedido do operador depois da CB (print no aparelho, 2026-12-13): a grama fica gradualmente MAIOR conforme se aproxima do rio (o tapete baixo leu como grama rasa, não musgo nem veludo); a mancha de lama sem grama ganha uma "entrada" do lado do campo, com a grama baixa, como a descida por onde se chega à água (ideia, não regra de ferro); e as fronteiras de cor da beira (lama da casca escura × terra úmida do chão × praia × grama) se suavizam ([conceito](conceito/agua.md#beira-exuberante-observação-2026-12-13)) | CB |
| N3 | ~~**Vegetação da beira (núcleo da F3)**~~ feito ([guia](guias/agua.md#vegetação-da-beira-n3)) | capim alto e ciperáceas na beira, junco e taboa no raso parado (várzea e banhado), nenúfar no remanso e no lago, nada na correnteza: zonação por profundidade, correnteza e declive que borra a linha d'água | N1, N2 |
| N3b | ~~**Beira de junco: densidade e custo**~~ feito ([guia](guias/agua.md#beira-de-junco-densidade-e-custo-n3b)) | pedido do operador depois da N3 ([conceito](conceito/agua.md#beira-de-junco-densidade-e-custo-observação-2026-12-13)): ciperácea com cores bem diferentes da grama; junco em molhos densos que fecham a área (no raso e na beira, junto da ciperácea), poucas taboas; a borda do rio com pouca correnteza também ganha essa vegetação alta e fina; junco e ciperácea como cartões baratos (como a grama) no lugar das malhas 3D, se a medida confirmar, e o custo da N3 revisto; o nenúfar também vira cartão plano e boia na cheia (pedido no meio da etapa) | N3 |
| N4 | ~~**Lago pelo relevo e delta na foz**~~ feito ([guia](guias/agua.md#lago-pelo-relevo-e-delta-na-foz-n4)) | a beira do lago segue a curva de nível do terreno (braços nos vales, pontas nos espigões, raso largo no lado manso); a foz vira delta que avança no lago, no lugar da trombeta | N1 |
| N5 | ~~**Planície: dique e lagoas**~~ feito ([guia](guias/agua.md#planície-dique-e-lagoas-n5)) | junto ao rio lento, dique marginal um pouco mais alto e baixada encharcada atrás; lagoas alongadas e em crescente, paralelas ao rio e ligadas a ele em poucos pontos, no lugar dos dedos perpendiculares da R3; o banhado da R4 segue a mesma lógica | N2, N4 |
| N6 | ~~**Rio no vale**~~ feito ([guia](guias/agua.md#rio-no-vale-n6)) | o traçado desvia pelo relevo e o vale tem a escala do rio (sem canal cortado no plano); baixada no caminho vira lagoa ou brejo de passagem (sem nível subindo); meandro com onda pela largura e assimétrico; corte fundo só em serra, como garganta (liga à R5); baixada aberta **aterra a planície aluvial** em vez de ser cortada, para haver mais lagoas e brejos (operador, 2026-12-13) | N2, N5 |
| CB3 | ~~**Bebedouro: lama com trilho de grama gasta**~~ feito ([guia](guias/agua.md#bebedouro-e-bordas-da-lama-cb3-lote-l6)) | a mancha de lama da beira sem causa hídrica (longe de curva, água lenta, cascalho, várzea ou banhado) é um bebedouro e ganha um trilho de grama baixa e gasta até o campo; a lama com causa não ganha; junto, o lote L6 (bordas da lama e da praia sem corte reto) | CB2, N6 |
| P1 | ~~**Pegadas na lama**~~ feito ([guia](guias/agua.md#pegadas-na-lama-p1)) | pedido do operador (2026-12-14): a criatura (e depois a fauna) deixa pegadas na lama, que somem com o tempo e com a chuva | CB3 |
| V1 | ~~**Vento e passagem na vegetação alta**~~ feito ([guia](guias/agua.md#vento-e-passagem-na-vegetação-alta-v1-lote-l8-b16)); a taboa (malha da flora) ficou com o vento do sub-bosque, sem abrir na passagem | pedido do operador (2026-12-14): junco, ciperácea, taboa, capim alto da beira, arbustos e as demais plantas longas novas balançam com o vento do [clima](guias/clima.md#vento-e-fogo) (brisa, rajada, frente), na força certa para cada porte — hoje só o topo do junco balança, num movimento fixo; e balançam quando o animal passa por elas, abrindo e voltando (sem trilho permanente) | L7 |

---

## Rios, margens e pântano

Bloco único aprovado em 2026-12-13: o pântano é uma variação de rio e as
margens mudam junto. R1–R4 e R6 feitas; a R5 vem **depois** do bloco
[margens naturais](#margens-naturais-agora). Tipos de margem no
[conceito](conceito/agua.md#tipos-de-margem-análise-2026-12-13); o pântano
que o operador quer, em [mundo](conceito/mundo.md).

| # | etapa | o que entrega | depende de |
|---|-------|---------------|------------|
| R1 | ~~**Receita de margem + gramado até a água**~~ feito ([guia](guias/agua.md#receita-de-margem-e-gramado-até-a-água-r1)) | cada lado do rio ganha uma receita contínua (contexto + ruído largo, como o barranco da A8c); primeiro tipo: encosta mansa com grama até a água; a grama deita e encurta na água rasa, com alguns fios dentro dela | — |
| R2 | ~~**Praia de cascalho e barranco variado**~~ feito ([guia](guias/agua.md#praia-de-cascalho-e-barranco-variado-r2)) | banco de seixos maior nas curvas fortes; barranco com altura, camadas de terra e raízes expostas | R1 |
| R3 | ~~**Várzea / brejo**~~ feito ([guia](guias/agua.md#várzea--brejo-r3)) | baixada perto do lago e do pântano: faixa quase no nível, água em dedos rasos, poças fixas | R1 |
| R4 | ~~**Pântano completo**~~ feito ([guia](guias/agua.md#pântano-completo-r4)) | banhado mais comum em volta dos lagos, úmido o tempo todo: travessia lenta pela lama e pela água, neblina baixa mais provável em certas horas e climas, bonito no sol | R3 |
| R5 | ~~**Laje de pedra**~~ feito ([guia](guias/agua.md#laje-de-pedra-quedinhas-e-garganta-transitável-r5)) | margem e leito de rocha onde o rio tem energia (serra, declive forte), com quedinhas d'água e as gargantas da N6; a garganta fica transitável (hoje o lobo fica preso em trechos longos, até 146 u na semente 7, e o teste da A8c a deixa de fora — relato da N6) | N2, N6 |
| R6b | ~~**Beira de mata: arbustos e mata ciliar**~~ feito ([guia](guias/agua.md#mata-ciliar-arbustos-vazados-e-o-lote-l3-r6b)) (o que boia seguindo o rio saiu no lote L2, [guia](guias/agua.md#o-que-boia-e-os-molhos-de-junco-lote-l2)) | pedido do operador depois da R6 ([conceito](conceito/agua.md#beira-de-mata-arbustos-flutuantes-e-mata-ciliar-observação-2026-12-13)): arbustos com muito mais painéis vazados e centros deslocados, ou modelo 3D se não ficar decente; mata ciliar volumosa com árvores em volta da água, com o custo medido; junco e plantas finas em geral um pouco mais grossas, caricatas como a grama, para ler melhor (operador, 2026-12-13) | R6 |
| R6 | ~~**Resto da F3 e beira de mata**~~ feito ([guia](guias/agua.md#beira-de-mata-e-resto-da-f3-r6)) | agrião e o que a N3 não cobriu; árvore inclinada, raízes e folhas boiando na beira da floresta; mata de galeria ou arbustos ao longo do rio em campo aberto; troncos caídos na curva de fora | N3 |
| R7 | ~~**Beira viva: ondulação lenta e margem que segue o micro-contorno**~~ feito ([guia](guias/agua.md#beira-viva-micro-relevo-e-ondulação-da-margem-r7)) — estudo feito ([estudo](ESTUDO-R7-BEIRA-VIVA.md), 6ec7ede); **operador escolheu a opção D** (2026-12-14): micro-relevo de ±2–3 cm na margem (um só campo puro para água, chão molhado, lama e flora) + mini-maré de ~2 cm em ~11 s com a fase andando ao longo da margem; vale em toda a água, **menos quanto mais parada** (poça sem maré); com a faixa escura de recém-molhado ao recuar; corrigir a costura reta e os degraus da laje do protótipo; **correção do operador** (2026-12-14): não é maré, é ondulação natural da margem — amplitude e também ritmo (subida, descida, espera) proporcionais à corrente, e várias ondulações com tempos diferentes na mesma margem, correndo no sentido da corrente | pedido do operador (2026-12-14): a borda dos rios é linear e fixa (só muda na enchente); somar um vai e vem bem lento da linha d'água (mini-maré) e fazer a borda seguir as irregularidades pequenas da margem, não só o macro-contorno do rio; o operador escolhe a opção antes da execução | R6b, A7 |

**Fora da fila** (revisão de 2026-12-13): o **terraço** saiu — na escala dos
rios do jogo lê como degrau; o dique e a baixada da N5 ocupam o lugar. A
**margem que ondula e correnteza na seção** entrou na N2.

---

## Estilo visual

Adaptação estética pedida pelo operador em 2026-12-09 ([conceito](conceito/estilo.md)),
concluída na E8. Só aparência: mundo, simulação, câmera e mecânicas ficaram
iguais. Os itens 2–4 da Fase 1 nascem neste estilo.

| # | etapa | o que entrega | decisão do operador |
|---|-------|---------------|---------------------|
| E0 | ~~**Registro**~~ feito | conceito, este bloco, guia de arte apontando | ordem no roadmap; versionar a imagem-alvo? |
| E1 | ~~**Luz, cor, sombra**~~ feito | tone mapping suave, gradação, sombra colorida e macia, luz envolvente, bruma por profundidade, FXAA, paleta em `dados/estilo.json` | aprovar paleta e contraste |
| E2 | ~~**Feixes + tilt-shift**~~ feito | feixes guiados pelo sol (somem com chuva/noite), discretos com sol alto e fortes na hora dourada (amarelo no nascer, vermelho no pôr), névoa baixa, desfoque leve por profundidade | intensidade |
| E3 | ~~**Árvores**~~ feito | normais esféricas nas copas, cartões de folha nos geradores da oficina | — |
| E4 | ~~**Samambaia, pedra, tronco**~~ feito | geradores novos no lugar da cena histórica (samambaia, rocha, tronco caído); cor por vértice, normais suaves, chanfro | — |
| E5 | ~~**Chão e grama**~~ feito | grama pintada (lâminas largas, base escura → ponta clara, quente/frio, terra) no sistema atual; ao final, feixes de luz iluminando folhas, arbustos e grama (hoje só o ar) | — |
| E6 | ~~**Água e céu**~~ feito | água, céu, nuvens e neblina na paleta nova | — |
| E7 | ~~**Criatura**~~ feito | pelo pintado por material no `Lobo.glb`, fosco, com massas quentes/frias; olhos, nariz e modelo preservados | troca de modelo = decisão + gasto |
| E8 | ~~**Estados e fechamento**~~ feito | noite, chuva, neve, outono, fogo, pântano conferidos; sombra do sub-bosque ligada; perfis de qualidade ALTA/MÉDIA/BAIXA; chave e código do visual antigo retirados | aprovado em 2026-12-10 |

---

## Fase 1 — Fundação do Mundo (depois dos blocos de margens e rios)

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| S1 | ~~**Semente na abertura**~~ feito | tela antes do jogo com o campo numérico da semente (última lembrada, botão aleatória, mesma regra da URL; link com `?semente=` entra direto), semente e TROCAR SEMENTE nas opções, save por semente; teste de coerência em 10 sementes ([guia](guias/mundo.md#semente-e-abertura-s1)) | — |
| 1 | ~~**Pântano completo**~~ | virou a R4 do bloco de rios | — |
| T1 | ~~**Árvores maiores, troncos e galhos**~~ feito, com o L5 ([guia](guias/flora.md#porte-troncos-caídos-e-galhos-t1-e-a-árvore-curvada-l5)) | pedido do operador (2026-12-13): o tronco caído é maior que qualquer árvore viva; árvores maiores que justifiquem os troncos e mais faixas de tamanho entre elas; mais versões de tronco caído e de galhos; junto, o lote L5 — árvore da beira curvada, não só inclinada ([guia](guias/flora.md)); vem antes dos frutos para que as âncoras sejam feitas já nos modelos novos (operador, 2026-12-13) | — |
| 2 | ~~**Frutos nas árvores F1**~~ feito ([guia](guias/flora.md#frutos-nas-árvores-item-2-f1)) | frutos visíveis nas árvores (âncoras existem), aparecendo/sumindo com calendário sazonal | T1 |
| T2 | ~~**Revisão das espécies antigas**~~ feito ([guia](guias/flora.md#espécies-do-ecossistema-temperado-t2)): a palmeira saiu, o **salgueiro** entra na frente da mata ciliar (curva sobre a água); o **butiá** saiu, a **pereira** entra no mesmo papel (fruto pera, mesmo calendário); o "funil de galhos" era a **latifólia** da F1 (não o butiá) — a copa ganhou tufos no miolo e no topo, mesmas espécies e mesmos triângulos; **figueira → tília e emergente → bétula** (operador, 2026-12-14; entram no T2b) | pedido do operador (2026-12-14): a árvore em "funil de galhos" com folhas só por fora é feia; a palmeira e o butiá destoam do ecossistema temperado (neve, outono, carvalho, bisão, lobo); escolher as espécies já pensando nas faixas frias do GL3 | T1, L10 |
| T2b | ~~**Salgueiro cheio e árvore em duas metades**~~ feito — parte 1 ([guia](guias/flora.md#árvore-em-duas-metades-e-salgueiro-cheio-t2b)): tronco curva e volta à vertical no encaixe, copa de pé; salgueiro cheio com folhas presas no galho e cortinas em pêndulo (sentem a rajada da grama do V2); **tília e bétula** feitas ([guia](guias/flora.md#tília-e-bétula-resto-do-t2b)): tília de copa larga em domo com flor de verão pela camada de fruto (sem comida nova), bétula de tronco alto, fino e branco; mesmo papel, nicho e densidade; e mais pendor no tronco (`CURVA_FATOR` 0,35 → 0,5: medido 4–12°, era ~3–8°; operador) | pedido do operador (2026-12-14), ajuste do T2: o salgueiro ganha mais folhas, alinhadas aos galhos (há folhas soltas do galho); a árvore deixa de inclinar inteira — o tronco (reto ou curvo) se endireita no topo e a copa encaixa ali sempre na vertical, alinhada à gravidade (hoje a copa tomba junto e as folhas "caem" de lado); as cortinas do salgueiro balançam como pêndulo, mais sensíveis à brisa que as copas; por fim, a figueira vira **tília** (copa larga em domo, flor de verão) e a emergente vira **bétula** (tronco alto e fino de casca branca, segue nas faixas frias do GL3), mesmo papel e densidade | T2 |
| T3 | ~~**Folhagem mais cheia e natural**~~ feito ([guia](guias/flora.md#folhagem-de-ramos-e-billboards-t3)) — estudo feito ([estudo](ESTUDO-T3-FOLHAGEM.md), 14fa90a); **operador escolheu a opção E** (2026-12-14): cartões de fora maiores com ramo de 7–10 folhas + billboards de volume no miolo, mesma geometria; aceita ~2× de pintura na copa nas qualidades alta e média (baixa fica como hoje); desfolha gradual no outono; **galhos cobertos pelas folhas** (hoje se destacam e saem do volume de folhas — numa árvore se veem predominantemente folhas, os galhos ficam no meio delas); implementação depois do item 3 e do V3b | pedido do operador (2026-12-14): as copas estão pouco volumosas; folhas mais numerosas e visualmente menores (ou cada cartão com várias folhas desenhadas), mais naturais; comparar billboards falsos somados às folhas 3D, billboards cruzados e variados no lugar de tudo, e cartões com várias folhas na textura — sem perder desempenho no celular; o operador escolhe a opção | T2c, V3b (copas no vento) |
| T3b | ~~**Folhas individualizadas e salgueiro em camadas**~~ feito ([guia](guias/flora.md#folhagem-de-ramos-e-billboards-t3)) | ajuste do T3 (operador, 2026-12-14): o painel do ramo lê sólido, como uma folha grande — redesenhar o desenho do ramo (folhas separadas, vãos, bordas recortadas, variação de tom e tamanho) e dobrar ou triplicar os painéis para individualizar as folhas; o salgueiro ganha mais camadas de galhos e folhas | T3 |
| V2 | ~~**Brisa visível e rajada na grama**~~ feito ([guia](guias/agua.md#brisa-visível-e-rajada-na-grama-v2)) | pedido do operador (2026-12-14), ajuste do V1: a brisa comum não se vê nas plantas — reforçar; as rajadas ocasionais passam também pela grama, como ondas fluidas (hoje só nas árvores) | V1 |
| V2b | ~~**Brisas espaçadas**~~ feito ([guia](guias/agua.md#brisas-espaçadas-e-rajada-rara-v2b)) | ajuste do V2 (operador, 2026-12-14): a ondulação frequente deixou a vegetação parecendo ondas de água — tirar as ondinhas contínuas; só brisas espaçadas no tempo e no espaço, e rajadas mais fortes, mais raras | V2 |
| V2c | ~~**Resposta à brisa pela altura**~~ feito ([guia](guias/agua.md#resposta-à-brisa-pela-altura-v2c)) | ajuste do V2b (operador, 2026-12-14): a grama balança demais e por tempo demais — planta curta responde rápido e curto; planta alta balança mais, em pêndulo mais lento; tudo proporcional à altura | V2b |
| V3 | ~~**Copas na lei da altura, brisa mais forte e grama baixa abrindo como a alta**~~ feito ([guia](guias/agua.md#copas-na-lei-da-altura-v3b); [grama baixa](guias/agua.md#brisa-mais-forte-e-grama-baixa-abrindo-como-a-alta-v3); [sub-bosque](guias/flora.md#sub-bosque-em-hastes-na-passagem-v3b)) | pedido do operador (2026-12-14): as copas das árvores entram na lei da altura do V2c, porém mais rígidas que a vegetação fina; a brisa um pouco mais forte (quase imperceptível nas plantas pequenas); a grama baixa comum abre na passagem com o mesmo sistema da grama alta (V1), na proporção e intensidade dela — a mecânica atual é travada — mantendo o caminho aberto pelo mesmo tempo de hoje; a planta do sub-bosque (porte da samambaia) passa a abrir em frondes/grupos rígidos pela base, como a samambaia do L15 | V2c, T2c (copas) |
| 3 | ~~**F2 — arbustos e chão**~~ feito ([guia](guias/flora.md#arbustos-plantas-de-chão-e-cogumelos-item-3-f2)): soma ao que existia; até 2 espécies por chunk, em colônias; cogumelos só no outono (boleto, mata-moscas tóxico, ostra nos caídos); azevinho tóxico; cenoura sem a cicuta | amora, framboesa, mirtilo, rosa-mosqueta, azevinho, morango silvestre, cenoura-selvagem, cogumelos por nicho | 2 (camada de fruto) |
| 4 | ~~**F3 — plantas de água e pântano**~~ | virou a N3 (núcleo) e a R6 (resto) | — |
| 5 | ~~**Calibração de clima/estações**~~ feito ([guia](guias/clima.md#calendário-e-clima)) | números e aparência de temperatura, neve, chuva, vento, noite validados em mobile real ([conceito](conceito/mundo.md)), já no dia de ~6,4 min do calendário novo (design, 2026-12-14); **o calendário novo entra aqui** (gerência, 2026-12-14, para não calibrar duas vezes): `segundos_reais_por_dia` ≈ 386, 4 meses = 4 estações de 28 dias, mês = lunação, semana de 7 dias, noite proporcional variando com a estação; o GL1 fica com o campo de temperatura e a escala | — |
| 5b | **Revisão visual da neve** | o operador calibrou no aparelho (2026-12-14): a velocidade da neve está boa, mas "todos os polimentos e ajustes do clima de neve precisam ser revistos e aprimorados, há muitos problemas visuais" — levantar os problemas com capturas (chão, copas, flora, água, criatura, céu, partículas, transições), propor e corrigir; a chuva é a referência de qualidade | 5 |

---

## Revisão depois da Fase 1 (agendada pelo operador)

Pedido do operador (2026-12-14): ao fechar a Fase 1, antes do GL1, uma
rodada de **otimização, correção de bugs e economia** — FPS no aparelho,
custo por quadro e por chunk, código duplicado ou morto, coesão entre os
sistemas (vento, passagem, flora, água), testes lentos (L16) e o que mais a
medição apontar. Começa por um levantamento medido; o operador aprova o
plano antes da execução.

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| RV | **Revisão de otimização e coesão** | levantamento medido (FPS e perfil no aparelho do operador, custo por sistema, duplicação, código morto), plano em lotes, execução aprovada; inclui baratear a montagem da cena da janela (`construirCenaJanela` ~9,4 s e `prepararJanela` ~9,5 s nos testes — relato do L16) | Fase 1 fechada |

**Como roda** (operador, 2026-12-14: "revisão profunda, serviço completo — o jogo está com FPS muito baixo"): duas etapas.
1. **Levantamento em 5 frentes paralelas, sem mexer no jogo** (cada uma publica só o seu relatório em `docs/revisao/`, com achados medidos e lotes propostos por impacto × esforço × risco): **RV-D desempenho** (FPS, custo por quadro na GPU e na CPU, por qualidade; pode publicar um medidor de FPS para o aparelho do operador), **RV-M método** (geração de chunk, prefetch, workers, alocação, montagem da cena), **RV-B revisão e bugs** (correção, casos de borda, erros silenciosos, estado inicial — como o B31), **RV-C reciclagem e coesão** (código morto ou duplicado, assets pesados, sistemas paralelos que deveriam ser um), **RV-Doc documentação** (guias longos, roadmap, contrato, mapa documental).
2. **Execução em lotes**: a gerência junta os relatórios num plano único, o operador aprova, e os lotes rodam um por sistema (nunca dois no mesmo arquivo), desempenho primeiro.

**Medição do operador** (S24 Ultra, ALTA, 2026-12-14 — [registro](revisao/medicao-2026-12-14-s24ultra-alta.json)): ~28 FPS, quadro p95 58 ms / p99 66 ms, ~1 M triângulos, 339 chamadas; cada troca de janela custa 1,3–2,2 s de worker e dezenas de engasgos (o primeiro preparo chegou a 1,1 s num quadro). **Depois da onda 1** ([registro](revisao/medicao-2026-12-14-s24ultra-alta-onda1.json), mesma qualidade, outra cena e outro ângulo): ~50 FPS, p95 25 ms / p99 42 ms, 0,56 M triângulos, 271 chamadas; worker por troca 0,33–0,72 s; resta um quadro de 741 ms no primeiro preparo (boot) e quadros de 58–83 ms fora de troca, com o prefetch pronto (sem causa conhecida).

**Decisões do operador** (2026-12-14): qualidade automática **opcional** (desligada por padrão); **não reduzir a densidade da grama** (otimizar a grama por outros meios); ~~sombra de copa mais simples em todas as qualidades~~ (testada e **rejeitada** no aparelho: a sombra das copas continua rendada); **sem copas de reserva** — a T3 é a copa da alta e da média, a baixa usa a do estilo, nada mais é baixado; **unificar todos os sorteadores** (os mundos de cada semente mudam); **virada de estação suave**; cratera com atraso de 1–2 quadros, **disfarçado por uma nuvem de poeira (ou de água, se na água)**; roadmap só com o aberto (**itens feitos apagados**); **estudos decididos apagados** (T3, R7, narrativo já executado); o reavaliar.sh **ignora o roadmap** no sinal "um só arquivo".

**Plano** ([relatórios](revisao/RV-D-desempenho.md): D, [M](revisao/RV-M-metodo.md), [B](revisao/RV-B-bugs.md), [C](revisao/RV-C-reciclagem.md), [Doc](revisao/RV-Doc-documentacao.md)):

| onda | sessão | lotes |
|------|--------|-------|
| 1 | Rio e câmera | M-L1 e D-L4 feitos (d4041f8, a127176; CI consertado em f4c5291: o hash lê Float32, porque Node 22 e 24 diferem no último bit); determinismo da água (042018a: `contextoDoLado` devolvia Float64 na 1ª consulta; ≤ 3e-8 u em ~0,5% dos pontos) e M-L5 (9f5ecff: janela com água 2,7 → 1,7 s no Worker, +4,4 MB) feitos; Node 24 no gate pela `.nvmrc` (c1950d9) |
| 1 | Janela | M-L2, M-L7 e B-L2 feitos (5765717, 57fcb40, db42b7a); M-L9 feito em sessão própria (2ca5ee6: cratera montada em fila, 4 ms por quadro, sob nuvem de poeira ou névoa) |
| 1 | Bugs | B5, B-L1, B-L4 e B-L8 feitos (98b6b18, 6772b24, 14adba3, 0cf48d0); B18 fica como está (operador, 2026-12-14: cratera de build antigo não é gravada sobre save mais novo, sem aviso) |
| 1 | App | C-L4 e fim das copas de reserva feitos (34b34bd, 22ed8ee): deploy só de código 18,1 → 0,7 MB; flora da alta 15,7 → 9,0 MB |
| 2 | Sombra e GPU | feitos: D-L3 sombra simples (83c0e0a: copa T3 no passe de sombra 175 → 13 mil triângulos, mapa 2048, a cada 2 quadros — **rejeitada pelo operador no aparelho (2026-12-14) e revertida em c2ba29a**: sombra rendada, 4096 na ALTA, a cada quadro; proposta em aberto: só a cadência a cada 2 quadros, sem mudar a forma), grama mais barata sem tirar densidade com D-L5 (3d81f11: 374 → 280 mil triângulos), D-L7 a D-L9 (f462482; a MÉDIA reflete só o céu — o operador mantém). D-L6 descartado (copa da MÉDIA rala). Falta: virada suave da grama e do chão (rascunho no branch `claude/virada-grama-chao`) |
| 2 | Geração | M-L3, M-L6, M-L4, M-L8 e a troca diagonal feitos (ac06cbd, 7ce6aaf, 3b8a24f, eeff445, 234c290): boot 9,1 → 6,2 s com o 1º desenho atrás da tela de carregamento; fase dados 81–393 → 29–48 ms; quadro depois do tiro da cratera 200–520 → 17–33 ms; Worker por troca −25 a −40% (+1 MB); a diagonal já vinha do Worker. Resta: um pico de 220–290 ms num job de terreno da montagem (sem causa, candidato aos quadros de 58–83 ms) e o mapa da janela do boot (~1,5 s, atrás da tela) que pode vir do Worker |
| 2 | Estações e flora | B-L5 e B-L6 feitos (a1eed8f, b87ea2d); operador, 2026-12-14: virada fica em 7 dias; **grama e chão também com virada suave** (`grama_view`/`chao_view`), em sessão logo depois do B33 |
| 3 | Água e beira | B-L3 restante: B6 (degrau na linha d'água na divisa, confirmado) e B14 (inclinação da beira na divisa com selo perto, provável) — depois da geração, que mexe no `preparo.ts` |
| 3 | Arrumação | C-L1, C-L3 (sorteadores unificados), C-L2, C-L5 (flora binária), C-L6, C-L7, C-L8; B-L7 (longe da origem) junto do GL |
| 3 | Documentação | D7 → D2 → D8 → D1 → D3 → D4 → D5 → D6 |
| — | Fora do plano | D-L1 (menos grama por qualidade) descartado pela decisão de não reduzir a densidade; M-L10 do RV-M (bench informativo) opcional; C-L5 perdeu metade do sentido com o fim das copas de reserva |

---

## Mapa global — biomas com lógica de globo (entre a Fase 1 e a 2)

Estudo e decisões do operador em [biomas](conceito/biomas.md#decisões-do-operador-gl0-2026-12-14):
modelo latitude + altitude + umidade; início ameno, frio para os dois lados
de um eixo até a calota; calota infinita e hostil com ilusão de saída; polo a
~68% do ano de trote; ano de 12 h reais.

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| GL0 | ~~**Decisão**~~ feito (2026-12-14) | ver o conceito | — |
| GL1 | ~~**Campo de temperatura e escala**~~ feito (2026-12-14; [guia](guias/mundo.md#temperatura-por-lugar-e-escala-gl1); o calendário é do item 5) | temperatura média por lugar (latitude com desvio, altitude proporcional ao clima), faixa inicial igual à de hoje; **ano de 12 h** (o calendário entra antes, no item 5): 4 meses = 4 estações de 28 dias, cada mês uma lunação (~3 h), semana de 7 dias = quarto de lua; dia de ~6,4 min (`segundos_reais_por_dia` ≈ 386, hoje 1440), noite na proporção de hoje variando com a estação (~2,7–3,7 min); conferir que plano diário do clima, fogo e superfície (taxas por segundo de jogo) não ficam rápidos demais com o dia 3,7× mais curto ([calendário](conceito/biomas.md)); frutos e estações recalibrados; origem flutuante para ~390 bacias; testes de regra e de emenda | GL0 |
| GL1b | ~~**Altitude pesa mais no frio**~~ feito (2026-12-14; [guia](guias/mundo.md#temperatura-por-lugar-e-escala-gl1)) | ajuste do GL1 (operador, 2026-12-14): o esfriamento pela altitude cresce nas faixas frias, em vez de taxa constante de −1,5 °C por nível; a faixa amena fica como está | GL1 |
| GL2 | **Clima pelo lugar** | temperatura, chuva e neve pela posição; neve já pronta no trecho que entra na janela; neve permanente na calota | GL1, item 5 |
| GL3 | **Flora por faixa (completa)** | espécies por faixa (bétula, abeto, líquen, salgueiro-anão…; modelos prontos no GL3a; a **conífera atual fica ao lado do abeto** na amena e na temperada fria — operador, 2026-12-14), linha de árvore pela temperatura, tundra com chão próprio | GL1, T2, item 3 |
| GL4 | **Água fria e gelo** | gelo sazonal e permanente no lago; anda-se por cima e o **gelo fino quebra**; rio menor no frio | GL2 |
| GL5 | **Calota infinita** | deserto de neve com nevascas e sem alimento; avançar parece infinito, voltar tira rápido (faixa repetida além da borda) | GL2, GL4 |
| GL6 | **Sol pela latitude** (opcional) | dia longo no verão do frio, sol como bússola | GL1 |
| GL7 | **Faixas quentes** (futuro) | o operador quer biomas quentes e secos (estepe, deserto, savana) além do eixo frio (2026-12-14); pede rever o modelo de globo (hoje só esfria para os dois lados); **tropical em hibernação** — exige mar, e não haverá vida marinha tão cedo | GL1–GL5 |
| M0 | ~~**Montanhas com forma — estudo**~~ feito ([estudo](ESTUDO-M0-MONTANHAS.md), daba480) | diagnóstico e opções A–E; **decisão do operador** (2026-12-14): quer altitudes elevadas, picos e montanhas de verdade; a montanha é um **bioma à parte e completo**, detalhado como a planície — cachoeiras, lagos de altitude, neve e gelo, trilhas e várias rotas de subida, penhascos e desfiladeiros — com **zonas de transição** para rios e o resto não quebrarem; as opções do M0 entram no plano MB (B na forma, C + E na leitura, D nas pedras, A trocado pelo soerguimento) | GL0 |
| MB | ~~**Plano do bioma de montanha**~~ feito ([conceito](conceito/montanha.md)) | o bioma como regra: campo de maciço (cadeias e maciços isolados) que soma até ~36 u, pico de ~50 u, sopé de ~200 u, frio do pico por termo extra pela altura em u com teto (o nível segue saturando em 8), andares pela temperatura, rotas garantidas e anti-poço, água de altitude e cachoeiras; itens M1–M11 [abaixo](#montanha--bioma-completo-proposta-aguarda-o-operador); **10 decisões do operador** no [conceito](conceito/montanha.md#decisões-para-o-operador) | M0, GL1b |
| GL3a | ~~**Modelos das espécies frias**~~ feito ([guia](guias/flora.md#espécies-frias-na-oficina-gl3a)): abeto estreito e pinheiro de fuste nu na oficina, com cartões e T3 (agulhas num atlas próprio; o do jogo não muda), bétula-anã, salgueiro-anão, musgo, líquen e líquen na rocha; dados do GL3 em `flora_especies.json` (`frias`); asset `flora_frias.json` fora do jogo; a conífera atual fica (lê como abeto largo) | abeto, pinheiro, bétula-anã, salgueiro-anão, musgo, líquen na oficina, já com a folhagem do T3/T3b, sem posicionar (a colocação por faixa é o GL3) | T3b |

### Montanha — bioma completo (proposta, aguarda o operador)

Decisões adiadas pelo operador (2026-12-14): a montanha também lida com neve e gelo, então as 10 decisões do plano MB vêm junto da revisão da neve (5b).

Plano do MB em [montanha](conceito/montanha.md#proposta-de-roadmap); a
ordem e os números esperam as [decisões do operador](conceito/montanha.md#decisões-para-o-operador).
Substitui as etapas M1–M4 do estudo M0 (não são as fatias M0–M3 da
microfauna do item 6). Em série: M1 → M2 → M4 → M5 (geração do mapa; a M4
também ocupa a frente Água); em paralelo: M3 com M4/M5, M6 com M5, M7 com
M6.

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| M1 | **Maciço e soerguimento** | campo de maciço (cadeias e maciços isolados), até ~36 u de soerguimento com sopé de ~200 u, picos sorteados, ruído girado; início intacto bit a bit; frio do pico pela altura em u com teto | GL1b |
| M2 | **Forma alpina e anti-poço** | cristas, colos, circos, vales em U, terraços e escarpas em três escalas, duas rochas; queda limitada a ~6 u; teste de alcance e volta | M1 |
| M3 | **Rocha e leitura** | rocha pela inclinação com estratos ou granito, grama cortada > 35°, parede escura com topo marcado, tom da altitude; silhueta do lobo atrás do relevo | M2 |
| M4 | **Água de montanha e transições** | nascentes e lagos de circo, lago de altitude, vale em U, leque de cascalho no pé, cânion com saídas; rio que nunca sobe | M2 |
| M5 | **Rotas e trilhas** | ≥ 2 rotas por pico (fácil em serpentina, crista, degraus), colos garantidos, rampas nas escarpas, chão gasto das trilhas de animal | M4 |
| M6 | **Cachoeiras** | cortina, espuma, névoa, poço e trilha lateral, de 1 a ~25 u | M4 |
| M7 | **Pedras e lapas** | tálus, matacões, campo de blocos, lapa de abrigo; ≤ +5% de triângulos | M5 |
| M8 | **Flora alpina** | andares pela temperatura; pinheiro torto e flor alpina novos | GL3, M3 |
| M9 | **Neve e gelo da montanha** | neve perene e sazonal pela temperatura local, lago de circo e cachoeira congelados | GL2, GL4, M6 |
| M10 | **Clima de montanha** | vento pela altura, nevasca no alto, nuvem presa ao pico, raio na crista | GL2 (depois do item 5) |
| M11 | **Criatura na montanha** | pouso pesado, abrigo na lapa, ganchos de fauna para os itens 7–8 | M7; o abrigo espera o núcleo |

---

## Fase 2 — Ecossistema Base (Próximos, em ordem)

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 6 | **Microfauna M0–M3** | insetos, peixes, sapos, bandos de pássaros reagindo a água, comida, clima, fogo | 3, 4 (recursos/habitat) |
| 7 | **Arquétipos básicos da fauna** | definição dos papéis ecológicos: presa (coelho/cervo), manada (bisão), predador (lobo/víbora/águia), oportunista (javali) — base para IA e spawns | 6 |
| 8 | **Fauna grande — implementação** | coelho, cervo, bisão, lobo, víbora, águia (javali opcional) com movimentos sazonais vale/serra | 7 |
| 9 | **IA dos animais do ecossistema** | comportamento autônomo: buscar água/comida, fugir de fogo/predador, migrar por estação, interagir entre si (caça, fuga, disputa territorial) | 8 |
| 10 | **Memória do mapa e zonas por estação (G4–G5)** | marcas locais que envelhecem (colheitas, derrubadas, queimadas), registro de população/zonas sazonais, escassez local incentiva exploração | 9 |

---

## Fase 3 — Sistemas da Criatura (Núcleo de Jogo)

> **Núcleo decidido com o operador (sessão de design, 2026-12-14)** — jogador é a IA do drone; uma criatura por vez; morte permanente com descendência. Ainda abertos: cargas de salvamento (condição e número), condições do par reprodutivo, categorias do relatório noturno além de locomoção, desenho da barra unificada, o que reduz o vínculo, revisão da tabela 5×5 para sobrevivência. Ver [conceito/nucleo.md](conceito/nucleo.md) e [estudo](ESTUDO-CONCEITO-NARRATIVO.md#nível-4--criatura-vida-desenvolvimento-treinamento-conceitonucleomd--núcleo-de-jogo-no-roadmap).

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 11 | **Sistema de saúde e dano** | **barra unificada** sempre visível (vida com estamina, fome, sede e sono entrelaçados) + temperatura e segurança/medo como necessidades; linguagem corporal mostra medo, vontades e personalidade; perigos que machucam (predadores, ambiente, fome, sede); morte permanente com cargas de salvamento ocultas e raras; depois da morte segue o descendente, ou nova bola de pelo | 10 |
| 12 | **Sistema de adaptação e desenvolvimento da criatura** | fases **bola de pelo (~1 semana, 45 min) → filhote com arquétipo (~1 estação, 3 h) → adulto**, espécie variável; arquétipo pelo filtro do ambiente vivido + relatório noturno com 3 opções por categoria (favorece, não garante); vida total proporcional à real (~120–150 h, velhice rara); necessidades por fase | 11 |
| 13 | **Sistema de habilidades elementais e combos** | elementos só na **fase adulta**, como build refazível vinda de ações ativas; fonte: comida rara num lugar certo (e caça, para carnívoros); uso em sobrevivência/exploração; antes, revisar a [tabela 5×5](conceito/tabela-elementos-criatura.md) para sobrevivência (sai RPS e ultimate de combate) | 11, 12 |
| 14 | **Sistema de treinamento/guia (drone→criatura)** | controle vai **do sinal ao direto** conforme o **vínculo** cresce (cuidado das necessidades, sinais coerentes, tempo junto e exploração); gestos viram sinais semânticos e a criatura associa sinal→ação→recompensa; drone observa, sem braço, com camuflagem (constante ou ativada perto de conflito e de outros animais) | 12, 13 |
| 15 | **Genoma da criatura (DNA)** | **poucos genes legíveis**; o corpo não é herdado — herdam-se personalidade e bônus/tendências; descendente nasce de parceiro da fauna na fase adulta (sem matilha do jogador); base para registro de DNA no final | 12 |
| 16a | **Cenas de adoção procedurais** | cenas variadas pelo mapa e por bioma (lamaçal com a mãe enterrada, filhote tremendo numa árvore, fuga de predador), que só surgem quando o drone voa devagar observando — o jogador procura o bioma onde quer adotar; pede o drone voando sem criatura, que hoje não existe | 12 |
| 16 | **Núcleo de jogo integrado** | loop completo: adoção, sobrevivência (comer, beber, dormir, fugir), desenvolvimento, treinamento, vínculo, ciclo de vida, morte/descendência; **relatório noturno** ao pesquisador como ritual de progressão ([núcleo](conceito/nucleo.md)) | 11–15, 16a |

---

## Fase 4 — Sistemas do Drone e Narrativa

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 17 | **Sistemas do drone: visões de foco e objetivos** | visões só para **leitura do ambiente**, rápidas e pontuais (não para o estado da criatura, que se lê pela linguagem corporal); marcação de objetivos; camuflagem do drone | 14 |
| 18 | **Sistema de mensagem interativa com o "pesquisador"** | relatório noturno como canal principal; diálogos ramificados; pesquisador **ambíguo (humano ou IA) até o final**; missões de observação/análise | 16 |
| 19 | **Ordem narrativa de eventos aleatórios** | eventos narrativos procedurais: as cenas de adoção (16a) abrem; descoberta de anomalia, falha de sistema; indícios da simulação **extremamente sutis**, revelada só no final ou pré-final; clímax (corpo robô, DNA) e pesquisa interrompida — com variações por seed ([estudo §10](ESTUDO-CONCEITO-NARRATIVO.md)) | 17, 18 |

---

## Fase 5 — Polimento, Finalização e Otimização

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 20 | **Cenário destrutível** | vegetação removida por tiro/elementos, árvores que caem (direção por impacto), tronco vira obstáculo, regrowth, arena transformada por conflito — simulação determinística antes da animação | 13, 16 |
| 21 | **Calibragem visual / micros ajustes** | iluminação, paletas, neblina, partículas, shaders, UI, feedback visual de todos os sistemas acima — passada única após tudo funcional | 19, 20 |
| 22 | **Otimização de processamento** | primeira passada sem perda visual feita em 2026-12-12 ([guia](guias/web.md#trabalho-que-o-quadro-não-faz)); montagem dos chunks novos fora do quadro (Worker + etapas) em 2026-12-12; plano da flora no Worker em 2026-12-12; falta: profiling mobile, chunk culling, instancing, fps potencial (sem o teto da tela) na HUD e painel de debug pelas opções em 2026-12-12; mais worker offload, LOD, texture atlasing, memory budget, frame pacing — deixar rodando 60fps em mobile alvo | 21 |

---

## Fora do roadmap (confirmados)

- Descartados em 2026-12-04: evolução por vivência (P5), fatia vertical (P7), loop diário (P8), troca do modelo do lobo (P29), plano de otimização do Godot (P25).
- Não escolhidos: F4 (colmeia e mel).
- Próximo jogo (civilizado estilo Pokémon utópico): fora de escopo; gancho preparado no item 19.

