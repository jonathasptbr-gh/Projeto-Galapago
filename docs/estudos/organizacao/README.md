# Organização: padrão de código e de documentos para o jogo crescer

Estado: aberto
Destino: **aprovado pelo operador em 30/12, com exclusividade**: nada novo se cria antes de ele acabar. O padrão que ficar vai ao contrato, ao [protocolo](../../PROTOCOLO-AGENTES.md) e aos guias; a linha da sessão sai daqui quando ela publica, e a pasta, com a última.

O operador quer um padrão que reduza defeitos e deixe o jogo crescer, antes dos trabalhos criativos novos.

## O que a medida diz

*Contado* no git, 14 dias até 30/12: 325 commits de conserto que mexem no código do jogo (pelo título: bug, conserto, correção ou revisão). É aproximado.

| arquivo | linhas | em quantos consertos | por mil linhas |
|---|---|---|---|
| `main.ts` | 5.370 | 132 (41%) | 25 |
| `sim/mapa/grama_chunk.ts` | 1.257 | 23 | 18 |
| `cenario_vivo_view.ts` | 985 | 17 | 17 |
| `agua_relevo_view.ts` | 1.837 | 25 | 14 |
| `mundo_chunks.ts` | 2.976 | 28 | 9 |
| `sim/corpo.ts` | 3.882 | 24 | 6 |
| `sim/mapa/hidrografia.ts` | 5.044 | 24 | 5 |

- **O arquivo central é o ponto fraco:** 218 imports e 116 variáveis soltas. Nem todo conserto nasce ali, mas quase todo sistema novo obriga a mexer nele. É o que não escala.
- **Tamanho sozinho não é defeito:** os rios e o corpo erram menos por linha que a média destes. Dividi-los só pelo tamanho seria risco sem ganho.
- **A sobrevivência antiga** soma ~5.600 linhas nos arquivos próprios, fora o que está no central, nos testes e nos guias.
- **Documentos:** quatro guias estão no teto de linhas, e o guardião confere forma, não verdade.

## O padrão a escrever (sessão 1)

- **Sistema:** todo sistema do jogo tem o mesmo formato (nascer, passo, desenho, troca de janela, gravar, sumir) e se inscreve numa lista ordenada. O arquivo central só percorre a lista.
- **Dono único:** cada estado tem um dono; os outros pedem a ele. Nenhuma variável solta nova no arquivo central.
- **Conteúdo é dado:** animal, elemento e habilidade novos entram por dados e peças, sem mexer nos sistemas.
- **Guardião:** cobra o que for regra (quem pode importar quem, central que não cresce, teste com nome de comportamento). O que não der para cobrar vira pergunta da revisão.
- **Guia:** o mesmo esqueleto em todos (o que é, regras, arquivos, armadilhas, como conferir), um assunto por guia, com teto que caiba.

## As sessões

Uma por lote, cada uma publica sozinha e prova que o jogo ficou igual. As que mexem no `main.ts` são em série. Todas antes do esqueleto, nesta ordem: **1**; **2**; **3 e 8**; **4 e 9**; **7 e 10**; **6 e 5**.

- **Como abrem** (operador): Opus, esforço alto; com ultracode só nas mais arriscadas (**4, 7, 8 e 9**). Ele só liga quando o operador digita a palavra na própria sessão; por isso essas abrem paradas, com o pedido pronto, e esperam o aval dele. As outras começam sozinhas.

| nº | sessão | o que entrega | pronto quando |
|---|---|---|---|
| 1 | **Padrão** | o texto acima fechado com o operador, no contrato e no guardião; o alarme do método por proporção | um caso errado de cada regra é barrado |
| 2 | **Retirada** | saem a opção SOBREVIVÊNCIA e tudo o que só serve a ela; antes, a lista do que o jogo novo aproveita (barra, comer, postura de ameaça). A pausa sai com o relatório, e nada pausa por enquanto (operador) | o jogo é o de hoje com a opção desligada |
| 3 | **Comandos** | ações separadas do gesto, fora do arquivo central | caminho e teclado pedem as mesmas ações, com o mesmo resultado |
| 4 | **Central, parte 1** | laço, criatura, entrada e câmera no formato novo | sistema novo entra sem editar o laço |
| 5 | **Guias** | cada guia conferido contra o código, no mesmo esqueleto; água e criatura divididas por assunto; tetos revistos | cada afirmação errada achada foi corrigida e contada |
| 6 | **Testes** | nome pelo comportamento, índice de regra para teste, repetidos fora | a mesma cobertura, provada por `quebra.mjs` |
| 7 | **Central, parte 2** | água, clima, flora, fauna e medição no formato novo | o central só monta e percorre a lista |
| 8 | **Mundo e grama** | `mundo_chunks.ts`, `grama_chunk.ts` e `cenario_vivo_view.ts` divididos onde os defeitos nascem | mundo e desenho idênticos por hash |
| 9 | **Água** | primeiro a causa comum dos bugs abertos da água, depois a simplificação só onde ela estiver | bugs fechados, sem regressão nas sementes de prova |
| 10 | **Sobras aprovadas** | DS50 e DS51 | o que o [estudo deles](../reaproveitamento/README.md) pede |

- **Rios e corpo:** `hidrografia.ts` só se a sessão 9 apontar; `corpo.ts` se refaz na etapa das formas (E6b), como corpo comum.
- **Os guias por último:** cada sessão corrige o que tocou, e a 5 confere tudo com o código já no lugar. **Acabada a última, abre a E6a.**

## Como saber que deu certo

- **Escala:** medir hoje e depois quantos arquivos se tocam para pôr um sistema, um animal e uma habilidade. A meta do animal novo é só dados, peças e o instinto dele.
- **Defeitos:** a mesma contagem de consertos, 14 dias depois. A meta é o central sair de 41% para menos de 15%.
- **Parar:** se a sessão 4 não diminuir os arquivos tocados por mudança, o formato está errado, e a 7 não abre.

Nenhum padrão garante zero defeito. O que ele garante é que o defeito fique num lugar só e que o guardião barre o tipo que já aconteceu.

## Decidido com o plano

Duas recusas antigas do [guia web](../../guias/web.md#guardião-do-código) reabrem: trava de tamanho no `main.ts` e dividir `mundo_chunks.ts`.
