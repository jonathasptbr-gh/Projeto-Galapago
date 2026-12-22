# Confiabilidade — como o código fica limpo sem outra revisão

Estado: aberto
Destino: [protocolo](../../PROTOCOLO-AGENTES.md), [contrato](../../../AGENTS.md) e o gate; aprovado, cada lote vira linha do [roadmap](../../ROADMAP.md).

Nada foi mudado no código nem no método: o plano espera o operador. Quatro agentes que não o escreveram tentaram derrubá-lo; o que caiu já saiu daqui.

## Em resumo

- **Causa mais comum:** mudou-se um lado e não se procurou o outro. O caminho novo entra e ficam o velho, a cópia, o comentário ou o botão.
- **Por que ficou:** nenhuma máquina conferia, e quase nenhuma regra escrita falava disso.
- **O que a máquina resolve:** barra por inteiro 1 em cada 5 achados e aponta parte de mais 1 em cada 10. Quase nenhum bug.
- **O que mais rende:** dar ao revisor perguntas certas. No teste cego, ele passou de 3 para 14 acertos em 20.
- **Perdeu-se no chat:** a revisão já tinha proposto um guardião do código. A pergunta ficou sem registro, e a própria limpeza criou sobras novas.

## Decisões para o operador

| # | decisão | opções | recomendada |
|---|---|---|---|
| 1 | Plano, com uma ferramenta nova gratuita (knip, não vai ao jogo) | **a** os 3 lotes, cerca de US$ 85 a 190 · **b** só o lote 1, US$ 14 a 27 · **c** nada | **a** |
| 2 | Quem revisa cada lote | **a** agentes da própria sessão, antes de publicar, como na limpeza · **b** sessão separada, como está escrito | **a** |
| 3 | Quem abre sessões | **a** a gerência, até o número do §Agora; sem número, só o operador · **b** só o operador | **a** |
| 4 | Limite de ~120 chamadas por sessão | **a** sai; fica "uma sessão, um lote" · **b** fica | **a** |
| 5 | Varredura de prova, um mês depois do lote 3 | **a** uma vez, até US$ 50, e só repete se achar o que o resto deixou passar · **b** não | **a** |

Basta responder "todas as recomendadas" ou "1a 2a…". Sem resposta, nada muda. Na decisão 3, o número de hoje é 4.

## O que deixou cada tipo entrar

Amostra sistemática de 52 dos 370 achados, rastreada no git. As datas são medidas; a causa é leitura do commit.

| tipo | achados | rastreados | por que entrou e ficou |
|---|---|---|---|
| código morto | 101 | 8 | o compilador não acusa função exportada, e o teste conta como uso |
| cópias e redundância | 92 | 12 | o original existia em 7 dos 12; vários copiaram sabendo ("o mesmo de…") |
| desperdício | 49 | 6 | os testes provam o resultado, não o custo |
| chaves decididas | 44 | 8 | a decisão foi anotada, e nada obrigava a tirar o outro caminho |
| comentários falsos | 43 | 8 | o código mudou e ninguém releu o texto; 2 já nasceram falsos |
| bugs | 40 | 10 | havia teste, faltava o caso: crescer, trocar de janela, 120 fps |

- Em 13 dos 28 casos de bug, custo e cópia, um lado mudou e o outro não foi varrido.
- O mesmo erro volta: posição esquecida na troca de janela apareceu 4 vezes, uma delas seis horas depois do conserto anterior.
- O papel de revisor nasceu 9 horas antes da revisão. Só 2 dos 28 passaram por ele, e nenhum foi apontado.

## O que as ferramentas pegam

Rodadas na árvore de antes da limpeza e na de hoje.

| regra | pega dos achados | alarme falso hoje | tempo |
|---|---|---|---|
| função que nada no jogo usa (knip) | 45 dos 101 mortos, 20 por inteiro | 0 em 62 | ~5 s |
| chave de otimização que ninguém troca | mais 8 mortos e 8 chaves | 1, isentável | ~5 s |
| cópia: forma, corpo ou constante igual | ~34 dos 92, estimado | lista inicial de ~40 | ~5 s |
| comentário solto; botão citado que não existe | 13 dos 43, metade em parte | não medido em separado | ~6 s |
| teste que não confere nada | 0; achou um vivo hoje | 0 na metade medida | 0 |
| simulação pura (sem tela nem sorteio solto) | 0: só previne | 2 usos a isentar | ~1 s |

- **Reprovados:** ESLint e Biome acertam 2 de 190 achados, com milhares de alarmes. Uma opção mais rígida do TypeScript dá 6.935 erros; não conferimos se apontaria bug.
- **Nenhuma pega:** número errado em comentário, decisão só falada, a mesma conta escrita de outro jeito, custo por quadro e quase todo bug.
- As regras foram ajustadas vendo os achados; em código novo devem acertar menos.

