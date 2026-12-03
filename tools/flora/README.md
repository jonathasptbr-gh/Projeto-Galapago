# F0 — gerador offline da flora (candidatas)

Port manual de `git show c9be619^:jogo/mundo3d/natureza/malhas.gd` e das sementes/variantes de `git show c9be619^:jogo/mundo3d/natureza/mapa.gd`. Não depende de Godot, Three.js, pacotes nem rede. **Não altera** `web/public/data/flora.json` e não é integrado ao jogo.

```sh
node tools/flora/cli.mjs --species mata
node tools/flora/cli.mjs --species figueira --variant 1 --out tools/flora/candidates/figueira-v1
node tools/flora/cli.mjs --species all --out tools/flora/candidates/todas
node --test tools/flora/flora.test.mjs
```

Espécies: `mata`, `figueira` (duas variantes, sementes `S` e `S+101`), `emergente`, `arvoreta`, `palmeira` (uma), `samambaia`, `sub_bosque`, `rocha` (três, sementes `S`, `S+1`, `S+2`), `tronco` (uma). `S` padrão = `20261126`; `--seed` substitui. `capim` é extra sem equivalente no asset congelado. `--out` é um **diretório** (padrão `tools/flora/candidates/<espécie>`). A referência congelada só é lida; rejeita-se `--out` igual ao arquivo congelado. As candidatas são `Nome_0.json` (`v`, `c`, `tri`, coordenadas arredondadas a 3 casas), `Nome_0.svg` (quatro painéis: candidato/congelado, lateral/topo com câmera ortográfica e **mesma escala e enquadramento por vista**) e `comparacao.json` (contagens, limites de caixa, diferenças, SHA-256 de vértices e cores, paletas). Para árvores, `Arvore_<Espécie>_<variante>.svg` sobrepõe tronco e copa para comparar a silhueta completa. Os SVGs são projeções CPU de triângulos sem iluminação, *não* equivalem ao render do jogo; para árvores densas podem ser grandes.

Porta-se `Oficina.tri` (orientação Godot), `ramo`, `folha`, massas, copa-proxy (8 triângulos por maciço), geometria/cores das nove famílias. O proxy é calculado e retornado pelas funções arbóreas, porém não entra no asset `flora.json` original (é emissor de sombras separado). A implementação local PCG32 e a matemática em JS não reproduzem rigorosamente o estado/consumo de RNG, conversão de cor/precisão Godot. **Não reivindicar hashes/cores/caixas idênticos** à referência: a comparação mostra as diferenças. Na semente padrão, a escolha estocástica da figueira variante 1 gera uma pernada extra (copa +736 triângulos, lenho +99) e a palmeira gera uma fronde extra (copa +140). As outras 21 malhas têm triângulos iguais aos congelados nesta semente, mas não geometria nem paleta byte-idênticas. Não usar estas candidatas para substituir o asset visual sem comparação/aceite no aparelho.
