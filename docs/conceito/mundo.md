# Mundo — decisões ainda abertas

> Propostas para discussão, não parte do código pronto nem autorização de
> implementação. O comportamento atual está nos
> [guias do mundo](../guias/mundo.md), [água](../guias/agua.md) e
> [clima](../guias/clima.md).

- **Pântano** (R4 do [roadmap](../ROADMAP.md#rios-margens-e-pântano);
  objetivo do operador, 2026-12-13): não é um lugar de medo, é um ambiente
  **úmido o tempo todo**, e tudo nele segue dessa umidade. Bonito nos dias
  de sol por causa da água; inconveniente para cruzar por causa da lama e da
  água; mais chance de névoa em certas horas do dia e em certos climas. Banhado
  mais comum ao redor dos lagos, com a várzea (R3) como transição. Não
  confundir pântano (terreno) com lago (água).
- **Realidade ilustrada** (operador, 2026-12-13): o mundo parte da ecologia
  real, simplificada e um pouco caricata. A referência é a chuva, as poças e o
  alagamento que já existem.
- **Clima e ciclos:** a temperatura, o relógio, neve, chuva, nuvens e vento
  existem, mas números e aparência devem ser calibrados na cena real, em
  diferentes horas, estações e aparelhos. A noite não precisa se tornar
  outro sistema de progressão: luminosidade e legibilidade são decisões
  visuais, não fatos garantidos por testes lógicos.
- **Mundo contínuo:** já não há mar nem borda; preservar divisores de águas,
  rios, margens, bacias e encaixe de chunks ao alterar o gerador. Novas
  zonas sazonais e memória ecológica são propostas de
  [ecossistema](ecossistema.md), não atributos do mapa atual.

## Biomas com lógica de globo — estudo, 2026-12-14

Pedido do operador: faixas de clima em padrão, como num globo, em que um eixo
leva do início ameno até a neve permanente e o outro varia os biomas do mesmo
clima. Veredito: **viável e barato na geração**, e **combina** se só esfriar a
partir do início ameno (o ecossistema é temperado, T2). A recomendação é
temperatura por latitude menos altitude, com a umidade atual escolhendo o
bioma dentro da faixa e o mundo inicial intacto. O estudo completo, com as
alternativas, os números de escala e a proposta de itens, está em
[biomas](biomas.md).

Os estudos detalhados anteriores continuam recuperáveis no histórico git,
mas não devem ser tratados como instruções para replicar números ou metas do
build antigo.
