# Protocolo de agentes — método de trabalho

> Revisão de 2026-12-04. O [contrato](../AGENTS.md) diz o que vale no
> projeto; aqui fica só o como.

## Começar

1. Confirmar clone e estado: `pwd`, `git status --short`, `git log --oneline -3`.
2. Ler o item do [roadmap](ROADMAP.md) a fazer e só os guias e o código que
   ele toca. Não reler o acervo inteiro.
3. Item aprovado é executado até o fim: implementar, testar, atualizar guia e
   roadmap, commit, push. Perguntar só em decisão de design, gasto ou mudança
   de escopo.

## Executar ou delegar

- Fazer direto o que é pequeno ou depende do contexto da conversa.
- Delegar uma fatia autocontida quando houver independência real ou ganho de
  contexto. O briefing traz: objetivo e aceite, caminhos, invariantes, limites,
  comando de verificação e o retorno esperado.
- **Um escritor por clone por vez.** Leitura pode ser paralela; escrita, não.
  Trabalhador não redelega; correção relacionada volta ao mesmo agente.
- Conferir o diff e a evidência do trabalhador, não só o relato.

## Verificar

| mudança | comando |
|---|---|
| só documentação | `tools/docs.sh` |
| iteração da simulação (em `web/`) | `pnpm exec vitest run tests/<arquivo>.test.ts` |
| tipos (em `web/`) | `pnpm exec tsc --noEmit` |
| fechamento de código | `tools/testes.sh` |
| publicado? | `tools/estado.sh --ci`; log de falha: `node tools/ci-log.mjs <run_id>` |

- O guardião ([docs.mjs](../tools/docs.mjs)) confere links locais, âncoras, o
  mapa documental do contrato e o ponteiro do `CLAUDE.md`. Nada além disso.
- O CI também roda o smoke de navegador (`pnpm run test:e2e`), lento demais
  neste celular: confiar no CI e conferir com `tools/estado.sh --ci`.
- Teste lógico, typecheck e build não provam imagem nem FPS. Mudança visível:
  dizer ao operador o que olhar no aparelho; o item conta como pronto até ele
  relatar um erro.

## Reparar

- Cada tentativa parte de uma hipótese e termina com evidência nova.
- **Teto: 3 tentativas ou 20 minutos no mesmo erro.** Trocar de agente não
  zera o teto. No limite, parar e devolver comando, erro, hipóteses e a
  decisão necessária.
- Falha externa (rede, runner) não pede mudança especulativa de código.

## Git

- `git add <caminhos>` explícitos; nunca `-A`, `.` ou `commit -a`. Conferir o
  diff antes do commit; commits seriais.
- Não usar `checkout`/`reset`/`stash`/`clean`/`restore` para apagar trabalho.
  Mudança alheia ou inesperada: parar e perguntar, não absorver nem descartar.
- Conflito em pull/push: mostrar o trecho e pedir decisão.

## Fechar

- Atualizar o guia do sistema que mudou e marcar o item no roadmap.
- Relatório ao operador em português, bem curto: o que foi feito, como testar
  no celular, próximo passo. Dizer o que não foi verificado.
- Custo só com fonte: tokens medidos por `node ~/.dsh-github/uso.mjs`; sem
  medição, "desconhecido".
