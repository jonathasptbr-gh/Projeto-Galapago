# Ecossistema — ideias pendentes

> Conceito, **não código executável nem autorização automática**. O que já
> existe está nos [guias](../guias/mundo.md); a ordem em
> [ROADMAP](../ROADMAP.md).

## Plantas e comida

As seis árvores F1 já dão fruto com calendário
([guia](../guias/flora.md#frutos-nas-árvores-item-2-f1)), e a F2 pôs
arbustos, plantas de chão e cogumelos por nicho, com calendário e o tóxico
marcado ([guia](../guias/flora.md#arbustos-plantas-de-chão-e-cogumelos-item-3-f2)).
F3 propõe taboa, nenúfar, agrião, junco e cascalho
na água/margem/pântano. Colheita, efeitos alimentares e persistência
precisam de desenho próprio. F4 (colmeia/mel) **não foi selecionado**.

## Fauna e relações

Proposta de teia sazonal, a validar com o operador: coelho/cervo como presas,
bisão de manada, lobo/víbora/águia como predadores; javali opcional. Movimentos
de vale e serra podem acompanhar a estação. Microfauna M0–M3: insetos, peixes,
sapos e bandos de pequenos pássaros; girinos/libélulas são variações de
habitat, não assets aprovados. Densidade, comportamento, interações e custo
visual ainda não foram implementados. A fauna deve reagir a água, comida,
clima e fogo, mas isso não é uma mecânica pronta.

## Comida mínima e microfauna

Conceito polido com o operador em 2026-12-17; entra **inteiro no
esqueleto**. Sobreviver não pode depender só de caça e de fruta da época:
**comida é abundante, só varia de qualidade — quanto mais comum, mais
fraca.**

- **Escada de qualidade**, do mais fraco ao mais forte: **grama e nuvem de
  insetos** < **rato, pássaro, sapo, lagartixa, cigarra** < **peixe e
  lagostim** < **fruta e verdura** (sazonais) < **presa** (carne, rara).
- **Dieta** (opção nas configurações para o operador alternar; cada dieta
  aproveita mais o que é dela):
  - **herbívora:** grama como base (come sozinha, como bebe água, em
    qualquer lugar), fruta e verdura;
  - **carnívora:** microfauna como base e presa; fruta não alimenta;
  - **onívora:** microfauna como base, fruta, verdura e presa; sem grama.
- **Microfauna é cenário, não NPC:** animais pequenos com comportamento
  mínimo, que **nunca serão jogáveis** (aves maiores e animais aquáticos
  maiores podem vir a ser arquétipos; estes não). A maioria é **comida
  automaticamente** quando a criatura passa por eles; alguns pedem uma
  estratégia mínima:
  - **nuvem de insetos** voando baixo: comida ao passar;
  - **cigarras** voando: comida ao passar; ligeiramente desproporcionais
    para se verem — de longe pontos ou formas mínimas, forma só na câmera
    próxima;
  - **rato** na grama, com **buraco visível**: foge para o buraco; não é
    rápido — o **bote** (com mira automática) ou a **corrida** o pegam, a
    caminhada normal não;
  - **pássaro pequeno** que pousa no chão para comer insetos: mesma caça do
    rato, mas foge **voando alto** em vez da toca;
  - **lagartixa** tomando sol nas pedras: foge para as frestas; caça do
    rato;
  - **sapo e rã:** fogem para os **juncos na água** e somem;
  - **peixe** sozinho ou em cardume de 3–4 perto da margem e no raso:
    **bote ou corrida na beira** o pegam; na água funda ela não alcança;
    assustado, vai para o fundo e volta depois;
  - **lagostim** no raso dos rios: como o peixe.
- **Voltar quando seguro:** rato, pássaro, lagartixa e sapo reaparecem
  quando ela está a mais de **~8 m** ou parada dentro de arbusto ou capim
  alto, depois de **~5 s** sem movimento brusco — dá para emboscar.
- **População que nunca zera:** cada lugar tem densidade pela regra
  (bioma, água, hora, estação) e o comido se repõe em ~1 dia de jogo; no
  inverno menos insetos e sapos e mais ratos; à noite menos pássaros.
- **Só cenário** (vida visual, não alimentam):
  - **vagalumes** à noite perto de lagos e rios, sobre a grama alta e os
    arbustos;
  - **borboletas** no campo florido de dia e **libélulas** sobre a água,
    **exageradas ~2×** como a cigarra, para se verem da câmera alta
    (operador, 2026-12-17); o **vagalume** é um **ponto redondo e suave**,
    de tamanho fixo na tela;
  - **esquilos** que sobem o tronco ao fugir (caça difícil, quase cenário);
  - **flores e folhagem rasteira**, bem simplificadas e baratas, em
    **manchas** de uma ou duas espécies por bioma e estação (mais na
    primavera), para colorir e variar o gramado.
- **Custo:** tudo de longe é ponto ou forma mínima e barata; o detalhe só
  na câmera próxima. Conta na meta de desempenho do roadmap.
- **Abrigo na beira:** a sombra escura na água junto aos juncos faz parte
  do lugar seguro de peixes e sapos.

## Mundo que se lembra

O gerador por semente é a base estável; a proposta G4/G5 separa marcas locais
que envelhecem (colheitas, derrubadas, queimadas, edições) de registro pequeno
de população/zonas sazonais. Isso deve evitar save infinito e fazer escassez
local incentivar exploração, sem inventar consequências de caça antes da
decisão de design. Hoje o save é limitado a edições de relevo e o estado
visível da janela atravessa apenas a área em comum: ver
[guia do mundo](../guias/mundo.md).

Referências anteriores permanecem no histórico do git; este arquivo guarda
só as propostas compatíveis com a nova visão.
