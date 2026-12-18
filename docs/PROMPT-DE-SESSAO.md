# Modelo de prompt para sessão nova

> Artefato de passagem, não documentação do produto: o modelo mora aqui para
> não depender de memória nem de arquivo solto na máquina. O prompt preenchido é
> **efêmero** (pode ficar fora do clone, ex. `~/workspace/estudos/<frente>/`)
> e não vira diário.
>
> Quando usar: o [protocolo](PROTOCOLO-AGENTES.md) pede continuar em sessão
> nova (~120 chamadas de ferramenta) ou o operador abre outra conversa para o
> mesmo item. Preencher o esqueleto abaixo e seguir o **encerramento de ciclo**
> do protocolo (na nuvem: perguntar antes ao operador; com o sinal verde, abrir
> a sessão nova com o prompt e ela arquiva esta;
> fora dela: bloco de uma linha `Leia <caminho> e execute-o.`).

## O que o prompt precisa ter

1. **Objetivo e estado medido** — item do [roadmap](ROADMAP.md), o que já está
   feito e publicado (SHA, CI verde), decisões já tomadas pelo operador e o que
   **não** presumir. Número vem de `tools/estado.sh --ci`, nunca de memória.
2. **Leitura mínima** — contrato, seções do protocolo, guia, linhas do roadmap
   e os arquivos de código exatos; dizer o que **não** ler (acervo inteiro,
   histórico, auditorias).
3. **Armadilhas já achadas** — o que custou tempo e por quê, em uma linha cada.
4. **Verificação** — comando do gate e o que é evidência (teste, build,
   captura); o que não foi verificado.
5. **Fechamento** — commit, push, `tools/estado.sh --ci`, relatório curto com o
   link do jogo para o operador testar no celular.

## Esqueleto

```md
# Projeto Galápago — <item> (sessão nova)

## Objetivo e estado

Clone: <caminho> (proot: /root/workspaces/Projeto-Galapago; nuvem:
/home/user/Projeto-Galapago), branch main.
Executar somente **<item>** do [roadmap](<.../docs/ROADMAP.md#âncora>):
<uma frase do que é o resultado aceitável>.
Decisão já tomada pelo operador: <design/escopo>. O que não presumir: <...>.
Estado medido (data): HEAD <sha>, site serve <sha>, CI <verde/vermelho>,
árvore <limpa/suja>. Confirmar de novo; medição anterior não é verificação.

## Ler só o pertinente

- [Contrato](<.../AGENTS.md>) e [protocolo](<.../docs/PROTOCOLO-AGENTES.md>)
  nas seções Verificar, Reparar e Fechar.
- [Guia <sistema>](<...>): seções <A..>.
- [<arquivo>.ts](<...>): <o que olhar>.
- Não ler: histórico, auditorias, acervo inteiro.

## Armadilhas

- <o que quebrou, causa e contorno>

## Verificação e fechamento

- Gate: `tools/testes.sh`. Publicado: `tools/estado.sh --ci`.
- Todo teste que o operador vai fazer ganha um botão em MEDIÇÃO E TESTES, no
  mesmo commit (força, liga/desliga, comparação); parâmetro só na URL não
  basta. O relatório diz o nome do botão.
- Relatório curto, com o link https://jonathasptbr-gh.github.io/Projeto-Galapago/
  para testar no celular; dizer o que não foi verificado.
- Sessão aberta pela gerência: o relatório vai **só** por `send_message` a
  `@parent`, em formato seco (SHA, CI, versão, o que mudou, números, teste
  guiado, não verificado), sem prosa para o operador; no chat da sessão, uma
  linha só ("relatório enviado à gerência"). A gerência traduz para o operador.
```

## Regras

- Uma sessão fecha **um** item; não abrir sessão sozinho nem pedir ao operador
  para mexer no repositório.
- O prompt não repete o contrato: aponta para o trecho, com âncora.
- Não colar token, caminho de credencial com valor nem dado pessoal.
- Se o item mudou no roadmap, o prompt descreve o estado atual do clone, não o
  plano antigo.
