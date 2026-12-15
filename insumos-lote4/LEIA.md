# Insumos do lote 4 (carregamento ao correr) — só para a sessão do lote 4

Material de trabalho da gerência, levado por este branch porque a sessão nova
não enxerga a máquina da gerência. **Não publicar em `main`.** Os scripts têm
caminhos da máquina antiga (`/tmp/claude-0/...`, `dist`): ajuste antes de rodar.

## Medição da corrida no build 3a4d39c (lote 1)

Celular emulado: CPU 4× mais lenta (THROTTLE=4) e Worker com latência
= ms medido × 4 (FATOR=4), porque a emulação de CPU não freia o Worker.
Relógio virtual de 60 q/s; render por software em 1 de cada 4 quadros (e
sempre no quadro da troca e no seguinte). Rodar com a máquina sem outra carga:
com carga 8–10 o Worker fica 2–5× mais lento e aparecem trocas síncronas falsas.
Tabelas em `tabela-final.txt` (sol a ~45°) e `tabela-hora7.txt` (sol baixo).

| Configuração (celular emulado) | Chunk faltando (foco / 3 u abaixo) | Trocas pré-construídas / síncronas | Adiadas (quadros) | Maior quadro | > 16 / > 33 ms |
|---|---|---|---|---|---|
| reta 5,84, zoom 18,75 | 0/0 | 5/0 | 0 | 87 (troca) | 21 / 9 |
| reta 5,84, zoom 25 | 0/0 | 5/0 | 0 | 77 (troca) | 15 / 6 |
| diagonal 5,84, zoom 18,75 | 0/0 | 9/0 | 2 (23) | 55 (troca) | 22 / 8 |
| diagonal 5,84, zoom 25 | 0/0 | 9/0 | 4 (68) | 69 (troca) | 26 / 10 |
| reta 8,76, zoom 18,75 | 0/0 | 5/0 | 0 | 48 (dados) | 10 / 6 |
| reta 8,76, zoom 25 | 0/0 | 5/0 | 2 (35) | 62 (dados) | 14 / 6 |
| diagonal 8,76, zoom 18,75 | 0/0 | 9/0 | 5 (115) | 63 (troca) | 22 / 4 |
| **diagonal 8,76, zoom 25** | **90/101** | **4/1 (3,1 s)** | 5 (380) | **3135 (síncrona)** | 14 / 7 |

Desktop sem freio: 0 faltando e 0 síncronas nas 8 configurações.

Causas dos quadros lentos no celular (8 rodadas, 5.552 quadros):

| Causa | > 16 ms | > 33 ms | Medida |
|---|---|---|---|
| Quadro da troca | 51 | 31 | mediana 34 ms, máx 87; herança mediana 15, máx 50 (45–57% da troca); copas e fogo mediana 6, máx 20 |
| Fase dados (1º quadro) | 67 | 22 | 15–62 ms: é o **construtor da `Superficie`** (15–54 ms no celular), não o `Mundo.criar` (≤ 2,2 ms) |
| Etapa de montagem (`passo`) | 5 | 0 | máx 9–19 ms com orçamento de 5 |
| Descarte | 2 | 0 | máx 14 ms (orçamento 2) |
| Laço comum | 19 | 3 | — |

- No Worker, a grama é 61–91% do tempo do pedido de 5 chunks.
- O Worker fica ocioso 20–51% do tempo no celular: o pedido seguinte só sai
  depois da troca. Na diagonal, as trocas em x e em z ficam a 40–58 quadros uma
  da outra e a latência é de 50–100 quadros, então a 2ª troca adia.
- A síncrona de 3,1 s: com a troca pendente o corpo cruza outro gatilho, o alvo
  muda, a janela quase pronta é descartada e o pedido cresce de 9 para 13 e 16
  chunks (0,8–1,1 s por pedido); a troca cai no caminho síncrono (16 chunks:
  cena 2,4 s, mapa 0,63 s). Um chunk síncrono custa ~150 ms de cena no celular.
- Sombra faltando na borda: 0 casos, nem com o sol a 13,6° à frente (7h).

## Plano do lote 4, já decidido pela gerência com o operador

| Item | Decisão |
|---|---|
| Fila por chunk com prioridade pelo tempo até a tela (guardar o preparado por chunk, sem depender de qual janela é o alvo) | fazer, prioridade 1 |
| Pedir a próxima região assim que a resposta anterior chega (previsão de canto), sem esperar a troca | fazer, prioridade 1 (1 Worker) |
| Tirar do quadro da troca a herança, as copas e o fogo | fazer |
| Construtor da `Superficie` (exposição, cobertura de copa por texel) no Worker, como o banhado do M-L6, ou fatiado por linhas | fazer |
| Montagem síncrona de UM chunk como último recurso (em vez da janela inteira) | fazer, junto com a fila |
| Janela de ~30 quadros ruins logo depois da troca (registro do operador: 23/30 e 14/30 quadros > 16 ms) | medir a causa; testar a reserva `OTIM.subirGramaNaMontagem` (lote 2, desligada) e o primeiro desenho dos chunks novos |
| 2 Workers | não agora (o M-L3 mediu 2–3 Workers mais lentos que 1; o gargalo é espera) |
| Anel de sombra + splat 112 (C5, C15) | adiar: 0 casos medidos |
| `MARGEM_JANELA` | não mexer |

Prova pedida: corrida com 0 quadros "faltando", 0 síncronas e 0 adiamentos na
diagonal 8,76 / zoom 25 no celular emulado; quadro da troca abaixo de 16 ms
na mediana; nenhuma etapa da montagem acima do orçamento; captura 1 quadro
antes e 1 depois da troca. Datas de captura com folhagem T3:
`G.tempo.pularPara({ estacao: 0, diaDaEstacao: 9, hora: H })`.

## Registro do operador (S24 Ultra, ALTA, build do lote 2)

fps 38, p95 33,4 ms (o quadro oscila entre 60 e 30 fps pela vsync: está no
limite de 16,7 ms). Duas trocas em ~1 min com o lobo em idle: preparo 15/20
quadros engasgados, pós-troca 23/30 e 14/30. Travadas isoladas de 66–100 ms
com o streaming parado ('pronto') aos 17, 21, 32, 33 e 38 s, causa
desconhecida (fora do escopo do lote 4; um registro detalhado de desempenho
está sendo feito na gerência e vai ajudar a separar).
