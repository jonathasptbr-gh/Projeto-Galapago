# Comunicação sensorial — especificação da ponte (v0.1)

> **v0.1, 2026-11-29 — CONTEÚDO FUTURO.** Sistema do conceito consolidado
> ([`CONCEITO`](../CONCEITO.md) §3–4). **Não substitui** o contrato do port
> atual ([`gestos-e-acoes.md`](gestos-e-acoes.md)): o primeiro produto web porta
> os gestos/combate do build v0.48.1; esta comunicação sensorial entra depois,
> na evolução do conceito. O documento serve para não perdermos a direção.

## Princípio

O jogador não tem palavras. O drone emite **luz**, **som** e **movimento**; a
criatura não recebe um comando, recebe um sinal e **decide** o que ele significa.
A afinidade é a qualidade da tradução — não uma barra de obediência.

```
jogador → sinal (luz/som/movimento) → drone emite (eco diegético)
        → criatura interpreta (afinidade × personalidade × humor × estresse)
        → obedece | hesita | reinterpreta | ignora | foge
        → o corpo telegrafa antes (postura, olhar, cor)
```

## Sinais

| sinal | como o jogador faz | o que o drone emite | intenção de projeto |
|---|---|---|---|
| **luz** | arrasta um dedo no chão | laser/partículas no ponto (ou caminho) | "venha / olhe / siga" |
| **som — chirp** | botão CHIRP | bipe curto e agudo | "estou aqui / venha" |
| **som — click** | botão CLICK | estalo seco | "pule / atenção" |
| **som — buzz** | botão CALMA | zumbido grave e longo | "calma / não tenho medo" |
| **movimento** | botão APROXIMAR / afastar (ou rasante) | drone se aproxima/recua | "confie / dê espaço" |

O **laser** é a linguagem principal. Os sons são **modificadores**: acalmam,
chamam ou pedem uma ação. O movimento é a **presença**: aproximar-se é uma
ameaça para uma criatura medrosa e um convite para uma curiosa.

## Estado da criatura

```ts
type Mood = {
  fear: number;      // 0..1 — sobe com ameaça, som alto, aproximação brusca
  curiosity: number; // 0..1 — sobe com laser, novidade, distância segura
  stress: number;    // 0..1 — sobe com repetição e falha; reduz controle
};

type Personality = {
  boldness: number;    // 0..1 — encara o novo
  patience: number;    // 0..1 — tolera repetição
  stubbornness: number;// 0..1 — resiste à interpretação do jogador
};

type Bond = {
  affinity: number; // 0..100 — qualidade da tradução
  trust: number;    // 0..1 — histórico de sinais que deram certo
};
```

Afinidade **baixa** (< 35), **média** (35–69), **alta** (≥ 70). A afinidade
sobe quando a criatura **chega ao destino do laser** e o sinal faz sentido para
o humor dela; desce quando o jogador insiste num sinal que a assusta ou ignora
um pedido de atenção.

## Interpretação

| condição | luz | chirp | click | buzz | aproximar |
|---|---|---|---|---|---|
| **afinidade baixa** | ignora ou se assusta (30%) | ignora/assusta | ignora | alivia pouco | medo sobe |
| **afinidade média** | segue com atraso 0,4–1,2 s; falha sob estresse | atrai se curiosa | pula se calma, senão hesita | acalma se medo < 0,6 | medo sobe se medo > 0,4 |
| **afinidade alta** | segue na hora; antecipa o próximo ponto | vem e encosta | pula na hora | acalma e encosta | aceita, cheira, confia |

**Personalidade modula os limiares**:

- **impulsiva** (boldness alta): encurta o atraso, mas se distrai com o laser;
- **medrosa** (boldness baixa, fear alto): aproximação e som alto assustam;
  buzz e distância funcionam;
- **teimosa** (stubbornness alta): repete a interpretação errada se o jogador
  repetir o mesmo sinal; variar o sinal funciona melhor.

**Estresse** alto encurta a paciência: a criatura para de seguir, olha para o
drone ou foge. O jogador lê isso no corpo antes da recusa.

## Eco diegético e telegrafia

- Todo sinal tem **feedback no drone**: o laser acende, o som toca, o drone
  inclina. O jogador nunca "clica no vazio".
- A criatura **telegrafa** antes de desobedecer: no slime, o corpo achata,
  a cor esfria, os olhos se fecham ou o olhar foge; no adulto, orelhas/cauda.
- A telegrafia é **leitura tática**: o jogador muda o sinal antes da recusa.

## Escopo da fatia vertical (Cap. 1, primeiro corte)

Entra:

- ilha procedural pequena, drone orbital, slime;
- laser no chão (ponto e caminho curto), chirp, click, buzz;
- afinidade, humor (medo/curiosidade/estresse), personalidade;
- o slime anda, hesita, foge, pula e encosta;
- HUD de afinidade/humor, botões de som, tutorial de uma tela;
- testes puros da interpretação e do movimento.

Fica fora (por enquanto):

- combate, dano, morte, resgate/trauma;
- evolução, arquétipos, famílias, elementos;
- comida/fome, sono, clima, ciclo dia/noite;
- Capítulo 2, cidade, equipe, clone;
- vozes, diálogos longos, chat dos pesquisadores.

## Aceite da fatia

1. Em afinidade baixa, o laser é ignorado ou assusta na maioria das vezes.
2. Em afinidade alta, o slime chega ao ponto do laser sem atraso perceptível.
3. O mesmo sinal repetido à exaustão **não** é garantia de obediência: o
   estresse sobe e a criatura recusa.
4. O corpo mostra a recusa **antes** da ação.
5. Tudo o que decide é `sim/` puro, determinístico com semente, testável sem
   navegador.

## Relações

- [`CONCEITO`](../CONCEITO.md) §3–4.
- [`historia`](historia.md) — o vínculo e a revelação.
- [`MIGRACAO-WEB`](../MIGRACAO-WEB.md) — a fatia e o que não portar.
