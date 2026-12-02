# Otimização gráfica — histórico Godot + medição web

> **Godot removido em 2026-11-29.** As seções do P25 abaixo ficam como
> histórico do build v0.48.1; a versão oficial é a web. A medição web está no
> topo, antes do registro antigo.

## Versão web — medição de referência (2026-11-29)

- S24 Ultra (Adreno 750, Chrome 158), cena detalhada exportada:
  **60,1 FPS** em 822×1596 e em 1233×2394; 554 quadros/10 s, mínimo 59,5,
  1% low 59,9, 16,65 ms; 826 mil triângulos, 416 chamadas, MSAA 4×, sombra
  4096. É medição da spike, não da cena final com todos os overlays.
- APK Godot v0.39.0 media ~36 FPS andando em 1440×3120; não é comparação
  apples-to-apples.
- Na data dessa medição, o `main` web usava `world.ts` + `cena.json`. **Estado
  em 2026-12-02 (base `4c17907`):** o mundo procedural em chunks é o caminho
  único; `cena.json` e `?mundo=antigo` foram removidos em 2026-12-02 por
  decisão do operador ([WEB](<WEB.md>)). A medição acima **não** descreve o
  jogo atual nem pode mais ser repetida no app; não há medição equivalente
  registrada do mundo em chunks.
- **Aplicação das decisões do P25 à web:** a qualidade visual como condição
  de qualquer otimização continua valendo para a web (está no
  [contrato](<../AGENTS.md>)). As escolhas específicas registradas abaixo
  (sombras SIMPLIFICADAS rejeitadas; 720p/1080p equivalentes; MSAA ligado
  2×/desligado) **não foram revogadas** por esta revisão nem estendidas
  automaticamente ao jogo web: como valem para a web é decisão do operador.
  Nenhuma etapa do plano está autorizada.

## Otimização gráfica — o plano do P25 (histórico Godot)

