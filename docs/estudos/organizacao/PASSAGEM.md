# Passagem da sessão 1 (Padrão), Parte 2

Papel: trabalho. Continua a sessão 1 de `docs/estudos/organizacao/README.md` depois do sim do operador (o que ele aprovou vem no pedido). Opus, esforço alto, com ultracode; nunca o Fable, nem em agente de dentro do workflow.

**Aprovado pelo operador em 30/12** ("Aprovo tudo, pode aplicar o padrão"), nos quatro pontos do resumo:

1. as três trocas do contrato (`proposta.md` §7) e o guia novo de até 80 linhas;
2. o guardião comparando com a última versão estável, no lugar do número escrito à mão; aumentar a dívida é decisão dele, menos em conserto de defeito, que vai no relatório;
3. o alarme por proporção: amarelo em 25%, vermelho em 33%;
4. a meta de 41% para menos de 15% sai; entram metade dos defeitos de esquecimento e dois donos, e no máximo 1 em 20 consertos repetindo a mesma pergunta (§8). A terceira medida do §8, arquivos por conserto, não foi mostrada a ele: só informa.

**Onde está:** o material vive no ramo `claude/organizacao-1-material`, que não vai ao `main`. Trabalhar num ramo novo a partir de `origin/main`. Ler primeiro `proposta.md`.

**Passos**

1. Escrever os tipos da v2 (§1 a §3) e compilar com eles os papéis de fogo, água e fauna (`prototipo/papel/`). O que não couber se conserta no texto antes de virar guia.
2. Guia `docs/guias/sistema.md` (≤80 linhas), as três trocas do contrato (§7), a pergunta 8 no protocolo e as duas recusas que saem de `docs/guias/web.md`.
3. Guardião: levar `prototipo/guardiao/` para `tools/`, ajustado à tabela do §5, com um caso errado e um certo por regra. Os caminhos fixos do protótipo saem. Clone raso: falhar pedindo `git fetch --unshallow --tags origin`. Conferir que o CI de push só de documentação (sem `node_modules`) segue passando.
4. `tools/reavaliar.mjs` por proporção (§6), com teste.
5. Plano: linha de base, régua e metas (§8) e o que as sessões 2, 4 e 7 precisam (§9), no teto de 100 linhas; tirar a linha 1 da tabela.
6. `tools/testes.sh enxuto`, revisão por agente que não escreveu, `git push origin HEAD:main` num comando sozinho, `tools/estado.sh --ci`, relatório e aviso à gerência.

**Limites:** o código do jogo não muda. Tudo o que muda no contrato já tem de estar no sim do operador. Não criar PR.

**Não verificado:** a v2 inteira compilada junta; o guardião no CI de verdade; o número da regra ESTADO com a escrita em `window` somada; imagem e FPS (nada do jogo mudou).
