# Percepção e camuflagem

De quão longe os bichos notam cada animal, e como o Anuaf se esconde deles. O susto em si é da [fauna](fauna.md#microfauna-e3d); o toque, dos [golpes](golpes.md#regra-e-dados).

## Notoriedade

Arquivos: `sim/percepcao.ts`

Um número por animal (`notoriedade`, em [`corpos.json`](../../dados/corpos.json)) multiplica a distância em que os outros se assustam com ele. O lobo é a régua (1): as distâncias dos dados são as dele. Do mais notado ao menos: bisão, lobo, garça, Anuaf e cobra (operador).

- **Um ponto só** faz a conta (`percebeA`), e a usa todo susto por aproximação: o da [microfauna](../../web/src/sim/microfauna.ts) e o do [cenário vivo](../../web/src/sim/cenario_vivo.ts), o do bicho quase encostado e a distância segura em que eles voltam.
- **Não muda** o que não é aproximação: baque, fogo, árvore que cai, o vento do bote e o esquilo que foge porque outro bicho fugiu.
- **Animal grande que notar o jogador** lê o mesmo número, por `percebeA`.

**Conferir:** teste `camuflagem`.

## Camuflagem

Arquivos: `sim/camuflagem.ts`, `sim/cor_do_chao.ts`, `sistemas/camuflagem.ts`, `chao_visto.ts`, `corpos/pelo_tingido.ts`

Com o Anuaf, um toque fora dele (nele é o [elemento](elemento.md#o-toque-nela)) copia as cores do chão em volta (`camuflagem`, em `corpos.json`; o gesto é `copia`, em `golpes.json`), e a notoriedade dele cai. Outro toque copia o lugar de agora.

- **A cor do chão** ([`cor_do_chao.ts`](../../web/src/sim/cor_do_chao.ts)) é a que se vê: capim da estação, terra, areia, pedra, folha, lama, cinza e neve, também molhados. É a conta dos shaders do chão feita no processador, e as cores que os dois usam moram ali; folha e cinza, que têm muitas, entram pela média.
- **No pelo,** até quatro cores em manchas macias, que sobem do chão às costas. Olhos e boca não mudam, e um fio de luz no contorno fica: o jogador não o perde de vista, e os bichos não o veem. No capim a cor copiada recebe a luz de cima, como a grama (`tintaCapim`); de lado, sairia apagada.
- **A semelhança manda:** a cor copiada se compara com a do chão sob ele (`diferenca`), a cada pouco. Até o primeiro número de `igual`, ela serve inteira; do segundo em diante, nada. No meio, aos poucos, e a percepção nunca salta.
- **Onde não serve,** ele volta a ser notado na hora, e a cor desbota devagar até o branco.
- **Desfazem:** correr (e com isso rolar contra alguém), sair do chão e trocar de animal. Correndo, o toque não copia.

**Conferir:** ⚙ › MEDIÇÃO E TESTES › **BICHOS E CHÃO QUE MUDA DE COR** leva à divisa de dois chãos e põe bichos em volta. Testes `camuflagem` e `sistema_camuflagem`.
