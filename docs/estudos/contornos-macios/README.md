# Contornos macios: vegetação sem contorno escuro e arestas arredondadas

Estado: aberto
Destino: vira o visual padrão (operador), menos a grama. Quando entrar no jogo, o feito vai à [flora](../../guias/flora.md), ao [desenho](../../guias/render.md) e à [arte](../../guias/arte.md), e esta pasta sai.

O gramado lia como muitas lâminas recortadas, e o lobo e as plantas, como facetas. O operador quer um conjunto mais homogêneo e macio, perto de um jogo de referência com a grama em massa.

## Decidido pelo operador

- **A grama fica como está no jogo:** saem `fina`, `macia` e `cor`. A nitidez (`nit`) também fica, porque mexeria nela.
- **O contorno escuro sai de toda a vegetação**, numa revisão geral, planta por planta, e não só da beira e das copas.
- No resto, o visual é o da coluna **COMPLETO** das imagens desta pasta, e vira o padrão, sem opção de voltar.
- **Falta ele responder:** `malha` (arbustos e troncos arredondados) é o que dobra os triângulos, não a grama fina, que só troca a textura. Até lá, não se faz.
- O desempenho se resolve à parte, conforme a necessidade.
- **Quando:** depois da última sessão da organização e antes do esqueleto do jogo novo (item CM1 do [roadmap](../../ROADMAP.md#agora)).

## Imagens

Do jogo, semente 42, primavera, 11 h, em 720p: [campo](1_campo.jpg), [de perto](2_perto.jpg), [margem](3_margem.jpg), [mata](4_mata.jpg) e [borda ampliada](5_borda_ampliada.jpg).

## O que se achou

- **O contorno escuro é defeito:** o fundo transparente das texturas de recorte é preto, e o filtro o mistura à beira da folha. Preencher o fundo com a cor vizinha o tira. Na grama já está no jogo; faltam o atlas da beira e as copas. A nitidez cheia o reforçava.
- **Antisserrilhado pesado não paga:** desenhar com o dobro de pixels em cada lado quase não mudou a borda depois do resto.
- **Recalcular a normal do arbusto o deixa pálido:** ele guarda a normal que tem; só a beira da folha se curva.

## A revisão geral do contorno

Uma lista de tudo o que é recortado na vegetação, com foto ampliada de antes e depois, na tela e de longe. A causa pode não ser a mesma em cada uma:

- **Textura com fundo transparente:** junco e ciperácea (`grama_view.ts`), copas (`copa_t3_view.ts`) e folhas caídas (`folhas_chao_view.ts`). Olhar também as pedrinhas (`chao_pedras_view.ts`), que usam o mesmo recorte.
- **Desenho recortado no shader, sem textura:** flores, rasteiras e urze (`grama_view.ts`, `rasteira_view.ts`, `urze_view.ts`).
- **Malha sem recorte:** arbustos, samambaias e troncos (`flora_detalhada.ts`). Se houver linha escura, vem de outro lugar: luz, oclusão ou nitidez.

## O ensaio

[`ensaio.patch`](ensaio.patch) é o código, sobre o commit `3f8905bb` (aplicar nele; a organização muda os arquivos depois, e o lote refaz as peças no código de então); [`captura.mjs`](captura.mjs) tira as fotos. É protótipo: liga por `?est=` no endereço, e a versão final entra fixa, sem isso.

```bash
git apply docs/estudos/contornos-macios/ensaio.patch
(cd web && pnpm exec vite build)
node docs/estudos/contornos-macios/captura.mjs completo \
  "est=sangra,macia,cor,malha,lobo,fina,resto&nit=0" \
  '[{"n":"campo","x":151.5,"z":-52.5,"zoom":0.6}]' 1.75   # grava /tmp/campo_completo.png
```

| peça | o que faz |
|---|---|
| `sangra` | tira o contorno: grama, atlas da beira e das copas |
| `macia` | a beira da lâmina se mistura à cor média do gramado |
| `cor` | cor em manchas largas do mundo, menos variação por tufo |
| `fina` | lâminas mais finas e em maior número no mesmo cartão |
| `lobo` | normal macia e malha arredondada |
| `malha` | tronco e folha de arbusto arredondados |
| `resto` | menos contraste no junco e nas copas |
| `nit=0` | nitidez desligada (troca a escolha anterior do operador, a cheia) |

## O que falta

- **Triângulos:** no campo, de 288 mil para 554 mil; de perto, de 355 mil para 823 mil. Quase tudo é `malha`, sem economia nenhuma. Sem medida no aparelho.
- **Não conferido:** noite, chuva, neve, outros estados e estações, modo Artístico, vento, e se o `CARTAO_CONTORNO` cobre a textura nova. A suíte de testes não rodou com o ensaio aplicado.
- **Ordem proposta**, cada uma num merge que se reverte sozinho: contorno de toda a vegetação; lobo; contraste do junco e das copas; e, se ele quiser, arbustos e troncos.