> **Este guia é o plano vivo da otimização do cenário 3D** (pacote P25 da
> [fila](PEDIDOS-EM-ESPERA.md#p25--cenário-3d-medir-e-otimizar-o-custo-gráfico)),
> pensado para ser retomado por qualquer sessão nova sem o chat anterior.
> Coordena também o que P26 (destruição), P27 (elementos/água) e P29 (modelo)
> precisam da otimização — sem implementar esses pacotes por conta própria.
> Criado em 2026-11-27 a pedido do operador ("deixe ele bem documentado e salvo").

## 1. Retomar numa sessão nova — nesta ordem

1. `tools/estado.sh --ci` (versão, HEAD, CI) e o [`AGENTS.md`](../AGENTS.md)
   inteiro, como manda o contrato.
2. Ler **só as seções 2 a 4 deste guia**: a regra de ritmo, o estado com a
   **PRÓXIMA ETAPA** marcada e a referência medida. O registro (seção 8) é
   consulta, não leitura obrigatória. **Desde a v0.40.0 (etapa 1.5) a
   referência do aparelho vem do REGISTRO COPIADO** (botão COPIAR REGISTRO com
   o painel DIAGNÓSTICO ligado, colado no chat pelo operador): cabeçalho,
   resumo de até 60 s e uma linha por janela — não mais da foto do painel.
3. Conferir se o código citado na próxima etapa ainda é o descrito (o HEAD de
   referência de cada registro está anotado). Divergência → reconferir antes de
   propor.
4. **Pedir autorização ao operador** com o modelo da seção 6. Sem resposta
   positiva no chat, nada começa — nem agente, nem leitura cara, nem build.
5. Ao terminar a etapa: atualizar a tabela da seção 3, acrescentar o registro
   na seção 8, salvar (commit comum `docs:`/`jogo:` ou publicação, conforme o
   escopo autorizado) e **parar**.

## 2. Regra de ritmo e gastos (decisão do operador, 2026-11-27)

- **Cada etapa, em cada grupo, exige autorização individual no chat.**
  Aprovar o plano não libera a execução dele inteira.
- **Cada acionamento de subagente também** (inclusive retomar um agente que
  parou, chamar revisor ou repetir uma tentativa). O pedido diz quantos agentes
  e para quê; o padrão é **um** agente por etapa, ou nenhum quando o gerente
  faz sozinho (documentação, conferência).
- Publicação de APK, commit/push, chamada paga (PixelLab), download de modelo e
  instalação de dependência **só se declarados no pedido autorizado**.
- Falha fora do escopo autorizado volta ao operador; não se abre ciclo de
  reparo ampliado. Teto de auto-reparo do
  [protocolo](PROTOCOLO-AGENTES.md#critério-de-aceite-e-teto-de-reparo) vale.
- Ao concluir: relatar o que foi feito, a prova, os limites e a próxima opção;
  **parar**. Nenhum agente fica trabalhando depois da entrega.
- Nenhum valor monetário estimado sem fonte; nenhuma promessa de FPS ou ganho
  sem medição no aparelho.
- **Qualidade visual é condição obrigatória de qualquer otimização**, conforme
  o [contrato](../AGENTS.md#regras-de-desenvolvimento) (operador, 2026-11-27).
  Esta condição prevalece sobre todas as propostas deste plano, inclusive
  proxies de sombras, LOD, densidade, resolução, AA e perfis de qualidade:
  técnica mais barata só é aceitável se preservar a qualidade visual final.
  **Reduzir qualidade exige escolha explícita do operador**, não implícita na
  autorização da etapa ou em um botão opcional. Incluir essa restrição no
  briefing e no aceite de cada etapa; comparar o resultado visual antes de
  adotar/publicar. Se houver perda, parar e apresentar alternativas.
- **Pausa determinada pelo operador (2026-11-27):** somente registrar esta
  observação; nenhuma revisão da 2.1, nova etapa, agente ou publicação está
  autorizada por ela. Aguardar nova autorização no chat.
- **Autorização posterior, limitada (2026-11-27):** UM agente, testes, imagens,
  commit/push e APK somente dos controles manuais independentes de resolução
  do liso (100/85/75/67/50%) e MSAA (4×/2×/off). O operador escolheu poder
  comparar essas perdas explicitamente; **não** autorizou adotar qualidade
  reduzida como padrão, DRS, ajuste automático, FXAA novo ou outros grupos.
  Padrão por partida continua 100%/4×; preferências só de sessão. Isto não
  reabre a 2.1 nem aprova ganho/resultado visual no aparelho.

### Decisão posterior à v0.42.0 — guardar para a próxima atualização

**Pedido explícito do operador: registrar agora, implementar somente junto da
próxima atualização; não executar nem publicar essa atualização agora.**

- **3D liso: 720p equivalente como padrão**, com **1080p equivalente** como
  alternativa. Substituir o seletor percentual por essas duas opções.
- “Equivalente” preserva a proporção da tela: referência de 720 ou 1080 pixels
  no lado curto, não um quadro fixo 720×1280/1080×1920 com corte ou deformação.
  No S24 Ultra de 1440×3120, corresponde a **720×1560** e **1080×2340**.
  Não fixar 50%/75% para todo aparelho: esses percentuais equivalem aos alvos
  somente nessa resolução física. A HUD continua na resolução normal.
- **MSAA: LIGADO / DESLIGADO**, sendo **LIGADO = 2×** e o padrão inicial.
  Retirar 4× do seletor; resolução e MSAA continuam independentes.
- Esta é a escolha explícita do operador para a redução de resolução/MSAA;
  não abre exceção geral à regra de qualidade, não aprova sombras simplificadas
  nem outras reduções. Sombras COMPLETAS e Pixel Pass não mudam por este pedido.
- **Situação: decisão registrada, implementação pendente.** O código/APK atual
  continua em 100%/4×, com os controles publicados na v0.42.0. Não alterar
  código, versão, APK nem iniciar agente agora; a execução futura continua
  sujeita ao rito de autorização da etapa/agente. Não foi decidida mudança
  de persistência das preferências ou resolução dinâmica.

## 3. Estado das etapas

Legenda: ✔ concluída · ◐ concluída em parte · ▶ **próxima (aguarda
autorização)** · ○ aguardando autorização · ? proposta nova, a confirmar.

| etapa | o quê | estado |
|---|---|---|
| 1.1 | Inventário do código e protocolo de medição | ✔ 2026-11-27 |
| 1.2 | Painel DIAGNÓSTICO opcional na HUD | ✔ 2026-11-27 (publicado na v0.38.0) |
| 1.3 | APK instrumentado + referência no aparelho | ◐ 2026-11-27: v0.38.0 publicada; 1 leitura no S24 Ultra (seção 4) |
| 1.4 | Tempo de render CPU/GPU por viewport no painel + corrigir sobreposição | ✔ 2026-11-27: v0.39.0 + leitura no S24 Ultra (seção 4) |
| 1.5 | Painel resumido (FPS e tempos de render) + COPIAR REGISTRO completo | ✔ 2026-11-27: publicada na v0.40.0; prova local técnica/visual, sem benchmark Android |
| **2.1** | **Sombras: copa simplificada só para sombra** | **◐ v0.41.0: código publicado; resultado visual SIMPLIFICADAS rejeitado pelo operador em 2026-11-27; revisão não autorizada** |
| 2.2 | Sombras: resolução do atlas, isolada | ○ |
| 3.1 | Copas leves na vista alta, completas na íntima | ○ |
| 3.2 | Vegetação decorativa: detalhe e densidade | ○ |
| 4.1 | Escala de resolução só do 3D liso | ◐ v0.42.0: controles entregues; operador escolheu padrão 720p equivalente + opção 1080p equivalente para a próxima atualização, ainda não implementado (seção 2) |
| 4.2 | MSAA comparado isoladamente | ◐ v0.42.0: controles entregues; operador escolheu LIGADO (2×, padrão) / DESLIGADO para a próxima atualização, ainda não implementado (seção 2) |
| 5.1 | Mapa do chão redesenhado só quando muda | ○ |
| 5.2 | Marcas persistentes separadas das animadas | ○ |
| 6.1 | Granulação dos setores de MultiMesh | ○ |
| 6.2 | Solo indexado | ○ |
| 6.3 | Solo por trechos / malha leve em terra plana | ○ |
| 7.1–7.3 | Assets 3D: ficha de custo → avaliar → importar aprovado | ○ |
| 8.1–8.3 | Destruição (P26) com estado na sim e lotes locais | ○ |
| 9.1–9.3 | Água de grade (P27) com custo controlado | ○ |
| 10.1–10.5 | Elementos (P27): contrato comum, fogo, ar, terra, combinações | ○ |
| 11.1–11.2 | Perfis de qualidade e fechamento sustentado | ○ |

**▶ Próxima ação do plano: aguardar autorização.** O operador rejeitou as sombras
SIMPLIFICADAS da v0.41.0: perderam a aparência de sombras das árvores. Registros
no aparelho foram recebidos no chat, mas não tornam a perda visual aceitável
nem autorizam revisão. A restrição da seção 2 vale para qualquer alternativa.
A 2.2 e os grupos 3 e 5–11 continuam sem autorização. Os controles do grupo 4
foram entregues; a decisão posterior de 720p/1080p equivalentes e MSAA ligado
(2×)/desligado está registrada na seção 2 para a próxima atualização, **sem
execução agora**. COMPLETAS permanece padrão; a rejeição e o código da 2.1
estão preservados, sem revisão ou remoção neste lote.

Escopo e aceite de cada etapa: seção 5. A ordem é a inicial; um resultado
pode justificar **propor** outra ordem, nunca executá-la sem autorização.

## 4. Referência medida no aparelho

### 2026-11-27 — Samsung Galaxy S24 Ultra, v0.39.0-b137 (captura do operador)

| campo | valor |
|---|---|
| renderizador / API | `mobile` / `vulkan` |
| modo / resoluções | 3D liso, MSAA 4×; interna = alvo = física **1440×3120 px** |
| FPS (callbacks/relógio real) | **35,81** |
| intervalo real médio / máximo | **27,9 ms / 34,7 ms** (delta do motor 27,4 ms) |
| 3D (vista.sv), média da janela | **CPU 0,78 ms · GPU 23,18 ms** |
| Chão (mapa) | CPU 0,26 ms · GPU 0,47 ms |
| Tela (HUD+imagem) | CPU 0,54 ms · GPU 2,26 ms |
| draw calls / primitivas (globais, último quadro) | **345 / 505.257** |
| janela | **uma** janela de 0,53 s (amostra única, não sustentada) |
| cena | vista alta, criatura **andando** (rota 70%) sob copas densas, hostilidade desligada |

**O que esta leitura diz (sem generalizar além dela):**

- Nesta cena o quadro **não fecha em 16,7 ms**: ~28 ms por quadro, ~36 FPS.
  A leitura anterior (v0.38.0, criatura parada, outra posição) estava no teto
  de 60 — cena, movimento e instrumentação diferem; as duas não se comparam
  como antes/depois.
- A captura mostra **GPU do 3D em 23 ms** e CPU de render <1 ms por viewport.
  Isso sugere investigar o desenho 3D (sombras, copas, resolução/MSAA), mas
  **não comprova gargalo, regressão nem causa**: é uma janela isolada.
- Tempos são por viewport e à parte (soma ≠ quadro). Impacto da instrumentação
  **e da captura de tela desconhecido**; a hipótese do operador de que a captura
  pausa/interfere no jogo não foi descartada nem comprovada.
- Esta foto é contexto histórico, não baseline sustentada. Desde 1.5 a fonte
  técnica é o registro copiado, com duração e janelas explícitas. A cópia não
  altera as janelas já congeladas, mas pode afetar as seguintes; também não
  mede à parte o custo da instrumentação.


### 2026-11-27 — Samsung Galaxy S24 Ultra, v0.38.0-b135 (captura do operador)

| campo | valor |
|---|---|
| renderizador / API | `mobile` / `vulkan` (sem fallback) |
| modo | 3D liso (PIXEL ART desligado), MSAA 4× pelo código (`vista.gd`) |
| resolução 3D interna = alvo = física | **1440×3120 px** (o liso renderiza na resolução nativa) |
| FPS (callbacks/relógio real) | **60,09** |
| intervalo real médio / máximo | **16,6 ms / 18,7 ms** |
| delta médio do motor | 16,7 ms |
| draw calls / primitivas (globais, último quadro) | **260 / 501.469** |
| janela | **uma** janela de 0,52 s (amostra única, não sustentada) |
| cena | vista alta, criatura parada sob copa (copa vazada visível), hostilidade desligada |
| calor | operador: "em pouco tempo ele não aqueceu" (sessão curta) |

**O que esta leitura diz:**

- No S24 Ultra o jogo fica **no teto de 60 FPS** (refresh/VSync), com picos
  curtos de até 18,7 ms. Há folga, mas **o FPS não mostra quanto**.
- Por isso **o FPS deste aparelho não serve para comparar otimizações**: uma
  melhoria real continuaria marcando 60. É preciso o **tempo de render da GPU
  e da CPU** (etapa 1.4) ou um aparelho médio.
- O alvo declarado do projeto é o **celular médio**
  ([P24](PEDIDOS-EM-ESPERA.md#p24--fundação-3d)); o S24 Ultra é topo de linha.
  Uma leitura num aparelho médio, se o operador tiver um, vale mais que muitas
  no S24.
- A resolução nativa 1440×3120 com MSAA 4× é custo grande em aparelho médio:
  reforça o grupo 4 (resolução/AA), sem conclusão antes de medir.
- ~500 mil primitivas por quadro incluem o passe de sombra: coerente com o
  grupo 2 ser o primeiro candidato, a confirmar com tempo de GPU.

**Defeito visto na captura (corrigido na 1.4, v0.39.0):** o botão "Verificar
atualização" (canto superior direito, `TOPO + 350`) ficava **por cima do painel
DIAGNÓSTICO**; agora mora na coluna da esquerda, abaixo do botão DIAGNÓSTICO
(`hud.gd`, `_criar_verificar`).

## 5. Plano por grupos — escopo e aceite

Cada linha é uma autorização separada. As verificações de cada etapa são
detalhadas no pedido (seção 6); o gate do repositório vale se houver commit.

| etapa | escopo e entrega delimitados | aceite da etapa |
|---|---|---|
| 1.1 | Inventário do código e protocolo comparativo, sem executar o jogo | configuração e limitações registradas; nenhuma alegação de ganho |
| 1.2 | Painel diagnóstico opcional: FPS, tempo de quadro, calls/primitivas quando disponíveis, resolução e renderizador efetivos; sem otimizar | métricas com origem/escopo; CPU/GPU indisponível como tal; painel desligável; testes seletivos |
| 1.3 | Versão instrumentada publicada e referência no aparelho | leitura registrada; nenhum dado de render por CPU usado como desempenho do APK |
| 1.4 | Ligar `RenderingServer.viewport_set_measure_render_time` **só com o painel ligado** no SubViewport 3D (e no mapa do chão, se útil) e mostrar `viewport_get_measured_render_time_cpu/gpu` com rótulo de escopo; corrigir a sobreposição do botão "Verificar atualização"; publicar para medir | tempo GPU/CPU do 3D visível no aparelho, `n/d` onde a API devolver 0/indisponível; desligado não mede; layout sem sobreposição; nova referência S24 (e aparelho médio, se houver) |
| 1.5 | Painel na tela só com o útil ao operador: FPS, quadro médio/pior e GPU/CPU do 3D em ms × orçamento de 60 FPS (CPU de render, não uso total do processador ou % de ocupação). Histórico só com o painel ligado: uma linha por janela ≥ 0,5 s, anel dos **últimos 60 s** (teto 120 linhas), zerado ao religar. Botão **COPIAR REGISTRO** (só com o painel ligado) põe na área de transferência (`DisplayServer.clipboard_set`) um texto legível com **todos** os dados — cabeçalho (versão, data, aparelho/sistema quando a API der, GPU, renderizador, tela, modo, MSAA, resoluções, vista, hostilidade), resumo, tabela e notas de escopo — para colar no chat em vez de foto | painel curto e legível; registro copiado completo, com rótulos e unidades; `n/d` mantido; desligado não mede nem grava; testes do formato, do anel e do layout |
| 2.1 | Sombras: chave diagnóstica completa/desligada e copa simplificada só para sombra (`SHADOWS_ONLY`), folhas reais sem projetar; atlas inalterado | proxy coerente com a árvore; mesmo enquadramento; diferença de GPU registrada |
| 2.2 | Sombras: resolução do atlas, separada do proxy | custo × imagem registrados; pés, bordas, serrilhado e bias conferidos; não zerar blur |
| 3.1 | Árvores internas leves na vista alta (variante `simples` de `malhas.gd`), completas na íntima | silhueta e copa vazada preservadas; transição estável (histerese), guiada pela vista ortográfica |
| 3.2 | Vegetação decorativa: menos sobreposição/densidade onde pouco contribui | mesma regra/ocupação; cobertura tática intacta; sem trocar por cards transparentes |
| 4.1 | Escala de resolução só do 3D liso; HUD nítida | toque, marcas e coordenadas corretos; AA fixo durante a comparação; Pixel Pass segue opcional |
| 4.2 | MSAA 4×/2×/off comparado isoladamente | custo e serrilhado das folhas registrados; visual padrão só muda com aceite do operador |
| 5.1 | Mapa do chão por invalidação, com último quadro de limpeza | caminho, mira e avisos vivos; nada congelado nem marca fantasma |
| 5.2 | Marcas persistentes separadas das animadas, só se o perfil justificar | queimaduras reaproveitáveis sem atrasar avisos |
| 6.1 | Granulação dos MultiMeshes já setorizados, uma família por vez | compromisso CPU/submissões × descarte registrado; lotes ≠ draw calls |
| 6.2 | Solo indexado | mesmos atributos, cores, margens e alturas; gameplay igual |
| 6.3 | Solo por trechos e malha leve em terra plana | mudança local não reconstrói o mapa; vaus/margens preservados; base para terra destrutível |
| 7.1 | Ficha de custo de modelo 3D: malhas, materiais, ossos, clipes, texturas, licença | critérios registrados; nada baixado, comprado ou escolhido |
| 7.2 | Avaliar UM modelo nomeado pelo operador | ficha e prancha no chat; licença/crédito conferidos; aprovar análise ≠ aprovar importação |
| 7.3 | Preparar/importar só o aprovado: materiais compartilhados, texturas proporcionais, clipes necessários, LOD se útil | ajuste reproduzível ([MODELOS-3D](MODELOS-3D.md)); GLB só por script com crédito; sem refazer rig |
| 8.1 | P26: IDs estáveis de árvores/vegetação na sim, ocupação e deltas por setor | testes puros; planta omitida pelo detalhe gráfico continua existindo na regra |
| 8.2 | P26: vegetação baixa removida por impacto; efeitos reutilizáveis e marcas | só lotes atingidos atualizados; teto visual não impede destruição lógica |
| 8.3 | P26: árvore sai do lote, tomba em objeto reutilizável, vira tronco estático e obstáculo | regra e imagem sincronizadas; sombra acompanha; pico de quedas medido; porte/limiar decididos antes |
| 9.1 | P27: recuperar e conferir isolado o ensaio de água do commit `64f0d2f` | testes de conservação, embalo, barreiras e riacho; o protótipo não volta inteiro ao jogo |
| 9.2 | P27: passo fixo, buffers e células ativas com vizinhança | igual à referência; determinístico; continua fora da câmera; nunca trocar por fluxo só de diferença de nível |
| 9.3 | P27: campo visual por regiões alteradas, lâmina orgânica, espuma/filetes, umidade (`usar_umidade` de `natural.gdshader`) | campo e obstáculos alinhados; custo de upload medido; Mobile e Compatibility; sem compute, SSR ou partículas de fluido |
| 10.1 | P27: contrato comum de altura, ocupação, combustível/umidade e ordem de interação | regras abertas fechadas com o operador antes; sim testável; sem bloqueio fantasma |
| 10.2 | Fogo: propagação na grade e chamas/cinza/marcas limitadas e reutilizáveis | fogo lógico independe do teto visual; umidade testada; pico medido |
| 10.3 | Ar: vento visual no shader; empurrão/queda na sim | nenhum nó ou processo por folha |
| 10.4 | Terra: relevo e bloqueios locais sincronizados com a água | buraco/rampa/represa coerentes; só o trecho afetado é atualizado |
| 10.5 | UMA combinação por autorização, nomeada no chat | testes locais por célula; cenário misto medido |
| 11.1 | Perfis conservador/equilibrado/econômico a partir do medido | mesma sim/regras em todos; padrão escolhido pelo operador; qualidade não oscila a cada quadro |
| 11.2 | Fechamento: comparação integrada sustentada | regressões, picos e limites reais registrados; sem FPS universal prometido |

**Dependências:** 1.4 precede as decisões de ganho dos grupos 2–6 (no S24 o
FPS está no teto). Grupos 8–10 seguem P26/P27 e o porte/elemento de P5; cada
regra aberta é perguntada antes. 6.3 prepara o relevo do grupo 10; 8.1 e 10.1
precisam ser coerentes com 9.2/9.3. O grupo 7 depende da escolha do modelo
(P29) e não bloqueia a mata autoral. O grupo 11 só usa o que já foi aprovado.

## 6. Modelo de pedido de autorização (copiar e preencher)

```text
Etapa X.Y — <nome curto>
Escopo: <o que muda, em 1–3 linhas>
Não toca: <sim/, gestos, defaults visuais, outros grupos…>
Entrega: <local | commit comum | publicação vX.Y.Z com APK>
Verificações: <testes seletivos, gate completo, oráculo, medição no aparelho>
Agentes: <0 (gerente) | 1 agente de implementação>
Custo extra: <nenhum | PixelLab/modelo — só se necessário e cotado>
Autoriza?
```

O briefing do agente segue os cinco campos do
[protocolo](<PROTOCOLO-AGENTES.md#briefing-mínimo>): objetivo,
arquivos, restrições, verificação, resposta. Sempre incluir: "você é o único
agente; não delegue; entregue e pare".

## 7. Invariantes — otimizar sem atrapalhar água, elementos e destruição

1. **Limita-se o que se desenha, nunca o que acontece.** Detalhe gráfico
   reduzido, planta omitida ou chama não desenhada continuam existindo na
   `sim/` (bloqueiam, queimam, recebem impacto).
2. **A regra é da `sim/`** ([ARQUITETURA](ARQUITETURA.md#as-duas-camadas-a-regra-que-mais-se-paga)):
   destruição encenada, não física; água de grade com canos virtuais; nada de
   regra decidida em shader.
3. **Água fora da câmera continua correndo.** Otimiza-se o desenho e as
   regiões atualizadas, não a conservação nem o embalo.
4. **Atualização local:** impacto, fogo, terra ou água atualizam só os lotes,
   trechos e regiões afetados. Nunca `construir()` inteiro por evento
   (`mapa.gd`).
5. **Sombra simplificada acompanha a árvore**: cai, queima e some junto.
6. **Avisos de combate nunca congelam** por economia (mira, perigos, caminho).
7. **Mobile e Compatibility:** nada exclusivo do RenderingDevice (compute),
   nada certo só em cor linear ou só em sRGB.
8. **Controles e gestos maduros não mudam** sem pedido do operador.
9. **Uma variável por vez** em cada comparação; imagem conferida além dos
   números; oráculo por software prova imagem, não desempenho.

## 8. Registro das etapas

### 1.1 — inventário e protocolo (2026-11-27, HEAD `c065837`)

Gerente, sem agente; só documentação. Pontos conferidos no código:

| ponto | evidência | consequência |
|---|---|---|
| Mobile com fallback OpenGL | `project.godot`, `[rendering]` | registrar o renderizador efetivo (1.4 mostrou `vulkan` no S24) |
| Atlas direcional 4096 no mobile, filtro suave 2 | `project.godot` | proxy (2.1) e atlas (2.2) em comparações separadas |
| Liso: janela física + MSAA 4×; Pixel Pass: alvo reduzido sem MSAA | `vista.gd`, `_reconfigurar` | Pixel Pass mistura resolução, AA e pós: não isola causa |
| Contorno de tela fora da mata (`layers = 0`) | `main.gd` | não otimizar primeiro um passe inativo |
| Setores 12×12 de MultiMesh; árvore `simples` só na moldura | `mapa.gd`, `SETOR`, `_lote` | instancing já existe; medir granulação |
| Folhas com duas faces e `discard` da copa vazada (sem alpha) | `folha.gdshader` | o dither não reduz o passe de sombra |
| Mapa do chão `UPDATE_ALWAYS`, até 2048 px de lado | `chao.gd` | comparar repouso × marcas animadas |
| Solo: 92×124 quadras, sem índices | `mapa.gd`, `_terreno` | grupo 6.2/6.3 |
| Riacho estático; água de grade removida (escolhida) | `mapa.gd`, `_agua`; [P27](PEDIDOS-EM-ESPERA.md#p27--os-quatro-elementos-no-cenário) | água/fogo/queda não pesam hoje |

**Protocolo de comparação:**

1. Anotar build, aparelho, renderizador/API, resoluções, modo visual, MSAA,
   sombras, detalhe e limite de FPS. Mesma semente, enquadramento, percurso e
   atores.
2. Condições repetíveis (brilho, energia, calor). Sustentado: aquecer ~2 min e
   3 amostras de ~30 s por cenário — duração confirmada no pedido da etapa.
3. Cenários: repouso, caminho, giro 360°, sob copas, combate atual. Vista alta
   é a principal. Picos de água/fogo/quedas só quando existirem.
4. FPS, intervalo e picos; tempo GPU/CPU só de API real (1.4); calls e
   primitivas com escopo declarado. Indisponível é `n/d`, nunca estimativa.
5. Uma variável por vez; no teto de FPS, comparar tempo de GPU, não FPS.
6. Oráculo/CI por software: prova de imagem, não de desempenho.

### 1.2 — painel DIAGNÓSTICO (2026-11-27, 1 agente, local; publicado em 1.3)

- Módulo `diagnostico.gd`; botão DIAGNÓSTICO na HUD
  (`hud.gd`), desligado por padrão; ligado, ocupa o lugar da
  legenda; o texto ignora toque. CONFIG oculto e vista íntima **suspendem** a
  coleta. Atalho `--diagnostico` para o oráculo (`main.gd`).
- Métricas: FPS = intervalos de `_process` ÷ tempo real (`Time.get_ticks_usec`),
  janela ≥ 0,5 s sem histórico; delta do motor separado; render/API por
  `RenderingServer.get_current_rendering_*`; resoluções `vista.tamanho_interno()`,
  `vista.sv.size`, `Window.size`; calls/primitivas por
  `get_rendering_info(RENDERING_INFO_TOTAL_*_IN_FRAME)`, globais, último
  quadro; ≤ 0 vira `n/d`. CPU/GPU `n/d` (resolvido em 1.4).
- Prova: `test_diagnostico.gd` (5 testes) +
  integração de câmera e mapa: 13 testes, 0 falhas; prévia de 3 quadros no
  oráculo local (Compatibility/softpipe), não benchmark.

### 1.3 — publicação v0.38.0 e primeira referência (2026-11-27, 1 agente)

- Gate completo `tools/testes.sh`: 191 testes GDScript, 0 falhas; parser de 51
  scripts; guardião documental. Commit `bdd25d6` (v0.38.0), CI #135 verde
  (testes, apk, preview). Release `dev`: `versao_codigo` 135, `0.38.0-b135`,
  26.654.004 bytes, commit conferido pelo gerente no manifesto público.
- O agente parou antes do relatório final, depois de publicar; o gerente
  conferiu CI e manifesto diretamente, sem novo agente.
- Leitura do operador no S24 Ultra: seção 4. **Em parte:** uma janela só, sem
  amostras sustentadas nem custo da instrumentação — ficam para 1.4.

### 1.4 — tempo de render por viewport e sobreposição (2026-11-27, 1 agente, v0.39.0)

- `diagnostico.gd`: com o painel **ligado**,
  `RenderingServer.viewport_set_measure_render_time(rid, true)` em três
  viewports, cada um com rótulo de escopo: **"3D (vista.sv)"** (o SubViewport do
  mundo 3D), **"Chão (mapa)"** (o SubViewport 2D de
  `chao.gd`) e **"Tela (HUD+imagem)"** (o viewport
  raiz: HUD e a imagem do 3D composta). A API mede cada viewport à parte: a soma
  não é o quadro inteiro (o painel diz isso). Desligar o painel, ocultar com o
  CONFIG, entrar na vista íntima ou sair da árvore chama `false` em todos:
  desligado não mede. `medindo()` devolve os rótulos ligados (consultável no
  teste). A medição segue o objeto Viewport e é conferida a cada janela (o Pixel
  Pass só redimensiona o mesmo `sv`; trocar de SubViewport religa sozinho).
- Valor mostrado: **média das leituras > 0** de
  `viewport_get_measured_render_time_cpu/gpu` na janela ≥ 0,5 s (2 getters por
  viewport por quadro); nenhuma leitura > 0 → `n/d`, nada estimado. Substitui a
  linha "CPU/GPU: n/d".
- `hud.gd`: "Verificar atualização" saiu do canto direito
  (`TOPO + 350`, sobre o painel) para a coluna da esquerda, `(20, TOPO + 418)`,
  abaixo do DIAGNÓSTICO; continua sumindo com o CONFIG. O aviso "ATUALIZAR" do
  `atualizador.gd`, quando há versão nova, segue no
  canto direito e fica por cima do painel (ação tem prioridade; comentário
  atualizado).
- Prova: `test_diagnostico.gd` 8 testes (3
  novos: `tempo_ms`/`media`, liga/desliga + média injetada, HUD oculta/íntima
  desligando a medição e o retângulo do Verificar fora do painel). Oráculo
  `--diagnostico` (Compatibility/softpipe, com o botão forçado só na cópia
  local): painel x ≈ 362–704, botão x 20–260; tempos `n/d` por software,
  esperado — prova de imagem, não de desempenho.
- Gate `tools/testes.sh`: 194 testes GDScript, 0 falhas; parser de 51
  scripts; guardião documental (35 Markdown). Commit `4bb65cd` (v0.39.0), CI
  #137 verde (testes, apk, preview). Release `dev`: `versao_codigo` 137,
  `0.39.0-b137`, 26.658.100 bytes, commit `4bb65cd` no manifesto.
- Leitura do operador no S24 Ultra (v0.39.0-b137): seção 4 — 35,81 FPS, GPU do
  3D 23,18 ms. Etapa concluída. Pedido seguinte do operador: 1.5 (painel
  resumido + COPIAR REGISTRO), para a próxima publicação.

### 1.5 — painel resumido e COPIAR REGISTRO (2026-11-27, 1 agente, v0.40.0)

- `diagnostico.gd`: o **painel** caiu para 6 linhas
  em fonte 20 — janela, `FPS`, `Quadro: <médio> ms · pior <máx> ms`,
  `GPU 3D: x / 16,7 ms`, `CPU render 3D: x / 16,7 ms` (média da janela contra o
  orçamento de 60 FPS, `ORCAMENTO_MS`; sem leitura `n/d / 16,7 ms`) e
  `Mais dados: COPIAR (N s)`. Escopos, resoluções, calls e notas
  saíram do painel para o registro. Vírgula decimal (`num`).
- **Histórico:** com o painel ligado, uma linha por janela ≥ 0,5 s (t, FPS,
  intervalo médio/máximo, delta, CPU/GPU médios de cada viewport medido, calls,
  primitivas) num **anel** de `TETO_LINHAS` = 120 posições, cortado pelo tempo
  aos últimos `HISTORICO_S` = 60 s terminados na última janela concluída.
  Só entram **janelas inteiras cujo início está dentro do recorte**: a janela
  que cruza o corte sai sem rateio (inclusive uma travada >60 s, mesmo sozinha).
  A duração informada é real e pode ser menor que 60 s. **Política:** desligar,
  ocultar com CONFIG, entrar na vista íntima ou trocar modo/resolução/MSAA
  **descarta** histórico e janela incompleta; ao religar começa vazio. A cópia
  também confere a configuração antes de congelar os dados.
- **Registro** (`montar_registro(cab, linhas)`, estática e pura; `resumir`,
  `texto_painel`, `ms_orcamento` também): cabeçalho (jogo, versão — a mesma
  string do título, `Hud.texto_versao()` —, data/hora, `OS.get_model_name`,
  `OS.get_name`/`get_version`, processador (`n/d` no Android, como a API
  documenta) e núcleos, GPU `RenderingServer.get_video_adapter_*`,
  renderizador/API, taxa da tela, VSync, limite de FPS, modo PIXEL ART, MSAA,
  resoluções, vista, hostilidade); resumo (duração, janelas, FPS médio/mín/máx,
  quadro médio e pior pico, GPU/CPU de render 3D médio e pior janela).
  FPS = total de quadros/tempo; média de CPU de render/GPU = somas originais
  divididas pelas contagens **independentes** de leituras válidas por quadro,
  preservadas em cada janela (não média simples de janelas, nem ausência como
  zero). Pior = maior média de janela, não pico de GPU por quadro. Tabela com
  colunas separadas por ` | ` e legenda; notas (soma ≠ quadro, primitivas ≠
  triângulos, `n/d`, custo desconhecido de instrumentação/captura/cópia,
  orçamento de 16,7 ms como referência, não medida).
- `hud.gd`: botão **COPIAR REGISTRO** em `(20, TOPO + 418)`,
  visível só com o painel ligado e escondido pelo CONFIG/vista íntima;
  "Verificar atualização" desceu para `(20, TOPO + 460)`. O toque chama
  `area_transferencia` (padrão `DisplayServer.clipboard_set`, injetável no
  teste) e mostra `COPIADO: N janelas` por 1,5 s.
- Prova: `test_diagnostico.gd` **16 testes**,
  0 falhas no seletivo: anel de 60 s/120 linhas, janelas desiguais e travada
  >60 s, duração/FPS/contagens válidas diferentes e leitura ausente, mudança de
  configuração, formato `x / 16,7 ms`/`n/d`, registro, cópia injetada sem
  clipboard real headless, aviso e layout dos botões (incluindo Verificar).
  `lint_diagnostics` chamado: sem linter GDScript/Markdown no harness; parser e
  gate do projeto são a prova executável. No host proot a API de nome da CPU
  avisa que não encontrou modelo e retorna vazio, convertido em `n/d`.
- Oráculo `DEMO_ARGS="--diagnostico" tools/quadros.sh 3
  /root/tmp/etapa15-quadros`, exit 0: **3 PNG**, Compatibility/OpenGL 3.3/softpipe;
  último **aberto** e copiado para `/root/tmp/etapa15-quadro.png`: painel
  legível à direita, COPIAR na coluna esquerda sem sobreposição. Verificar
  não nasce no build local; posição abaixo de COPIAR conferida pelo teste de
  retângulos. É prova visual, **não desempenho** (Movie Maker/software).
- Exemplo `/root/tmp/etapa15-registro-exemplo.txt` regenerado pela função pura
  com janelas e contagens coerentes: **EXEMPLO FICTÍCIO INJETADO — NÃO É
  BENCHMARK** no cabeçalho. Temporários fora do git. Nenhum ganho alegado;
  render, AA, sombras, resolução e Pixel Pass intocados. Escopo 1.5 concluído;
  grupos 2+ não executados, exigem outra autorização.
- Gate `tools/testes.sh`, exit 0: guardião **35 Markdown/49 testes**, **202
  testes GDScript, 0 falhas**, parser **51 scripts, 0 erros**. Log local
  `/root/tmp/etapa15-gate.log`; seletivo `/root/tmp/etapa15-seletivo.log`.
  `git diff --check` limpo e busca de padrões de segredo sem ocorrências.
  Commit de publicação e CI identificados no relatório de entrega; não se abre
  outro commit apenas para registrar CI ainda em andamento.


### 2.1 — alternância de sombras e copas proxy (2026-11-27, 1 agente, v0.41.0)

- Autorização delimitada à **2.1**, testes, imagens e publicação. **Código
  publicado; ganho e aceite no aparelho AINDA NÃO MEDIDOS.** Nenhuma diferença
  de GPU concluída; nenhum modo de qualidade aprovado por esta publicação.
- **CONFIG → SOMBRAS:** um toque cicla **COMPLETAS → SIMPLIFICADAS →
  DESLIGADAS → COMPLETAS**, sem reconstruir a mata, mover câmera/criatura ou
  trocar resolução/MSAA/atlas. COMPLETAS continua padrão em cada partida;
  escolha só de sessão, sem persistência. O controle aparece mesmo com o painel
  desligado, some com CONFIG/vista íntima e reaparece na mesma escolha.
- COMPLETAS: folhas reais e madeira projetam como antes. SIMPLIFICADAS:
  **somente as folhas das copas** deixam de projetar; troncos/ramos, plantas
  baixas e atores conservam seus estados. DESLIGADAS: `shadow_enabled=false`
  na **luz direcional de toda a cena**, inclusive atores, chão e madeira — não
  é apenas “sem copa”. Folhas voltam ao estado original; proxies ocultos.
- `malhas.gd`: um octaedro fechado de
  **8 triângulos por ramúsculo**, inscrito na caixa das folhas efetivamente
  geradas naquele ramo, inclusive os três ponteiros. Completas: 544 triângulos
  proxy contra 3.264 de folhas; moldura: 232 contra 976. Não se chama de novo
  `arvore(..., true)` para aproximar uma árvore completa: isso alteraria os
  ramos da variante. As caixas são derivadas **sem consumir RNG** e sem mudar
  vértices, normais ou cores visíveis. Faces com normal geométrica para fora;
  winding e produto normal × centro da face conferidos em teste.
- `mapa.gd`: uma malha proxy compartilhada
  por variante (4 internas + moldura), instanciada nos **mesmos transforms e
  setores** das folhas. Emissor `SHADOWS_ONLY`, visível só em SIMPLIFICADAS,
  **filho do lote de folhas**, com transform local identidade: remover/mover
  o lote leva sua sombra. Não cria nó por planta; não prepara destruição nem
  muda a sim. Proxies não entram nas estatísticas de geometria **visível**.
- `main.gd` aplica o modo à mata e ao sol;
  `hud.gd` emite a escolha. Botão SOMBRAS em
  `(20, TOPO + 460)`; Verificar atualização desceu para `TOPO + 502`.
  `diagnostico.gd`: modo no painel, em cada janela e
  no cabeçalho do **COPIAR REGISTRO**, com a semântica de DESLIGADAS explícita.
  Cada troca limpa **imediatamente** anel, somas e janela incompleta, inclusive
  antes da cópia; uma nova janela não herda leituras antigas. Aviso COPIADO
  anterior também sai na troca. Sem alteração de gestos ou regras.
- Comparação executável com `b5904de`, fontes temporárias fora do git:
  **20 malhas de árvore** (madeira/folhas, 5 seeds, completa/moldura), mapas
  seeds **500/501/20261126**, todos os buffers reais de transforms/cores dos lotes e
  alinhamento dos proxies — **0 falhas**, Compatibility/softpipe. Mesma seed
  500: **82 árvores, 30 moldura, 341 lotes, 1.459 instâncias visíveis,
  691.195 triângulos visíveis instanciados**, idênticos ao original.
  Script/log em `/root/tmp/galapago-2-1-evidencias/comparar.gd` e `comparar.log`.
- Testes focados: **23 testes, 0 falhas** (diagnóstico + natureza), incluindo
  ciclo pelo botão, padrão e nova partida, histórico/registro, luz desligada,
  identidade dos lotes, geometria/caixas/normais externas, proxies filhos,
  sombra da madeira e layout por retângulos. `lint_diagnostics` chamado a cada
  arquivo: harness não tem linter GDScript/Markdown; a prova é o parser/gate do
  projeto. O aviso preexistente de nome da CPU no proot retorna vazio → `n/d`.
- Escopo intocado: atlas **4096**, filtro/bias/blur do sol, resolução/MSAA,
  Pixel Pass, geometria/cores visíveis, densidade/LOD, `sim/`, gestos, dados,
  CI e pendências de conteúdo. Nenhuma dependência, asset, PixelLab ou download
  pago. **Sem benchmark GPU no Android**; software/Movie Maker só prova imagem.
- Oráculo Vulkan local: `LD_PRELOAD=/root/tmp/lvpshim/shim.so
  SHIM_FEATS='-sve,-sve2' MESA_SHADER_CACHE_DISABLE=true QUADROS_RENDER=vulkan
  GALLIUM_DRIVER=llvmpipe DEMO_ARGS='--diagnostico --sombras=<modo>'
  tools/quadros.sh 2 /root/tmp/galapago-2-1-<modo>-vulkan`, uma captura por vez,
  modos `completas`, `simplificadas`, `desligadas`: **6 PNG, exit 0**.
  `q00000001.png` dos três **abertos**; logs confirmam **Vulkan 1.4.318,
  Forward Mobile, llvmpipe (LLVM 20.1.2)**. Mesma seed padrão 20261126, câmera e
  instante de demo (quadro 1, 30 FPS fixos). Árvores/folhas visíveis intactas;
  sombra simplificada é mais maciça/poligonal (troca explícita de qualidade),
  desligada remove as sombras; botão e painel legíveis sem sobreposição.
  Verificar atualização não nasce no build local: retângulo coberto pelo teste.
  Os números exibidos nesta gravação são de software/tempo fixo, **não Android**.
- Prévia local: `DEMO_ARGS='--diagnostico --sombras=<modo>' tools/quadros.sh 2
  /root/tmp/galapago-2-1-<modo>-previa-final`, mesmos três modos, sequenciais:
  **6 PNG, exit 0**, Compatibility/OpenGL 3.3/softpipe; os três
  `q00000001.png` **abertos**. Confirma layout e árvore intacta, não equivalência
  de cor com Vulkan. Uma captura anterior foi cancelada antes da correção de
  winding; não é usada como evidência final.
- Gate imediatamente antes do commit: `tools/testes.sh`, **205 testes
  GDScript, 0 falhas**, parser **51 scripts, 0 erros**, guardião **35 Markdown,
  49 testes**. Log `/root/tmp/galapago-2-1-evidencias/gate.log`; foco
  `/root/tmp/galapago-2-1-evidencias/foco-final.log`; seletivo
  `/root/tmp/galapago-2-1-evidencias/seletivo-final.log`. `git diff --check`
  limpo e busca de segredos do BUILD sem ocorrências. Commit/CI no relatório de
  entrega, sem novo commit só para registrar run ainda em andamento.

### Grupo 4 — controles manuais e instrumentação (2026-11-27, v0.42.0)

- Autorização: **exatamente UM agente**, testes, imagens, commit/push e APK;
  somente instrumentos de comparação. Não encerra aceite visual/ganho no
  aparelho, não reabre a prova 2.1 interrompida e não autoriza demais grupos.
- **CONFIG → 3D LISO** cicla 100/85/75/67/50%; **MSAA LISO** cicla 4×/2×/off.
  Cada botão altera só uma variável. Padrão **100%/4×** a cada partida;
  preferências apenas na sessão. Sem DRS, heurística, persistência ou FXAA novo.
- O buffer é o próprio `vista.sv.size` (`scaling_3d_scale=1`, sem escala dupla).
  100% mantém o físico exato. Reduções: altura arredondada para cima, largura
  por `ceil` do aspecto do canvas. Escala **uniforme pela altura** e imagem
  centrada na câmera compensam o arredondamento por overscan horizontal
  inferior a 1 texel, sem deslocar/esticar a cena. Raio do contorno acompanha
  interno/canvas; sem AA usa o ramo de profundidade sem resolve MSAA.
  Na mata, o contorno continua desligado. Nada de atlas/filtro/bias/sombras.
- Status: pixels reais e percentuais efetivos X/Y (não disfarça o
  arredondamento), MSAA aplicado da propriedade `Viewport.msaa_3d`.
  COPIAR REGISTRO separa preferência solicitada do liso, modo aplicado,
  interno e alvo com margem. É configuração aplicada do Godot, não uma
  sondagem de suporte físico da GPU. Troca/resize emite sinal **síncrono**:
  limpa anel, somas e janela parcial antes de copiar. A conferência na cópia
  continua como defesa adicional; aviso COPIADO anterior também sai.
- HUD/barra/efeitos aéreos permanecem no canvas normal; viewport e afim do
  mapa do chão intactos. Pixel Pass conserva altura **640 + 2 px por borda**,
  AA off, shader, nearest e snap atuais; controles exclusivos do liso ficam
  desabilitados com explicação, sem perder as preferências ao retornar.
  Controles na coluna esquerda, status em `TOPO+586`; Verificar atualização
  em `TOPO+660`. CONFIG/vista íntima ocultam todos como antes.
- `test_resolucao_msaa.gd`: **6 testes, 0 falhas**; seletivo dos 4 scripts de
  produção: **37 testes, 0 falhas, parser 4/0**. Pixels conhecidos em
  1440×3120: **1440×3120 / 1224×2652 / 1080×2340 / 966×2091 / 720×1560**.
  Projeção **Camera3D real → Sprite composto**, centro+4 cantos, 5 escalas,
  janelas 1440×3120, 1080×2400, 721×1281, 3120×1440 e 720×1280, 3 yaw e 2
  alturas; independência AA, off real, Pixel ida/volta, resize, textura do chão,
  registro imediato e retângulos da UI incluindo update. Não altera testes
  antigos. `lint_diagnostics` a cada edição: sem linter GDScript/Markdown no
  harness; parser/gate do repo fazem a validação. Aviso preexistente de nome
  da CPU no proot retorna vazio → n/d.
- Evidências em **`/root/tmp/galapago-resolucao-msaa/`**, fora do git:
  `seletivo-1.log`, `foco.log`, `comparacao-default.log`; capturas sequenciais
  `baseline`, `liso100`, `liso75`, `aaoff`, `pixel`, cada uma com 2 PNG,
  **exit 0** via `tools/quadros.sh` + shim existente do ORACULO. Todos os
  `q00000001.png` abertos. Logs: **Vulkan 1.4.318 / Forward Mobile / llvmpipe
  LLVM 20.1.2**. Comparações isoladas 100/4× → 75/4× e 100/4× → 100/off;
  Pixel Pass com preferências suspensas 75%/2×. UI inteira legível em 720×1280,
  sem faixas ou deslocamento. Update ausente no build local é coberto por
  retângulos em teste. Regiões de cena fora da HUD no padrão versus baseline
  anterior ao lote: **0 pixels diferentes**, comparação byte a byte. As opções
  manuais têm perda deliberada de nitidez/AA; não se afirma equivalência.
  Movie Maker/software não é benchmark Android nem evidência de ganho/FPS.
- Gate completo imediatamente antes do commit, busca de segredos e diff-check
  no relatório de entrega; `gate-final.log` no mesmo diretório. Sem mudanças
  de sim/regras/gestos, densidade/LOD, assets, dependências ou workflows.