## Testes

- **Simulação forte, desenho fraco:** de erros plantados, a simulação pegou 17 de 26; o desenho em TypeScript, 3 de 24.
- **`main.ts` não tem teste que o execute:** 9 testes só leem o texto dele. Ali estavam 4 dos 14 bugs médios.
- **Teste que não podia falhar:** dos 13 achados em testes, a maioria nasceu vazia. Dedução: ninguém os viu falhar antes do commit.
- **Correções da limpeza:** 22 dos 23 bugs do jogo ganharam teste que falha sem a correção; em 7 deles a prova é só de texto ou de nome.
- **Tamanho:** o gate leva 3 min 31 s e está bom. Falta teste no desenho e em `main.ts`, não no total.
- **CI:** 117 execuções vermelhas na história e um só episódio de bug do jogo. A contagem fixa de etapas do TESTE DE GPU sozinha deu 18.

## Revisor

Teste cego: 10 commits antigos com defeito conhecido, cada um revisto 2 vezes com cada lista, pelo mesmo modelo. Só a lista mudou.

| lista | acertos em 20 | defeitos distintos, de 10 |
|---|---|---|
| a de hoje ("regressões, testes que provam…") | 3 | 2 |
| perguntas fixas, primeira versão | 14 | 9 |

- **Alarme falso:** 31 dos 69 achados foram conferidos. Nenhum era falso; 2 eram exagerados.
- **As listas se completam:** cada uma viu cinco defeitos de comportamento que a outra não viu. Por isso a [lista final](#perguntas-do-revisor) soma a pergunta 1. Essa versão final não foi testada.
- **Viés:** as perguntas foram escritas conhecendo os tipos de defeito. O ganho em lote novo deve ser menor.
- **Separado ou interno:** os casos não dizem qual é melhor; mudam junto o modelo, o momento e o tipo de lote. O interno é o que roda de fato e revisa antes de publicar.

## Método e papéis

- **Regra sem conferência não segura:** o teto de 120 chamadas foi passado em 8 de 14 sessões. O revisor separado nunca rodou depois de virar regra.
- **Tamanho da sessão:** a amostra não mostra relação com retrabalho, e é pequena demais para negar.
- **O retrabalho veio do celular:** peixe invisível e água quebrada passaram por mais de 2.400 testes. Nada daqui evita isso; o olho do operador continua necessário.
- **Gerência:** ajuda ao virar relato em lote. O peso é o roadmap: na semana mais cheia, 388 de 804 commits só mexeram nele, boa parte dela. Proposta: um commit por rodada.
- **Direção:** faltou evidência para mudar. Fica como está.

## Estrutura de arquivos

- **Não mover pastas nem dividir `corpo.ts`, `hidrografia.ts` ou `mundo_chunks.ts`:** têm menos achados por linha que a média do código, e mover quebra guias, importações e histórico.
- **`main.ts` é a exceção**, com 47 % dos commits e 4 bugs médios, todos de estado que um caminho esqueceu de atualizar.
- **Mesmo assim, sem lote próprio:** o miolo dos gestos já está fora e testado. Restam ~95 linhas, presas a variáveis do resto do arquivo, e o risco é no controle do jogo.
- A parte do toque sai quando o LR2 ou o B67 passar por ali.

## O plano

Uma sessão por lote, em ordem. Preço pela referência medida na limpeza: US$ 14 a 27 em lote de texto, 35 a 80 em lote de código.

### Lote 1 — Método e revisor (só texto)

- **Entra:** as perguntas do revisor; "sobra vista vira linha no roadmap ou descarte com motivo, antes de fechar"; "procurar antes de escrever; se é privado, exportar; quem extrai migra os usos".
- **Sai:** o revisor como sessão e papel, as 120 chamadas, "até o fim da limpeza" e a passagem que contradiz "trabalho não abre sessão".
- **Princípio:** o que o gate cobra não se escreve no contrato; a mensagem de erro ensina.
- **Aceite:** menos regras de lembrança do que hoje, contadas antes e depois. **Prova:** `tools/docs.sh`.

### Lote 2 — Guardião do código: sobras e chaves

- **Primeiro:** a contagem do TESTE DE GPU sai da lista do código. É a mudança mais barata do plano.
- **Regras no gate:** função morta, chave que ninguém troca, comentário solto, botão citado que não existe, simulação pura.
- **Chave com decisão aberta** (3 ou 4 hoje) cita o bug ou item do roadmap. Se a linha sumiu, o guardião dos docs reprova: ela sai no commit que tira a chave.
- **Exceções:** marca com motivo na própria função. O total tem teto, como o dos docs: subir aparece no diff.
- **Antes de ligar:** tirar as 9 sobras sem leitor e os comentários falsos de hoje.
- **Aceite:** gate verde e no máximo 20 s a mais. **Prova:** cada regra tem um caso que passa, um que falha e pega o caso original na árvore antiga.

### Lote 3 — Cópias e testes que provam

- **Cópias:** o erro diz o dono ("use smoothstep de sim/rng"). O mesmo script lista o que os utilitários oferecem. Constante de hash repetida é só aviso.
- **Testes:** todo teste confere algo; consertar o do vento, que hoje não confere nada. Todo campo de posição do corpo é testado na troca de janela.
- **Script "quebra e vê":** estraga as linhas do diff e mostra ao revisor o que nenhum teste percebeu. Em correção de bug, desfaz a correção e exige o teste vermelho.
- **Aceite:** as cópias verdadeiras de hoje saem ou ganham motivo, com no máximo 10 s a mais no gate.
- **Prova:** o detector acusa a cópia que a própria limpeza criou.

## Perguntas do revisor

Agentes que não escreveram o código, antes de publicar. Recebem o diff, a linha do item e as perguntas; não a conclusão do autor.

1. **Funciona?** O pedido vale no caso vizinho: duas coisas juntas, dedo ainda na tela, outra semente? Executar.
2. **Irmãos:** quem mais lê, guarda, copia, limpa, desloca ou redimensiona o que mudou? Qual ficou de fora?
3. **Prova:** que mudança faz cada teste novo falhar? Ele exige o que o guia diz?
4. **Já existe?** Procurar pela constante e pela forma, não só pelo nome.
5. **Sobra:** o que perdeu o último uso no jogo? Que opção não pode mais ter outro valor?
6. **Custo:** o que passou a rodar por quadro, por troca de janela ou na suíte?
7. **Texto:** comentário e guia dos arquivos tocados ainda são verdade?

O defeito que já existia vem à parte e vira linha. Código mudado depois da revisão pede nova olhada.

## Como saber, daqui a um mês

- **Todo dia, sem ninguém:** o gate reprova sobra nova, e o teto das exceções não sobe sem aparecer.
- **A varredura de prova:** as áreas que mais mudaram, revisadas por inteiro, com quem tente derrubar cada achado. A revisão completa custou US$ 289; esta tem teto de 50.
- **Está limpo se** ela achar bem menos que os 3 achados por mil linhas da revisão, e nenhum tipo que o gate devia barrar.
- **Sinal ruim:** o mesmo erro volta. Troca-se a regra que falhou, em vez de somar outra.

## O que não vale a pena

- ESLint, Biome e TypeScript mais rígido.
- Quebrar a suíte inteira de propósito: perto de uma hora por 60 erros. Só nas linhas que mudaram.
- Obrigar toda chave a apontar uma linha do roadmap: só 4 de 39 têm linha própria, e uma linha genérica serviria para o resto.
- Trava no tamanho do `main.ts`: teria parado 211 commits. A das variáveis soltas, 61.
- Índice de utilitários escrito à mão: envelhece.

## Defeitos vivos achados no caminho

Nenhum está no roadmap; a gerência decide o destino. Provados em Node, sem imagem nem aparelho, salvo os marcados.

- **Esbarrão falso:** correndo em volta de pedra com árvore perto, ela para e perde o caminho sem tocar na árvore.
- **Caminho volta sozinho:** bate na árvore com o dedo ainda desenhando, e no quadro seguinte segue andando.
- A batida balança também a árvore vizinha, se os troncos estão a menos de 0,9 m.
- Conífera solta folha laranja no outono, e um teste exige isso.
- Árvore queimada que sai de cena pode voltar queimada depois de o fogo a dar como viva (a saída de cena foi simulada).
- Pássaro volta a pousar no ar depois que a cratera tira a árvore.
- Depois de um aterro, as folhas caem até o chão antigo.
- Flor fica no ar por ~0,2 s depois da cratera.
- O botão CORRER CONTRA ÁRVORE aceita um corredor cortado por tronco (visto no commit antigo; hoje, só lido).
- Vagalumes e outros pontos crescem com a imagem reduzida, no modo Artístico (só lido no código).

Outras sobras sem registro: a proposta de um canal de teste separado do jogo publicado; a área guardada da sombra sem teste que a prenda; a guarda das preferências que não vê chamada em duas linhas.

## Limites

- 318 achados não foram rastreados. Os totais por ferramenta juntam tabelas de agentes diferentes, com julgamento.
- São 10 casos repetidos, não 20 independentes, e parte dos clones trazia a lista da revisão. Nenhum revisor leu ali a resposta de um caso seu.
- As regras existem como protótipo fora do repositório; o tempo no gate é estimativa.
- Jeitos de contornar conhecidos: método morto em classe, função pendurada nos ganchos de depuração e chave com etapa inventada. Ficam para o revisor.
