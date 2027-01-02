# Pedra solta

A pedra que sai do lugar: o lobo a leva, arrasta ou só puxa, e o bisão a empurra e joga (operador). O golpe está nos [golpes](golpes.md), e a força do bisão, na [força](forca.md).

## Qual sai e quanto pesa

Arquivos: `sim/pedra_solta.ts`, `sim/fecho_convexo.ts`, `sistemas/pedras.ts`, `pedras_view.ts`, `barreiras.ts`

- **Sai a de prefixo `PREFIXO_PEDRA.solta`.** Rocha de outra forma, e a encravada na parede (`solta` no plano), estão presas no chão. A [pedrinha da trilha](render.md#chão-de-pedras) é outra coisa: rola com o passo.
- **O peso sai do tamanho** (`pesoDaPedra`). A mais leve que `SEIXO_KG`, boca nenhuma procura.
- **Lobo** (`carrega`, em `golpes.json`): até `ergue` ele a tira do chão e anda para a frente; até `maximo`, [arrasta de costas](golpes.md#o-que-se-arrasta-de-costas); acima, puxa sem levar. Sem o dedo apontá-la, ela perde para bicho e tronco (`PEDRA_POR_ULTIMO`).
- **Bisão** (`empurra.pedra_kg`, em `corpos.json`): da mais leve ele passa por cima; a mais pesada o para, como rocha.

**Conferir:** ⚙ › MEDIÇÃO E TESTES › **BICHOS, TRONCO, ÁRVORES E PEDRAS PARA OS GOLPES**, que alterna o tronco, três árvores, já caindo, e as três pedras, na medida da força do animal; testes `pedra_solta` e `arrasto_lobo`.

## Como anda e onde fica

- **Arrasta ou rola pela forma e pela ladeira:** a chata arrasta, a redonda tomba por cima da beira, e na descida rola até o chão a segurar. É o casco da malha dela, por cima do chão em todos os pontos, e por isso não o fura.
- **O bisão encosta a testa na face dela,** no contorno visto de cima (`entrou`), e ela vai reto enquanto o meio está na largura da testa.
- **Nada atravessa nada:** árvore, pedra, tronco, degrau, borda da janela e o corpo do jogador a param (`barreiras.ts`, a mesma conta do tronco). Sem saída, prende, e o animal a contorna.
- **Onde para, volta a ser o que era:** barra, sustenta quem sobe, marca a água e faz sombra; de onde saiu, tudo isso some. Enquanto anda, está fora das listas da janela (`porPedras`), que só mudam ao sair e ao parar.
- **O que se apoiava nela** vem junto: outra pedra cai, e o tronco se deita de novo (`reapoiar`).
- **Na água, afunda** até o leito. Quem nada larga a que arrasta.
- **Fica até o jogo fechar.** Na edição do relevo, assenta no chão novo.
- **O desenho** é a malha dela com a tinta dela, fechada por baixo; as camadas da rocha e a marca da água vão com ela, porque o shader as lê do lugar em que nasceu. As do mapa são uma malha só por chunk, e a que saiu some dos índices (`esconderPedras`), de novo quando o chunk volta.

**Armadilhas:**

- A lista das que mudaram vem antes da do mapa (`daqui`): na outra ordem, um golpe acertava a mesma pedra duas vezes.
- Na boca, o chão embaixo dela passa do apoio de quem a leva, com o pulo, no máximo `SOBE_COM_ELA_M`: sem isso, ela subia o paredão sozinha.
- A que só balança fica onde está (`BALANCA_S`).
- A empurrada já andou no quadro (`tocada`); o passo livre não a move de novo.

**Conferir:** testes `pedra_solta` e `sistema_troncos`.
