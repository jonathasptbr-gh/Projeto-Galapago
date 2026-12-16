# Estilo visual — alvo

> Direção estética do jogo. As etapas E0–E8 estão feitas
> ([roadmap](../ROADMAP.md#blocos-fechados)); o que existe no código está no
> [guia de arte](../guias/arte.md). Este texto vale para o que ainda vai
> nascer (frutos, F2, F3, fauna) e para ajustes de aparência.

## Alvo

Low poly pintado, com luz de ilustração. A imagem-alvo é uma mescla, feita
pelo operador, de uma referência de mata low poly com o jogo (fica fora do
repositório até ele decidir versioná-la).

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

A imagem-alvo é **guia de direção, não molde**: vale o espírito da lista, não
copiar a imagem.

Descartado: iluminação global fiel (inviável em web mobile), textura pintada
à mão nos objetos, contorno, luz em faixas, mundo curvo.

## Regras para o que vier

- Os itens 2–4 do roadmap (frutos, F2, F3) nascem neste estilo, com os
  geradores da [oficina](../../tools/flora/README.md).
- A cadeia de `onBeforeCompile` (vento, neve, estação, oclusão, sombra de
  nuvem) continua funcionando em todo material novo.
- O visual precisa funcionar em noite, chuva, neve, outono, fogo e pântano,
  não só no dia de primavera do alvo, e entrar nos perfis ALTA/MÉDIA/BAIXA
  ([`qualidade.ts`](../../web/src/qualidade.ts)).
- Mudança visível se confere com `tools/captura.sh` (semente 42); captura não
  mede FPS: o operador confere `?debug=1` no aparelho.
- Sem gasto externo (APIs de imagem ou 3D) sem autorização.

## Riscos

- FPS no celular: a cena tem ~0,8–1,2 M triângulos e ~460–550 chamadas de
  desenho (medido em 2026-12-10); folhas e tufos novos pedem instanciação e
  níveis de detalhe.
- Tela em retrato: tilt-shift fraco para não roubar área útil.
- Gosto: o acerto fino depende de rodadas de captura com o operador.
