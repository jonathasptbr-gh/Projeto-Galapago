# Água — direção

> As etapas A0–A6 estão feitas e descritas no [guia da água](../guias/agua.md);
> a direção escolhida pelo operador em 2026-12-10 foi **cristalino**, reflexo
> **R2** (por tela) e brilho **B2** (cintilação na direção do sol), com os
> ajustes registrados no [roadmap](../ROADMAP.md#água--visual-e-fluidez-feito).
> Este texto vale para o que ainda vai nascer em volta da água e para ajustes
> de aparência.

## Alvo

- **Cristalino** nos lagos e rios: leito à vista no raso, cor pela
  profundidade, reflexo da cena e cintilação do astro de frente.
- **Pântano parado e turvo:** água opaca que espelha o céu, leito escondido;
  a cor e a absorção ficam em `estilo.json` (`agua.turva`,
  `agua.absorcao_turva`) para ajuste a pedido.
- Peças novas na água (plantas da F3, fauna de água) seguem a luz e o clima
  da cena e cabem nos cortes por perfil (ALTA/MÉDIA/BAIXA) só por uniforms.

## Fora do que existe

- **Gelo:** no inverno a água segue líquida. Congelar é decisão do operador
  (muda travessia e mecânica, não só aparência).
- Margens, várzea, pântano e plantas de água formam o bloco
  [rios, margens e pântano](../ROADMAP.md#rios-margens-e-pântano-agora) (R1–R6).
- **Grama sob a poça** (achado da A7): a grama é instanciada na montagem do
  chunk e não lê a água da grade, então a poça de chuva no gramado fica quase
  toda escondida pelas lâminas — antes e depois da A7. Deitar ou encurtar a
  grama onde há água viva (uma amostra a mais por instância de grama, e uma
  textura da profundidade subindo quando a grade muda) é decisão de design e
  de custo do operador. A água em chão nu (cratera, aterro, margem) já aparece.

## Riscos e limites

- Celular: a cena tem ~460–550 chamadas de desenho e ~0,8–1,2 M triângulos
  (captura de 2026-12-10). Captura não mede FPS: o operador confere
  `?debug=1` no aparelho.
- A captura por software não mostra bem brilho e movimento; o acerto fino
  pede rodadas de vídeo/olho no celular.
- Sem gasto externo (texturas pagas, APIs) sem autorização.

## Tipos de margem (análise, 2026-12-13)

Pedido do operador depois da A8c: hoje quase toda margem é o mesmo perfil
(concha + faixa rasa + subida até o chão, com lama), e lê como "valeta".
O barranco agradou porque a grama vai até a borda dele. Possibilidades, todas
como parâmetros contínuos do mesmo perfil (`chaoCortado`: largura da faixa
rasa, largura e expoente da subida) mais o alcance da grama
(`pertoDaAguaNaArea`) e da lama (casca), escolhidos por lado do rio pelo
contexto e por um ruído largo, sem fronteira:

| tipo | forma | onde nasce | o que muda |
|---|---|---|---|
| **gramado até a água** | encosta mansa e larga, sem faixa de lama; a grama encolhe só nos últimos 0,1–0,4 u e alguns fios ficam na água rasa | campo e planície, chão pouco acima do rio (< ~0,4 u), trecho reto ou de remanso | subida larga e de expoente baixo; faixa de grama curta; lama só em manchas raras |
| **várzea / brejo** | faixa larga quase no nível, água espalhando em dedos rasos, juncos/taboa | baixada ao lado do rio, perto do lago e do pântano | faixa rasa de 2–4 u; poças fixas rasas; flora nova de brejo |
| **praia de cascalho** (existe na curva de dentro) | banco de seixos largo | curva de dentro | só ampliar: banco maior nas curvas fortes |
| **barranco** (A8c) | parede de terra, grama até a borda | curva de fora, canal encaixado | variar altura e camadas de terra; raízes expostas |
| **laje de pedra** | margem e leito de rocha, pequenos degraus d'água | serras (chão alto e íngreme), corredeiras | rocha no lugar da lama; pedras grandes; os degraus do nível viram quedinhas |
| **terraço** | dois níveis: um patamar baixo (várzea estreita) e, atrás, o barranco | rio médio e grande, vale largo | perfil com dois degraus em vez de um |
| **beira de mata** | árvore inclinada sobre a água, raízes na beira, folhas boiando | floresta | decoração da flora na beira; sombra na água |

Recomendação: começar pelo **gramado até a água**, que mais diversifica
com menos peça nova (só parâmetros do perfil, da grama e da lama), e pela
**várzea** perto do lago. Depois a laje de pedra nas serras. Cada lado do rio
ganharia uma "receita" contínua (como o `barranco` da A8c), levada ao chão
por mais canais do atributo `margemViva` (a receita e o gramado existem
desde a R1: [guia](../guias/agua.md#receita-de-margem-e-gramado-até-a-água-r1); cascalho e barranco variado
na R2: [guia](../guias/agua.md#praia-de-cascalho-e-barranco-variado-r2); várzea na R3:
[guia](../guias/agua.md#várzea--brejo-r3)). Decidido em 2026-12-13: todos
entram, na ordem do [roadmap](../ROADMAP.md#rios-margens-e-pântano-agora)
(R1 gramado, R2 cascalho e barranco, R3 várzea, R4 pântano, R5 laje, R6 beira
de mata com a F3); o terraço fica na fila do bloco.

## Linha da margem e correnteza (análise, 2026-12-13)

Observação do operador depois da R1: a linha d'água do rio segue alinhada
demais, como um canal. A margem deveria ondular de leve — alargar e afinar,
fazer voltinhas e pequenas reentrâncias — pelas pequenas variações do
terreno da borda. E a correnteza deveria ser rápida no meio e ir parando
até a margem; riacho rápido de encosta forte oscila pouco na margem, rio
lento e largo oscila mais.

**O que existe hoje** (medido no código):

- A largura da lâmina já varia (A8, `fatorMargem` na
  [hidrografia](../../web/src/sim/mapa/hidrografia.ts)): dois ruídos de
  mundo de ondas ~10 u e ~5 u, ±42% da meia largura, um campo por margem.
  A amplitude é **a mesma em todo rio**, sem relação com declive, largura
  ou velocidade; num fio de 0,6–1 u de meia largura isso dá ±0,3–0,4 u
  numa onda de 10 u — pouco para o olho, que lê canal. Não há onda curta
  (1–3 u), que é o que faz a reentrância e o "dente" de terra.
- A correnteza desenhada (`fluxoVisual` em
  [agua_fluidez](../../web/src/sim/agua_fluidez.ts)) tem velocidade única na
  seção, pelo declive do nível; só a pluma da foz desacelera. O friso de
  espuma da beira já depende da velocidade (A8b), mas não há perfil
  centro → margem.

**Proposta** (para estudo, sem implementar):

1. **Amplitude pela energia do rio:** um índice de "calma" por ponto,
   `calma = (1 − correnteza normalizada) × largura relativa`, faz a
   amplitude do ruído da margem ir de ~±15% (riacho rápido de encosta: a
   água corta reto, margem firme) a ~±50% (trecho lento e largo, remanso,
   perto da foz e do lago). Contínuo ao longo do rio, sem quina.
2. **Uma oitava curta:** somar uma onda de ~2–3 u com amplitude pequena
   (≤ 0,25 u absolutos, também pela calma) para as reentrâncias e pontas de
   terra; limitada pela malha de 0,5 u (`MEIA_LAMINA_MIN`) para não virar
   dente. O contorno analítico (A5c) já desenha a linha entre os vértices,
   então a onda curta aparece sem refazer a malha.
3. **A margem segue o chão:** onde o terreno da borda sobe um pouco (ruído
   do relevo), a água recua; onde baixa, ela entra — amarrando a onda à
   altura do chão em vez de um ruído solto. Combina com a receita de
   margem (R1): gramado e várzea ondulam mais, barranco e laje menos.
4. **Perfil de velocidade na seção:** a velocidade desenhada cai do eixo
   para a beira (≈ `1 − (d/meia largura)²`, chegando a ~0 na linha d'água);
   as linhas de fluxo e a espuma andam rápido no meio e quase param na
   margem, e as reentrâncias viram remansos parados. Só desenho: o
   `velocidadeCorrenteza` da regra (travessia, respingos) não muda.

**Riscos:** a largura mexe no contorno, então o censo da A5c, a travessia
e o vau precisam passar de novo; os fios d'água (riacho fino) não podem
estreitar abaixo de `MEIA_LAMINA_MIN`; a junção e a foz já usam máximo suave
e podem pedir ajuste. Teste lógico mede a amplitude por trecho; a leitura de
"canal" contra "rio natural" é de olho, no aparelho.
