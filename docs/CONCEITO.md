# Conceito — Projeto Galápago (versão 2, 2026-11-29)

> **Fonte:** documento consolidado entregue pelo operador em 2026-11-29.
> **Substitui** o conceito anterior (v0.48.1). Onde este arquivo divergir de
> qualquer GDD antigo, **este vence**; os GDDs antigos ficam como referência do
> build Godot e estão marcados como legado.
>
> **Plataforma decidida:** web pura (TypeScript + three.js), mobile-first,
> distribuição por **link/PWA** e **venda interna**. O Godot deixa de ser o
> alvo; o projeto antigo fica como referência/oráculo até a paridade.
>
> **Nota de estado (2026-12-02):** o código Godot foi removido do repositório
> no mesmo dia 2026-11-29; a referência que restou são os assets exportados e
> o histórico ([WEB](<WEB.md>)). Em 2026-12-02, por decisão do operador, o
> mundo antigo (`?mundo=antigo`, cena exportada `cena.json`) também saiu: dos
> assets exportados ficam a flora detalhada (`flora.json`, agora o asset-fonte
> dela) e o `Lobo.glb`, e o jogo tem um caminho só, o mundo em chunks. Isso não
> declara paridade nem altera nenhuma decisão de design deste documento.

## 1. Premissa e estrutura narrativa

O jogo é dividido em duas grandes fases (Capítulos) que invertem a lógica
clássica de ficção científica:

- **O contexto:** em um futuro onde a humanidade se tornou fria, anestesiada e
  trata os animais como meras máquinas biológicas de trabalho, um projeto busca
  desenvolver empatia em uma Inteligência Artificial.
- **Capítulo 1 (A Simulação):** o jogador é uma IA controlando um drone em uma
  ilha digitalmente simulada. A natureza é procedural, vasta, caótica e
  incontrolável. O objetivo oculto dos cientistas é testar se a IA consegue
  criar um vínculo real com uma criatura viva (a evolução por vivência e a
  afinidade). A empatia era a métrica de aprovação, mas a verdadeira habilidade
  aproveitada foi a **comunicação interespécies**.
- **O final do Capítulo 1:** a simulação é revelada. Os cientistas são
  desligados/abandonados por falta de financiamento ou por pressão do governo.
  O jogador (IA) passa no teste e ganha um corpo robótico humanoide
  autossuficiente no mundo real.
- **Capítulo 2 (O Mundo Real):** sem o apoio dos pesquisadores, o robô precisa
  encontrar os dados digitais da criatura do Capítulo 1 para cloná-la. O mundo
  real é geométrico, cinza e industrial. O robô viaja pela cidade criando laços,
  resgatando animais oprimidos (que se juntam a ele como uma equipe de aliados,
  à la Pokémon) e inspirando a população a mudar sua mentalidade. O clímax é o
  resgate do amigo "renascido" (clonado).

## 2. O jogador e as camadas de controle

- **O avatar:** o jogador não é a criatura. O jogador habita o drone, que é a
  sua voz, seus olhos e sua ferramenta no mundo. O robô humanoide existe apenas
  como a "base" ou hub no Capítulo 1, e como avatar físico no Capítulo 2.
- **A câmera (drone satélite):** a câmera foca na criatura, com o drone
  orbitando. O zoom out oferece **visão tática** (para desenhar trajetos
  longos); o zoom in oferece **visão afetiva** (foco no comportamento e
  expressões do animal). A primeira pessoa é usada apenas como **Modo Scanner**
  (leitura de dados biológicos).
- **A intervenção física:** o drone pode interagir fisicamente, mas de forma
  limitada. No início, ele usa uma garra para resgatar o filhote. Conforme a
  criatura cresce e ganha peso, o drone não consegue mais carregá-la (criando o
  drama da impotência e da perda do controle).

## 3. A mecânica de comunicação (a ponte sensorial)

Como a IA não fala a língua dos humanos e a criatura não fala a língua da IA, a
comunicação é **sensorial e construída do zero**:

- **Luz:** o swipe na tela projeta um laser/partículas no chão. Para a criatura,
  não é um "comando", mas um **estímulo visual** a ser seguido.
- **Som:** o drone emite bips, estalos e frequências (não palavras). Ex.: um
  bipe agudo para pular, um zumbido suave para encorajar.
