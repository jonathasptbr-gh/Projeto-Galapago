# Pull request — opcional

> O PR **não** é gate: a aprovação é do operador, no chat. Um PR só roda a
> verificação do [workflow Web](workflows/web.yml) (sem publicar). Método em
> [PROTOCOLO-AGENTES](../docs/PROTOCOLO-AGENTES.md).

## O que muda

<!-- uma frase: o que o operador VÊ ou FAZ de diferente (ou "nada visível") -->

## Critério de aceite

- [ ] <!-- observável no aparelho, ex.: "o traço não some ao trocar a janela" -->

## Preservação

- [ ] Nenhuma função, mecânica, asset ou qualidade visual removida/reduzida
- [ ] Regra de jogo nova está em `web/src/sim/` e tem teste

## Prova

- [ ] `tools/testes.sh` verde (guardião + testes + build)
- [ ] Mudança visível conferida no aparelho **ou** pendência dita ao operador
- [ ] Sem chave/segredo no diff

## Risco e reversão

- Risco: <!-- baixo/médio/alto + o que pode quebrar -->
- Reversão: `git revert` do commit + novo push em `main` (republica o anterior)

## Custo

- Serviços pagos ou com token (Sketchfab etc.): <!-- nenhuma / N gerações -->
