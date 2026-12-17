# Roadmap

> Lista única do que fazer. Reescrita pela direção em 2026-12-16 em
> camadas — **esqueleto → músculo → pele** — a pedido do operador. O
> operador aprova um item; o agente executa até o fim (código, teste, guia,
> commit e publicação) e só para em decisão de design, gasto ou mudança de
> escopo. O que já foi feito não fica aqui: está nos guias e no git
> ([blocos fechados](#blocos-fechados)).

**Foco (operador, 2026-12-16): o esqueleto jogável.** O mundo base existe e
é bonito, mas ainda não há jogo: nada se come, nada ameaça, nada morre.
Agora o núcleo entra **em versão crua, sobre o mundo de hoje**, para
responder "isso é divertido e o mundo serve a ele?" antes de mais mundo ou
acabamento. Detalhe em [núcleo](conceito/nucleo.md#esqueleto-jogável).

**As três camadas:**

- **Esqueleto** — tudo o que o jogo precisa para existir, em versão tosca:
  formas simples, texto simples, números provisórios. Funciona, não é bonito.
- **Músculo** — cada sistema ganha profundidade (fauna de verdade, genoma,
  elementos, mundo novo que a gameplay pedir). A ordem sai do teste do
  esqueleto.
- **Pele** — acabamento: arte, estilo, calibragem visual, otimização.

**Regra de ouro:** detalhe que aparece no meio de uma camada mais funda
**não se discute agora** — vai para o [Estacionamento](#estacionamento) com
uma linha e o trabalho segue.

**Tudo é procedural** (operador, 2026-12-13): o mapa nasce por chunks
conforme o jogador explora; todo item de mundo é uma **regra** que se repete
com variação, e o teste prova a regra em várias sementes, não uma coordenada.

**Pedidos no meio do caminho** (operador, 2026-12-13; ajustado em
2026-12-16): observação sobre a etapa recém-entregue vira **uma rodada de
ajuste** dentro dela; desejo novo ou retoque de gosto vai para o
**Estacionamento**, nunca para o meio da fila.

**Papéis:** a **direção** (sessão aberta pelo operador, ao lado da gerência,
não acima) mantém o foco, as camadas, o Estacionamento e o conceito; a
**gerência** mantém [Frentes em paralelo](#frentes-em-paralelo) e
[Bugs](#bugs), transforma itens em lotes e abre as sessões. Nenhuma das duas
escreve código. O que a direção fecha chega à gerência pelo operador.
**Nenhum item entra na fila sem o conceito polido com o operador**
(operador, 2026-12-16): a direção pergunta o design de cada peça antes de
liberar; versão crua é execução barata de um conceito sólido, não conceito
raso — só assim a sessão sabe o que pode economizar ou deixar para depois.

---

## Frentes em paralelo

Mantida pela gerência. **Duas frentes, uma sessão por vez em cada**
(operador, 2026-12-16: a fila de otimização deixa de rodar em 4 frentes;
fica uma só, ao lado do esqueleto). **Abertura automática — LIGADA de novo** (operador, 2026-12-17: "Pode rodar no automático com até 4 sessões ativas"; esteve suspensa de 2026-12-16 a 2026-12-17. **Ampliada (operador, 2026-12-17, até segunda ordem):** "tudo que já está bem definido e descrito, basicamente todo lote detalhado, está na lista de seguir automaticamente" — item com conceito fechado e lote detalhado abre sozinho na sua vez, sem pedir o "sim"; item sem conceito fechado continua esperando. **Lacuna de conceito vai para a direção** (operador, 2026-12-17: "Quando houver algo não esclarecido, pode ir mandando para o diretor e eu decidirmos os conceitos por lá"): a gerência manda, a direção enfileira e fecha com o operador, e devolve o item pronto no roadmap). **Fila mínima** (operador, 2026-12-17): sempre pelo menos ~1 h de trabalho para 3 sessões (≈3 lotes prontos, de preferência de frentes que não se esbarram) detalhado e pronto para começar, além das que rodam; a direção mantém a fila cheia, e a gerência avisa quando ela baixa. **Retomar a sessão original** (operador, 2026-12-17): retoque no mesmo assunto, pouco depois da entrega e com contexto moderado (até ~200 mil tokens) vai para a sessão que fez o lote, desarquivada; passou muito tempo, contexto grande ou outros lotes mexeram nos mesmos arquivos → sessão nova. Começa pelo R13b (sessão do R13) e pelo R15 (sessão do R12) (operador, 2026-12-16, com o
limite semanal liberado): quando uma sessão entrega, a gerência confere,
publica e abre sozinha o próximo item que não divide arquivos com as que
rodam, sem pedir o "sim", até **4** sessões ao mesmo tempo (operador, 2026-12-16: o teto voltou de 5 para 4; com 5 rodando, nada abre até baixarem para 3). Ordem: E3 depois
do E2; E5 depois do E3 e do E4; AC3 → AC10 em sequência na frente de
acabamento (as medidas do operador ficam pendentes e não seguram a fila);
AC11b só depois da fila do Natural. O E6 é o teste do operador e não abre
sessão. Toda sessão faz
`git pull --rebase` antes do push em `main` e, no roadmap, mexe só na linha
do próprio item.

| frente | agora | depois, em ordem | não pode andar junto com |
|--------|-------|------------------|--------------------------|
| **Esqueleto** (prioridade) | segunda passada liberada (operador, 2026-12-17): E1b publicado na 0.1.78 (b50160a; com a SOBREVIVÊNCIA desligada por padrão e o B35; 3 perguntas de design respondidas pela direção com o operador em 2026-12-17 e aplicadas no lote do R9); E2b publicado na 0.1.85 (80d99a9/c1e54d2/054a696, com as 6 respostas do operador); E3b publicado na 0.1.86 (35536b1, com as 6 propostas aceitas pelo operador); E3c publicado na 0.1.95 (8001254); E3d publicado na 0.1.98 (aeefb0e); E3e publicado na 0.1.103 (1fcb3ff); E4b-1 aberto em 2026-12-17, depois do R7 (0.1.106); E4b-1 publicado na 0.1.113; E4b-2 publicado na 0.1.116; E5b publicado na 0.1.120 (8767c5f); próximo: **E6**, o operador joga o esqueleto, uma sessão por vez, abertas pela gerência quando a anterior entrega; o lote do caminho, que dividia alvos e toque com o E2b, já fechou (0.1.76); então E6 (E1–E5 da 1ª passada publicados de 0.1.53 a 0.1.65) | E1b → E5b → E6 ([abaixo](#esqueleto--o-jogo-em-versão-crua-agora)) | mexer em `sim/corpo.ts`, `hud.ts` ou na barra; `main.ts` só ganchos curtos |
| **Acabamento** (uma sessão) | Controles de teste em ⚙ › TESTES DA VERSÃO (0.1.73), seletor só MODO NATURAL/ARTÍSTICO (0.1.74) e os padrões do operador (0.1.75) publicados; a fila automática está suspensa; juncos R4/R5 publicados na 0.1.77; retoques do operador publicados na 0.1.81 e 0.1.85: sombra do junco na superfície da água, caminho começa à frente do corpo, cor do caminho A creme `#f0e4c2` (botão COR DO CAMINHO A/B/C/ANTIGA; o operador escolhe), sem contorno por padrão, opção do jogador CAMINHO: PONTILHADO / SÓ DESTINO; lote do caminho B33/B34 publicado na 0.1.76; nenhuma sessão do Acabamento aberta; padrão visual escolhido pelo operador na 0.1.73: nitidez 1×, FXAA na ALTA ligado, lâmina mínima, ordem dos opacos e mediump ligados, sombra na grade, sombra guardada 1 px, sem teto; AC5 publicado na 0.1.72, esperando a medida `sem-mediump` e o olho nas faixas; AC6b publicado na 0.1.72 (sem teto por padrão; o operador compara 8 × 32 × sem no botão TETO DA SOMBRA; sem resposta, fica sem teto); AC11a encerrado em 2026-12-16 (ver a linha do AC11); medidas no S24 da 0.1.68: `opacos-sem-ordem` −0,5 ms [−0,65 a 0,7], ruído; `grama-sem-lamina-minima` 0,0 ms, de graça; `nitidez` −0,3 ms [−0,65 a 0,6], de graça; AC8 publicado na 0.1.67, imagem idêntica; AC7, AC9 e AC10 esperam o AC5, que mexe nos mesmos shaders de grama, copa e chão; AC4 publicado na 0.1.68, esperando a força escolhida e a medida `nitidez`; AC2 publicado na 0.1.59 e medido (−20 % do quadro andando); AC3 publicado na 0.1.65, esperando a medida `grama-sem-lamina-minima`; AC6 retirado; o AC11a entregou a 1ª versão na 0.1.61 e fica aberto para as rodadas de gosto do operador; o AC8 passou na frente do AC4–AC7 porque estes dividem arquivos com o AC2, o AC3 ou o AC11a; o AC11a, estilo de pintura atrás de `?estilo2=pintura` e lista de cortes só escrita, roda em paralelo com o "sim" do operador e não corta nada; AC1 medido: −10 % do quadro, sem furos) | AC2 → AC11 ([abaixo](#acabamento--fila-única-ao-lado-do-esqueleto)) | outra sessão na sombra, grama, copas, `render.ts` ou `chao_view.ts`; `main.ts`, `otim.ts` e TESTE DE GPU só ganchos curtos |

**Regras de pé** (operador): **todo teste que o operador precisa fazer numa versão ganha um botão nas configurações** (MEDIÇÃO E TESTES), no mesmo commit que o cria: força, liga/desliga ou comparação, nunca só um parâmetro na URL (operador, 2026-12-16); as seções das configurações abrem sempre recolhidas, sem lembrar quais estavam abertas; o PC só testa desempenho e movimento (sem
teclas novas para ações); pré-passe da grama é padrão; resolução travada em
720p no lado curto; a **meta** de ~250 mil triângulos e menos de 150
chamadas de desenho por quadro (celular médio) é do **modo Artístico**
(econômico, AC11); o **Natural** não tem teto de triângulos nem de chamadas,
só otimização para o melhor desempenho possível sem perder qualidade
(operador, 2026-12-16); critério de imagem das otimizações é **mesma qualidade visual**,
não o mesmo pixel; não reduzir a densidade da grama; mensagens marcadas
**DECISÃO / ENTREGA / AVISO / ESTADO**; **uma sessão = um lote**, publica,
relata e para; **código primeiro** ([protocolo](PROTOCOLO-AGENTES.md)).

**Esperando o operador** (estado de 2026-12-16, versão 0.1.52; a pinça do zoom
da 0.1.51 foi dada como ok pelo operador até aviso em contrário): TESTE DE GPU e registro andando na mata do lote 9b
(0.1.34); registro em zoom 25 passando por lagos (lote 11, 0.1.29); conferir
a opção IMAGEM, boot e trocas da geração, nuvem da cratera e o B32.

---

## Esqueleto — o jogo em versão crua (Agora)

Uma sessão por item, nesta ordem. **Sem arte nova**: o lobo serve de corpo
para todas as fases (a bola de pelo é ele em escala pequena), o predador e a
presa são formas simples, a barra e o relatório são retângulo e texto.
Números em `dados/`, provisórios. Aceite de cada item: **dá para morrer
disso e dá para evitar**, jogando no celular. **O operador testa os itens E
de uma vez só, juntos, e não item a item** (operador, 2026-12-16): a
gerência não pede teste de jogo entre um E e outro; cada sessão confere o
aceite pelos testes e pelo navegador. Tudo atrás da opção
**SOBREVIVÊNCIA** em ⚙, **desligada por padrão** (operador, 2026-12-17);
desligada, o jogo é o de antes, **com o lobo no tamanho normal** (para os
testes de desempenho e de visual).

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| E1 | **Necessidades, barra e morte** — publicado (2026-12-16; [guia](guias/criatura.md#sobrevivência-e1)); o operador manteve as escolhas provisórias: necessidades no tempo real × relógio de teste, bola de pelo a 0,5× até o E5, necessidades fora do save | fome, sede e sono caem com o tempo e com a ação; a estamina é a energia de hoje; uma barra simples sempre visível; sem comer ou beber, a criatura aguenta **~2–3 dias de jogo** (15–20 min reais) até começar a perder vida; necessidade zerada tira vida; vida zero mata e o jogo recomeça com uma bola de pelo **na origem da semente** (mesmo mundo, edições guardadas) | — |
| E2 | **Comer e beber** — publicado (2026-12-16; [guia](guias/criatura.md#comer-e-beber-e2)): parar perto come ou bebe sozinho | a criatura come fruto maduro, planta de chão e cogumelo comestíveis (os da F1/F2, que já têm calendário e marca de tóxico); o tóxico faz mal; bebe na beira de qualquer água; o que foi comido some da planta (volta pela regra da janela, sem memória nova) | E1 |
| E3 | **Noite, sono e frio** — publicado (2026-12-16; [guia](guias/criatura.md#noite-sono-e-frio-e3)): parar 3 s com sono baixo ou à noite dorme, andar acorda; barra CALOR é o teto da estamina; calor extremo fora | dormir recupera o sono (mais rápido sob copa ou abrigo); a temperatura do lugar e da hora (GL1) vira necessidade: frio demais gasta estamina e depois vida; molhar-se na chuva ou na água piora o frio | E1 |
| E4 | **Perigo mínimo** — publicado (2026-12-16; [guia](guias/criatura.md#perigo-mínimo-e4)) | um predador de forma simples aparece às vezes, **de dia ou de noite**, persegue e morde; correr, pular ou entrar na água funda faz escapar; uma presa pequena foge e pode ser comida (dieta onívora na versão crua); o fogo que já existe queima | E1 |
| E5 | **Fases e relatório noturno** — publicado (2026-12-16; refeito no E5b): bola de pelo 1 dia, filhote até 3 dias, adulto; a escolha pega com 60 % de chance (+10 % no traço), senão nada; o relatório pausa o jogo; idade e escolhas fora do save | bola de pelo → filhote → adulto, com relógio de teste acelerado como opção; ao anoitecer, relatório em texto com 3 opções numa categoria (locomoção) que mudam um número (velocidade, pulo ou resistência ao frio); a escolha favorece, não garante | E3, E4 |
| E1b | **Barra unificada** — publicado na 0.1.78 (2026-12-17, b50160a; [guia](guias/criatura.md#sobrevivência-e1)) | refaz a barra e a energia do E1/E3 pelo [conceito](conceito/nucleo.md#necessidades-e-barra-unificada): caixa de vida com a linha fome \| sede \| sono (cor + ícone), sem estamina separada; cada ação gasta pela sua receita (fome = habilidades, sede = movimento, sono = estar acordado e cada comando); trecho zerado tira vida e bloqueia (habilidades, corrida e pulo; sono zerado: ela vai dormir sozinha); a caixa ferida aperta os três trechos; frio, calor e queimadura viram ícone com dano baixo | E1–E5 |
| E2b | **Toque, marca e habilidades por gesto** — publicado na 0.1.85 (2026-12-17; [guia](guias/criatura.md)); respostas do operador: controle novo sempre; alvos = inimigos e comida; desmarca ao tocar de novo, ao trocar, ao sumir e ao sair da tela (menos inimigos); tiro de força e carga fixas (0,5 s), fogo com FOGO ligado, sem elemento um rosnado que intimida; seletor FOGO/CRATERA/ÁGUA/VENTO desligado por padrão | **pulo vira bote** (impulso para cima e para frente, mais longe, esbarrão mais forte e concentrado, mais sede; com alvo marcado a até ~1,5× o bote, mira nele sozinho); o toque só vale em alvo válido e marca (trava de mira); toque fora de tocável com alvo marcado atira; andar só pelo traço; segurar parado = cratera, tiro = fogo, correr = água (rastro no seco, corre sobre a água), pulo = vento (2× um vendaval); seletor de habilidades em ⚙; o escavar antigo sai ([conceito](conceito/nucleo.md#toque-marca-e-habilidades)) | E1b |
| E3b | **Comer, beber, dormir e afinidade mínima** — **publicado na 0.1.86** (35536b1; as 6 propostas aceitas pelo operador em 2026-12-17; números do instinto e da afinidade provisórios, a testar no E6) | comer pela marca; instinto de fome que cresce e a leva sozinha ao comível; fruta dá sede, carne dá mais fome; beber automático; tóxico = ícone de envenenado e recusa em graus; dormir pelo toque no animal (sono < 50 %, ou < 80 % à noite; sombra de árvore e mata melhores); afinidade oculta e sutil ([conceito](conceito/nucleo.md#comer-beber-e-dormir), [afinidade](conceito/nucleo.md#afinidade-mínima)) | E2b |
| E3c | **Frutos em destaque e derrubar** — **publicado na 0.1.95** (8001254): esbarrar = correndo a até 1,2 m da base (uma trombada, um balanço); a moita não derruba; o podre não vira recusa; números no bloco `e3c` de `dados/frutos.json`. Respostas do operador (2026-12-17): o instinto vai ao podre; a moita não derruba; a animação da queda e morder exatamente o fruto marcado entram no E3d | metade dos frutos por árvore; o maduro saturado e com contorno leve; correr esbarrando ou o vento do pulo derruba 1–3 maduros; fruto no chão se come pela marca, apodrece em 2–3 dias e o podre faz mal leve; nutrição carne > fruta e verdura > pasto (pasto só do herbívoro de porte, no músculo) ([conceito](conceito/nucleo.md#frutos-e-pasto)) | E2b, E3b |
| E3d | **Comida mínima e microfauna** — conceito fechado (2026-12-17), liberado (operador, 2026-12-17: "Pode abrir o E3d depois do E3c"), **publicado na 0.1.98** (aeefb0e): dieta ONÍVORA por padrão (botão DIETA), escada de 0,01 a 0,35 por item, a herbívora pasta parada, microfauna com pool de 64 e 3 chamadas, a mira automática do bote, a queda do fruto com quique e a mordida no fruto marcado; 3 perguntas de design respondidas (A nas três, operador via direção, 2026-12-17: fruta miúda como está, a herbívora pega a presa mas não se alimenta dela, o bote da bola de pelo como está) | comida abundante, só varia de qualidade (grama e insetos < rato, pássaro, sapo, lagartixa, cigarra < peixe e lagostim < fruta < presa); opção de dieta (herbívora pasta, carnívora e onívora comem microfauna); insetos e cigarras comidos ao passar; rato, pássaro, lagartixa e sapo fogem (buraco, voo, fresta, junco) e voltam quando é seguro (~8 m ou escondida, ~5 s); peixe e lagostim no raso pelo bote ou corrida; população que nunca zera e varia por estação ([conceito](conceito/ecossistema.md#comida-mínima-e-microfauna)) | E2b, E3b |
| E3e | **Cenário vivo** — conceito fechado (2026-12-17), **publicado na 0.1.103** (ec003b4, 1fcb3ff): no máximo 5 chamadas, teto de 96 seres e 720 plantas; etapa `cenario-vivo` no TESTE DE GPU (63 itens / 31 etapas); botões CENÁRIO VIVO, NOITE COM VAGALUMES e PRIMAVERA FLORIDA; 3 perguntas com a direção (tamanho dos voadores, forma do vagalume, flores ao vento) | vagalumes à noite na beira, borboletas e libélulas, esquilos no tronco, flores e folhagem rasteira em manchas por bioma e estação; tudo barato, ponto de longe e forma de perto ([conceito](conceito/ecossistema.md#comida-mínima-e-microfauna)) | E3d |
| E4b | **Perigo e caça** — conceito fechado (2026-12-17); o predador corre um pouco mais devagar que ela (B43c, operador 2026-12-17), liberado (operador: depois do E3e), na sequência; **em 2 sessões** (direção, 2026-12-17): **E4b-1** caçadores, lugar de afinidade e motivos, com os ataques físicos já com a zona vermelha — **publicado na 0.1.113** (ea5e2a0): `sim/cacadores.ts`, carnívoro solitário na mata (área 11 m) e herbívoro de manada junto da água (10 m), motivos fome/território/disputa/cria lidos pela postura, zona vermelha (mordida 0,8 s · 0,6 m · 0,2; salto 1,0 s · 0,8 m · 0,15; esbarrão 0,8 s · 1 m · 0,06; investida do herbívoro 1,0 s · 8 × 1,2 m · 0,1), fôlego do carnívoro 9 s, mordida dela 0,2 parada a 1,4 m, trato base pela dieta, botões CARNÍVORO/HERBÍVORO PERTO, MOTIVO (TESTE), CAÇADORES: NOVOS/ANTIGO; números provisórios até o E6; perguntas (disputa só carne, herbívoro ferido revida) na direção; **E4b-2** as saídas além de fugir e lutar (ceder comida, esconder-se, usar o terreno, intimidar automático) e o trato pela dieta dela — **publicado na 0.1.116** (41dff61): ceder (fome ≥ 0,3, comida a até 7 m dele; come 5 s e ignora 8 s), esconder (no abrigo só é vista a 2 m, fora 13 m; perde a pista em 1,5 s), terreno (carnívoro não entra em água > 0,3 m, herbívoro não sobe degrau de 0,8 m, ponte e fogo barram os dois), intimidar automático por porte, vida, fome, lugar e rosnado (chance até 0,6; ×0,1 perto da cria), trato (bônus −0,1 presa / 0 meio / +0,15 concorrente; poupa o concorrente abaixo de 0,35 de vida); botões OFERECER COMIDA, ESCONDER PERTO DO CARNÍVORO, TERRENO: ÁGUA OU PONTE, INTIMIDAR: FICAR FIRME, TRATO PELA DIETA; números em `cacadores.saidas`/`cacadores.dieta`; vai para o E6 | ícone de alerta e a criatura se vira; tiro de fogo fere e afugenta o predador marcado; mordida ao encostar (gasta fome); caça por marca e alcance ([conceito](conceito/nucleo.md#perigo-e-caça)); **ampliado em 2026-12-17 com os [caçadores](conceito/nucleo.md#caçadores)**: um carnívoro solitário e um herbívoro de manada, cada um num lugar de afinidade (lago, nascente, bosque), atacando por motivo (fome, território, disputa, cria) com padrão legível pela postura; o carnívoro trata a criatura pela dieta dela; fome e fôlego do caçador; ceder comida, esconder-se, usar o terreno e intimidar automático; **ataques com preparação**: zona vermelha no chão de ~1 s (linha no esbarrão, pouso no salto, metade na emboscada), parar para morder; dano mordida > salto > esbarrão; só ataques físicos; fuga quando ele cansa ou desiste; ela também para para morder | E2b, E3b |
| E5b | **Fases e relatório** — **publicado na 0.1.120** (2026-12-17; [guia](guias/criatura.md#fases-e-relatório-e5b)): fases de uma lua cada (bola de pelo até o dia 7, filhote até 14); vivência do dia e da semana (12 vivências, placar = quantidade ÷ ref); relatório com as 3 opções do tema que mais casam com o dia; escolha +1 de peso, vivência da semana +2, a lua sorteia pelos pesos; camadas receita (ex.: correr −20 % sede) · números (velocidade, pulo, frio e o novo dano) · nome; temas arquétipo (9 partes) · elemento inicial (4) · desempenho (8) + segundo elemento em 15 % dos relatórios; aperfeiçoamento do adulto (velocidade +0,05 %/s de corrida, pulo +0,4 %/pulo, dano +1 %/caça; tetos 10/10/15 %); molhada o frio dói até 2× e a mata abriga da chuva (peso × 0,6); botões ABRIR RELATÓRIO AGORA, PULAR PARA A TROCA DA LUA, FASE (TESTE), MOLHAR; vai para o E6 | relatório ao dormir à noite, com 3 opções vindas do que ela viveu; as noites somam peso e a troca de fase da lua (7 dias) aplica; mudança em três camadas (receita, números, evolução em texto); tema por fase (arquétipo, elemento inicial, desempenho); molhada sente mais frio ([conceito](conceito/nucleo.md#fases-e-relatório)) | E3b |
| AU1 | **Áudio mínimo** — conceito fechado (2026-12-17), lote aberto em 2026-12-17; frente própria, paralela; **publicado na 0.1.119** (9e59945, 2026-12-17; [guia](guias/web.md#som-au1)): 15 sons CC0 do OpenGameArt (~324 KB em Opus, [créditos](../web/public/audio/CREDITOS.md)) e sapos sintetizados; ⚙ › SOM (ON/OFF, VOLUME) e TESTAR SONS em TESTES DA VERSÃO; falta ouvir no aparelho | sons CC0 naturais e íntimos, posicionais: criatura (passos por terreno, comer, beber, respiração, ganido, dormir) e ambiente (vento, chuva, rio, pássaros, insetos e sapos à noite, fogo); sem música; volume e botão em ⚙ ([conceito](conceito/audio.md)) | — |
| E5c | **Salvar a vida** — **publicado** (2026-12-17; [guia](guias/criatura.md#salvar-a-vida-e5c)): chave `galapago-vida-v1` (formato 1), grava a cada 4 s e em `visibilitychange`/`pagehide`; vida, necessidades, estados, fase, idade, vivência, escolhas, pesos, mudanças e o relatório aberto, afinidade, recusas, relógio e a posição e o rumo na mesma semente; a morte apaga; save antigo ou corrompido vira vida nova com aviso no console; botões RECARREGAR E CONFERIR e APAGAR VIDA SALVA; vai para o E6 | hoje recarregar começa uma vida nova; passa a guardar a vida inteira (vida, necessidades, estados, fase, idade, escolhas e pesos do relatório, afinidade, recusas, relógio) e a morte apaga ([conceito](conceito/nucleo.md#esqueleto-jogável)); botão de teste em ⚙ para recarregar e conferir | E5b |
| E6 | **Jogar o esqueleto** — **começou em 2026-12-17, em jogo livre** (operador): sem segurar as publicações de jogo; as perguntas vêm depois, com a direção; inclui ouvir os sons do AU1 (escolhidos sem ninguém ouvir) e conferir o B46 | o operador joga algumas vidas inteiras; a direção leva um roteiro curto de perguntas (do que senti falta, o que foi chato, onde o mundo ajudou ou atrapalhou); as respostas decidem a ordem do músculo; os números provisórios do E4b/E5b se ajustam num lote depois | E1b–E5b |

**Segunda passada** (operador, 2026-12-16/17): E1–E5 saíram com conceito
raso; E1b–E5b os refazem pelo [conceito polido](conceito/nucleo.md#esqueleto-jogável),
nesta ordem. No esqueleto o controle é direto pelo traço, com uma afinidade
mínima; o vínculo completo fica para o músculo (item 14).

---

## Acabamento — fila única, ao lado do esqueleto

Uma sessão por vez, na ordem; nenhuma começa sem o "sim". É a fila de
otimizações que não mexem na resolução, mais o estilo visual (operador,
2026-12-16), na ordem de ganho esperado. A leitura da 0.1.38 mostrou que o
custo da mata é **pixel sobreposto** (grama 14–24 camadas por pixel), não
triângulo fora da tela. Cada lote que precisa de medida traz a sua etapa
ABBA no TESTE DE GPU; o operador mede uma ENTREGA por vez.

| # | item | o que entrega |
|---|------|---------------|
| AC1 | **Pré-passe nas copas T3** | a mesma exceção que deu −22 % na grama, para a folhagem recortada (copas ~30 % da GPU); etapa nova no TESTE DE GPU — **entregue em 0.1.54** (chave `prepasseCopasT3`, ligada; 0 bytes no SwiftShader); medido no S24 Ultra (2026-12-16, ALTA, mata parada): desligar custa +4,4 ms de 44 (−9,9 %, faixa −6,1 a −2,2), ou seja, o pré-passe poupa ~10 % do quadro; copas caíram para ~20 % da GPU; sem furos nas copas de perto (operador) |
| AC2 | **Sombra presa ao mundo** — entregue em 0.1.59 (2026-12-16; afdcefc, e2e em e0af025) | o lote 10 reduzido: andando, o mapa guardado fica preso ao mundo e só a faixa que entra é desenhada (chave `sombraPresaAoMundo`, ligada); o sol e o teto de 8 quadros seguem redesenhando a região inteira; medido no S24 Ultra (2026-12-16, 0.1.61, ALTA, mata): andando, desligar custa +6,4 ms (32,2 → 38,6 ms, −19,7 %, faixa −7,7 a −5,0), ou seja, poupa ~20 % do quadro andando |
| AC3 | **Grama serrilhada no Natural** | espessura mínima da lâmina na tela, contínua com o zoom (recomendada); MSAA 4× com alpha-to-coverage medido como alternativa — **entregue em 0.1.65** (chave `laminaMinima`, ligada): a cerda abre até 1 px na tela (a ponta virou dois vértices) e a cor puxa para a média do gramado no que a lâmina não cobriria; cartões e pré-passe intocados; SwiftShader: média da imagem igual (±0,5 %), menos pixel solto na ponta ([prints](estudos/ac3/)); custo a medir no aparelho (etapa `grama-sem-lamina-minima`); MSAA não montado nem medido (o alvo do passe final é de outra frente) |
| AC4 | **Nitidez no reescalonamento** — entregue em 0.1.68 (2026-12-16; aa8b268) | RCAS do FSR 1 dentro do passe final (sem passe novo) e o FXAA fora da ALTA em 720p, como na 822p de antes (chave `nitidezFinal`, ligada; força em `?nitidez=`, padrão 0,6; `?nitidez=0` = o quadro de antes); no SwiftShader o 720p fica tão nítido quanto a 822p ([recortes](estudos/ac4/comparativo.jpg)); medir no aparelho pela etapa `nitidez` do TESTE DE GPU |
| AC5 | **`mediump` no fragmento** — entregue em 0.1.72 (2026-12-16; 174113a) | grama, copa e chão, variável a variável ([estudo WEB](ESTUDO-WEB-GRAFICO.md), item 8): chave `mediumpFragmento`, ligada (`fragmento_mediump.ts`); cor, pesos, luz difusa e `fogFactor` em mediump; posição, UV, sombra, profundidade da névoa, hashes e tudo o que decide `discard` em highp; só o fragmento muda. SwiftShader: 0 px; com o fp16 emulado, 99,3 % dos pixels com a mesma luminância, sem faixa ([recortes](estudos/ac5/recortes.jpg)); etapa ABBA `sem-mediump` no TESTE DE GPU, esperando medida no aparelho |
| AC6 | ~~**Sombra a cada 2 quadros parado**~~ — **retirado** (operador, 2026-12-16) | coberto pela sombra guardada (P1, −10,8 ms parado) e pelo AC2 (−6,4 ms andando) |
| AC6b | ~~**Teto de 8 quadros da sombra guardada**~~ — **entregue** (2026-12-16, 0.1.69): nenhum achado — o teto era só rede de segurança. Sem ele, o mapa guardado é igual, texel a texel, ao redesenho completo depois de sol, fogo, cratera, aterro, porte, queda T3, chuva, neve, caminhada e streaming (`e2e/sombra_teto.spec.mjs`, com controle). Padrão sem teto; ⚙ > SOMBRA (TESTE) > TETO DA SOMBRA (SEM/8/32) ou `?tetoSombra=`; registro: `sombra.cache.motivos`. Decisão final do operador depois de jogar ([web](guias/web.md)) | o pico no aparelho (quadros > 17 ms, p95/p99) com 8 × 32 × sem |
| AC7 | **Estudo de cartões ajustados ao contorno** — **publicado na 0.1.104** (f6a534e), só a grama: o cartão pintado é 56 % vazio; o quadrilátero `CARTAO_CONTORNO` cobre 74 % do quadrado (−26 % de área rasterizada, sem vértice a mais), chave `cartaoAjustado` ligada, etapa `grama-sem-cartao-ajustado` no TESTE DE GPU (falta medir no S24), botão CARTÃO AJUSTADO; nenhuma lâmina cortada de perto. **AC7b** (sugestão da sessão; lote aberto em 2026-12-17): o mesmo nas copas T3, cujo ramo é 79 % vazio e o miolo 64 % (`tools/flora/t3.mjs`, `copa_t3_view.ts`) | mais triângulos, menos pixel vazio na grama e na folhagem |
| AC8 | **Ordem dos opacos** | item 3 do estudo WEB; ganho provavelmente pequeno — **entregue em 0.1.67** (chave `ordemOpacos`, ligada; `ordem_opacos.ts`): depois da ordem do three (renderOrder, id do material, distância), quem grava profundidade sem `discard` vai à frente de troncos, rochas, galhos, beira e relevo em cada trecho; a cor dos pré-passes (`EqualDepth`) fica no lugar (empate de profundidade); o chão já vinha primeiro; SwiftShader: 0 bytes na ALTA, MÉDIA e BAIXA (3 zooms × 3–4 instantes, antes e depois do AC2/AC3), as mesmas chamadas e trocas de programa; etapa ABBA `opacos-sem-ordem` no TESTE DE GPU, esperando medida no aparelho |
| AC9 | **Atributos de vértice compactos** — **publicado na 0.1.114**: posição f16, normal int8, cor uint8, uv/`aUvT3` uint16, `aT3`/pêndulo/fronde/lado f16 na flora (troncos, copas T3 e do estilo, samambaias, F2, caídas) e na grama, sem mudar shader; bytes por vértice tronco 36 → 12, samambaia 52 → 20, copa T3 60 → 24 (salgueiro 72 → 30), grama 32–44 → 13–19; imagem igual ao olho (erro de posição ≤ 0,004 u); botão ATRIBUTOS COMPACTOS (recarrega); falta medir no S24 com o botão (sem etapa no TESTE DE GPU: a troca refaz as geometrias). **Sobra:** a instância em 2 `vec4` no lugar do `instanceMatrix` (mexe em todo patch que lê a matriz) | item 4 do estudo WEB; −5 a −15 % do tempo de vértice |
| AC10 | **Virada suave da grama e do chão** — **publicado na 0.1.91** (2026-12-17, e8f3ec3): grama e chão misturam as estações pela mesma curva da flora e das copas (smoothstep de 7 dias), só por uniforms que já existiam; botão VIRADA DA ESTAÇÃO (pula para o meio da próxima virada); imagem e GPU no aparelho não conferidas | aprovada na revisão: grama e chão mudam de estação aos poucos, como a flora; parte do branch `claude/virada-grama-chao` (b52da68) |
| AC11 | **Modo Artístico** | **AC11a encerrado (operador, 2026-12-16)**: o passe de pintura sobre o jogo atual fica borrado e não chega no estilo; a pintura precisa de tempo dedicado para mudar os próprios elementos da cena (formas, cores, materiais) antes do passe. O passe medido no S24 (0.1.68) **custa** 1,2 ms [−0,15 a 2,8] e não economiza nada: a economia só viria dos cortes C1–C12 de `docs/ESTUDO-ARTISTICO.md`, ainda não aplicados. O código fica atrás de `?estilo2=pintura`. O modo econômico, com a meta de ~250 mil triângulos e menos de 150 chamadas; o segundo nível do seletor (o primeiro, **Natural**, é a qualidade máxima com as otimizações acima): uma **pintura** — Pixel 1/3 + manchas chapadas (Kuwahara) + poucos tons com sombra colorida + xBR, contornos de forma definidos, sem o tom rosado das referências; corta os processos pesados que não aparecem numa pintura (ex.: movimento fino da grama); toda mecânica de gameplay continua visível (as frutas se destacam). Vem por último: mexe no passe final, na grama e na flora e parte do Natural pronto. A lista do que precisa ficar visível sai do esqueleto. **AC11a (estilo, 2026-12-16): primeira versão publicada** atrás de `?estilo2=pintura` (Kuwahara por superfície, longe em faixas, 6 tons, sombra fria e luz dourada, contorno sem linha preta, destaque de matiz para fruto e criatura; números em `&pinta=`), **rodada 1** (contorno primeiro, menos detalhe perdido, paleta própria por material, criatura protegida) publicada; lista de cortes C1–C12 e estimativa no [estudo](ESTUDO-ARTISTICO.md) (C1–C5 já levam o campo à meta; o rio pede densidade da grama, copa da sombra e junção de chamadas). AC11b (os cortes) depois da fila do Natural |
| AC12 | **Vento visível** — pedido do operador, conceito polido em 2026-12-17; **publicado na 0.1.97** (7840197): limiar da rajada 0,7 a 1,1 (o dia limpo nunca acende; a tempestade acende em toda rajada); 28 traços e 160 partículas, 2 chamadas, ~0,011 ms de CPU; botões RAJADA FORTE AGORA e VENTO VISÍVEL; movimento e FPS no aparelho não conferidos | quando: no sopro do bote e nas rajadas fortes do clima; a brisa calma fica limpa. **Linhas de vento**: traços brancos finos e curvos que correm na direção do vento e somem em < 1 s. **Partículas do lugar**: folhas soltas na cor da estação das plantas por perto e poeira só do chão seco (terra, areia), em pixels. **Água**: ondulação e microgotículas (pixels) respingando onde o vento passa. **Salgueiro**: as cortinas pendulam sempre, devagar na brisa e forte no sopro e nas rajadas, com volta e atraso entre as mechas (hoje reagem pouco). Tudo barato, sem passe de tela; conta na meta de desempenho; botões de teste em ⚙ |
| AC13 | **Sombra que entra e sai no tempo** — a antiga DECISÃO 16, **liberada pelo operador (2026-12-17), pronta para lote**; não toca grama, água nem barra | no nascer e no pôr do sol, as árvores de uma faixa que acabou de carregar fazem sombra longa que surge do nada no meio da tela; decisão: **esmaecer** — a sombra da faixa nova entra aos poucos em ~1 s e a da faixa que sai se apaga antes de descarregar (sem carregar mais longe); botão de teste em ⚙ e etapa no TESTE DE GPU se mexer no custo |

**Em espera** (só com liberação do operador): **DECISÃO 14** — o Worker
manda as bocas do relevo junto com os pesos, como no lote 11 (pico de 57 ms
de `bocasDoRelevo` a frio ao entrar na água em célula nova: 1 quadro em
161 s). A DECISÃO 16 virou o AC13 (2026-12-17). Da revisão depois da Fase 1, a **arrumação** (C-L1,
C-L2, C-L3 sorteadores unificados, C-L5 a C-L8; B-L7 junto do GL) e a
**documentação** (D1–D8) seguem os [relatórios](revisao/RV-C-reciclagem.md)
e entram nesta fila quando o operador pedir.

---

## Músculo — depois do teste do esqueleto

A **ordem é decidida com o resultado do E6**; a lista abaixo é o estoque,
agrupado por sistema, não uma sequência. Cada grupo já tem conceito.

**Fauna** ([ecossistema](conceito/ecossistema.md)):

| # | item | o que entrega |
|---|------|---------------|
| 6 | **Microfauna M0–M3** | o núcleo entrou no esqueleto (E3d e E3e, 2026-12-17); aqui fica a reação a clima e fogo e as espécies a mais |
| 7 | **Arquétipos da fauna** | papéis ecológicos: presa (coelho, cervo), manada (bisão), predador (lobo, víbora, águia), oportunista (javali) |
| 8 | **Fauna grande** | os animais do item 7, com movimento sazonal vale/serra; substituem o predador e a presa do esqueleto |
| 9 | **IA dos animais** | buscar água e comida, fugir de fogo e predador, migrar, caçar, disputar território |
| 10 | **Memória do mapa e zonas por estação** | marcas locais que envelhecem (colheita, derrubada, queimada) e registro pequeno de população; escassez local empurra a exploração |

**Criatura e drone** ([núcleo](conceito/nucleo.md)):

| # | item | o que entrega |
|---|------|---------------|
| 11 | **Saúde completa** | a barra unificada no desenho final, linguagem corporal (medo, vontades, personalidade), cargas de salvamento ocultas e raras |
| 12 | **Adaptação completa** | arquétipo pelo filtro do ambiente vivido + relatório com todas as categorias; espécie variável; ritmo real das fases (~45 min, ~3 h, vida de 120–150 h) |
| 13 | **Elementos** | só na fase adulta, como build refazível vinda de comida rara num lugar certo (e caça); antes, rever a [tabela 5×5](conceito/tabela-elementos-criatura.md) para sobrevivência |
| 14 | **Sinal, vínculo e treinamento** | do sinal ao controle direto: o gesto vira pedido que a criatura atende conforme o vínculo (que sobe com necessidade atendida, sinal coerente e tempo junto); gestos como sinais semânticos que a criatura aprende (sinal → ação → recompensa); camuflagem do drone |
| 15 | **Genoma** | poucos genes legíveis; herdam-se personalidade e tendências, não o corpo; descendente com parceiro da fauna |
| 16a | **Cenas de adoção procedurais** | cenas por bioma que só surgem com o drone voando devagar; pede o drone sem criatura |
| 17 | **Visões do drone** | leitura rápida do ambiente e marcação de objetivos |
| 20 | **Cenário destrutível** | vegetação removida por elementos, árvore que cai pelo impacto, tronco vira obstáculo, rebrota |

**Narrativa** ([estudo](ESTUDO-CONCEITO-NARRATIVO.md)): **18** mensagens
com o pesquisador (relatório noturno como canal, pesquisador ambíguo até o
fim); **19** eventos narrativos procedurais (adoção, anomalia, falha; a
simulação revelada só no fim).

**Mundo que a gameplay pedir** ([biomas](conceito/biomas.md),
[montanha](conceito/montanha.md)):

| # | item | o que entrega |
|---|------|---------------|
| GL2 | **Clima pelo lugar** | temperatura, chuva e neve pela posição; neve permanente na calota |
| GL3 | **Flora por faixa** | espécies frias já modeladas (GL3a) postas por faixa; linha de árvore; tundra |
| GL4 | **Água fria e gelo** | gelo sazonal e permanente; gelo fino quebra; rio menor no frio |
| GL5 | **Calota infinita** | deserto de neve sem alimento; avançar parece infinito, voltar tira rápido |
| GL6 | **Sol pela latitude** (opcional) | dia longo no verão do frio, sol como bússola |
| GL7 | **Faixas quentes** (futuro) | estepe, deserto, savana; pede rever o modelo de globo |
| M1–M11 | **Bioma de montanha** | maciço, forma alpina, rocha, água de altitude, rotas, cachoeiras, pedras e lapas, flora alpina, neve e gelo, clima e a criatura na montanha ([plano](conceito/montanha.md#proposta-de-roadmap)); antes, as [10 decisões do operador](conceito/montanha.md#decisões-para-o-operador), junto da neve 5b |

---

## Pele — depois do músculo

| # | item | o que entrega |
|---|------|---------------|
| 5b | **Revisão visual da neve** | o operador achou muitos problemas visuais no clima de neve (2026-12-14): levantar com capturas (chão, copas, flora, água, criatura, céu, partículas, transições) e corrigir; a chuva é a referência |
| 21 | **Calibragem visual** | passada única sobre iluminação, paleta, neblina, partículas, UI e feedback de todos os sistemas; ataca o Estacionamento de uma vez |
| 22 | **Otimização final** | o que sobrar da fila de acabamento, com a fauna e a criatura já na conta: 60 fps no celular alvo |

---

## Estacionamento

Ideias, retoques e desejos que apareceram no meio do caminho. **Não é fila
e não se discute agora**: entra com uma linha (o quê, onde, quem pediu,
data) e é revisto quando uma camada fecha. Retoque de gosto vai para o item
21; ideia de mecânica, para a revisão do músculo.

| # | ideia ou retoque | onde | origem |
|---|------------------|------|--------|
| R2 | o fruto das moitas da F2 balança com a brisa da copa sem a redução de balanço da moita; conferir no aparelho | flora F2, frutos | relato do item 3 |
| R4 | juncos pixelizados na câmera distante (finos e juntos demais); de perto a proporção está boa. Caminho sugerido: engrossar e espaçar dentro do cartão com a distância, ou outro método de leitura a distância | beira d'água, juncos | operador, 2026-12-17 (0.1.73); **publicado na 0.1.77** (32588e2): mip pintado com menos hastes e mais grossas de longe; botão JUNCO DE LONGE; o operador decide se a troca começa só no nível 2 |
| R5 | sombra leve do facho de junco, em forma geral de facho (não por haste), para escurecer a base e esconder o corte do cartão contra a água | beira d'água, juncos | operador, 2026-12-17 (0.1.73); **publicado na 0.1.77** (32588e2): mancha macia no pé, força 0,4; botão SOMBRA DO JUNCO; etapa `grama-sem-sombra-junco`; o operador escolhe a força (0,35 / 0,4 / 0,5) |
| R6 | **árvores caídas em dois tipos.** *Recente*: a árvore viva deitada rente ao chão, com as folhas mais fracas de cor, as raízes expostas e o torrão de terra redesenhado; a folhagem se ajeita à gravidade para a posição deitada (o salgueiro, por exemplo, muda o desenho todo das folhas); as folhas no nível do chão encostam no animal e reagem quando ele passa. *Antiga*: só o tronco, com raízes sem torrão. As raízes são redesenhadas nos dois tipos: as curtas viram restos mais grossos (hoje estão finas demais), e as inteiras ficam mais longas e numerosas. Nem toda raizeira leva torrão. Conceito a polir com o operador antes de abrir — **conceito fechado (2026-12-17), pronto para lote**: 1 recente para 3 antigas; copa deitada simplificada; não envelhece; abrigo, ponte, comida e obstáculo ([conceito](conceito/mundo.md#árvores-caídas-contato-e-rio--conceito-fechado-2026-12-17)); toca flora dos caídos e raízes | flora, árvores caídas | operador, 2026-12-17; **publicado na 0.1.110** (39ce08f): 1 recente para 3 antigas pelo hash da célula (sem envelhecer); recente com torrão redesenhado, 10 raízes inteiras e copa deitada (folhosa, salgueiro em leque, conífera) que abre quando ela passa; antiga só tronco, raízes nuas mais longas e numerosas; abrigo (1 na copa deitada, 0,6 no tronco), ponte sobre água ou vala, habitat `tronco` da microfauna; caídas do rio sempre antigas; botões CAÍDAS NOVAS/ANTIGAS e LEVAR À CAÍDA RECENTE/ANTIGA; sobra no B44 |
| R7 | rever o bloqueio de contato com troncos, pedras e árvores e o pulo automático, abandonado desde então — **conceito fechado (2026-12-17), pronto para lote**: pulo automático padrão nos baixos; tronco e pedra contorna ou pula, o mais natural; estreito dá a volta; árvore só esbarra na corrida acelerada ([conceito](conceito/mundo.md#árvores-caídas-contato-e-rio--conceito-fechado-2026-12-17)); toca `sim/corpo.ts` — não anda junto com sessão do esqueleto no corpo | corpo, colisão | operador, 2026-12-17 (junto do R6); **publicado na 0.1.106** (ec1a23e): o pulo automático nasceu desligado na v0.13.0 e a pendência ficou esquecida (não era bug); o travamento vinha do contorno em leque que renovava a folga e nunca saía; agora há colisores finos (`sim/contato.ts`: árvore, pedra, tronco), ela escorrega pela tangente e tem pulo automático ligado (sobe até 0,45 / 0,34 / 0,23 m por porte); andando, contorna a árvore; na corrida, esbarra; rotas que terminam: 254 de 394 → 394 de 394; botões PULO AUTOMÁTICO e CONTATO |
| R8 | as ondulações em volta de pedras e troncos no rio parecem sempre desalinhadas do objeto; reforçar o rastro de ondulação desses objetos e do animal, hoje apagado a ponto de quase não aparecer — **conceito fechado (2026-12-17), pronto para lote**: V de esteira preso a pedra e tronco, com espuma na frente, mais forte no rio rápido; animal deixa V andando ou nadando e anéis parado ([conceito](conceito/mundo.md#árvores-caídas-contato-e-rio--conceito-fechado-2026-12-17)); toca a água — não anda junto com o AC12 na ondulação | água, rio | operador, 2026-12-17; **publicado na 0.1.107** (0ffae92): causa — cada pixel lia a própria correnteza, que zera na beira, e o rastro caía na direção padrão +Z e girava; agora pedra e tronco são cápsulas com a correnteza lida no objeto, e o shader desenha espuma na frente, V e cristas presos a ele; o animal deixa V andando e anéis parado; só uniforms; botões LOBO NO RIO COM PEDRA, RASTRO NA ÁGUA e INTENSIDADE DO RASTRO; na BAIXA não há V de pedra |
| R9 | barra de necessidades só em cores, de preferência sólidas, sem margem, minimalista; a barra da vida vermelha e mais grossa — **conceito fechado (2026-12-17)**: linha de necessidades por dentro da vida, ícones só no alerta, vida ferida com rastro e sombra do máximo, estados na ponta esquerda ([conceito](conceito/nucleo.md#necessidades-e-barra-unificada)) | barra (E1b), HUD | operador, 2026-12-17; **publicado na 0.1.101** (e4eabe1), junto das 3 respostas do E1b: vida `#d62828` 16 px com sombra do máximo, linha de 8 px por dentro (fome `#ffc61a`, sede `#1e9bff`, sono `#c38cff`), ícone só no alerta (< 25 %), rastro de 0,6 s, estados na ponta; E1b (a) e (b) já estavam certos, (c) o desmaio só acorda sozinho com o sono cheio e o toque acorda a partir de 25 %; botões FERIR 30 %, ZERAR TRECHO, ESTADO e BARRA NOVA/ANTIGA |
| R10 | **ajuste do E3e, pronto para lote** (operador, 2026-12-17): borboleta e libélula exageradas ~2×; vagalume vira ponto redondo e suave (textura minúscula) ([conceito](conceito/ecossistema.md#comida-mínima-e-microfauna)) | cenário vivo | perguntas da sessão do E3e; lote aberto em 2026-12-17  **Corrigido pelo operador (2026-12-17):** vagalumes e borboletas sem exagero de tamanho, corpo menor e com brilho e cores mais contrastantes, e as libélulas também (operador: "não precisamos de insetos gigantes"); as flores das manchas descem para o meio da grama  **Publicado na 0.1.108** (8842286; o 2× da 0.1.105 foi desfeito): vagalume com disco de 7 px, miolo `#FFFFD2` e halo `#8CFF1A`; borboleta a 1,2× com cores vivas e brilho de 0,35; libélula a 1,15×, azul `#00B4FF`; flores a 40–80 % da altura da grama local (14–27 cm); botões VAGALUME, BORBOLETA, LIBÉLULA e FLORES (NOVO/ANTIGO) |
| R11 | flores das manchas balançam com a brisa e com o sopro do bote, como a grama baixa (lei da altura, rápido e curto) (operador, 2026-12-17) | flores rasteiras, vento | operador, 2026-12-17; **publicado na 0.1.122** (78de6d2): causa — a rasteira do cenário vivo (as flores das manchas do R10) era um octaedro parado, e a flor da grama seguia a crista do B38; agora as duas usam `sim/flor_vento` (o capim da mesma altura no mesmo ponto: ponta 0,35 × h, ritmo 1,5/√h rad/s, ~4 rad/s numa flor de 14 cm; o sopro pela mola rápida do B41, período 1,1 s: sobe em ~0,17 s, volta ~30 % e assenta em ~2,2 s); só o patch do material, nenhuma chamada a mais; botão FLORES NO VENTO; o ponto de longe segue parado |
| R12 | **barra mais física** (operador, 2026-12-17, sobre a 0.1.101; pronto para lote): a linha interna fome \| sede \| sono com **margem à esquerda e à direita dentro da faixa vermelha**, mostrando que a vermelha é o corpo e não uma barra em cima e outra embaixo; barras **arredondadas** e com **sombreamento** para parecerem físicas entre si; ícones trocados por **símbolos minimalistas de formas básicas**, nada artístico | barra (R9), HUD | operador, 2026-12-17; **publicado na 0.1.111** (e85665a): BARRA: FÍSICA virou o padrão (R9 e ANTIGA seguem no botão); a vida é uma cápsula vermelha de 18 px e a linha fome \| sede \| sono corre dentro com margem de 4 px em cima e embaixo e 5 px nas pontas, raios concêntricos, gradiente, brilho de 1 px, pista afundada e sombra externa, só em CSS; símbolos SVG de formas básicas (fome círculo, sede gota, sono meia-lua; frio floco, calor sol, queimadura triângulo, veneno X); ESTADO (TESTE) ganhou QUEIMADURA e TODOS; custo do CSS no celular não medido |
| R13 | **vento do pulo mais natural** (operador, 2026-12-17, sobre a 0.1.97; pronto para lote): as folhas do sopro **vêm do chão e sobem rolando, indo para a frente**; as linhas de vento **mais transparentes e um pouco mais finas**, em maior número para compensar | vento visível (AC12) | operador, 2026-12-17; **publicado na 0.1.112** (eb364ee): folhas do sopro nascem a 1–4 cm do chão, sobem a 0,45–0,95 m rolando (7,5 rad/m) e avançam 1,6–3,0 m no rumo do pulo, pousando em 1,5–2,1 s; linhas de vento 40 traços (eram 28), opacidade 0,55 (0,9), 1,2 px (1,6), ainda 1 malha; números em `dados/vento_visivel.json`; botão SOPRO DO PULO AGORA |
| R13b | **folhas do sopro em redemoinho** (operador, 2026-12-17, sobre a 0.1.112): as folhas não sobem em onda; o vento vem de baixo e as levanta, e como o vento segue em frente, a resistência da folha faz ela subir e **torcer de volta para trás**, enrolando como num redemoinho (rolo de eixo horizontal, de lado para o rumo do pulo): a folha sobe e enrola para trás girando no sentido do rolo, e o rolo inteiro **avança com o vento, como uma onda**: um laço que deriva para a frente, e a folha cai um pouco à frente de onde subiu (operador via direção, 2026-12-17); botão para comparar com o R13; e as **linhas de vento muito mais translúcidas e difusas** (operador, 2026-12-17: hoje opacidade 0,55 e 1,2 px de traço nítido; borda suave, sem contorno duro, quase um véu) | vento visível (R13) | operador, 2026-12-17; **publicado na 0.1.118** (fb46ad4), na sessão do R13 retomada (a memória voltou inteira): folha num laço (trocoide) de rolo horizontal, raio 0,26–0,42 m, centro avançando 0,6–1,1 m por volta, sobe pela frente, passa por cima para trás e pousa à frente em 1,7–2,3 s, girando no sentido do rolo; linhas viram véu de 4,5 px com borda suave e opacidade 0,2 (era 1,2 px e 0,55), mesma malha; botão VENTO DO PULO: R13b / R13 |
| R15 | **tons da barra pelo bioma** (operador, 2026-12-17, sobre a 0.1.111): a barra de necessidades menos chamativa e artificial — **manter as cores originais e a clareza** (vida vermelha; fome amarela, sede azul, sono lilás; estados), ajustando só os **tons** (saturação e brilho, um leve puxão de matiz) para a paleta do bioma em que ela está (`biomaNoPonto`, paleta de `dados/estilo.json`/chão e folhagem do bioma), com transição suave ao trocar de bioma; o contraste com o fundo e a leitura do alerta piscando continuam garantidos; botão em ⚙ para comparar com o tom atual; e a barra **passa para o topo da tela**, não mais na base (operador, 2026-12-17), respeitando a área segura do S24 (câmera furada) e sem cobrir ⚙ nem o número da versão — pronto para lote | barra (R12), HUD | operador, 2026-12-17; **publicado na 0.1.121** (8e05f09), na sessão do R12 retomada: barra no topo, à direita do cartão (marca, versão, ⚙), abaixo da área segura, fase e aviso embaixo dela (a ANTIGA também); tom por bioma com saturação ×0,62–0,82, brilho ×0,86–0,97 e matiz puxado até 8° para o chão e a folhagem, contraste ≥ 3, troca em ~2 s (`barra_tom.ts`, blocos `barra.topo`/`barra.tom`); botão TOM DA BARRA: BIOMA / ORIGINAL |
| R14 | **sombra de contato e revisão das sombras, parte 1 — lote aberto em 2026-12-17** (operador, 2026-12-17): os arbustos com sombra do sol ficam só com ela, aperfeiçoada para aparecer no chão e na grama; as plantas baixas sem sombra ganham mancha de contato no estilo do junco, puxada do sol (sem sol volta ao pé, mais fraca), com a grama e as flores escurecendo pela base; força 0,6 e alcance ~0,9 × raio, presets A/B/C em ⚙; arbusto e moita viram abrigo para esconder-se e para a microfauna ([conceito](conceito/estilo.md#sombras-de-contato--conceito-fechado-2026-12-17)); pode tocar o shader da grama, por isso depois do R11 ou junto | flora F2, grama, sombras | operador, 2026-12-17 (pedido via gerência) |
| R14b | **sombra de contato, parte 2 — pronto para lote depois do R14**: a mesma técnica em aglomerados (flores rasteiras, escurecendo entre os elementos), cogumelos e microfauna (ponto no chão; sombra no chão abaixo dos voadores) ([conceito](conceito/estilo.md#sombras-de-contato--conceito-fechado-2026-12-17)) | flores, cogumelos, microfauna | operador, 2026-12-17 |
| R16 | resumo da vida **em números** na tela da morte (dias, comidas, caças, fugas e dano recebido por causa); ideia, não fila: revista depois do E6 | morte, HUD | operador, 2026-12-17 |
| R3 | afinar os degraus do Pixel 1/3 (1,5° / 1° / 10 %) se o operador pedir depois do teste | estilo de imagem | estudo PX |

---

## Bugs

Relatados pelo operador; a gerência registra e agrupa em **lotes** (mesmo
sistema ou mesma causa provável), e cada lote é uma sessão. O lote sai da
tabela quando é publicado — o git guarda o resto. **Bug que bloqueia o jogo
passa na frente de qualquer item.**

**Bug × retoque** (operador, 2026-12-14): entra aqui só o que **quebra a
leitura ou a função** (planta na rocha, animal preso, pegada fora da pata,
corte reto, coisa flutuando). Retoque de gosto vai para o
[Estacionamento](#estacionamento).

| # | bug | onde aparece | lote | estado |
|---|-----|--------------|------|--------|
| B45 | o rastro na água do R8 (0.1.107) está mal feito: (a) o **V do animal** está longe de um resultado decente; já havia um V/espuma e ondulações do animal antes (epicentros e rastro de `sim/agua_fluidez.ts`), só fraco: revisar o que existia e refinar em vez de recomeçar; (b) as ondulações de **pedras e troncos** fazem círculos que sobem **contra a corrente**, o que não é natural. Refazer com base no comportamento real de rastros em fluidos: obstáculo fixo na correnteza tem almofada e espuma rio acima, ondas paradas em V em relação ao objeto, com os braços abertos rio abaixo, e esteira turbulenta com redemoinhos e fios de espuma levados rio abaixo, sem anel que se expanda para montante; animal andando ou nadando deixa a esteira de Kelvin (V de ~19,5° de meia-abertura, ondas divergentes e transversais, espuma no peito), medida em relação à água, de modo que no rio o V e os anéis derivam com a corrente (operador, 2026-12-17: "coloque um esforço maior") | água, rio | — | **feito** (B45, [água](guias/agua.md#rastro-na-água-b45), [estudo](estudos/agua/)): obstáculo com padrão parado nele — almofada e espuma na face de montante (no tronco, a face inteira), V de Kelvin (19,5°, fechando a ~12° no rápido) com divergentes e transversais paradas, esteira com fios de espuma e redemoinhos de von Kármán (St 0,2) descendo a 0,85 v; anéis só na água parada; o animal reaproveita os epicentros A5b no referencial da água (c = U/3 → 19,47°, deriva pela correnteza de onde nasceu) com a proa e as transversais (λ = 2πU²/g) pela velocidade relativa; RASTRO NA ÁGUA B45/R8/ANTIGO, LOBO NO TRONCO NA ÁGUA, LOBO NADANDO NO RIO / NA ÁGUA PARADA; sem uniform nova; FPS no aparelho não medido |
| B47 | o job `publicar` do CI Web falha com frequência por instabilidade do GitHub Pages ("Fetching artifact metadata failed"): runs #717, #720 e #722 (este também no rerun), 2026-12-17; o site só fica em dia porque um run seguinte publica por cima — um commit de jogo isolado pode ficar sem ir ao ar. Dar ao passo de deploy uma nova tentativa automática com espera, e conferir a `concurrency` do Pages entre runs seguidos | CI (`.github/workflows/web.yml`) | — | pronto para lote |
| B46 | a conferir (relato da sessão do B44b, 2026-12-17): com o traço ao longo de um tronco caído **em terra firme**, ela pula para cima do tronco duas vezes — comportamento do R7, anterior ao B44; ver no E6 se incomoda | contato, árvores caídas | — | a conferir no E6 |
| B44 | sobra do R6 (0.1.110) no contato do R7: (a) o colisor `CAIDO` de `sim/contato.ts` não conhece a caída recente e usa o padrão 3,7 u · raio 0,28; o certo vem de `FormaCaida` (~5,4 u · ~0,15 u); (b) a ponte do R6 deixa o corpo andar no topo do tronco sobre água ou vala, mas o colisor do R7 faz ela contornar ou pular: falta decidir **como ela sobe na ponte** (conceito com a direção) | contato, árvores caídas | — | (a) **feito** (B44a): o colisor de toda caída sai de `eixoDaCaida` (`sim/caidas.ts`), a mesma fonte da `FormaCaida` — recente 3,7 u · 0,28 → 5,4 u · 0,145; antigas com o mesmo comprimento e o raio médio da malha (`RAIO_CAIDO`), o rio no eixo horizontal; copa deitada segue sem colisor (`tests/b44a_colisor_caida.test.ts`), **publicado na 0.1.115** (fb03954); (b) **publicado na 0.1.117** (04566bd): o colisor do tronco-ponte vai marcado (`marcarPontes`); o traço que adere (`aderePonte`: até 0,5 m do eixo por 1,5 m, ou no sentido até 35°) não barra — ela sobe com o pulinho automático, anda centrada (a água não conta) e desce na ponta ou onde o traço sai; traço que cruza contorna ou pula; terra firme igual; botão LEVAR À PONTE (`tests/b44b_ponte.test.ts`) |
| B43 | (a) o relatório noturno de evolução (E5) abre ao anoitecer de qualquer jeito; deve abrir **só quando o animal vai dormir** à noite; (b) a faixa do junco (B40) com largura padrão 1,2 u passa a **0,9 u** (força 0,6); (c) a corrida do predador **um pouco mais lenta** que a corrida dela, diferença bem pequena: só alcança se ela estiver desprevenida ou parar de correr no máximo (operador, 2026-12-17) | fases (E5), juncos, perigo | — | **publicado na 0.1.109** (454ee9f): (a) o relatório abre só quando ela dorme à noite (toque ou desmaio; luz < 0,3, rearma acima de 0,6; uma vez por noite); (b) faixa do junco com presets A 0,6 · 0,9 u (padrão), B 0,75 · 0,9 u, C 0,6 · 1,2 u; (c) `fracao_da_corrida_dela` 0,95 sobre a corrida máxima dela (adulta 5,84 / ele 5,55 m/s) e botão SOBREVIVÊNCIA › PREDADOR PERTO (TESTE) a 6 m. Aviso: o sprint dura ~2,2 s, então fugir só correndo quase nunca basta; o E4b-1 mantém a regra (c) |
| B42 | os frutos no chão ficam escondidos na grama; deixar visíveis e aumentar um pouco o tamanho dos frutos (operador, 2026-12-17, 0.1.95) | frutos, grama | E3d | **publicado na 0.1.99** (4661f3b): todo fruto 1,15× maior; no chão, mais 1,3× e 0,14 u acima da grama; botão FRUTOS NO CHÃO: VISÍVEIS/ANTIGO |
| B41 | as árvores saltam para o lado quando o sopro do bote chega; o certo é elástico: o tronco e o corpo levam um tempinho para se curvar e voltam devagar; as folhas reagem antes e mais, mas também não saltam do nada (operador, 2026-12-17, 0.1.90) | flora, copas, sopro do bote | AC12 | **publicado na 0.1.100** (72ab796): causa — a crista já nascia com 30–60 % do pico; agora uma mola amortecida parte de zero, chega ao pico em ~0,5 s, volta com ~20 % do outro lado e assenta em ~3 s; as folhas seguem a copa (folha solta por vértice exigiria mexer nos frutos) |
| B40 | a sombra na ligação da água com o junco não aparece (relato do operador via direção, 2026-12-17). Importa para o jogo: é o abrigo de peixes e sapos da microfauna (E3d). **O efeito existe e está ligado**: R5/R5b, malha `sombra-junco` em `grama_view.ts`, força 0,4, deitada na superfície da água desde a 0.1.81, botão SOMBRA DO JUNCO. Suspeitas da gerência, a conferir: a mancha é do tamanho do cartão de cada plano (`raioAo` 0,85 × largura), pequena demais para a câmera do jogo; o junco com o pé no seco deita a mancha no chão, e não na água; a ordem e a profundidade com a água (`renderOrder` 4 depois da água 3). Talvez falte conceito: uma faixa escura contínua na água ao longo da touceira, e não manchas por haste | beira d'água, juncos | — | **publicado na 0.1.95** (1844984): causa — a mancha era desenhada, mas ficava quase toda escondida debaixo das hastes; agora uma faixa contínua na água ao longo da touceira (`sim/mapa/abrigo_junco.ts`, uma chamada por chunk), força 0,6 e largura 1,2 u; botões SOMBRA DO JUNCO e FAIXA DO JUNCO (A/B/C); `abrigoJuncoEm(x, z, semente)` pronto para o E3d; limpeza candidata: `LoteGrama.aguaBeira` ficou sem uso |
| B39 | pico de ~100 ms num quadro, na fase `luz_agua` (90 ms de CPU), 2,5 s depois de uma troca de janela (registro do operador, 0.1.73, semente 1547459111) | água, fluidez | — | **publicado na 0.1.88** (09d99d0): a caixa de `correntes` cruzava a divisa de bacia e calculava bacias frias na thread principal; agora o Worker manda as bocas da janela (`OTIM.bocasDoWorker`), pior quadro 64 → 0,19 ms medido em Node; `luz_agua` sai em etapas no registro (`agua_luz`, `agua_fluidez`, `agua_bocas`, `agua_neblina`); falta conferir no aparelho. Risco da mesma família, não visto: o corpo cruzando a divisa longe da água (cairia em `corpo` ou `camera`) |
| B36 | o bote andando pula reto para a frente e sai muito do caminho; o certo é mirar o ponto do caminho no fim do alcance do bote (atalho em linha reta até esse ponto, mesmo com curvas) e seguir a rota de lá (operador, 2026-12-17, 0.1.85) | bote, rota | bote | **publicado na 0.1.88** (feebb29): andando, o bote mira o ponto do caminho a um bote de distância e cai na rota (atalho); fim do caminho se ele acabar antes; a marca vale primeiro |
| B37 | o bote às vezes trava o jogo: tela branca, câmera fora do mapa, erros de posição e até teletransporte (operador, 2026-12-17, 0.1.85) — **bloqueia o jogo** | bote, corpo, câmera | bote | **publicado na 0.1.88** (feebb29): causa — `Corpo.rebasear` não movia o voo do bote nem a decolagem do pulo na troca de janela; agora move, e `Corpo.passo` e a câmera rejeitam posição inválida |
| B38 | o vento do bote não move nada; deve empurrar com força grama, arbusto e árvores perto da linha e da área do bote (operador, 2026-12-17, 0.1.85) | bote, vento, flora | bote | **publicado na 0.1.90** (f5c283b): o sopro do bote chega à grama, à flora e às copas (uniform `uSopro`, sem passe novo); botão SOPRO DO BOTE 1× / 2× / DESLIGADO; força a escolher no aparelho |
| B35 | ao desligar SOBREVIVÊNCIA o lobo continua no tamanho reduzido (bola de pelo ou fase do E5); o certo é voltar ao tamanho normal, como o guia descreve. Suspeitos: `galapago-bola-de-pelo` salvo e a escala da fase do E5 não desfeitos (operador, via direção, 2026-12-17) | sobrevivência, lobo | E1b | entra na sessão do E1b, junto da SOBREVIVÊNCIA desligada por padrão |
| B33 | o pontilhado do caminho some atrás de grama, folhas, mato e afins (operador, 2026-12-17, 0.1.73); decisão: desenhado **sempre por cima**, com contorno escuro fino | caminho, grama, flora | caminho | publicado na 0.1.76 (2d6f1dc); botões CAMINHO POR CIMA e CONTORNO DO CAMINHO; o operador confere no aparelho |
| B34 | o caminho ainda trata árvore como alvo e "ataca" a árvore; resquício das primeiras versões, já abolido (operador, 2026-12-17, 0.1.73) | caminho, alvos | caminho | publicado na 0.1.76 (2d6f1dc): nada do mapa é alvo; o único alvo é o reativo dos testes |
| B32 | cratera em terra aparece cortada por uma borda reta por alguns quadros, até a próxima troca de janela (suspeita: máscara da grama da janela) | cratera, grama | — | a confirmar no aparelho |

---

## Blocos fechados

Não são mais lista de tarefas: o que existe e cada decisão do operador estão
nos guias; o detalhe de cada etapa, no git.

- **Água, visual e fluidez** (A0–A8c), **margens naturais** (N1–N6, CB–CB3,
  P1, V1) e **rios, margens e pântano** (R1–R7): [guia da água](guias/agua.md).
- **Estilo visual** (E0–E8), **estilo de imagem** (PX, ESTILO2 só com o xBR
  em `?estilo2=xbr`) e **névoa de perto**: [guia de arte](guias/arte.md).
- **Fase 1, fundação do mundo** (S1, T1–T3b, frutos F1, F2, V2–V3, item 5
  do calendário) e **espécies frias** (GL3a): [flora](guias/flora.md),
  [clima](guias/clima.md), [mundo](guias/mundo.md).
- **Mapa global** GL0, GL1, GL1b e os estudos M0 e MB:
  [mundo](guias/mundo.md#temperatura-por-lugar-e-escala-gl1),
  [biomas](conceito/biomas.md), [montanha](conceito/montanha.md).
- **Revisão depois da Fase 1**, ondas 1 e 2, e **desempenho da ALTA**, lotes
  1–12 e 9b (mata a 60 fps em 99 % dos quadros na 0.1.38): relatórios em
  `docs/revisao/` e [guia web](guias/web.md).
- **Painel ⚙**, **controles no computador e câmera** (vista íntima),
  **versão visível**: [criatura](guias/criatura.md), [web](guias/web.md).

## Fora do roadmap (confirmados)

- Descartados em 2026-12-04: evolução por vivência (P5), fatia vertical
  (P7), loop diário (P8), troca do modelo do lobo (P29), plano de otimização
  do Godot (P25). O **esqueleto** não é a fatia vertical: a fatia é um
  pedaço polido; o esqueleto é o jogo inteiro em versão crua.
- Não escolhidos: F4 (colmeia e mel); copas de reserva; sombra de copa
  simplificada (rejeitada no aparelho); aquarela e chão pintado do ESTILO2;
  menos grama por qualidade (D-L1).
- Próximo jogo (civilizado estilo Pokémon utópico): fora de escopo; gancho
  preparado no item 19.