- **Movimento:** rasantes e piscadas para chamar atenção.
- **A evolução da linguagem:**
  - **Afinidade baixa (ruído):** a criatura ignora o laser, se assusta com o som
    ou interpreta errado.
  - **Afinidade média (condicionamento):** entende o comando, mas obedece com
    atraso (delay) e falha sob estresse.
  - **Afinidade alta (sincronia):** a comunicação se torna inconsciente.
    Comandos curtos geram ações complexas; a criatura antecipa os movimentos do
    drone.
- **A grande arma:** o que o robô aprendeu no Capítulo 1 não foi apenas
  "empatia", foi a habilidade de **decodificar a inteligência animal**. No
  Capítulo 2, ele usa essa comunicação para acalmar cães acuados, pássaros em
  gaiolas e convencer a equipe animal a lutar ao seu lado.

## 4. Afinidade, eco e desobediência

- Todo comando (swipe, toque) gera um **"Eco Diegético"** (o drone emite o
  sinal, a criatura reage).
- A personalidade da criatura (impulsiva, medrosa, teimosa) e o nível de
  afinidade modulam o comportamento: **obedece, hesita, reinterpreta ou foge**.
- **Telegrafia:** antes de desobedecer, o corpo da criatura mostra sinais
  (orelhas baixas, corpo encolhido). A frustração do jogador vira leitura
  tática.

## 5. Sistema de intervenções (salvamentos)

- **Rede de segurança invisível** (não é "vida extra"). O jogador não sabe
  quantas tem.
- **Capítulo 1 (fase filhote):** o drone resgata o bicho fisicamente.
- **Capítulo 1 (fase adulta):** o drone falha ao tentar erguer a criatura. O
  salvamento precisa vir do mundo (laços de amizade, predador entediado etc.).
- **Consequências (traumas):** o tipo de salvamento altera a personalidade
  futura (ex.: salvamento pelo drone gera dependência; salvamento por predador
  gera regressão ao medo).
- **A morte:** a primeira morte é densa e real (menos gatilhos de salvamento).
  Os pesquisadores assumem a culpa. A segunda rota termina com a IA sendo
  removida (abandono) e os cientistas concluindo que "a máquina não se importa".
  A cena de luto não mostra o corpo, mas o silêncio do drone.

## 6. Combate e ecossistema

- **Incentivo:** combates geram evolução (vivência), afinidade (vínculo),
  recursos (comida/reparo do robô) e território.
- **Incentivo narrativo:** início = sobrevivência (presa); final = caça e
  disputa (predador).
- **Ambiente destrutível:** o cenário começa denso (floresta) e a destruição
  durante o combate o transforma em uma arena mais aberta. Isso resolve a
  legibilidade do traço na tela do celular e reforça o impacto da interferência
  ecológica.
- **O robô no combate:** não é alvo. Toma dano de resquícios, mas isso apenas
  degrada suas funções de comunicação (visão instável, delay nos comandos),
  forçando o jogador a recuar.

## 7. Taxonomia e evolução

- A criatura começa como um **slime amorfo**.
- **Arquétipos (rigs/mecânicas):** 5 tipos base (Quadrúpede, Serpente, Ave,
  Primata, Inseto) definem a movimentação e os controles.
- **Famílias (a build):** 30 famílias baseadas em traços anatômicos (porte,
  locomoção, dieta, anexo). O jogador não escolhe o animal; ele vive as
  experiências (ex.: se tornar pesado e ter chifres) e os cientistas o
  catalogam (ex.: Bovino).
- **Sistema elemental:** dois elementos combinam-se (Terra, Água, Ar, Fogo,
  Energia), alterando a paleta e os efeitos visuais (ex.: chifres em chamas),
  mas sem substituir a anatomia básica.
- O resultado é uma **"Evolução Dirigida"** pelas escolhas de vivência, não uma
  árvore de menu lotérica.

## 8. Produção, plataforma e escopo

Decisões já tomadas pelo operador:

- **Web pura** (TypeScript + three.js), mobile-first, sem Godot no produto.
- **Distribuição por link/PWA**, com **venda interna** (sem loja como requisito).
- **Sem contorno** (o contorno do build Godot foi removido e não volta).
- **O Godot não recebe features novas.** O código antigo é referência/oráculo
  até a paridade; a migração é para `web/`.

Decisões provisórias (a confirmar com o operador):

- **Estilo visual:** 3D estilizado, formas limpas, sem contorno; o Capítulo 1
  pode ter natureza orgânica/low-poly e o Capítulo 2 geometria cinza/industrial.
  Pixel art, paleta e referências finais ainda não foram aprovadas.
