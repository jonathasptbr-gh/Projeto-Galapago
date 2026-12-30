# Padrão de sistema — proposta v2 (sessão 1, à espera do sim do operador)

Material de passagem: vive só no ramo e **não vai ao `main`**. A sessão que aplicar o transforma em guia, contrato e guardião, e apaga este arquivo e a pasta `prototipo/`.

A v1 foi provada no papel com fogo, água e fauna e atacada por outros cinco leitores. A v2 junta os consertos. As partes foram compiladas ou medidas em separado; **a v2 inteira ainda não foi compilada junta**: é o primeiro passo da Parte 2.

## 1. Sistema

Até três arquivos: a regra pura em `sim/`, o desenho em `*_view.ts` e a **ligação** em `web/src/sistemas/<nome>.ts`. Um sistema é um estado e um ritmo, não um assunto: se o `Pick` passa de 10 campos, dividir (a água são três: grade, contato e desenho). Quem divide estado que muda no quadro é um só, com vários momentos (a fauna).

```ts
export function criarFlores(jogo: Pick<Jogo, 'janela' | 'chao'>) {
  const alturas = new Map<string, number>();      // o estado: ninguém de fora alcança
  return {
    mudou: { janela: () => alturas.clear(), relevo: (a) => { /* … */ }, salto: 'relê a cada uso', queimada: 'nada guarda do mundo', copas: 'nada guarda do mundo', lajes: 'nada guarda do mundo' },
    passo(q: Quadro): void { /* … */ },
  } satisfies Sistema & Record<string, unknown>;  // sem anotar o retorno: senão recusa `passo` (TS2353)
}
```

- **Um aviso obrigatório, `mudou`**, respondido por tipo: `janela` (andou: antes e agora), `salto` (ela apareceu em outro lugar), `relevo`, `queimada` (e rebrota), `copas`, `lajes`. Cada resposta é uma função ou um motivo de lista fechada: `'nada guarda do mundo'` ou `'relê a cada uso'`. Frase livre não serve: `''` compila. Tipo novo (a água que seca, na E6i) faz o compilador perguntar a todos.
- **Só quem precisa:** `preparar` (a parte dele na janela seguinte, uma etapa por quadro), `rebase` (quem ainda guarda px locais), `aquecer(raiz)` (boot, chunk novo, troca de MODO), `tela`, `save: { gravar, ler }` (sempre o par).
- **A fábrica só guarda `jogo`** e lê dele dentro das funções, porque nasce antes do mundo. Não desestruturar `jogo` nem `jogo.janela`: a referência envelhece.
- Número que muda todo quadro mora num objeto (`const s = { acc: 0 }`), não num `let` solto, que gera lixo.

## 2. A lista (`sistemas/lista.ts`)

- `nascerCasca()` (tela, entrada, câmera, HUD, medição) e `nascerMundo(jogo)`, com a janela pronta: o jogo já nasce em dois tempos.
- `quadro(q)`: **uma chamada por linha**, na ordem de hoje, com `fase(F.x)` entre elas. Sem `let`, `if` nem conta. O que um passa a outro no quadro vai por argumento (`const eventos = corpo.passo(q)`): fora de ordem, não compila.
- O streaming é um sistema com as linhas dele no meio (janela, descarte, refeitos, preparo, refeitos, descarte). Ao laço ficam relógio, saídas antecipadas, render e fechamento da medição.
- `q` = `{ real, dt, tempo, calendario, agora }`: segundos reais; com a câmera lenta; soma de `dt`; segundos do calendário; relógio do navegador. Um objeto só, reescrito, que ninguém guarda. **Sem pausa**: a única de hoje sai com a SOBREVIVÊNCIA (sessão 2) e volta com o primeiro caso.
- Estágios fixos foram recusados: escondem a ordem dentro do estágio e nenhum erro de ordem aparece.

## 3. Dono único

