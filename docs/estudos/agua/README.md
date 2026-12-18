# Estudo AC16 — a água: onde ela gasta e onde economizar

> Pedido do operador (2026-12-18): "abra um estudo sobre a água". Este estudo
> **não muda o jogo**. Traz o diagnóstico, as propostas em ordem, **dez etapas
> novas no TESTE DE GPU** e uma escolha visual desligada (a cáustica nova, no
> botão CÁUSTICA de ⚙ › TESTES DA VERSÃO e no teste guiado `ac16_caustica`).
> O próximo TESTE DE GPU do operador decide o que vale.
>
> **Depois (AG1, 2026-12-18):** a cáustica NOVA foi aprovada e ficou fixa; o
> botão CÁUSTICA, a chave, a cáustica de dois ruídos, a etapa
> `agua-caustica-nova` e o teste guiado `ac16_caustica` saíram
> ([guia](../../guias/agua.md#medição-da-luz-da-água-ac16)).

## Os números de partida

TESTE DE GPU da 0.1.159 no S24 (chuva, sol a 50°, dpr 1,753, quadro parado
de referência 59,8 ms):

| Item | Custo | Leitura |
|---|---|---|
| água inteira (etapa `agua`: lagos, rios **e poças**) | 15,2 ms (25 %) | esconde as duas malhas |
| luz da água (etapa `agua-luz`) | 10,0 ms | refração, reflexo por tela e cáusticas juntos, **e as duas cópias da tela** |
| o resto da lâmina | ~5,2 ms | vértice, espuma, correnteza, rastro, anéis da chuva, brilho do sol |

CPU, picos de 17–23 ms em quadros isolados: `agua_cenario` até 14,2 ms,
`agua_mancha` até 9,9 ms (média 1,6), `agua_micro` até 8,5 ms e 131,8 ms no
1º quadro da abertura.

Três leituras guiam o resto:

- **A etapa `agua-luz` desliga mais do que o shader.** Com refração e reflexo
  desligados, a primeira lâmina do quadro deixa de **copiar a tela** (a cor
  da cena opaca, `copyFramebufferToTexture`) e de **copiar a profundidade**
  (`copyTextureToTexture`, um blit). No Adreno, que desenha por ladrilhos,
  copiar no meio do quadro obriga a gravar o que já foi desenhado na memória
  e a recarregar cor e profundidade para continuar: é uma quebra do passe, um
  custo que não aparece no texto do shader. Os 10 ms são cópias + raio do
  reflexo + leituras da refração + cáusticas.
- **O teste foi na chuva, e a chuva põe água no chão todo.** As poças e a
  cheia (`pocas_relevo`) usam o **mesmo material** da lâmina de lago e rio
  (contorno, refração, reflexo por tela com 32 passos, cáusticas). Na chuva
  elas podem cobrir boa parte do chão na tela, e cada pixel de poça paga o
  mesmo raio que um pixel de rio. A etapa `agua` mede os dois juntos.
- **As fases de CPU `agua_*` quase não são água.** Desde o B52 a fase `agua`
  do registro é tudo entre o preparo e o fogo. `agua_micro` é a microfauna,
  `agua_cenario` é o cenário vivo (vagalumes, borboletas, flores rasteiras) e
  `agua_mancha` era a mancha de contato dos vivos (R14b), que **saiu no RT1**
  (0.1.161). Os picos dessas três não vêm da água.

## Diagnóstico — o que cada parte custa e por quê

### O caminho do quadro

1. A cena opaca desenha no alvo da cena (sem MSAA).
2. A primeira lâmina de lago ou rio (`onBeforeRender = copiarFundoAgua`) copia
   a cor do alvo para `tAguaFundo` e, com o reflexo por tela ligado, a
   profundidade para `tAguaProf`, e religa o alvo.
3. Lagos e rios (`renderOrder` 2) e poças (3) desenham transparentes, sem
   escrever profundidade, lendo as duas cópias.

### A lâmina, por fragmento (ALTA)

| parte | o que faz | leituras de textura | conta |
|---|---|---|---|
| **reflexo por tela** (A3) | marcha 32 passos quadráticos na profundidade copiada, 6 de refino por bisseção no acerto, e o desfoque de 4 vizinhos (cada um lê cor e profundidade) | até 32 + 6 + 1 + 8 = **47** | laço com saída antecipada; pixels vizinhos saem em passos diferentes (divergência) |
| **refração** (A2) | o leito no pixel e no pixel desviado pela onda, lei de Beer por canal | 2 | pouca |
| **cáusticas** | dois ruídos de valor (4 hashes inteiros cada) e a linha onde se cruzam | 0 | ~8 hashes inteiros + 2 interpolações |
| espuma da correnteza | `aguaRiscos`: 2 fases × 2 oitavas de ruído (16 hashes); na corredeira, mais 16 | 0 | média |
| rastro (epicentros) | laço de até 24 ondas, cada uma com 2 ruídos depois da rejeição | 0 | pouca parado, alta no rastro |
| obstáculos (ANTIGO) | laço de até 12 pedras e troncos | 0 | baixa (rejeição cedo) |
| anéis da chuva | 2 grades de anéis no ALTA (1 no MÉDIA) | 0 | baixa |
| brilho do sol e da lua (B2) | 5 ondas + 2 gradientes de ruído | 0 | só com o astro aceso (na chuva, apagado) |
| **ramos R8 e B45** | o V preso ao objeto, a proa, os anéis do animal, o padrão parado do B45 e a fervura | 0 | **nunca rodam**: o ANTIGO é fixo desde o B45d; o código continua no programa (registradores, tamanho) |

O raio do reflexo domina o fragmento: é a única parte com dezenas de leituras
dependentes por pixel, e ele vale nas poças também. A refração e a cáustica
são baratas por pixel; o que pesa ao redor delas é a **cópia da tela**, que a
refração e o reflexo dividem.

### O que vale nas poças

`criarPocas` usa `materialAguaRasa([RASA, FUNDA], { contorno: true })`: o
mesmo programa da lâmina de lago e rio, sem só a beira viva. Uma poça de 2 cm
marcha o mesmo raio de 32 passos de um lago. O reflexo na poça tende a cair
no céu pintado (a poça fica no chão aberto e o raio sobe; acerta árvore só
junto dela), então o raio é pago e pouco usado. Na cheia (A7e) a mesma
lâmina cobre o rio que transbordou.

### A CPU

| etapa | o que é de fato | por que pica |
|---|---|---|
| `agua_cenario` | `quadroDoCenario`: o cenário vivo (`sim/cenario_vivo` + `cenario_vivo_view`) | a cada célula de 5 m que ela cruza (correndo, ~1 vez por segundo) a lista de plantas é refeita e `refazerPlantas` **zera o cache do chão de todas as plantas** (`chaoPlantas = new WeakMap()`), consultando de novo `altura`, `crescerDaGramaEm` (a margem da grama, a consulta cara do B52) e `semPlanta` para até 720 plantas no mesmo quadro; as manchas novas (`manchaDaCelula`) também leem o mundo no quadro |
| `agua_mancha` | `ManchaVivos.atualizar` (R14b) | **saiu no RT1** (0.1.161): a etapa ficou vazia |
| `agua_micro` | `quadroDaMicrofauna` | a abertura lia o anel inteiro de células no 1º quadro; o **B51c** já repartiu (`celulas_por_quadro`). Sobra o pico de célula nova (as consultas da beira do sapo e do raso, B52) |
| `agua_passo`, `agua_pocas` | a água de fato (`Agua.passo` a 30 Hz, a malha das poças) | não apareceram nos picos |

## Propostas, em ordem

Ganho estimado pela leitura do código (o aparelho confirma), risco de
regressão e efeito na imagem. As cinco primeiras não mudam o que o operador
vê; a cáustica (6) muda de propósito.

| nº | proposta | ganho estimado | risco | efeito visual | etapa que mede |
|---|---|---|---|---|---|
| 1 | **Poças com reflexo só do céu**: a lâmina das poças e da cheia sem o raio na cena (lagos e rios ficam com ele) | **2–5 ms na chuva**, 0 no seco | baixo (uma chave no material da poça) | pequeno: some o reflexo de tronco, copa ou lobo dentro da poça (fica o céu); na cheia, também no rio transbordado | `agua-pocas-so-ceu` (e `agua-sem-pocas` dá o teto) |
| 2 | **Raio do reflexo com 16 passos** (de 32), mesmo alcance e os 6 de refino | 1–3 ms | baixo | reflexo de objeto fino e longe pode falhar num pedaço; perto da água os passos já são densos (marcha quadrática) | `agua-reflexo-16-passos` (`agua-reflexo-ceu` dá o teto do raio inteiro) |
| 3 | **Tirar o R8 e o B45 do shader** (e o `uAguaR8`, os uniforms do V e da proa); o ANTIGO fica como o único | 0–1,5 ms | nenhum na imagem (mesmos números); o código sai | nenhum | `agua-sem-r8-b45` |
| 4 | **Reflexo sem o desfoque de 4 vizinhos** | 0,3–1 ms | baixo | o reflexo de longe fica um pouco mais nítido (a nitidez já é 0,8: o desfoque só age no último quarto do alcance) | `agua-reflexo-sem-desfoque` |
| 5 | **Anéis da chuva numa grade só** (o do MÉDIA) | 0,2–0,6 ms na chuva | baixo | metade dos anéis na água | `agua-chuva-1-camada` |
| 6 | **Cáustica nova** (escolha do operador, que não gosta muito da de hoje): uma rede de células numa textura de 128² que repete, lida duas vezes em escalas e derivas diferentes, com o mínimo das duas | 0–0,8 ms (troca ~8 hashes por 2 leituras) | baixo | **muda**: de manchas moles onde dois ruídos se cruzam para linhas finas e claras que se cruzam e mudam devagar, a forma clássica da luz no fundo de um riacho; mesma força, mesma profundidade, some no turvo como hoje | `agua-caustica-nova` (`agua-sem-causticas` dá o teto) |
| 7 | **Cenário vivo sem o pico**: não zerar o cache do chão das plantas a cada refazer (as plantas da mancha são os mesmos objetos, guardados em `manchas`); limpar só em edição de relevo ou troca de janela; ler as manchas novas aos poucos, como o B51c fez na microfauna | pico de `agua_cenario` de ~14 ms para ~1–3 ms | baixo | nenhum | o registro (`etapas_streaming`, `quadros_lentos`): não tem etapa de GPU |
| 8 | **Nomes certos no registro**: `agua_micro`, `agua_cenario` e `agua_mancha` viram etapas de uma fase "vida" (ou ganham esse prefixo), e a `agua_mancha` vazia sai | 0 | nenhum | nenhum | — |
| 9 | **Microfauna**: o mesmo cache por célula para a beira do sapo e o raso (só proposta: o B51c e o R18c mexem ali) | o resto do pico de `agua_micro` | — | nenhum | o registro |

Leitura do teste: a soma de `agua-reflexo-ceu`, `agua-sem-refracao` e
`agua-sem-causticas` comparada com `agua-luz` diz quanto é a **cópia da tela**
(a parte que nenhuma delas tira sozinha). Se a cópia for grande (mais de
~3 ms), vale um spike próprio (abaixo).

Captura no SwiftShader (semente 42, LOBO NO RIO COM PEDRA, 360×640,
ampliada 3×; só forma, não cor nem tempo):
[em cima a de hoje, embaixo a nova](ac16_caustica_atual_nova.jpg). A nova
tem linhas mais finas e mais retas (bordas de célula) e lê um pouco mais
fraca; força e curvatura são números fáceis de ajustar se o operador
escolher a forma.

### O que não entra, e por quê

- **Mudar o rio de antes** (espuma, ondulação, riscos da correnteza, rastro):
  é a referência do operador (B45c, fixo no RT1). Nenhuma proposta toca a
  espuma, a correnteza ou o rastro do ANTIGO; o R8 e o B45 saem só porque
  nunca rodam.
- **Mapa de sombra**: fica no 4096 (decisão do operador); a água não projeta
  sombra.
- **Reflexo em meia resolução ou reaproveitado do quadro anterior**: tiraria
  boa parte do raio e da cópia, mas é uma mudança de estrutura (outro alvo,
  reprojeção, rastro de borda no movimento). Só se as etapas 1 e 2 não
  bastarem e a cópia medir alto: spike de 1 dia com critério de aceite
  (mesma imagem parada, sem fantasma andando).
- **Uma cópia só para lagos e poças**: já é assim (`fundoAgua.copiado` vale
  para o quadro inteiro).
- **Cortar a refração**: ela é barata por pixel (2 leituras); o que pesa é a
  cópia, que o reflexo também usa. A etapa `agua-sem-refracao` confirma.

## As etapas novas do TESTE DE GPU

Dez etapas, logo depois de `agua-luz`, só no perfil que desenha a parte
medida (no MÉDIA ficam 4, no BAIXA 2). O padrão do jogo não muda: as chaves
de medição nascem no valor de hoje (`OTIM.aguaCodigoR8B45`,
`aguaCausticasNoShader`, `aguaReflexoDesfoque` e `aguaPocasComRaio` ligadas;
`aguaCausticaNova` e `aguaReflexo16Passos` desligadas), e só o teste as
troca, num bloco de cada vez. As que trocam o programa compilam no 1º bloco,
descartado. Com elas no padrão, a chave de programa e o texto do shader são
os de antes ([`agua_medicao.ts`](../../../web/src/agua_medicao.ts)).

| etapa | o que o bloco faz | negativo = |
|---|---|---|
| `agua-sem-pocas` | esconde as poças e a cheia | o custo das poças |
| `agua-pocas-so-ceu` | poças sem o raio do reflexo | proposta 1 |
| `agua-reflexo-ceu` | lagos, rios e poças sem o raio e sem a cópia da profundidade | o teto do reflexo por tela |
| `agua-reflexo-16-passos` | o raio com 16 passos | proposta 2 |
| `agua-reflexo-sem-desfoque` | sem as 4 amostras do desfoque | proposta 4 |
| `agua-sem-refracao` | sem a refração (mistura por alfa, como no MÉDIA) | a refração sem a cópia |
| `agua-sem-causticas` | o programa sem cáustica | o teto de qualquer cáustica |
| `agua-caustica-nova` | a cáustica nova | proposta 6 (positivo = mais cara) |
| `agua-sem-r8-b45` | o programa sem os ramos do R8 e do B45 (mesma imagem) | proposta 3 |
| `agua-chuva-1-camada` | anéis da chuva numa grade só | proposta 5 |

ALTA: 54 etapas, 109 itens (com a `copas-sombra-de-antes` do AC15; eram 44 e 89). Teste da lógica:
[`ac16_agua_medicao.test.ts`](../../../web/tests/ac16_agua_medicao.test.ts);
prova no navegador: [`teste_gpu.spec.mjs`](../../../web/e2e/teste_gpu.spec.mjs)
(todas as etapas compilam, nada fica trocado, o mesmo quadro no fim).

## O que precisa do operador

- **Um TESTE DE GPU** na versão deste estudo, **com chuva** (as poças) e, se
  der, outro **com sol**, perto de um rio (o reflexo da mata e a cáustica no
  raso). Rodar com CÁUSTICA em ATUAL.
- **O teste guiado** `ac16_caustica`: CÁUSTICA ATUAL × NOVA no rio com pedra,
  ao meio-dia.
- Um **registro andando** (COPIAR REGISTRO depois de correr uns minutos pela
  mata e pela beira) para os picos de CPU depois do RT1 e do B51c:
  `agua_mancha` deve estar zerada e `agua_micro` sem o pico da abertura.

Não foi medido aqui: nenhum tempo de GPU (o contêiner não tem GPU; os números
são do código e do teste de 0.1.159), a cara da cáustica nova no aparelho e
os picos de CPU depois do RT1 e do B51c.