- **Modelo comercial:** demo + compra única + expansões (o documento novo não
  fala; mantém-se o anterior até decisão).
- **Escopo do Capítulo 2:** a cidade, a equipe de aliados e o clone são o clímax
  narrativo, mas o tamanho (mapa, número de animais, horas) ainda não foi
  fechado. Não é mundo aberto por padrão.

## 9. O que mudou em relação ao conceito anterior

| tema | antes (v0.48.1) | agora (v2) |
|---|---|---|
| jogador | IA num corpo robótico desde o início | IA no drone no Cap. 1; corpo humanoide no Cap. 2 |
| mundo | ilha/laboratório, uma fase | simulação (Cap. 1) + cidade real (Cap. 2) |
| câmera | orbital ortográfica, barra de giro | drone satélite; zoom tático/afetivo; scanner em 1ª pessoa |
| criatura | filhote canino, evolução por peças | slime → 5 arquétipos → 30 famílias, 2 elementos |
| comando | gestos de caminho/tiro/pulo/correr | laser, som e movimento; afinidade interpreta |
| combate | tiro carregado, marca de alvo, arena | combate ecológico, ambiente destrutível, robô não é alvo |
| narrativa | fase 1 urgência, fase 2 ilha | simulação revelada, cidade, clone, equipe de aliados |
| plataforma | APK Android (Godot) | web/PWA, link, venda interna |
| contorno | recurso do Godot (desligado na mata) | **não existe** |

## 10. O port do build atual

O primeiro produto web é o **porte fiel do build Godot v0.48.1** (ver
[`MIGRACAO-WEB`](MIGRACAO-WEB.md)). O conceito v2 é o norte narrativo; ele não
autoriza descartar o que já existe.

- **Entra no port:** `sim/` inteira (gestos, caminho, tiro carregado, pulo,
  corrida, adversário, vento, água, afinidade), `jogo/` (câmera ortográfica,
  mata, HUD, combate), dados, testes e o `Lobo.glb` como ator provisório.
- **Fica de fora:** só o que é plataforma/obsoleto (atualizador de APK,
  keystore, preset Android, CI de APK, oráculo Godot).
- **Contorno:** fora, por decisão do operador. Pixel Pass continua opcional.
- **Conteúdo futuro do conceito** (slime, 5 arquétipos, 30 famílias, 2 elementos,
  Cap. 2) não substitui o port; entra depois, em fatias próprias.
- **O lobo** é o ator provisório do build; a criatura do conceito vem depois.

## 11. Lacunas que precisam de decisão do operador

1. **Estilo visual final** do Cap. 1 e do Cap. 2 (o slice usa 3D estilizado sem
   contorno como provisório).
2. **Quarta parede / chat dos pesquisadores:** o documento novo não cita; o
   antigo tinha. Mantém, corta ou vira outro dispositivo?
3. **Combate:** o novo conceito diz o que o combate *gera*, mas não como o
   jogador *age* nele. O desenho de trajeto continua? O drone ataca? A criatura
   decide sozinha? Precisa de um GDD antes de codar.
4. **Capítulo 2:** extensão, número de aliados, cidade aberta ou corredor,
   quanto do jogo é cidade.
5. **30 famílias / 5 arquétipos:** é o escopo de conteúdo final ou um alvo
   aspiracional? Qual o mínimo da fatia vertical?
6. **Modelo comercial** e **preço**; a venda interna fica no site/PWA.
7. **Salvamento/nuvem:** IndexedDB local, export/import, conta? O novo conceito
   tem duas fases e um clone; perder save é caro.
8. **Idioma:** o jogo é PT-BR apenas ou PT/EN desde o início?

## 12. Relações

- [`gdd/historia.md`](gdd/historia.md) — narrativa, papéis e arco em dois capítulos.
- [`gdd/comunicacao.md`](gdd/comunicacao.md) — especificação do sistema sensorial.
- [`MIGRACAO-WEB.md`](MIGRACAO-WEB.md) — arquitetura, fatias e o que não portar.
- [`gdd/gestos-e-acoes.md`](gdd/gestos-e-acoes.md), [`gdd/mapa.md`](gdd/mapa.md),
  [`gdd/agua.md`](gdd/agua.md), [`gdd/vento.md`](gdd/vento.md) — **legado** do
  build Godot; consulta, não contrato.