- Só o sistema muda o próprio estado. Os outros **perguntam** (`fogo.queimando(x, z)`) ou **pedem** (`fogo.acender(célula)`). Campo `readonly` ajuda, mas não segura.
- **Pedido fica na fila do dono, que a esvazia depois de o último leitor dele passar.** Nunca no fim do quadro: o abalo de cratera, fogo e água nasce depois dos bichos e só vale no quadro seguinte. (Era o erro que derrubava a v1.)
- **A janela** (`jogo.janela`) é o que troca junto: origem, mapa, mundo, superfície, água, fogo. Cada parte só é mudada pelo seu sistema. Refaz-se da semente e nunca vai ao save. A cena fica fora.
- **`jogo.mudancas`** é o que o jogo fez ao mundo (hoje, as edições de relevo): metros, dado puro, vai ao save, não troca com a janela.
- **`jogo.chao`**: cada pergunta tem nome e uma resposta só (chão, leito, lâmina desenhada, topo com laje, apoio dela, dá pé para X, esconde X de Y, chama fere X). Conta em `sim/`, com teste. Juntar duas perguntas é mudar o jogo.
- **Corpos** (para a E6b): um sistema é dono de muitos; cada um tem id fixo, e o jogador é um id. O corpo só muda por pedido, dado puro em metros de mundo, venha do dedo, do teclado, do instinto ou de outro aparelho. O fato diz quem e onde. Agora só não se escreve nada que suponha um corpo só.

## 4. Conteúdo é dado

- **Animal:** um bloco em `dados/` e as peças dele juntas: `sim/animais/<codigo>.ts` (instinto, golpes) e `animais/<codigo>.ts` (forma, voz), com uma linha em cada índice `Record<Codigo, …>`. Um teste confere cada bloco de dados (campos e vocabulário), porque a conversão de tipo do JSON não acusa.
- **Habilidade:** código próprio, fora do animal, porque outro corpo pode usá-la. A regra em `sim/` recebe quem usa (porte e posição, nunca a espécie) e pede aos donos; o efeito visual só lê.
- O sistema pergunta por uma qualidade (voa, nada), não pelo nome do bicho.

## 5. Guardião

**Só desce, sem número escrito à mão.** Mede a árvore de agora e a da última `estavel-*` com as mesmas regras, e antes do push também o ponto do `main` de onde o lote saiu. Subiu o total de uma regra: reprova e aponta o caso novo. O número escrito daria conflito em 46 das 116 junções reais desde 16/12, e os lotes 3 e 8, 4 e 9, 7 e 10 rodam juntos. Subir exige `Divida-sobe: REGRA n motivo` no commit, e é decisão do operador; para consertar defeito a sessão pode, e diz no relatório. `git revert` só avisa.

| regra | o que conta | hoje |
|---|---|---|
| CENTRAL | no topo do `main.ts`: nomes de valor, campos de objeto literal, instruções soltas | 697 |
| ESTADO | estado solto no topo de outro arquivo de `web/src` fora de `sim/`, e escrita em `window` | 97 + 1 |
| DONO | escrita em campo de objeto importado, também por apelido | 84 |
| CICLO | importações de valor entre arquivos do mesmo círculo | 56 |
| LEQUE | arquivos que importam mais de 30 outros do jogo (barra um segundo central) | 6 |
| ESPECIE | comparação com nome de bicho, pelas chaves `especies` de `dados/` | 97 |
| TESTE | título que começa por código de lote; arquivo de teste com código no nome | 1.024 |

- **Tamanho do `main.ts`:** único número escrito, por ter folga: 4.150 linhas de código sem comentário nem vazia (hoje 4.100).
- **SISTEMA**, sem dívida desde o primeiro arquivo: sem estado no topo (tabela fixa leva `as const`); outro sistema só por `import type`; nada escreve no que veio de `jogo`, nem com outro nome; todo momento devolvido é chamado; `lista.ts` só cria e chama.
- **Ficam para depois:** MUNDO (só o dono de `jogo.chao` importa as contas cruas) e TELA, na sessão 4, quando os donos existirem; seção de guia sem `Conferir`, na 5.
- **Pergunta 8 da revisão, Lugar:** o estado novo tem dono, ou só mudou de arquivo? O que este passo lê já foi escrito neste quadro ou é do anterior? O próximo animal entraria sem tocar neste arquivo?

O protótipo (`prototipo/guardiao/`) conta ainda GLOBAL e TEXTO à parte e LEQUE por excesso (242): ajustar para a tabela acima.

## 6. Alarme do método

