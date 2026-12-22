# Arte e modelos existentes

O jogo é 3D estilizado, sem contorno. A mata usa geometria autoral gerada por
código, sem serviço de pixel art: [oficina](../../tools/flora/README.md) e
[guia da flora](flora.md). O ator provisório é
[`Lobo.glb`](../../web/public/models/Lobo.glb), com a
[ficha de origem](../../arte/modelos/Lobo.credito.txt) na pasta de modelos.
Clipes são escolhidos em [`main.ts`](../../web/src/main.ts) e
[`world_gen.ts`](../../web/src/world_gen.ts); regras de jogo não dependem de
ossos clipes ou malhas. A exceção visual são as pegadas: a apresentação
([`patas_lobo.ts`](../../web/src/patas_lobo.ts)) lê os ossos dos pés
(`FF.L`, `FF.R`, `FFB.L`, `FFB.R` e as pontas `*_end`) para a marca nascer
no pouso da pata, e prende a pata no apoio movendo o osso de IK dela
(`IKFrontLeg*`, `IKBackLeg*`, onde a pata e o tornozelo pesam) e dobrando
coxa e canela (`FrontUpperLeg*`/`FrontLowerLeg*`, `BackUpperLeg*`/`BackLowerLeg*`)
até ele. Um modelo que troque o lobo precisa desses ossos e de medir a
velocidade natural dos clipes de marcha (`CLIPE_LOBO_*`), ou o jogo cai
na marcha de reserva
([água](agua.md#pegadas-na-lama-p1)).

O visual segue o [estilo-alvo](../conceito/estilo.md) (low poly
pintado, luz de ilustração), fechado na E8 do
[roadmap](../ROADMAP.md#blocos-fechados).

## O visual do jogo

Os números do visual estão em [`dados/estilo.json`](../../dados/estilo.json)
(lido por [`estilo.ts`](../../web/src/estilo.ts)). O que se escolhe nas opções é o
**perfil de qualidade** (abaixo). O visual cobre luz, cor, sombra, atmosfera,
as copas das árvores, o chão da mata (samambaia, pedra, tronco caído), o chão
e a grama, a água, o céu e o material da criatura:

- **Luz** ([`ceu_view.ts`](../../web/src/ceu_view.ts)): de dia, hemisférica
  verde-clara e sol quente. Parte da luz do
  luminar vira **luz envolvente** — uma hemisférica alinhada ao sol, sempre
  na cena — que suaviza o terminador e tinge o lado
  de costas de verde-azulado. Sombra com filtro PCF maior (mais macia).
  A luz noturna e do crepúsculo segue o calendário.
- **Passe de tela** ([`render.ts`](../../web/src/render.ts)): FXAA leve,
  bruma pela profundidade a partir do foco (topo
  da tela mais claro), brilho quente do lado da tela de onde vem o sol (some à
  noite e com nuvem), exposição e tone mapping suave na luminância, e em sRGB
  saturação, contraste, sombras tingidas de verde-azulado, luzes quentes e
  preto levantado.
- **Atmosfera** (E2, `atmosfera` nos dados, também em `render.ts`): um passe
  em **meia resolução** guarda a cena desfocada e, no alfa, os **feixes de
  luz**: cada raio sobe 4 passos (D-L9; eram 8, o tremor por pixel cobre o vão) pelo ar acima do chão e soma o ar que o sol
  alcança, lido no **mapa de sombra do sol** (as copas e troncos de verdade) e
  na sombra das nuvens. O ar vela a cena e devolve a luz só onde está aceso,
  então os volumes de sombra das copas e nuvens viram faixas escuras ligando a
  copa à sua sombra no chão, e o ar aceso entre elas vira feixe. Céu limpo dá só uma fração
  (`feixes_ceu_limpo`); céu fechado, chuva, neve e noite apagam
  (`Ceu.forcaFeixes`); com lua há um luar fraco (`feixes_luar`, 0 desliga).
  O feixe é tempero, não base (`feixesDoHorario` em `estilo.ts`): com o sol
  alto vale só `feixes_meio_dia` da força; na hora dourada (sol abaixo de
  `feixes_dourado_ate` graus) sobe a `feixes_dourado`, amarelado no nascer
  (`feixes_cor_manha`) e avermelhado no pôr (`feixes_cor_tarde`).
  Mais fortes do lado do sol. O feixe também **cai na superfície**: o que está aceso embaixo dele (folhas, arbustos, grama)
  esquenta e clareia na proporção da própria cor (`feixes_superficie`), então
  a sombra fica como está e o efeito some com o feixe. O **tilt-shift** (4 amostras no centro e um anel de 6, D-L9) mistura a cena
  desfocada longe do foco em profundidade, mais fraco em retrato. A **névoa baixa** é analítica no passe final: uma camada até
  pouco acima do foco, mais densa nos vales, com manchas lentas. Segue a
  hora do feixe: cheia na hora dourada; com sol alto e à noite fica em
  `nevoa_meio_dia` da força. A neblina do clima pode engrossá-la
  até `nevoa_clima` da força cheia, sem mudar as regras do clima. **Câmera
  próxima é mais nítida** ([`nevoa_perto.ts`](../../web/src/nevoa_perto.ts),
  operador 2026-12-16): o caminho na névoa baixa é dividido por no mínimo o
  seno do pitch de partida (a câmera deitada da pinça não a engrossa mais), e
  com a aproximação da pinça a névoa da hora e a bruma caem até 40 % da força
  e a névoa da cena começa 25 u mais longe na altura 6 (menos quanto mais o
  clima fecha). Na altura de partida nada muda; o véu fraco de todo dia do
  clima (neblina < 0,12: limpo, nublado) alivia junto, mas a neblina de
  verdade (chuva, tempestade, neblina) e a do pântano valem inteiras. O passe em
  meia resolução só roda quando há feixe ou tilt-shift.
- **Árvores** (E3): copas em cartões de folha com normais esféricas, de
  [`flora_estilo.json`](../../web/public/data/flora_estilo.json); veja o
  [guia da flora](flora.md#reproduzir-a-arte).
- **Samambaia, pedra, tronco caído** (E4): feitos por gerador, low poly
  com chanfro, cor pintada por vértice (base escura, topo claro, musgo) e
  sombreamento macio entre facetas; mesmo asset e mesmas malhas das copas
  (a arte pintada de `flora_estilo.json` entra quando chega; até lá, ou se
  ela falhar, a mata-base segura a cena).
- **Chão e grama** (E5, `chao` nos dados,
  [`estilo_chao.ts`](../../web/src/estilo_chao.ts)): o chão tem grão fino
  fraco; chão e grama têm manchas largas quente/fria pela mesma função de
  ruído no mundo (piso e lâmina concordam); a lâmina vai da base escura e fria
  à ponta clara, com pouca variação por tufo, e é baixa (a samambaia
  aparece); a cerda é larga e o cartão do carpete é de pinceladas largas
  (`texturaCartaoPintada` em
  [`grama_textura.ts`](../../web/src/grama_textura.ts)). Clareiras de terra
  raras: a grama rareia até sumir e o chão é pintado de terra. Chão e grama
  dividem os mesmos uniforms (`NOMES_ESTILO_CHAO`), então piso e lâmina
  concordam; o cartão do carpete já nasce com a arte pintada.
- **Água e céu** (E6, `agua` e `ceu` nos dados): rios, lagos e poças em
  turquesa no raso e azul no fundo, com margem clara e reflexo do céu
  discreto. A profundidade é recuperada da cor gravada na malha, com os
  extremos próprios de cada material (poça ≠ lago); a paleta não mexe em
  nível, cobertura, marolas, cintilação nem travessia. O céu de dia tem
  horizonte creme-esverdeado, zênite azul suave e cinzas de nuvem na mesma
  paleta; a
  névoa do cenário, o fundo e o reflexo da água acompanham esse horizonte.
  Na câmera ortográfica do jogo a abóbada não aparece diretamente.
  A sombra das nuvens usa tinta azul-acinzentada, com a máscara e o vento das
  nuvens. Céu noturno e crepúsculo seguem as cores do calendário.
- **Criatura** (E7, `criatura` nos dados,
  [`criatura_estilo.ts`](../../web/src/criatura_estilo.ts)): só os materiais do
  pelo (`Main` e `Main_Light`) recebem paleta azul-acinzentada/creme e manchas
  largas, contínuas, presas à posição de repouso da pele (acompanham os ossos).
  O GLB já é low poly e não tem texturas: não há textura nova, contorno,
  luz em faixas nem passe extra. O pelo é fosco e não metálico,
  iluminado pelo sol/luar e pelas sombras da cena. Olhos e nariz usam os
  materiais e o brilho do GLB. O estilo não mexe em modelo, normais, escala,
  ossos, clipes, movimento nem regras.
- **Estados** (E8): com céu fechado (chuva, neve, nublado) a hemisférica de
  dia vai de verde a `luz.hemi_*_nublado`, a saturação a
  `pos.saturacao_nublado` e a tinta das sombras a `pos.forca_sombra_nublado`,
  para o verde não pintar neve, chuva e pelo. No outono e no inverno a lâmina
  recebe só parte do matiz pintado (`chao.grama_matiz_estacao`), para a cor
  da estação aparecer.
- **Sombra do sub-bosque** (E8): samambaia, arbusto, rocha, tronco caído e os
  escombros de cratera entram no mapa de sombra (`sombra: true` em
  [`flora_detalhada.ts`](../../web/src/flora_detalhada.ts)). Custa ~153
  chamadas de desenho e ~68 mil triângulos a mais no passe de sombra, sem
  programa novo. O vento move a malha no desenho, mas a sombra
  projetada é a da pose de repouso — vale para copas e troncos também.
- **Sombra do arbusto e mancha de contato** (R14):
  - Quem projeta sombra do sol fica só com ela. A do arbusto (F2 com
    `sombra: true`), do sub-bosque e da samambaia usa `sombra-arbusto`
    (`flora_detalhada.criarSombraArbusto`): no passe de sombra a malha abre
    1,3× na horizontal em volta do eixo (`LARGURA_SOMBRA_ARBUSTO`), e a sombra
    passa da copa da moita para o chão e a grama em volta do pé. Medido com o
    quadro parado (amora, sub-bosque e samambaia às 11 h): a grama tirava
    ~13 % da sombra e a própria planta escondia ~6 %; o resto era a sombra
    pequena e salpicada, quase toda debaixo da planta. Com 1,3× a sombra
    visível dos arbustos sobe ~70 %. Sem custo novo (o mesmo desenho, outro
    material de profundidade). Aprovada no TG1 e fixa desde o RT1 (o botão
    SOMBRA DO ARBUSTO saiu).
  - As plantas baixas sem sombra (mirtilo, morango, cenoura-selvagem; a
    bétula-anã e o salgueiro-anão já têm a regra, mas o GL3 ainda não as põe
    no mapa) ganham a **mancha de contato**
    ([`sim/mapa/mancha_contato.ts`](../../web/src/sim/mapa/mancha_contato.ts),
    [`mancha_contato_view.ts`](../../web/src/mancha_contato_view.ts)): uma
    malha por chunk montada no worker (`FloraChunk.mancha`), grade de 0,25 u
    com a distância à planta em raios além da borda, unida por mínimo suave
    (0,9 raio): as plantas a ~1 u viram uma mancha só e escurecem o vale entre
    elas. A malha é desenhada três vezes numa chamada (`gl_InstanceID`), a
    0,03, 0,18 e 0,42 u do chão (R14b; × a altura da grama do lugar, que a
    malha leva por vértice), multiplicando a cor da tela com teste de
    profundidade: o chão leva as três e a grama e as flores escurecem a
    partir da base, sem tocar no shader delas. R14b: a de cima fica acima das
    pontas do tapete e leva a maior parte (pesos 0,15 · 0,25 · 0,6), oca
    debaixo da planta (de −0,75 a −0,25 raio), então a ponta da grama — o que
    a câmera alta vê — escurece até ~42 % com o A (no R14, a 0,32 u e um terço
    cada, no máximo 26 %; medido na captura: o mirtilo de antes escurecia
    1 319 px, média 14 %, máximo 26 %; agora 3 134 px, máximo 33 %). As
    plantas grandes (raio ≥ 0,45) vão numa grade de 0,5 u. Força 0,6 e alcance 0,9 raio
    (presets em ⚙); com sol a mancha anda 0,45 raio para o lado oposto ao sol,
    e sem sol (céu fechado ou noite, `solDaMancha` do `forcaSolVisivel`)
    volta ao pé com 60 % da força e 1,25× o alcance. Custa uma chamada por
    chunk com planta baixa (etapa `mancha-contato` do TESTE DE GPU, que saiu
    com a malha no R14c).
  - O **abrigo** vem da planta: `FloraChunk.abrigos` (arbustos, sub-bosque,
    samambaia, mirtilo e bétula-anã; não o morango, a cenoura e o
    salgueiro-anão) entra na consulta única de esconder-se do `main`
    (`abrigoParaEsconder`: copa ou caída, planta, junco), que o caçador
    (E4b-2) e a microfauna (E3d) já leem. Botão LEVAR A UMA MOITA.
  - **Moita da beira** (R14b): as moitas de rio e lago são o arbusto do R6
    (`beira_plantas`, cartões da camada `beira` da grama, de 0,7 a 3,4 u da
    água no campo aberto), que não tinham sombra nenhuma. O worker junta
    cada uma (`moitasDaBeira`, espécie `moita_beira`, raio 0,75 × escala) à
    mancha do chunk, ao abrigo e a uma **casca só de sombra**
    (`sombraDasMoitas`, `FloraChunk.sombraMoitas`): um domo baixo e
    irregular de 35 triângulos (1,25 × o raio da moita, 1,05 × a escala de
    altura) na camada 1 do three (`CAMADA_SO_SOMBRA`), que a câmera
    principal não vê e a câmera da sombra do sol vê (`ceu_view`). A grama da
    beira cresce perto da água (CB2): a mancha da moita sobe as camadas com
    ela (`gramaDaBeira`, ×2,2 rente à água). Medido na captura (rio no campo
    aberto, 10 h): a sombra do sol escurece ~36 % em ~40 mil px da tela de
    390 × 844, e a mancha ~16 % em ~37 mil px. Botão LEVAR A UMA MOITA DA
    BEIRA (TELEPORTE); etapa `sombra-moitas-beira` do TESTE DE GPU.
  - **Mancha de ponto** (R14b): os cogumelos (`frutos_view`, um disco por
    cogumelo com as matrizes da camada, 1,6 × o chapéu: o tufo escurece entre
    os pés) e o que é vivo e pequeno (`mancha_vivos_view`, uma chamada, até
    200 discos: a microfauna no chão, o pássaro e os voadores do cenário
    vivo com a sombra no chão debaixo deles, levada pelo sol e mais fraca e
    larga quanto mais alto, e as flores e moitinhas rasteiras, cujos discos se
    cobrem e escurecem entre as plantas). O disco (`geometriaPonto`, 54
    triângulos) usa a mesma conta da mancha (preset, sol, camadas e oco); nos
    vivos as camadas seguem a grama do lugar e, sem grama, ficam rentes ao
    chão. Só lê as sims da microfauna e do cenário vivo. Etapa
    `mancha-pontos` do TESTE DE GPU.
  - **R14c (TG1, RT1): sem mancha de contato** na moita da beira, nas
    plantas baixas sem sombra (mirtilo, morango, cenoura: a rasteira), nas
    flores e nos bichos — ficam só com a sombra do sol (a moita da beira
    somava a casca e a mancha e ficava com a sombra forte e grande). Saíram
    a malha da mancha por chunk (`manchaDoPlano`, `FloraChunk.mancha`), o
    `mancha_vivos_view` e o botão MANCHA DE CONTATO; a casca da moita e o
    abrigo ficam. A mancha resta só nos cogumelos (aprovada), no A fixo
    (`MANCHA_PADRAO`, 0,6 · 0,9 raio). Os parágrafos acima ficam como o
    registro do R14/R14b.
- Os efeitos encadeados nos materiais (vento, neve, estação, oclusão, sombra
  de nuvem) ficam por cima: a neve, a umidade e a pegada pintam sobre o
  chão e a grama pintados.

### Perfis de qualidade

Os perfis saíram do menu (2026-12-16; o menu só tem o [MODO](render.md#qualidade-e-modo),
e NATURAL é a ALTA): `?qualidade=alta|media|baixa` na URL escolhe o perfil
para testes e capturas. Os perfis estão em
[`qualidade.ts`](../../web/src/qualidade.ts) e só mexem em uniform,
resolução e tamanho do mapa de sombra — nenhum material é recriado:

| | ALTA (padrão) | MÉDIA | BAIXA |
|---|---|---|---|
| resolução | 2× | 1,5× | 1× |
| feixes de luz | sim | não | não |
| tilt-shift | sim | não | não |
| mapa de sombra (redesenhado todo quadro; 2048 em todas foi tentado no D-L3 e rejeitado pelo operador; lote 12: é a densidade, o mapa sai da caixa pela tela, ver [render](render.md#sombra-do-sol)) | 4096 | 2048 | 2048 |
| FXAA (D-L9: fora com 2 px de cena ou mais por px CSS) | só com a escala abaixo de 100% | sim | não |
| partículas (chuva, neve, folhas) | cheias | cheias | reduzidas (`escala_baixa`) |
| água: refração do leito | sim | não | não |
| água: cáusticas | sim | sim | não |
| água: [reflexo por tela (A3)](agua.md#reflexo-por-tela-a3) | cheio | só céu (D-L7) | só céu |

O passe em meia resolução é pré-compilado no boot (`Pipeline.aquecer`), então
voltar para ALTA no meio do jogo não compila programa novo. FPS real só se
mede no aparelho: Opções → COPIAR REGISTRO com o perfil ligado e desligado.

## Som

Arquivos: `sim/som.ts`, `audio/*.ts`

Dados: `audio.json`

Gravações reais de natureza, macias e próximas, como num documentário: posicionais, sem música, e por enquanto sem os sons do caçador e da interface. Som novo só de biblioteca CC0, porque o repositório é público.

- **Partes:** [`sim/som.ts`](../../web/src/sim/som.ts) decide (puro, testado); [`audio/motor_som.ts`](../../web/src/audio/motor_som.ts) toca no Web Audio (camadas em laço, golpes curtos); [`audio/som_jogo.ts`](../../web/src/audio/som_jogo.ts) lê o retrato do quadro; [`audio/som_ui.ts`](../../web/src/audio/som_ui.ts) cuida do ⚙ e da pausa.
- **Volumes, distâncias, cortes e limiares** moram em [`dados/audio.json`](../../dados/audio.json); origem e licença, em [`CREDITOS.md`](../../web/public/audio/CREDITOS.md). Os arquivos se refazem por [`tools/audio/preparar.py`](../../tools/audio/preparar.py).
- **Distância:** a câmera é o ouvinte e dá o lado; o volume cai pela distância da fonte até a **criatura**.
- **Passos:** quase calados e no compasso da passada: saem quando a fase do clipe que toca (`WolfActor.faseMarcha`) cruza as `batidas`. Parado, no pulo ou no ataque, nada. Animal sem clipe pisa por distância andada.
- **Chão do passo**, na ordem: água rasa, neve, lama, pedra, folhas, terra ou grama. Em mato alto (sub-bosque, capim da beira) o passo vira um roçar abafado; esbarrão, empurrão e pulo automático também roçam.
- **Criatura:** comer a cada mordida, goles, respiração cansada depois de correr, ganido na dor, respiração lenta dormindo. Comer, beber, sono e dor só com a SOBREVIVÊNCIA ligada (`Sobrevivencia.sinaisSom`).
- **Ambiente:** vento pela força do clima, chuva, a água mais perto (o lago é o som do rio, abafado), pássaros com luz e tempo calmo, insetos e sapos à noite, o fogo mais perto. O coaxo é sintetizado.
- **Controles:** ⚙ › SOM (`galapago-som-ligado`, `galapago-som-volume`). Nada sai antes do primeiro gesto, por regra do navegador; com a aba escondida o contexto suspende.
- **Carga:** os arquivos baixam um por vez depois da abertura, [sob demanda](web.md#pwa-e-publicação). Camada calada por um tempo para de tocar.
- **Conferir:** TESTAR SONS no [TELEPORTE](medicao.md#teleporte) e `__GALAPAGO__.som()`.

## Modelo 3D pronto

[`tools/sketchfab.mjs`](../../tools/sketchfab.mjs) busca (`buscar <termo>`),
consulta (`info <uid>`) e baixa (`baixar <uid> ~/tmp/modelos/Nome.glb`)
modelos animados, com crédito gerado ao lado. Buscar não precisa de chave;
baixar requer autorização e credencial privada, nunca deve expor o token.
Candidato fica fora do git até a escolha do operador. Confirme visualmente
silhueta, movimento, autor, licença e crédito antes de importar.

Licenças aceitas pelo kit: CC0, CC-BY (crédito visível obrigatório) e
Sketchfab Free Standard; ele recusa NC, ND, SA, pago e marcas de IA.
**Fan-art/marca exige revisão humana** mesmo com licença aparentemente
aceita. Modelo escolhido entra com `<Nome>.credito.txt` contendo título,
autor, licença, URL, data e alteração (se houver). Escala, pivô, seleção de
clipes e materiais podem ser ajustados no código sem modificar o GLB;
alteração do GLB precisa script reproduzível e crédito atualizado. Decisão
de trocar o ator/proporções pertence ao operador, não à limpeza documental.
