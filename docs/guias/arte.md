# Arte e modelos existentes

O jogo é 3D estilizado, sem contorno. A mata usa geometria autoral gerada por
código, sem serviço de pixel art: [oficina](../../tools/flora/README.md) e
[guia da flora](flora.md). O ator provisório é
[`Lobo.glb`](../../web/public/models/Lobo.glb), com a
[ficha de origem](../../arte/modelos/Lobo.credito.txt) na pasta de modelos.
Clipes são escolhidos em [`main.ts`](../../web/src/main.ts) e
[`world_gen.ts`](../../web/src/world_gen.ts); regras de jogo não dependem de
ossos clipes ou malhas.

O visual está em adaptação para o [estilo-alvo](../conceito/estilo.md)
(low poly pintado, luz de ilustração), em etapas no
[roadmap](../ROADMAP.md#estilo-visual).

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
