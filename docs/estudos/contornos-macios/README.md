# Contornos macios: sem contorno escuro, grama em massa e arestas arredondadas

Estado: aberto
Destino: vira o visual padrão (operador). Quando entrar no jogo, o feito vai à [flora](../../guias/flora.md), ao [desenho](../../guias/render.md) e à [arte](../../guias/arte.md), e esta pasta sai.

O gramado lia como muitas lâminas recortadas, e o lobo e as plantas, como facetas. O operador quer um conjunto mais homogêneo e macio, perto de um jogo de referência com a grama em massa.

## Decidido pelo operador

- **O contorno escuro sai de toda a vegetação**, numa revisão geral, planta por planta, e não só da beira e das copas.
- **A grama é a da coluna COMPLETO** das imagens desta pasta (`fina`, `macia`, `cor` e `nit=0`): não soma triângulos. O resto também segue essa coluna, menos o arredondamento. Vira o padrão, sem opção de voltar.
- **O chão tem a cor da grama de cima**, junto com a grama nova: um furo no gramado não pode parecer terra exposta.
- **Barro e caminho chegam à grama em degradê**, só onde há grama na borda ([como](#o-chão-da-cor-da-grama)).
- **O arredondamento é leve**, menos agressivo que o do ensaio, nos arbustos e nos troncos (o lobo já está [no jogo](../../guias/arte.md#aparência-da-criatura)): primeiro só a normal macia, que não soma triângulos; depois, no máximo uma divisão, só no que está perto e onde a quina aparece.
- No ensaio, a não repetir: 16 triângulos no lugar de cada um, no lobo e na folha de arbusto, e até 4 no tronco.
- **No Artístico**, a grama e a suavização podem entrar, sempre mais simples em triângulos, formas e contornos. Não precisa ser neste lote: o ajuste próprio dele vem na [revisão do modo](../../conceito/estilo.md#cortes-do-modo-artístico).
- O desempenho se resolve à parte, conforme a necessidade.
- **Quando:** ao lado do fim da organização (operador, 31/12) e antes do esqueleto do jogo novo (item CM1 do [roadmap](../../ROADMAP.md#agora)).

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

## O chão da cor da grama

- **Por que o furo aparece:** chão e grama só dividem as manchas quentes e frias (`estilo_chao.ts`). A cor de base do chão vem do vértice, e a da grama, da estação (`uGramaA` e `uGramaB`).
- **Caminho:** onde a máscara diz grama, o chão usa `corMediaDaGrama` (`grama_view.ts`), na altura da base da lâmina. É uma conta só para os dois, então acompanha estação, mancha e bosque.
- **Bordas:** clareira de terra, trilha da mata e da montanha, barro e margem passam da cor da terra à da grama numa faixa irregular, que segue a máscara. Terra sem grama ao lado fica como é.
- **Não muda:** o desenho da terra no miolo, a densidade da grama e o que cobre o chão (neve, queimada, folha seca, umidade).
- **Provar:** foto com a grama escondida e com ela, no mesmo lugar, nas quatro estações, no sol e na sombra, no Natural e no Artístico. O operador vê uma imagem de um lugar só antes de o ajuste se espalhar.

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
| `malha` | tronco e folha de arbusto arredondados |
| `resto` | menos contraste no junco e nas copas |
| `nit=0` | nitidez desligada (troca a escolha anterior do operador, a cheia) |

## O que falta

- **Terra à vista:** com a lâmina fina, o chão aparece um pouco mais em alguns pontos de sombra. Fechar sem reduzir a densidade.
- **Custo da grama nova por pixel:** a conta de cor cresce um pouco; sem medida no aparelho.
- **Triângulos do ensaio, a não repetir:** no campo, de 288 mil para 554 mil; de perto, de 355 mil para 823 mil. Quase tudo é `malha`, sem economia nenhuma. Sem medida no aparelho.
- **Não conferido:** noite, chuva, neve, outros estados e estações, modo Artístico, vento, e se o `CARTAO_CONTORNO` cobre a textura nova. A suíte de testes não rodou com o ensaio aplicado.
- **Ordem proposta**, cada uma num merge que se reverte sozinho: contorno de toda a vegetação; grama e a cor do chão sob ela; bordas da terra; contraste do junco e das copas; arbustos e troncos, com os triângulos de antes e depois no relatório.
