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

## Sombras de contato — conceito fechado, 2026-12-17

Pedido do operador ("uma sombra nos arbustos, semelhante à dos juncos"),
que virou uma revisão das sombras: cada tipo precisa de uma sombra adequada,
e quem hoje não tem nenhuma ganha uma.

- **Prioridade é a sombra do sol.** Quem já projeta sombra do sol (árvores,
  pedras, troncos, a criatura e os arbustos da F2 com `sombra: true`) fica
  **só com ela**, sem mancha de contato. A sombra do sol dos arbustos é
  aperfeiçoada: tem de aparecer de fato no chão e na grama em volta do pé.
- **A mancha de contato substitui a sombra do sol** onde ela não existe ou
  não compensa: elementos pequenos e aglomerados. Nos aglomerados ela
  **escurece artificialmente entre os elementos**, como uma mancha só da
  moita, e não uma por planta. A técnica é a do junco (B40/R5): uma malha
  por chunk, montada no worker, sem passada extra.
- **Quem recebe:**
  - plantas baixas e ervas sem sombra (mirtilo, morango, cenoura-selvagem,
    bétula-anã, salgueiro-anão);
  - moitas e manchas aglomeradas, como as flores rasteiras;
  - cogumelos;
  - microfauna. No chão (rato, sapo, lagartixa, pássaro pousado), um ponto
    de sombra; nos voadores, uma sombra no chão abaixo deles.
- **Forma.** A mancha é puxada um pouco para o lado oposto ao sol. Sem sol
  (céu fechado ou noite), ela volta para o pé, mais fraca e difusa, e nunca
  some de vez: a planta continua "pousada" no chão.
- **Grama junto.** A grama e as flores dentro da mancha escurecem a partir
  da base; sem isso, a grama cobre a sombra (foi o que escondeu a primeira
  sombra do junco).
- **Força e alcance.** O padrão segue o junco (força 0,6, alcance ~0,9 × o
  raio da planta ou da moita), com presets A/B/C em ⚙ para o operador
  comparar.
- **Uso no jogo.** A moita e o arbusto viram abrigo para *esconder-se* (E4b-2)
  e para a microfauna, como o junco. O abrigo vem da planta, não do desenho
  da sombra: vale também para os arbustos que ficam só com a sombra do sol.
- **Lotes.**
  - **R14:** os arbustos (aperfeiçoar a sombra do sol e o abrigo) e as plantas
    baixas (mancha de contato, grama junto, presets).
  - **R14b:** a mesma técnica no resto (flores aglomeradas, cogumelos e
    microfauna).

## Riscos

- FPS no celular: a cena tem ~0,8–1,2 M triângulos e ~460–550 chamadas de
  desenho (medido em 2026-12-10); folhas e tufos novos pedem instanciação e
  níveis de detalhe.
- Tela em retrato: tilt-shift fraco para não roubar área útil.
- Gosto: o acerto fino depende de rodadas de captura com o operador.
