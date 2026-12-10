# Estilo visual — adaptação em andamento

> Conceito aprovado para execução em etapas (E0–E8 no
> [roadmap](../ROADMAP.md#estilo-visual)). Escopo: **só estética** — mundo,
> simulação, câmera e mecânicas não mudam. O que já existe no código está no
> [guia de arte](../guias/arte.md).

## Alvo

Low poly pintado, com luz de ilustração. A imagem-alvo é uma mescla, feita
pelo operador, de uma referência de mata low poly com o jogo atual (fica fora
do repositório até ele decidir versioná-la).

- **Formas low poly legíveis:** copas em cartões de folha triangulares,
  samambaias facetadas, troncos e pedras chanfrados.
- **Arestas suavizadas:** a silhueta continua low poly, mas o sombreamento
  entre facetas é macio (nada de "vidro lapidado").
- **Chão pintado:** grama em pinceladas, variação quente/fria, manchas de
  terra; não é cor chapada nem granulado.
- **Luz quente de um lado**, com feixes e bruma leve atravessando a cena.
- **Sombras macias e coloridas** (verde/azulado), nunca pretas; massas claras
  e escuras bem definidas.
- **Tilt-shift leve**, quase imperceptível, só nas bordas da tela.
- **Acentos pontuais:** flores em tufos, pedras soltas, troncos com musgo.
- **Sem contorno** e sem luz em faixas de desenho animado.

A imagem-alvo é **guia de direção, não molde** (operador, 2026-12-09): ela
herda falhas do jogo atual, que serviu de base. Vale o espírito da lista
acima, não copiar a imagem. Paleta e contraste do E1 aprovados "por enquanto".

Descartado: iluminação global fiel (inviável em web mobile), textura pintada
à mão nos objetos, contorno, luz em faixas, mundo curvo.

## Distância do jogo atual

A composição, a câmera e o tapete de grama já estão perto. Falta **luz, cor
e forma**: hoje a cena é escura, de baixa saturação, com sombras pretas e
grama granulada.

| elemento | hoje | alvo | etapa |
|---|---|---|---|
| luz e cor | escura, sem gradação | quente, contraste por massas | E1 |
| sombra | preta, dura | macia, colorida | E1 |
| feixes e bruma | feito: bruma (E1), feixes e névoa baixa (E2), feixe aceso na superfície (E5) | feixes do lado do sol | E1, E2, E5 |
| tilt-shift | feito (E2) | leve | E2 |
| árvores | feito: cartões de folha e normais esféricas (E3) | cartões de folha, aresta macia | E3 |
| samambaia, pedra, tronco | feito: geradores com chanfro e normais macias (E4) | low poly chanfrado | E4 |
| chão e grama | feito: manchas quente/fria, lâmina base escura → ponta clara, clareiras de terra (E5) | pintado, quente/frio | E5 |
| água e céu | feito: água turquesa, céu de dia e nuvens na paleta nova, neblina integrada | paleta nova | E6 |
| criatura | feito: pelo pintado, fosco, em massas quentes/frias; modelo original | material estilizado | E7 |

## Regras da adaptação

- O visual antigo saiu na E8 (decisão do operador em 2026-12-10). O que
  separa o jogo de agora em diante são os perfis de qualidade ALTA/MÉDIA/BAIXA
  (`web/src/qualidade.ts`).
- A cadeia de `onBeforeCompile` (vento, neve, estação, oclusão, sombra de
  nuvem) continua funcionando em toda etapa.
- Toda etapa entrega captura antes/depois com `tools/captura.sh` (semente 42)
  comparada ao alvo. Captura não mede FPS: o operador confere `?debug=1` no
  aparelho.
- O estilo precisa funcionar em noite, chuva, neve, outono, fogo e pântano,
  não só no dia de primavera do alvo.
- Sem gasto externo (APIs de imagem ou 3D) sem autorização.
- Os itens 2–4 do roadmap (frutos, F2, F3) nascem neste estilo, depois de
  E3/E4.

## Riscos

- FPS no celular: a cena já tem ~1 M triângulos e ~312 draw calls; cartões de
  folha e tufos pedem instanciação e níveis de detalhe.
- Tela em retrato: tilt-shift fraco para não roubar área útil.
- Gosto: o acerto fino depende de rodadas de captura com o operador.
