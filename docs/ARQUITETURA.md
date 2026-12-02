# Arquitetura

## As duas camadas (a regra que mais se paga)

| camada | pasta | pode | não pode |
|---|---|---|---|
| **simulação** | `web/src/sim/` | dados, matemática, sorteio com semente, tempo recebido como argumento | DOM, three.js, relógio real e `Math.random()` |
| **apresentação** | `web/src/` | ler toque, desenhar, animar, tocar som, chamar a `sim/` | decidir regra de jogo |

Por quê: tudo o que define o jogo (trajetória, gestos, afinidade,
personalidade, evolução por vivência) fica **testável headless e
reproduzível**. Isso permite:

- testes unitários no CI e aqui (`tools/testes.sh` (guardião + `pnpm test/build`));
- **simulação em massa** — rodar milhares de "vidas" de criatura com sementes
  diferentes e medir a distribuição dos ramos de evolução (balanceamento por
  estatística, não por palpite). Previsto no pacote P5.

`web/src/sim/` usa `Rng` com semente explícita, passado como
argumento — nunca o sorteio global.

## Dados de design

Espécies-base, traços, gatilhos de vivência e ramos de evolução moram em
**dados** (`dados/*.json` — o mapa já é assim; criaturas no P4/P5), não
em código: mudar o design não exige mexer na lógica.

## Pipeline previsto da criatura (pacotes P3–P6)

```
toque → gesto de TELA + caminho AO VIVO (web/src/sim/gestos.ts)
      → o desenho é caminho (o leitor de formas e a onda do laço saíram em
        2026-11-27; a travessia e o fim no alvo são do sim/corpo)
      → pontos de referência (web/src/sim/trajetoria.ts: desconto inicial + Douglas-Peucker)
      → INTENÇÃO
      → decisão da criatura (web/src/sim/afinidade.ts: afinidade × temperamento × humor)
        → obedece | hesita | reinterpreta | desobedece
      → ação na arena (web/src/): waypoints + desvio de objetos + overlays
vivência acumulada (evolução futura) → perfil de traços → evolução → troca de PEÇAS
```

Sincronia e Autonomia Mestra são **modos do mesmo pipeline**, não sistemas
separados.

## Renderização e integração web — 2026-12-02, base 4c17907

- [main](<../web/src/main.ts>) liga entrada, simulação e apresentação. O caminho
  padrão usa [mundo_chunks](<../web/src/mundo_chunks.ts>) com o
  [kernel procedural](<../web/src/sim/mapa/>) e rebase da janela. A cena monta
  terreno/vegetação/água e reutiliza utilidades de
  [world_gen](<../web/src/world_gen.ts>), sem decidir regras de jogo.
- A [simulação Mundo](<../web/src/sim/mundo.ts>) mantém a grade da janela;
  posições locais da sim são convertidas pelo main para coordenadas visuais.
  A origem móvel não autoriza mudar as regras de andar, pular ou gestos.
- [render](<../web/src/render.ts>) contém o pipeline three.js/WebGL;
  [controls](<../web/src/controls.ts>), [HUD](<../web/src/hud.ts>) e
  [overlays](<../web/src/overlays.ts>) compõem apresentação/entrada.
- O mundo em chunks é o **caminho único**: o mundo antigo (`?mundo=antigo`,
  cena exportada `cena.json` montada pelo construtor de
  [world](<../web/src/world.ts>)) foi removido em 2026-12-02 por decisão do
  operador. [world](<../web/src/world.ts>) ficou com o contrato `World` e os
  materiais/geometria que a flora detalhada usa. O
  [Lobo.glb](<../web/public/models/Lobo.glb>) e a
  [flora exportada](<../web/public/data/flora.json>) — agora o asset-fonte da
  flora detalhada — continuam assets usados.
- Implementação presente não é certificação de paridade visual ou desempenho.
  Refatorar não remove funções, assets ou princípios de design nem reduz
  qualidade visual. Verificação e execução: [WEB](<WEB.md>); método:
  [PROTOCOLO-AGENTES](<PROTOCOLO-AGENTES.md>).

## Renderização (histórico Godot)

> **Registro histórico, não arquitetura executável atual.** Esta seção e as
> seções abaixo (criatura/animação, mundo/mapa e atualização do app) conservam
> referências da implementação Godot removida em 2026-11-29. Caminhos GDScript,
> Vulkan/APK e rito do oráculo não são instruções de execução web. As decisões
> de design ali registradas não são revogadas; o estado técnico atual é o da
> seção web acima. Os pacotes Pn citados antes e abaixo são a fila histórica,
> não as etapas 1/2/3 de estabilização do método.


**Mobile (Vulkan)** é o alvo: o celular médio, e o renderizador do APK
(decisão do operador, 2026-11-25, P24; era `gl_compatibility`). **Compatibility**
(OpenGL 3.3 / GLES 3) fica em dois papéis: **fallback** do aparelho sem Vulkan
(`rendering_device/fallback_to_opengl3`) e **prévia local** do oráculo, o único
que renderiza neste celular sem GPU; a verdade visual é o oráculo em Vulkan
(lavapipe) no CI — ver [`ORACULO`](ORACULO.md). Consequência: shader, material
e efeito do projeto têm de compilar e funcionar **nos dois** renderizadores
(nada exclusivo do RenderingDevice, como compute shader; nada que só fique
certo em cor linear ou só em sRGB; o toon converte o nível com
`OUTPUT_IS_SRGB`). **Tela em alta resolução e RETRATO** (720×1280,
`canvas_items`, `expand`).