Retrabalho = commits que tocam `web/src`, sem merges nem "Lote N da revisão", cujo título diz bug, conserto, correção, corrige, refaz, desfaz, reverte ou traz código de bug (`B12`), sobre todos os commits do mesmo tipo. "Revisão" não conta: achado consertado antes de publicar é o método funcionando. Hoje dá 19% em 14 dias; o pior ponto de dezembro foi 22%. **Amarelo a partir de 25%, vermelho a partir de 33%**; com menos de 10 commits, não julga. O limite antigo (6) já vive estourado: 22 casam, e só 2 são retrabalho.

## 7. O que muda no contrato (fica em 90 linhas)

1. §O produto, linha "Código em `web/`", no fim: "Dados de design em `dados/`: animal, elemento e habilidade novos entram por ali e por peças próprias, sem mexer nos sistemas."
2. §Regras do código, "Duas camadas", acrescenta: "A ligação é um arquivo por sistema (formato, com link para o guia de sistema), o único que muda o próprio estado; o `main.ts` não ganha estado nem regra." (conferido numa cópia: 90 linhas, `docs.mjs` sem erro)
3. Mapa, guias: "sistema (≤80)".

Fora do contrato: a pergunta 8 no protocolo; em `docs/guias/web.md`, §Guardião do código, saem de "Já recusados" a trava de tamanho do `main.ts` e a divisão de `mundo_chunks.ts`.

## 8. Linha de base e régua (vai ao plano)

- **Sistema:** mediana de 6,5 arquivos do jogo, com o `main.ts` em 12 de 12. **Animal:** caçador 3 de código e 1 de dado (5 com botão); microfauna 3 e 1; cenário 2 e 1 ou 2. **Habilidade:** 8 e 2.
- **Régua:** pôr um conteúdo fictício, editar até compilar e contar à parte dado, arquivo novo, linha de índice e **arquivo de sistema editado** (a meta é zero no último). Refazer a base logo depois da sessão 2, que a muda sozinha.
- **Sessão 4 mede** sistema fictício, habilidade fictícia e um segundo corpo mandado por roteiro; microfauna e cenário só mudam na 7.
- **A meta "41% para menos de 15%" mede movimento, não defeito:** o `main.ts` está em 40% dos consertos e em 43% dos outros commits, e a conta cai só de mover código. Dos 132, 77 são defeito de verdade. Proposta, 14 dias depois: esquecimento e dois donos, de 27 em 77 para a metade; a mesma pergunta consertada de novo, de 16 em 77 para 1 em 20; arquivos por conserto, mediana de 4 para 3.
- **Quanto o formato pega** (leitura dos agentes, opinião): entre 18% e 30% dos 77 defeitos. O ganho maior é o de escala.

## 9. Para as sessões 2, 4 e 7

- **Sessão 2:** a única pausa do jogo sai com a SOBREVIVÊNCIA (`main.ts`, `sobrevivencia.pausado()`). Perguntar ao operador se algo no jogo novo pausa.
- **Meio migrado:** `jogo` é um objeto só. O que ainda é do central entra como leitura viva (`get chuva() { return climaAgora?.chuva ?? 0; }`); migrar troca essa linha.
- **Mover:** o bloco vira função no lugar onde está, e só depois muda de arquivo. O teste que lê o texto do trecho vira antes teste de comportamento, verde no código velho. Nome e ordem mudam em outro lote.
- **Atrasos de um quadro que ficam:** o fogo lê água, tiros e janela deste quadro, e clima, vento, neve e câmera do anterior; o abalo de cratera, fogo e água chega aos bichos no quadro seguinte.
- **Prova de jogo igual** (`prototipo/igual/`): dois builds no mesmo navegador, relógio e sorteio fixos, comparando quadro a quadro o que vai à placa de vídeo e o estado. O laço cortado em 18 linhas deu 0 de 150 quadros diferentes em dois roteiros. Ela é cega a quase toda troca de linhas vizinhas (acusou 3 de 17): precisa de roteiros mais ricos e de um teste que trave a ordem. Os caminhos nos scripts são os do rascunho original.
- **Ordem da 4:** o laço em linhas; `jogo` e `jogo.chao`; `syncViews` partido; câmera; entrada; criatura. **Da 7:** som; clima e vento; chão; flora; fogo; fauna; água; tela e sombra; save; medição; por último, o coordenador e o boot.
