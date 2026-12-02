# Sessões no mesmo clone — um escritor

> **Regra atual · 2026-12-02.** Sessões no mesmo clone compartilham árvore,
> HEAD e índice, não contexto. O [PROTOCOLO](<PROTOCOLO-AGENTES.md>) é a fonte
> do método; este guia trata apenas da posse da escrita e da entrega.

## Antes de tocar

Confirme o clone e o estado, sem alterar configuração global:

```bash
pwd
git status --short
git log --oneline -3
```

O briefing identifica o caminho absoluto do clone, o único escritor e o lote
permitido. Não inferir diretório pelo nome do projeto; não acessar outros
workspaces ou configurações pessoais por conveniência. Se houver problema de
ownership, investigar o caminho/dono em vez de liberar todos os repositórios.

## Posse e passagem de controle

- **Um escritor por clone por vez**, inclusive gerente. Enquanto um trabalhador
  escreve, os demais só leem; nem arquivos diferentes autorizam duas escritas.
- Leitura paralela só quando independente e útil. Nenhum leitor corrige arquivo,
  formata, instala, atualiza lockfile ou executa comando com escrita concorrente
  sem transferir o controle. Verificadores podem criar temporários/artefatos;
  combinar sua execução com o escritor.
- Na entrega: informar HEAD inicial, arquivos alterados, evidência, limites e
  estado do índice/árvore; encerrar a própria escrita. O responsável recebe o
  controle explicitamente antes de revisar/corrigir ou entregar outro lote.
- Mudança inesperada ou alheia: parar a escrita afetada e consultar o responsável;
  não sobrescrever, descartar ou absorver silenciosamente.

## Git só no escopo autorizado

- Editar não implica commit, e commit não implica push. Só quem recebeu essa
  permissão integra/publica. O gerente pode receber e commitar o lote entregue
  pelo trabalhador, após conferir o diff e assumir o controle; não mistura
  alterações alheias não entregues.
- `git add <caminhos>` explícitos; nunca `git add -A`, `git add .` ou
  `git commit -a`. Antes do commit, conferir diff e staged. Commits e publicação
  são seriais, de um lote estável por vez; seguir os gates do
  [PROTOCOLO](<PROTOCOLO-AGENTES.md#verificações-proporcionais>), não o rito APK.
- Não usar `checkout`/`reset`/`stash`/`clean`/`restore` para apagar trabalho sem
  pedido explícito. Conflito em pull/merge/push: mostrar arquivo/trecho e pedir
  decisão, não escolher um lado automaticamente.
- Antes de push autorizado, conferir estado e lote integrado; não publicar
  trabalho ainda em edição. CI/deploy seguem o [guia web](<WEB.md>).

## Como conferir

O diff (ou `git show --stat`, se houve commit autorizado) só contém o lote
entregue; mudanças anteriores continuam intactas; o próximo escritor sabe o
que foi e o que não foi provado. Não é necessário abrir nova sessão para cada
correção relacionada nem um relatório extra além do handoff do protocolo.