**Mundo 3D (P24):** a ilha, os objetos e os atores são 3D
(`jogo/mundo3d/`), vistos por uma câmera **ortográfica orbital** pura
(`sim/camera3d.gd`: foco, yaw livre 360°, aproximação **contínua** da pinça —
altura do mundo visível de 25 a 8 unidades, `pitch` junto —, snap de texel,
chão⇄tela como `Transform2D` afim). O **Pixel Pass**
é a última camada e desliga: SubViewport em baixa resolução + quantização +
Bayer ancorado no mundo + ampliação *nearest* + compensação de subpixel.
Trilha, mira e áreas de perigo desenham em px de mundo da sim num
**mapa do chão** (SubViewport 2D, `jogo/mundo3d/chao.gd`) que o material do
terreno pinta no topo das células, antes da luz: ficam NO chão, sob copas,
paredes e atores. Projéteis no ar e HUD continuam 2D, lisos, por cima do 3D
(os projéteis sob um `Node2D` cuja transformação é a afim da câmera).
Detalhes em [`GODOT.md`](GODOT.md#6-pixel-art-no-godot).

## Criatura e animação

> **Faxina de 2026-11-26 (decisão do operador):** o rig próprio (2D e 3D:
> `sim/esqueleto*.gd`, `sim/topologia3d.gd`, `sim/locomocao3d.gd`,
> `sim/modulos.gd`, `jogo/rigs*.gd`, `jogo/pele_geometrica*.gd`,
> `jogo/modulos.gd`, `dados/rig/`, `dados/modulos.json`) foi **removido**. O
> padrão de criatura passa a ser **modelo 3D pronto importado do Sketchfab,
> com pequenos ajustes**. O código antigo é recuperável pelo histórico do git
> (o último commit com ele é `f002dfb`).

No jogo a criatura e o inimigo são **atores 3D provisórios**
(`jogo/mundo3d/ator.gd`) que só leem a sim; a regra de jogo nunca pergunta
como a criatura é desenhada.

**Animação:** a máquina de clipes 2D (`sim/animacao.gd` + `dados/animacoes.json`,
v0.23.0) saiu em 2026-11-27 — o jogo não a usava desde a v0.35 (o ator
provisório não toca clipe); os clipes do modelo importado ganham contrato
próprio quando chegarem (o código segue no git até `a27982d`).
`sim/direcao.gd` mapeia o olhar em 8 setores.

## Mundo e mapa

O mapa é a **Natureza** — o ÚNICO desde 2026-11-27 (decisão do operador: "o
mapa principal agora é o Natureza"; a ilha de teste Fundação, com a extensão
de parkour e o baú, saiu do jogo — o código segue no git até `f38962a`).
`sim/natureza.gd` (pura, semente fixa) gera o mesmo layout como grade da sim
(`mundo_dict`, no formato de mapa de `sim/mundo.gd`: células de terreno +
objetos + início + adversários) e como desenho
(`jogo/mundo3d/natureza/mapa.gd`, deslocado por `origem_3d()` para a célula
da sim cair na unidade 3D e o chão andável em y = 0,4). A escala px+níveis →
unidades 3D é de `jogo/mundo3d/espaco.gd`. O mapa Wang 2D do v0.3 saiu no P24
e na faxina de 2026-11-26. Design: [`gdd/mapa.md`](gdd/mapa.md).

O **vento** é partido em duas camadas: o campo puro em `sim/vento.gd`
(determinístico e testável — brisa, rajadas, vento forte, turbulência e as
fontes de habilidade; é o que o jogo e as habilidades leem) e o balanço visual
no `jogo/mundo3d/natureza/folha.gdshader` (aproximação por vértice, só nas
folhas; madeira, solo e pedra ficam parados). O contrato entre os dois é o
pacote de `uniformizar()` — direção, força, frente da rajada, turbulência e
tempo. Guia: [`gdd/vento.md`](gdd/vento.md).

A **água** segue a mesma divisão: o campo puro em `sim/agua.gd` (água de grade
com canos virtuais, rio de nível fixo, fontes e despejos de habilidade,
umidade e fluxo) e o desenho em `jogo/mundo3d/natureza/agua_rio.gd` +
`agua.gdshader` (fita do riacho, poças dinâmicas, borda orgânica e chão
úmido). `sim/natureza.gd::agua_mapa` traduz o mapa para o campo; o `main`
avança o campo e despeja os depósitos do tiro. O rio continua bloqueando a
passagem e a bola de água é o primeiro cliente jogável. Guia:
[`gdd/agua.md`](gdd/agua.md).

## Atualização do app

`sim/atualizacao.gd` (pura: manifesto, host travado, decisão, tamanho) +
`jogo/atualizador.gd` (HTTP, download, instalador). O método do IASD: [`BUILD.md`](BUILD.md#atualização-automática-do-app).
