# Água — estudo do visual e da fluidez

> Estudo pedido pelo operador em 2026-12-10, **antes** de implementar. Não é
> código pronto nem autorização: o operador escolhe direção e opções abaixo e
> só então as etapas entram no [roadmap](../ROADMAP.md#água--visual-e-fluidez).
> O que existe hoje está no [guia da água](../guias/agua.md). Escopo: aparência
> e movimento da água; hidrografia, travessia e simulação não mudam.

## Diagnóstico (captura do jogo publicado, semente 42, lago do início)

O que se vê e de onde vem no código:

| problema | causa |
|---|---|
| **sem contorno**: a beira é um borrão claro | o alfa da lâmina cai a zero com a profundidade na margem ([`geometriaAguaInterior`](../../web/src/terreno_relevo_view.ts), [`materialAguaRasa`](../../web/src/agua_relevo_view.ts)); a "espuma" é só um clareamento macio nessa rampa |
| **água leitosa e chapada**, sem ver o fundo | Lambert com cor turquesa quase opaca; nenhuma onda tem amplitude visível |
| **bolinhas em grade** sobre o lago | a cintilação é o produto de dois senos: gera uma malha regular de pontos, não brilho de sol |
| **sem reflexo** de árvore, tronco ou criatura | só uma mistura com uma cor lisa de céu (Fresnel); não existe imagem refletida |
| **sem brilho de sol** perceptível | especular `pow(…, 42)` sobre normais quase planas e com peso 0,18 |
| **rio em canal reto** entrando no lago | confirmado na A1: traçado da hidrografia (o meandro zera na foz), não recorte por chunk; revisão na A5 |
| **franja verde-néon em degraus** na margem | cor saturada e borda serrilhada na margem; causa a confirmar (grama, umidade ou peso de material) |
| **tronco flutuando sem efeito** | nada marca o contato de objetos com a água |
| **rio sem correnteza** | a direção do fluxo existe (`aguaFixaEm(...).direcao`) mas o desenho não a usa |

Também: a lâmina é transparente sem escrita de profundidade (ordem de
desenho frágil). O pós-processo já tem a textura de profundidade da cena
([`render.ts`](../../web/src/render.ts)), o que abre caminho para borda e
reflexo por tela sem malha nova.

## Escolha do operador (2026-12-10)

Direção **3 — cristalino**, reflexo **R2** (por tela) e brilho **B2**
(trilha do sol). É a combinação mais cara: a refração fica só no ALTA;
o reflexo por tela é reduzido no MÉDIA e só céu no BAIXA. Na A3 o operador
escolheu nitidez **0,8 (nítido)** ([implementação e limites](../guias/agua.md#reflexo-por-tela-a3));
na A4, brilho **0,45 (discreto)**
([implementação](../guias/agua.md#ondas-e-reflexo-do-sol-e-da-lua-a4)). Etapas A1–A6 no
[roadmap](../ROADMAP.md#água--visual-e-fluidez).

## Três direções de estilo (escolher uma)

O mundo é "low poly pintado com luz de ilustração" ([estilo](estilo.md));
as três combinam com ele em graus diferentes. Buscas com vídeo para avaliar:

1. **Toon nítido** — cores chapadas em 2–3 faixas de profundidade, linha
   branca de espuma bem desenhada na margem e em volta de pedras/troncos,
   estrelinhas de brilho. Mais barato, mais legível no celular.
   Referências: *Zelda: The Wind Waker*, *A Short Hike*, *Bad North*,
   *Animal Crossing: New Horizons* (rios).
   - [A Short Hike — água](https://www.youtube.com/results?search_query=a+short+hike+water+shader)
   - [Wind Waker — água e espuma](https://www.youtube.com/results?search_query=wind+waker+water+foam+style)
   - [Bad North — ilhas e espuma](https://www.youtube.com/results?search_query=bad+north+gameplay+islands)
   - [Animal Crossing NH — rios](https://www.youtube.com/results?search_query=animal+crossing+new+horizons+river+waterfall)
2. **Low poly pintado** *(a mais próxima do jogo hoje)* — gradiente macio
   raso→fundo com o leito aparecendo no raso, contorno de espuma desenhado
   mas irregular, reflexo suave e borrado das árvores, trilha de brilho do
   sol. Custo médio.
   Referências: *Tiny Glade*, *Dorfromantik*, *Alba: A Wildlife Adventure*,
   *Tunic*.
   - [Tiny Glade — água](https://www.youtube.com/results?search_query=tiny+glade+water+river)
   - [Dorfromantik — rios e lagos](https://www.youtube.com/results?search_query=dorfromantik+river+lake)
   - [Alba — costa e lagos](https://www.youtube.com/results?search_query=alba+a+wildlife+adventure+gameplay)
   - [Tunic — água](https://www.youtube.com/results?search_query=tunic+game+water+shore)
3. **Cristalino semi-realista** — transparência forte, refração do fundo,
   cáusticas, reflexo nítido, Fresnel marcado e reflexo do sol "de vidro".
   O mais caro; exige perfil ALTA para tudo e cortes no BAIXA.
   Referências: *Zelda: Breath of the Wild*, *Genshin Impact*, *Sea of Thieves*.
   - [Breath of the Wild — lagos](https://www.youtube.com/results?search_query=breath+of+the+wild+lake+water+reflection)
   - [Genshin Impact — água](https://www.youtube.com/results?search_query=genshin+impact+water+reflection+lake)
   - [Sea of Thieves — água](https://www.youtube.com/results?search_query=sea+of+thieves+water+rendering)

## Peças (a direção define o "jeito"; o operador pode cortar peças)

- **C — Contorno definido.** Calcular a *distância até a margem* por vértice
  (CPU, por chunk, determinística) e usá-la no shader: água inteira até a
  beira, linha de espuma desenhada (nítida no toon, quebrada no pintado),
  faixa de terra molhada escura no chão no lugar do verde-néon. Anéis de
  espuma em volta de pedra, tronco e criatura dentro d'água.
- **P — Profundidade.** Faixas (toon) ou gradiente (pintado) raso→fundo com o
  leito visível no raso; cáusticas animadas no fundo raso (opcional).
- **R — Reflexo** (escolher nível):
  - R0: céu pintado com horizonte e cor da hora (barato; melhora o de hoje).
  - R1: reflexo planar em baixa resolução **só nos lagos** (árvores, tronco,
    criatura, céu), borrado no pintado. Uma renderização extra e parcial da
    cena; desligado no BAIXA. Rios descem a encosta e ficam com R0.
  - R2: reflexo por tela (usa a profundidade do pós-processo): reflete só o
    que está na tela e falha na borda da imagem; caro por pixel no celular.
- **B — Brilho "cristal" do sol** (combináveis):
  - B1: estrelinhas de 4 pontas que piscam (toon, *Animal Crossing*/*Wind Waker*).
  - B2: trilha de cintilação na direção do sol, dourada/vermelha no nascer e
    pôr, prateada da lua à noite (*Tiny Glade*/*Sea of Thieves*).
- **F — Fluidez.** Correnteza no rio seguindo `direcao`, com velocidade pela
  declividade e água branca nas corredeiras; lago calmo com marolas lentas;
  anéis de chuva; rastro e anéis quando a criatura anda na água.
- **E — Estados.** Noite, chuva, neve, outono e pântano conferidos; lama e
  água parada mais turva no pântano (prepara o item 1 e a F3).

## Correções que valem para qualquer direção

Bolinhas em grade, canal reto do rio, franja verde-néon serrilhada, água
leitosa e lâmina sem escrita de profundidade. Entram na primeira etapa.

## Riscos e limites

- Celular: a cena tem ~460–550 chamadas de desenho e ~0,8–1,2 M triângulos
  (captura de 2026-12-10); toda peça nova entra nos perfis ALTA/MÉDIA/BAIXA
  ([`qualidade.ts`](../../web/src/qualidade.ts)). Captura não mede FPS: o
  operador confere `?debug=1` no aparelho.
- A captura por software não mostra bem brilho e movimento; o acerto fino
  pede rodadas de vídeo/olho no celular.
- Sem gasto externo (texturas pagas, APIs) sem autorização.
