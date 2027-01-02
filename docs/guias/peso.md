# Peso do corpo

O animal grande não gira no próprio eixo, demora a pegar e a largar a corrida, e cada pata fica onde pousou (operador).

É capacidade do animal: `curva` e `inercia` nas medidas e `passagem_m_s` na forma, em [`corpos.json`](../../dados/corpos.json). Hoje só o bisão as tem; sem elas, o corpo vira no lugar, chega à velocidade na hora e troca de marcha de uma vez.

## Curva e inércia

Arquivos: `sim/peso_corpo.ts`

- **Arco:** o raio é `raio_m` e mais `por_m_s` a cada m/s. Ele mira a linha mais adiante quanto maior o raio: abre na quina e volta a ela. Correndo, a curva fechada também o freia.
- **A garupa vem atrás:** o corpo gira pelo que anda (`garupa_m`), então quem entra na curva primeiro é a cabeça.
- **Parado,** para ir para outro lado, dá passos curtos em volta (`parado_m`, `parado_graus_s`).
- **O arco cede:** encolhe até caber entre as árvores, na beira da água funda e no paredão; na meia-volta que a água funda barra de um lado, vai pelo outro; se nenhum passa, ele vira como der.
- **Colado num tronco,** se escorregar o levaria de costas, ele quase para e se vira (`inverteu`).
- **Sem arco:** na ponte, na travessia, no ar e enquanto contorna algo, vira como os outros, mas o corpo nunca de estalo (`GIRA_MAIS`). No aperto ele não passa do trote.
- **Inércia:** acima do trote, ganha `pega_m_s2` e perde `freia_m_s2`. Solto o dedo na corrida, anda ainda uns 3 m, com o corpo baixo (`freia`); andando, para logo. Antes da água funda ele para.
- **Fim do caminho:** correndo, freia antes e para nele. Com uma quina fechada bem no fim, para a até 0,8 m dele, sem voltar. Com o dedo ainda no traço ele não freia antes: o fim ainda pode andar.

O `Corpo` liga as peças: `_arco` e `_acompanhar` no rumo, `_comPeso` na velocidade, `_noAperto` no que as desliga.

**Conferir:** ⚙ › TELEPORTE › **MATA**, com o bisão, no caminho e no joystick; `peso` e `forca_bisao`.

## Patas

Arquivos: `corpos/passos.ts`

- **Passo de quatro tempos,** como o boi: traseira esquerda, dianteira esquerda, traseira direita, dianteira direita, com duas ou três no chão. É o andar normal dele. Os pares só batem quase juntos no galope.
- **Passagem** (`passagem_m_s`): entre as duas velocidades, o tempo de cada pata, a passada e o corpo vão de uma marcha à outra sem trocar de pose.
- **A pata presa** fica no lugar do mundo em que pousou, também na curva e freando. A que sobe mira onde o corpo vai estar. A que ele deixou longe demais (`DEIXADA_M`) se adianta num passo curto.
- **Parado,** a que ficou fora do lugar volta a ele, uma de cada vez.
- **O corpo acompanha:** na curva, cabeça e peito viram para dentro; freando, a garupa senta.

**Conferir:** `peso` e `bisao`.

## Cascos no chão

Arquivos: `sim/cascos.ts`, `sim/casco_relevo.ts`, `sistemas/cascos.ts`, `cascos_view.ts`
Dados: `cascos.json`

- **Cada pata que pousa** deixa um buraco do tamanho do `casco` (`corpos.json`), fundo pelo peso e pelo chão: leve andando, mais fundo correndo ou freando e mais ainda empurrando (`jeitos`, operador).
- **Na pedra e no chão de rocha, nenhum** (operador), nem encostado (`chaoDoCasco`); sob neve também não. **No fundo da água, o do que se vê lá** (operador; `comFundo`): lama no lodo e na folha, terra na areia e nas plantas, cascalho no rio.
- **Sulco, só da pata que desliza** (operador): quem a faz deslizar avisa `cascos.deslizar` ([`Deslize`](../../web/src/sim/cascos.ts)) a cada quadro, na derrapagem e na frenagem. Derrapando no lugar, ela torna ao mesmo. Ainda ninguém avisa: falta a [tração](../conceito/combate.md#o-bisão-é-pesado-decidido-pelo-operador).
- **O chão não muda:** um quadrado por marca, numa chamada, e o relevo sai no fragmento. Some com as horas, antes na chuva (submerso, não). Cabem `max`, e à parte `leves` de quem anda. **A grama fica inteira** (operador): o cartão dela passa de 1 m, e tirar o que nasce no buraco abre falha.

**Conferir:** testes `cascos` e `sistema_cascos`.

## Trocar

- **Curva mais aberta:** `por_m_s`, correndo; `raio_m`, andando. **Frenagem mais longa:** `freia_m_s2` menor.
- **Outro animal pesado:** os blocos `curva` e `inercia`. A pata presa vale para toda forma de quatro patas (`quatro`).
- **Velocidade do andar e passada andam juntas:** com `passada_m` curta demais para o `trote`, as patas correm; longa demais, a perna não alcança e a pata escorrega.

**Conferir:** `peso`, `bisao` e `pnpm exec tsc --noEmit`.

**Armadilhas:**

- O rumo do corpo e o do passo são dois: quem pergunta para onde ele olha lê `olhar`, que atrasa na curva.
- A velocidade do pulo não entra na inércia: o pulo guarda a de antes dele.
- A testa não empurra o que já o parou: junto da pedra, ele não sairia mais.
