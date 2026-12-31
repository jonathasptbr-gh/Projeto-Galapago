# Organização: padrão de código e de documentos para o jogo crescer

Estado: aberto
Destino: o padrão está no [guia de sistema](../../guias/sistema.md), que o guardião cobra; a pasta sai com a última sessão.

O código novo e os testes seguem o padrão, o antigo [migra](../../guias/sistema.md#migrar-um-sistema-antigo) quando um item do jogo o refizer, e o que o jogo novo aproveita da sobrevivência está no [núcleo](../../conceito/nucleo.md), na seção de cada etapa. Falta:

| nº | sessão | o que entrega | pronto quando |
|---|---|---|---|
| 5 | **Guias** | faltam flora e desenho: conferidos contra o código, no mesmo esqueleto, com tetos revistos | cada afirmação errada achada foi corrigida e contada |

- **O esqueleto do guia** é o que é, regras, arquivos, armadilhas, como conferir; um assunto por guia, com teto que caiba.
- **Como saber que deu certo** (operador), 14 dias depois: dos 77 consertos que eram defeito de verdade, 27 eram esquecimento ou dois donos (meta: a metade) e 16 repetiam a mesma pergunta (meta: 1 em 20). As contas, em 14 e 28/01, são de `tools/reavaliar.sh --registro`.
