# Sombra — o mapa do sol e o que o barateia

Que área o mapa cobre, o que se desenha nele e quando ele se refaz. O resto do quadro está no [desenho](render.md); a luz da noite, no [clima](clima.md).

## O mapa e a caixa

Arquivos: `sombra_tela.ts`, `sombra_cache.ts`, `sombra_blocos.ts`, `sombra_juntas.ts`, `sombra_e*.ts`, `sombra_indexada.ts`, `sombra_a*.ts`, `sombra_chao.ts`, `sombra_contorno.ts`, `sombra_faixa.ts`, `sombra_mistura.ts`, `caixa_sombra.ts`, `copa_sombra_simples.ts`

O mapa tem a densidade de 4096 no NATURAL (regra do operador) e a de 2048 no [ARTÍSTICO](render.md#modo-artístico) (`ladoDoMapaDeSombra`). **A caixa** ([`caixa_sombra.ts`](../../web/src/caixa_sombra.ts), `caixaSombraPelaTela`) sai da pegada da vista no aspecto real da tela, com giro e sol livres, em volta do centro da tela.

- O texel no mundo é fixo, e o mapa cresce com a caixa: quem a dimensiona é a vista íntima. São duas faixas de zoom (`FAIXAS_SOMBRA`), com sobreposição contra o vaivém da pinça: a caixa única redesenharia o mapa maior em todo zoom.
- **A caixa anda** (`passoDaCaixa`): com topo ou chão além de `ALTURA_ACIMA` e `ALTURA_ABAIXO`, a vista passa do mapa de um lado e sobra mapa do outro. Ela vai, em texels inteiros, até caber o lido e mais `FOLGA_BORDA_U`. Vista maior que o mapa: só até a borda dela, e andando redesenha.
- **Os dois mapas ficam vivos:** o da outra faixa nasce no boot e a troca só aponta `shadow.map` para ele. Girar o aparelho ou mudar a janela refaz na hora o mapa em uso; o da outra faixa, só com a tela assentada.
- Profundidade de 16 bits (`sombraD16`; a câmera é ortográfica, e o degrau fica bem abaixo do `bias`) e sem cor, que ninguém lia ([`sombra_alvo.ts`](../../web/src/sombra_alvo.ts) a tira do alvo do three). Quem não recorta por alfa compila um fragmento vazio (`sombraFragmentoVazio`).

**Grade de texels** (`encaixeTexel`): a câmera da sombra anda até meio texel (mais o passo inteiro da caixa) para uma âncora perto do foco cair num canto. Andando, a borda da sombra não cintila (escolha do operador).

**Conferir:** testes `caixa_sombra` (a caixa cabe o que a vista lê), `sombra_encaixe` (a grade de texels) e `qualidade` (o lado do mapa em cada MODO).

## O que entra no passe

Quem decide é [`sombra_tela.ts`](../../web/src/sombra_tela.ts).

- **Corte pela vista:** no passe inteiro (sem mapa guardado), fica fora o objeto cuja sombra, varrida no sentido da luz, não alcança o volume da câmera.
  - Com o mapa preso ao mundo esse corte não vale, porque a vista vai andar: cortam a tesoura e o contorno. O rastro para no chão mais baixo que a vista enxerga (`rastroAteOChao`); com sol rasante ou fora do chão montado, vai até o fundo da câmera da sombra.
- **Chão** ([`sombra_chao.ts`](../../web/src/sombra_chao.ts)): o passe desenha o avesso do chão, então o chunk sem nenhum triângulo de costas para o sol não grava nada e sai; conta o maior declive em 32 rumos contra o sol do redesenho, com 2° de folga.
- **Tesoura** (`tesouraSombra`, `corteNaTesoura`): o passe limpa o mapa inteiro e desenha só no retângulo que a vista pode ler; a malha inteira fora dele sai.
- **Contorno** ([`sombra_contorno.ts`](../../web/src/sombra_contorno.ts), `contornoSombra`): a vista lê um polígono com cerca de metade desse retângulo. Ele vira até 6 planos paralelos à luz, e a malha ou a instância que não o alcança sai. A malha junta (moitas da beira, pedras da água) vai em fatias ([`sombra_faixa.ts`](../../web/src/sombra_faixa.ts)).
  - Vale no mapa guardado e, sem folga, no passe sem ele. Da copa que ele atravessa, sai no vértice cada cartão inteiro fora (`CORTE_NO_VERTICE`; a cortina do salgueiro fica).
  - Sai também quem está depois da vista, além de um lado dela que a luz atravessa para fora (`fecharDepoisDaVista`): a sombra se afasta da tela. O mapa fica incompleto nos dois casos: quem passar a ler a sombra de um ponto fora da tela tem de alargá-los.
- **Blocos** (`blocosSombra`): cada 2×2 chunks tem, por malha de flora, pedra do chão, terreno e moita da beira ([`sombra_juntas.ts`](../../web/src/sombra_juntas.ts)), uma só de sombra, usada quando as chamadas poupadas pagam os triângulos a mais. O que muda se remonta depois do passe (`ORCAMENTO_MS`).
- **Gêmea indexada** (`sombraIndexada`): a flora de triângulos soltos leva no passe uma cópia indexada do que o programa lê, sem a folha caída (`folha_caida.ts`; na tela também). O passe lê a lista por chunk (`tipoProjetor`; `blocoSombra` e `sombraDinamica` se marcam antes de entrar na cena).
- **Copa simples** ([`copa_sombra_simples.ts`](../../web/src/copa_sombra_simples.ts)): um cartão de ramo em cada `RAMOS_POR_CARTAO`, maior e puxado para o centro, com o mesmo recorte do atlas. Miolo e cortinas do salgueiro ficam inteiros. Fixa e aprovada: a sombra continua rendada.
- Com sol ou sombra em intensidade 0 e os feixes sem ler o mapa, o passe inteiro é pulado. Quantas amostras cada material lê está em `sombra_amostras.ts`: a grama, as folhas e as pedras do chão leem uma (o comparador já filtra 2×2); o resto, as 5 do PCF.

**Conferir:** testes `sombra_passe`, `sombra_contorno`, `corte_da_sombra`, `sombra_rastro_chao`, `sombra_chao`, `sombra_blocos`, `sombra_juntas`, `sombra_indexada`, `copa_sombra_simples` e `sombra_t3_rendada`.

## Mapa guardado

`cacheSombra`, em [`sombra_cache.ts`](../../web/src/sombra_cache.ts): o mapa sem o lobo fica guardado e só o retângulo dele se redesenha (o remendo).

- **Dois mapas que se misturam** ([`sombra_mistura.ts`](../../web/src/sombra_mistura.ts), `sombraMisturada`; operador): a cada ~0,13 s nasce um, se algo pede, e até o seguinte o peso passa do de antes a ele. A sombra anda sem salto, um pouco atrás do sol. O relógio é o tempo, não o quadro.
  - **Quem pede:** o sol (`ATRASO_MAX_PX`), um uniforme da profundidade, a cena da região, a vista perto da borda. Todos esperam o relógio. A conferência da cena vai no meio do intervalo, longe do quadro que desenha: a mudança que ninguém avisa entra em até ~0,25 s.
    Com o sol pedindo mapa atrás de mapa, só um em cada `MAPAS_POR_MEDIDA` confere (~0,6 s).
  - **Na hora, sem mistura** (`cacheSombra.secos`): a vista que sai do mapa novo, o sol que salta, a troca de mapa, o `invalidarSombra` sem objeto e o de antes que deixa de cobrir a vista, se o salto passar de `SALTO_MAX_PX`.
  - **A vista que sai não salta a sombra** (`naLuzDaTela`): o mapa nasce com a luz na direção em que a sombra aparecia, e o seguinte, no relógio, traz o sol de agora.
    O do corte da árvore nasce igual. Girando rápido, a vista sai de novo antes disso: sobra um salto menor, com mais de 8 mapas por segundo.
  - **Vista maior que o mapa** (cachoeira, cume): o foco que anda até `TOLERANCIA_BORDA_U` espera o relógio. Chão além do fundo do mapa (`fundoDemais`) não conta: refazê-lo não ajuda.
  - **Quem lê:** `shadow.map` é o novo, e `MISTURA_DA_SOMBRA` traz o de antes. As leituras são as de um mapa só, repartidas: 5 no material, 1 na grama, os 4 passos dos feixes. A luz da noite, no vértice, lê os dois. O lobo se redesenha nos que pesam, sem olhar os outros projetores (`encherLista`).
  - Cada mapa traz o par dele (`parDoMapa`), criado no boot: ~204 MB nas duas faixas de zoom.
- **Altura da sombra:** mede-se por pedaço da malha contra o chão em células ([`sombra_altura.ts`](../../web/src/sombra_altura.ts)); a do chunk se adianta na montagem dele (`adiantarMedida`), e a assinatura do redesenho não mede nenhuma.
- **Remendo:** cada raiz dinâmica tem o seu pedaço, e os que se cruzam se juntam (`repartirReserva`): o lobo longe da árvore que tomba não estica nada.
  - A reserva passa de `RESERVA` a `RESERVA_MAX` quando pedem; além disso, o mapa se refaz todo quadro. A instanciada que muda de forma mantém a própria `boundingBox`: pela esfera, o pedaço seria muito maior.
- **Relógio acelerado:** mapa inteiro todo quadro, sem conferir. Com `sombraMisturada` desligada, também com sol baixo, uniforme andando ou sol que num quadro passa do atraso (ele se confere de novo a cada `SONDA_SOL` quadros).
- **Quem muda a sombra avisa:** uniforme novo de profundidade entra em `vigiarNaSombra`; troca que a cena não mostra chama `invalidarSombra`.
- **O que se mexe todo quadro** (o lobo, a árvore que tomba) leva `userData.sombraDinamica` e vai pelo remendo, cortado no mapa. O vento não entra: a sombra da flora não balança.
- O e2e `sombra_teto.spec.mjs` compara cada mapa guardado, texel a texel, com o redesenho completo na pose dele (dentro do contorno; só falta quem está depois da vista), e na tela, de dia, se grama, material e feixes acham o mapa que pesa (a luz da noite: `noite_lua.test.ts`).
- **Preso ao mundo** (`sombraPresaAoMundo`): com o foco andando, o mapa fica na pose em que nasceu e cobre o contorno da vista com `FOLGA_MISTURA_U` em volta. Pede `cacheSombra`, `tesouraSombra` e `corteNaTesoura` ligadas. Sem a mistura, com o sol lento, cresce por faixas (`FOLGA_MUNDO_U`).

**Conferir:** ⚙ › TELEPORTE › MOMENTOS › **PÔR DO SOL**; testes `sombra_cache` e `sombra_altura`. Com o ACELERADOR acima de 1× a mistura não roda. `__GALAPAGO__.cacheSombra` conta redesenhos, remendos e motivos.

## Troca de janela

Com sol baixo, a sombra longa da faixa nova surgiria de uma vez no meio da tela. Quem a esmaece é [`sombra_esmaecer.ts`](../../web/src/sombra_esmaecer.ts).

- A flora e a sombra das moitas da faixa que entra vão ao passe com um material que descarta parte dos texels numa grade de Bayer, até `ESMAECER.duracaoS`, e só a partir do primeiro nível, porque no zero nenhum texel passa; a faixa que sai se apaga no mesmo tempo, num grupo só da camada de sombra.
- Boot e teleporte chegam inteiros. Durante a transição os níveis da grade (`NIVEIS_ESMAECER`) entram no próximo mapa da mistura, e só se o que esmaece cai na região dele; os blocos do chunk que esmaece dão lugar aos originais.

**Conferir:** teste `sombra_esmaecer`.

## Armadilhas da sombra

- **Sombra:** 2048, 3072 e a copa opaca, recusados pelo operador no aparelho. **Refazer menos vezes sem misturar** dá um tranco a cada mapa (1,6 a 2,2× a mudança de um quadro). **Pedra em baixa resolução** rende menos de 1 ms. **Sol que para mais alto** encurta a sombra do entardecer.
- **Trocar o mapa de sombra soltando o antigo** aloca muita memória no meio da pinça e trava a GPU: os dois ficam vivos. **Mapa com a pose do foco:** a cada passo reamostra a borda da sombra das copas; preso ao mundo, ela para quieta.
- **Malha grossa de tronco, sub-bosque e rocha só na sombra:** não se paga. Tirar tudo isso do mapa poupa menos de 1 ms por quadro no aparelho: no outono é mais da metade dos triângulos e um décimo da área. **Copa em tufos na sombra** muda a mancha no chão.

**Conferir:** ⚙ › TELEPORTE › MOMENTOS › **PÔR DO SOL**: a sombra longa anda sem tranco.
