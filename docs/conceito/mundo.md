# Mundo — decisões ainda abertas

> Propostas para discussão, não parte do código pronto nem autorização de
> implementação. O comportamento atual está nos
> [guias do mundo](../guias/mundo.md), [água](../guias/agua.md) e
> [clima](../guias/clima.md).

- **Pântano imediato:** tornar banhado mais comum ao redor dos lagos,
  desacelerar a travessia e desenhar neblina baixa. Definir com o operador
  intensidade, distribuição e reação da flora/água ao chegar no item do
  [roadmap](../ROADMAP.md); não confundir pântano (terreno) com lago (água).
- **Clima e ciclos:** a temperatura, o relógio, neve, chuva, nuvens e vento
  existem, mas números e aparência devem ser calibrados na cena real, em
  diferentes horas, estações e aparelhos. A noite não precisa se tornar
  outro sistema de progressão: luminosidade e legibilidade são decisões
  visuais, não fatos garantidos por testes lógicos.
- **Mundo contínuo:** já não há mar nem borda; preservar divisores de águas,
  rios, margens, bacias e encaixe de chunks ao alterar o gerador. Novas
  zonas sazonais e memória ecológica são propostas de
  [ecossistema](ecossistema.md), não atributos do mapa atual.

Os estudos detalhados anteriores continuam recuperáveis no histórico git,
mas não devem ser tratados como instruções para replicar números ou metas do
build antigo.
