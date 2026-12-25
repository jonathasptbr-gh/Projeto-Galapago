# Reflexo na água — o mais barato que ainda é bonito (DS7)

Estado: aberto
Destino: fila OT do [roadmap](../../ROADMAP.md#agora); o que entrar vai ao [guia da água](../../guias/agua.md#reflexo).

Hoje a escolha provisória é a **C**: raio em meia resolução nos rios e lagos, e só o céu nas poças e na cheia. O pedido
é devolver o reflexo de árvore, junco, nenúfar e criatura a toda a água. Nada daqui está no jogo; o ensaio está no ramo
`claude/ensaio-reflexo`, feito sobre a C.

## Para escolher

**Recomendação: E, o espelho de plantas, medido no aparelho antes de entrar.** Se o tempo não couber, F. Se nenhum
couber, a C fica: é a mais leve na chuva.

| versão | leituras por quadro, em milhões (na chuva / logo depois / lago) | o que mais custa | imagem |
|---|---|---|---|
| **A** raio em cada pixel | 11,4 / 10,2 / 8,1 | cópia da profundidade | salgueiro esfarelado na cheia |
| **C** meia resolução, poça só com céu | 2,1 / 1,9 / 4,8 | cópia da profundidade e um passe no meio da cena | cheia vazia |
| **E** espelho de plantas, 1/3 do lado, quadro sim, quadro não | 4,1 / 3,7 / 3,3 | 62 / 62 / 65 chamadas e 95 / 100 / 76 mil triângulos a cada redesenho | a mais inteira |
| **F** espelho de pontos, 1 a cada 3 px | 3,3 / 3,0 / 2,8 | 125 mil pontos, cópia da profundidade e um passe no meio da cena | borda em quadradinhos |

São leituras contadas, não tempo. A conta da E é um teto (não desconta o que uma folha esconde da outra) e já divide
o espelho por dois quadros. O A do lago deu 8,1 aqui e 6,1 na medição anterior; os outros números batem.

## A ideia que serve às duas

**Um espelho só para todas as águas.** Na câmera ortográfica todos os raios são paralelos. Subir a água não muda o que ela
reflete, só desloca a imagem na tela, na vertical. O alvo se desenha para o nível mais baixo da tela, e cada
lâmina soma o deslocamento dela. Rio, lago, poça e cheia leem o mesmo alvo.

- **Uma leitura acha, outra acerta:** o alfa guarda a altura do que se reflete. A primeira leitura a estima, e a onda
  entorta a segunda nessa medida: o nenúfar quase não balança, e a copa balança mais.
- **A grade do espelho fica presa ao mundo,** como a do mapa de sombra. Sem isso, um terço dos pixels do reflexo mudava a cada
  passo; com isso, menos de 1% (no A, 3%). A prova anda pixels inteiros, com a água e o vento parados.
- **Quadro sim, quadro não:** enquanto a câmera só anda, o espelho de um quadro atrás cai no lugar exato. O que atrasa é
  vento e bicho.
- **Na câmera próxima** a conta deixa de ser exata entre níveis, e o espelho vale para o nível de referência. A imagem
  ganhou ali mais do que em qualquer outro lugar.

## E — espelho de plantas

Antes da cena, como a sombra, as plantas, a faixa da beira, os bichos do cenário e a criatura se desenham de cabeça para baixo,
com o mesmo vértice (vento incluído), a copa simples da sombra e uma luz só, sem ler sombra.

- **Ganha:** reflete o que está fora da tela ou escondido; não precisa da cópia da profundidade nem de passe no meio da cena.
- **Perde:** grama do prado (no espelho custava de 100 a 200 mil triângulos e não se notava), chão da margem e insetos.
- **Na margem alagada** o salgueiro cobre quase toda a água aberta. Na chuva ela fica mais verde e escura; logo depois, sem
  pingo e com sol, fica verde como a grama e quase deixa de parecer água. A força do reflexo ali se ajusta sem custo.
- **Risco:** o vértice. No mapa de sombra, as copas já pesaram ~5 ms no aparelho, quase tudo vértice. No chão de pedras, o
  redesenho chegou a 187 mil triângulos. Alternar quadros também deixa um quadro mais pesado que o outro.
- **Ainda dá para cortar:** só as plantas cujo reflexo cai em água na tela; as malhas de sombra por bloco, para menos chamadas.
- **Quebra:** o morro não tapa o reflexo do que está atrás dele, e a luz do reflexo é uma média, sem sombra. Noite e neve não foram vistas.

## F — espelho de pontos

É o SSPR sem compute: um ponto por amostra da tela, o vértice lê cor e profundidade, vai para a posição espelhada, e o teste de
profundidade escolhe o mais perto da água. Não achamos versão publicada disto para WebGL2; aqui funcionou.

- **Ganha:** custo quase fixo, sem triângulo de planta, em qualquer cena.
- **Perde:** o que está fora da tela, o lado de baixo da copa e o nenúfar (a marca dele é a mesma do leito); a borda sai em degraus.

## Os outros caminhos

| caminho | por que não foi ensaiado |
|---|---|
| raio com pirâmide de profundidade (Hi-Z) | cada nível é mais um passe no WebGL2, e o raio aqui tem só 16 passos; a imagem continuaria a do A |
| raio guiado pela altura do terreno | a altura do terreno não tem árvore nem criatura, que são o que se quer refletir |
| raio espalhado no tempo | caberia na C pela mesma conta do deslocamento, mas mantém os furos do A; o espelho já usa a ideia |
| silhueta espelhada, desenhada direto na tela | dispensa o alvo, mas pede máscara de água e a planta apareceria sob a margem; a E é ela dentro de um alvo |
| reflexo assado por chunk | gasta memória e refaz a cada giro da câmera, hora do dia ou planta mexida; sem vento nem criatura |

## O que as fontes dizem

- Desenhar a cena de novo é caro: a Epic manda contar metade do quadro, e triângulo e chamada não caem com a resolução
  ([Unreal](https://dev.epicgames.com/documentation/en-us/unreal-engine/planar-reflections-in-unreal-engine)). Por isso, só o que importa.
- O Boat Attack, da Unity, usa um terço da resolução, camadas escolhidas e modelo simplificado
  ([código](https://raw.githubusercontent.com/Unity-Technologies/BoatAttack/master/Packages/com.verasl.water-system/Scripts/Rendering/PlanarReflections.cs)).
- A Arm redesenha no espelho só o que se move
  ([Arm](https://developer.arm.com/community/arm-community-blogs/b/mobile-graphics-and-gaming-blog/posts/combined-reflections-stereo-reflections-in-vr)).
- O SSPR nasceu com compute: 0,3 a 0,4 ms em console, a um quarto da resolução
  ([Ghost Recon Wildlands](https://remi-genin.github.io/posts/screen-space-planar-reflections-in-ghost-recon-wildlands/)); de menos de 1 a
  2 ms num Adreno 630 ([versão para celular](https://github.com/ColinLeung-NiloCat/UnityURP-MobileScreenSpacePlanarReflection)).
- Numa GTX 1070, em 4K, o reflexo projetado leva 0,95 ms e o Hi-Z, 3,2 ms
  ([Cichocki](https://www.advances.realtimerendering.com/s2017/PixelProjectedReflectionsAC_v_1.92_withNotes.pdf)).
- No raio, o menos de amostras possível e meia resolução
  ([Imagination](https://docs.imgtec.com/performance-guides/graphics-recommendations/html/topics/ray-marching.html)).
- Guardar o parado e rolar a imagem poupou ~70% da geometria parada na sombra da Insomniac
  ([Acton](https://advances.realtimerendering.com/s2012/insomniac/Acton-CSM_Scrolling(Siggraph2012).pdf)).
- GPU de blocos: não voltar ao mesmo alvo no quadro ([Arm](https://documentation-service.arm.com/static/67a62b17091bfc3e0a947695)) e
  ter poucos passes ([Qualcomm](https://docs.qualcomm.com/bundle/publicresource/80-78185-2/topics/mobile_best_practices.md)).
  Isso favorece a E, que sai antes da cena.

## Se a E for escolhida

1. Uma imagem da margem logo depois da chuva, com o reflexo mais fraco, para o operador aprovar.
2. Levar o espelho para o jogo, com o corte do que não cai em água e o nível de referência tirado das lâminas da tela.
3. Uma etapa no TESTE DE GPU que o desliga, medida na margem, no chão de pedras e no lago, ao lado da C.
4. Fica se couber na [meta de folga](../../../AGENTS.md#regras-do-produto); saem o passe do raio e a cópia da profundidade.
