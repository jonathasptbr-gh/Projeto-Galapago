# Estudo GEO — cortar triângulos e sombra sem perder imagem

> Pedido pelo operador em 2026-12-15, depois do TESTE DE GPU e dos registros da
> 0.1.23: o gargalo da ALTA em mata densa é geometria. **Decidido em
> 2026-12-15 (DECISÃO 5):** o item 1 vai para o lote 6; os itens 2 e 3 viram
> o lote 9, aberto quando o lote 6 fechar; os itens 4 e 5 ficam para o lote
> 10, decidido com os números do lote 9 no aparelho. Critério de sempre:
> mesma qualidade visual, mecânicas e efeitos intactos.

## O diagnóstico

No aparelho do operador (S24 Ultra, Adreno 750, buffer 822×1678) o fps segue
os triângulos do quadro (todos os passes, `renderer.info`):

| triângulos no quadro | fps andando |
|---|---|
| 285 mil | 60 |
| 365–400 mil | 45–50 |
| 490–530 mil | 35 |
| 690–710 mil | 26–29 |

TESTE DE GPU intercalado, parado em mata de 560–600 mil triângulos (0.1.23):
flora 36 %, sombra 27 %, copas 21 %, grama 19 %, chão 15 % do tempo da GPU;
resolução 1× poupa só 32 % → o custo é de vértice, não de pixel.

Referências de mercado: a demo "Armies" do Google desenha ~210 mil
triângulos a ~30 fps; a orientação antiga da Unreal para celular fala em ~500
mil por vista; jogos médios miram 100–150 mil em aparelhos mais fracos. A mata
densa da ALTA está 2–4× acima do comum, e com o tipo mais caro de triângulo:
cartões com recorte por alfa, sem índice (cada triângulo roda 3 vértices),
animados pelo vento. GPUs de celular (tile-based) processam cada vértice no
binning e de novo no desenho: cortar vértice paga duas vezes.

Contagem dos assets (`web/public/data/flora*.json`, vértices ÷ 3):

| malha | triângulos |
|---|---|
| árvore de mata: tronco e galhos / copa T3 | 1 758 / 1 685 |
| carvalho: tronco / copa | 882 / 1 424 |
| conífera: tronco / copa | 1 533 / 1 243 |
| salgueiro: tronco / copa | 819 / 4 958 |
| samambaia | 800 |
| sub-bosque | 119 |

Em quase toda espécie, 40–55 % da árvore é tronco e galho, e a câmera vê de
cima: boa parte fica dentro da copa.

## O que muda por causa da nossa câmera

A câmera é **ortográfica**, com pitch entre −60° e −35° (`controls.ts`) e yaw
livre. Então: LOD por distância não existe (todas as árvores têm o mesmo
tamanho na tela; o tamanho só muda com o zoom), e o conjunto de direções de
vista é pequeno e conhecido — dá para saber, fora do jogo, o que nunca aparece.

## As técnicas, por ganho e risco

1. **Índice e vértice enxuto no passe principal** (lote 6). A flora vai em
   triângulos soltos; na sombra o lote 6 já indexou (troncos têm 24 % de
   vértices únicos na profundidade). Indexar também na tela, cartões de 6 → 4
   vértices, posição em fluxo separado (o binning só lê a posição), atributos
   em formato menor. Imagem idêntica por construção.
2. **Remover o que a câmera nunca vê** (lote 9). Ferramenta em `tools/flora`
   que desenha cada malha de todas as direções possíveis (pitch −35°…−60°,
   yaw 360°, com margem do balanço do vento) num buffer de identificação e
   apaga os triângulos que nunca ganham um pixel; o mesmo para a sombra com o
   caminho possível do sol. **Cuidado:** quando a copa some (queda das
   folhas, inverno, fogo) os galhos aparecem — cada tronco precisa da versão
   cortada (copa cheia) e da inteira (copa rala), escolhida pelo estado.
   Estimativa: 30–50 % dos troncos; a medir.
3. **Malhas próprias para a sombra** (lote 9). Tronco como cilindro só abaixo
   da copa; copa como poucos cartões grandes com o recorte assado no atlas. A
   sombra é filtrada (PCF) e tem mais resolução que a tela; a comparação é do
   termo de sombra por pixel, com chave para o operador comparar. Fontes de
   motores falam em 50–90 % menos vértices no passe de sombra.
4. **Sombra presa ao mundo** (lote 10). Hoje, andando, o mapa de sombra é
   redesenhado inteiro a cada quadro (a vista sai da região do cache), e
   parado a cada 8 quadros. Mapa maior que a vista, preso ao mundo e ao sol;
   andando, só a faixa que entra é desenhada; a mudança lenta do sol se
   espalha por vários quadros. Maior corte da sombra andando; mexe no cache
   P1 (`sombra_cache.ts`, `sombra_tela.ts`).
5. **LOD pelo zoom** (lote 10). No zoom afastado a árvore fica ~3× menor na
   tela; malha simplificada (meshoptimizer) com erro abaixo de 1 px não se
   nota. Ataca o pior caso, porque zoom afastado é quando mais árvores
   aparecem. Bom para troncos; nas copas, juntar cartões pequenos.
6. **Grama com menos lâminas e mais largas no zoom afastado** (como Ghost of
   Tsushima), mantendo volume e o caminho que se abre. A grama custou 19 % na
   mata densa. Candidata depois do lote 10.

Descartadas agora: impostores (perdem vento, estações, queda, frutos, fogo e
luz do sol, ou exigem refazer tudo isso neles); cortar grama e sub-bosque sob
as copas (câmera inclinada e copa com buracos: risco alto, ganho pequeno);
baixar resolução ou o mapa de sombra (perde imagem, ganho pequeno).

Meta somada (estimativa, a confirmar no aparelho): tela −30 a −50 %, sombra
−50 a −70 %; levar a mata densa de ~700 mil para menos de 300 mil
triângulos, a faixa que hoje já roda a 60 fps.

## Fontes

- Android Developers, [Optimize geometry](https://developer.android.com/games/optimize/geometry)
- Qualcomm Adreno, [Vertex Processing](https://developer.qualcomm.com/sites/default/files/docs/adreno-gpu/snapdragon-game-toolkit/gdg/gpu/best_practices_vertex.html) e [Tiling Architecture](https://developer.qualcomm.com/sites/default/files/docs/adreno-gpu/snapdragon-game-toolkit/gdg/gpu/best_practices_tiling.html)
- Vulkan, [Tile Based Rendering Best Practices](https://docs.vulkan.org/guide/latest/tile_based_rendering_best_practices.html)
- Unity Discussions, [shadows-only LOD](https://discussions.unity.com/t/mesh-lod-please-add-a-shadows-only-level-for-great-performance-gains/1558879); three.js forum, [low poly mesh for shadows](https://discourse.threejs.org/t/using-a-different-low-poly-mesh-for-shadows/13163)
- three.js, [BatchedMesh LOD + BVH](https://threejs.org/examples/webgl_batch_lod_bvh.html); [forest of octahedral impostors](https://discourse.threejs.org/t/a-forest-of-octahedral-impostors/85735)
- Unreal forum, [fake shadows for plants on mobile](https://forums.unrealengine.com/t/fake-shadow-rendering-for-hundreds-of-plants-on-mobile/149497)
- GDC, [Procedural Grass in Ghost of Tsushima](https://gdcvault.com/play/1027214/contactUs)
