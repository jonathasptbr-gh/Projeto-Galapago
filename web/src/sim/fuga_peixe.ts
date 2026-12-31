/**
 * R25: a FUGA DO PEIXE. Assustado, ele nada pela água até um esconderijo e
 * some dentro dele: um feixe de juncos, o vão entre duas pedras grandes ou,
 * só no lago, a água funda. Sem esconderijo ao alcance ele nada para longe, à
 * vista. O caminho nunca cruza o seco nem uma queda d'água. Até onde ele vai é do temperamento
 * dele (`temperamentoDoPeixe`): a maioria se esconde perto.
 *
 * A água em volta da casa é lida uma vez, de dentro para fora e em partes
 * (`mapearFuga`): cada quadro lê um pouco, e o susto usa o que já houver.
 *
 * Puro: sem DOM, `three` nem `Math.random`.
 */
import { MOLHADO } from './agua_editada';
import { LADO_LADRILHO_BEIRA } from './mapa/abrigo_junco';
import { hash2 } from './mapa/ruido';
import { distAoSegmento } from './rng';

/** O que a fuga lê do mundo (parte de `MundoMicro`). */
export interface AguaDaFuga {
  prof(x: number, z: number): number;
  borda?(x: number, z: number): number;
  junco(x: number, z: number, raio: number): { x: number; z: number } | null;
  /** O ponto é água de lago (não de rio nem de poça)? */
  lago?(x: number, z: number): boolean;
  /** As pedras que barram a até `raio` m do ponto. */
  pedras?(x: number, z: number, raio: number): PedraNaAgua[];
  /** A altura (m, mundo) da água à vista; sem ela, a água é toda de um nível só. */
  altura?(x: number, z: number): number;
}
export interface PedraNaAgua { x: number; z: number; raio: number }
interface Ponto { x: number; z: number }

/** Os números da fuga (`peixe_rio` de `dados/microfauna.json`). */
export interface DefsFuga {
  /** Até onde (m) pela água ele procura o feixe. */
  esconde_m: number;
  /** A esta distância (m) dela o feixe já conta como longe. */
  longe_m: number;
  temperamento: DefsTemperamento;
}

/** Faixas `[de, até]` que cada peixe sorteia uma vez, e o quanto muda de um susto a outro. */
export interface DefsTemperamento {
  /** Os que se escondem perto, no meio e longe: a parte de cada grupo e até onde (m) ele nada. */
  grupos: { parte: number; m: [number, number] }[];
  /** Quanto o alcance varia de um susto a outro (0,2: de 0,8 a 1,2 vez). */
  susto_varia: number;
  /** Vezes a distância do susto e a velocidade da espécie. */
  susto_x: [number, number];
  velocidade_x: [number, number];
  /** Quanto (s) ele demora a sair do lugar. */
  reacao_s: [number, number];
}

/** Como este peixe foge neste susto. */
export interface Temperamento { alcance: number; susto: number; velocidade: number; reacao: number }

const SAL_TEMPERAMENTO = 52711;

/** O temperamento do peixe de sorteio `fase` (0–1), fixo, no susto de número `n`, que o muda só um pouco. */
export function temperamentoDoPeixe(fase: number, n: number, D: DefsFuga): Temperamento {
  const T = D.temperamento, dele = Math.floor(fase * 1e6);
  const h = (k: number): number => hash2(dele, k, SAL_TEMPERAMENTO);
  const em = ([a, b]: readonly [number, number], k: number): number => a + (b - a) * h(k);
  let resta = h(0), g = 0;
  while (g < T.grupos.length - 1 && resta >= T.grupos[g].parte) resta -= T.grupos[g++].parte;
  const muda = 1 + T.susto_varia * (2 * h(100 + n) - 1);
  return { alcance: Math.min(D.esconde_m, em(T.grupos[g].m, 1) * muda), susto: em(T.susto_x, 2), velocidade: em(T.velocidade_x, 3), reacao: em(T.reacao_s, 4) };
}

/** A água em volta de um ponto, em células de 1 m: por onde se chega a cada uma e os juncos que saem dela. */
export interface MapaDeFuga {
  /** O ponto (m) em volta do qual ele é. */
  x: number;
  z: number;
  /** O canto (m) e o lado (células) da grade. */
  x0: number;
  z0: number;
  lado: number;
  /** De que célula se chega a esta (−1: não se chega; a primeira aponta para si). */
  pai: Int16Array;
  /** O caminho (m) desde a primeira. */
  anda: Float32Array;
  fundo: Float32Array;
  /** A altura (m) da água em cada célula alcançada. */
  nivel: Float32Array;
  /** 1 onde pode haver queda ao lado, ou onde o mapa acaba: ali o nível da célula não basta, e o do ponto é lido. */
  naQueda: Uint8Array;
  /** 1 onde o fundo do lago esconde (`FUNDO_QUE_ESCONDE`). */
  some: Uint8Array;
  /** As células alcançadas, da mais perto à mais longe. */
  ordem: number[];
  /** Os pés de junco na água: o ponto, a célula dele, o fundo ali e quantos há no feixe (com ele). */
  juncos: { x: number; z: number; celula: number; fundo: number; pes: number }[];
}

/**
 * Daqui (m) para o fundo o peixe do lago mal se vê: a lâmina deixa passar
 * menos de um quarto do verde do leito e quase nada do vermelho (`agua.absorcao` de `estilo.json`).
 */
export const FUNDO_QUE_ESCONDE = 1;
/** A pedra que esconde tem ao menos este raio (m), e o vão entre duas mede de `[0]` a `[1]` m. */
export const PEDRA_QUE_ESCONDE = 0.45, VAO_QUE_ESCONDE = [0.1, 0.9] as const;

/** Quantas leituras valem a água de uma célula e um ladrilho novo de junco (as de `LEITURAS`, em `microfauna.ts`). */
const LE_AGUA = 2, LE_JUNCO = 10;
/** O raio (m) que cobre uma célula de 1 m. */
const NA_CELULA = 0.71;
/** Pés de junco a até isto (m) um do outro são do mesmo feixe; com `CHEIO` pés ele esconde bem. */
const FEIXE_M = 1, CHEIO = 3;
/** Ele não foge para mais perto dela que isto (m). */
const LONGE_MIN = 3;
/** Ela no caminho dele só conta a menos disto (m). */
const CERCO_M = 4;
/** A que distância (m) dela o caminho passa ao menos, com ela a `d` m dele. */
const folgaDela = (d: number): number => Math.min(1, 0.8 * d);

const nadavel = (m: AguaDaFuga, x: number, z: number): boolean => m.prof(x, z) > MOLHADO && (!m.borda || m.borda(x, z) >= 0);

/** Na água, mas por dentro de um tronco ou de uma pedra: ele nasceu ali antes de o fundo do chunk se montar. Dali ele só sai. */
const presoEm = (m: AguaDaFuga, x: number, z: number): boolean => m.prof(x, z) > MOLHADO && !nadavel(m, x, z);

/** Entre dois pontos vizinhos, um degrau da água maior que isto (m) é queda: o peixe não passa por ela. */
const QUEDA_M = 0.6;
const ehQueda = (antes: number, agora: number): boolean => Math.abs(agora - antes) > QUEDA_M;
/** Entre os meios de duas células, meio degrau já pede a leitura fina: a ponta da queda pode passar entre eles. */
const podeSerQueda = (antes: number, agora: number): boolean => Math.abs(agora - antes) > QUEDA_M / 2;

/** Até onde (m) o peixe em seco alcança a água vizinha. */
const AGUA_VIZINHA_M = 3;

/** A água nadável mais perto de quem ficou no seco em `(x, z)`, de meio em meio metro; `null`: nenhuma ao alcance. */
export function aguaVizinha(m: AguaDaFuga, x: number, z: number): Ponto | null {
  for (let r = 0.5; r <= AGUA_VIZINHA_M; r += 0.5) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      if (nadavel(m, p.x, p.z)) return p;
    }
  }
  return null;
}

/** O mapa em volta de `(x, z)`, ainda vazio: `mapearFuga` o preenche. */
export function mapaDeFuga(x: number, z: number, D: DefsFuga): MapaDeFuga {
  const r = Math.ceil(D.esconde_m), lado = 2 * r + 1;
  return {
    x, z, x0: Math.floor(x) - r, z0: Math.floor(z) - r, lado, pai: new Int16Array(lado * lado).fill(-1), anda: new Float32Array(lado * lado),
    fundo: new Float32Array(lado * lado), nivel: new Float32Array(lado * lado), naQueda: new Uint8Array(lado * lado), some: new Uint8Array(lado * lado), ordem: [], juncos: [],
  };
}

const RUMOS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/**
 * Enche o mapa a partir do meio, pela água, até `esconde_m` de caminho. Cada
 * `yield` diz quantas leituras custou; parado no meio, o que já leu vale.
 */
export function* mapearFuga(mapa: MapaDeFuga, m: AguaDaFuga, D: DefsFuga): Generator<number, void, undefined> {
  const { lado, pai, anda, nivel, naQueda, ordem } = mapa;
  const visto = new Uint8Array(lado * lado);
  const ladrilhos = new Set<string>();
  const pes = new Set<string>();
  const inicio = (lado * lado - 1) / 2;
  pai[inicio] = inicio;
  visto[inicio] = 1;
  ordem.push(inicio);
  // (o centro da célula pode cair no barranco ou do outro lado da queda: aí vale o ponto dele)
  const meio = centro(mapa, inicio), de = nadavel(m, meio.x, meio.z) && trechoMolhado(m, mapa, meio) ? meio : mapa;
  nivel[inicio] = m.altura?.(de.x, de.z) ?? 0;
  /** As células por dentro da pedra em que ele nasceu. */
  const presas = new Set<number>(presoEm(m, de.x, de.z) ? [inicio] : []);
  for (let k = 0; k < ordem.length; k++) {
    const c = ordem[k];
    const { x, z } = centro(mapa, c);
    mapa.fundo[c] = m.prof(x, z);
    if (mapa.fundo[c] >= FUNDO_QUE_ESCONDE && !presas.has(c) && m.lago?.(x, z)) mapa.some[c] = 1;
    const ladrilho = `${Math.floor(x / LADO_LADRILHO_BEIRA)},${Math.floor(z / LADO_LADRILHO_BEIRA)}`;
    let leu = 0;
    if (!ladrilhos.has(ladrilho)) {
      ladrilhos.add(ladrilho);
      leu += LE_JUNCO;
    }
    const j = m.junco(x, z, NA_CELULA);
    if (j && !pes.has(`${j.x},${j.z}`)) {
      pes.add(`${j.x},${j.z}`);
      if (nadavel(m, j.x, j.z)) {
        const pe = { x: j.x, z: j.z, celula: c, fundo: m.prof(j.x, j.z), pes: 1 };
        for (const q of mapa.juncos) {
          if (Math.hypot(q.x - pe.x, q.z - pe.z) > FEIXE_M) continue;
          q.pes++;
          pe.pes++;
        }
        mapa.juncos.push(pe);
      }
    }
    const i = c % lado, l = (c - i) / lado;
    for (const [di, dl] of RUMOS) {
      const a = i + di, b = l + dl;
      if (a < 0 || b < 0 || a >= lado || b >= lado) continue;
      const v = b * lado + a;
      // Na diagonal só com os dois lados na água: o canto da margem não se corta.
      if (di && dl && (pai[l * lado + a] < 0 || pai[b * lado + i] < 0)) continue;
      const d = anda[c] + Math.hypot(di, dl);
      if (d > D.esconde_m) {
        naQueda[c] = 1;
        continue;
      }
      if (!visto[v]) {
        const p = centro(mapa, v);
        leu += LE_AGUA;
        if (!nadavel(m, p.x, p.z)) {
          if (!presas.has(c) || !presoEm(m, p.x, p.z)) {
            visto[v] = 1;
            continue;
          }
          presas.add(v);
        }
        const y = m.altura?.(p.x, p.z) ?? 0;
        if (podeSerQueda(nivel[c], y)) naQueda[c] = naQueda[v] = 1;
        // (a do outro lado da queda pode ser alcançada por outra volta)
        if (ehQueda(nivel[c], y)) continue;
        visto[v] = 1;
        nivel[v] = y;
        pai[v] = c;
        anda[v] = d;
        ordem.push(v);
      } else if (pai[v] >= 0 && podeSerQueda(nivel[c], nivel[v])) naQueda[c] = naQueda[v] = 1;
    }
    yield leu;
  }
}

function centro(mapa: MapaDeFuga, c: number): Ponto {
  const i = c % mapa.lado;
  return { x: mapa.x0 + i + 0.5, z: mapa.z0 + (c - i) / mapa.lado + 0.5 };
}

/** A célula alcançada mais perto do ponto (a dele, quase sempre); −1 longe do mapa. */
function celulaEm(mapa: MapaDeFuga, x: number, z: number): number {
  const i = Math.floor(x) - mapa.x0, l = Math.floor(z) - mapa.z0;
  let melhor = -1, dMin = Infinity;
  for (let a = Math.max(0, i - 1); a <= Math.min(mapa.lado - 1, i + 1); a++) {
    for (let b = Math.max(0, l - 1); b <= Math.min(mapa.lado - 1, l + 1); b++) {
      const c = b * mapa.lado + a;
      if (mapa.pai[c] < 0) continue;
      if (a === i && b === l) return c;
      const p = centro(mapa, c), d = Math.hypot(p.x - x, p.z - z);
      if (d < dMin) {
        dMin = d;
        melhor = c;
      }
    }
  }
  return melhor;
}

/** A água do mapa chega ao ponto? */
export const alcancada = (mapa: MapaDeFuga, x: number, z: number): boolean => celulaEm(mapa, x, z) >= 0;

/** Ela está no caminho de `p` a `q`, à frente dele e perto? (a `folga` da escolha, com sobra para não mudar à toa) */
export function cortaACaminho(ela: Ponto, p: Ponto, q: Ponto): boolean {
  const d = Math.hypot(ela.x - p.x, ela.z - p.z);
  return d < CERCO_M && distAoSegmento(ela.x, ela.z, p.x, p.z, q.x, q.z) < 0.9 * folgaDela(d);
}

/** As células de `de` a `ate`, pelo ramo em que os dois caminhos se encontram. */
function ramo(mapa: MapaDeFuga, de: number, ate: number): number[] {
  const ida = [de], volta = [ate];
  while (ida[ida.length - 1] !== volta[volta.length - 1]) {
    const a = ida[ida.length - 1], b = volta[volta.length - 1];
    if (mapa.anda[a] >= mapa.anda[b] && mapa.pai[a] !== a) ida.push(mapa.pai[a]);
    else volta.push(mapa.pai[b]);
  }
  volta.pop();
  return ida.concat(volta.reverse());
}

/** Só há onde nadar de `p` a `q` (sem contar o próprio `p`: nem margem, nem tronco, nem pedra do fundo), e nenhuma queda no meio? Com o `mapa` da fuga, a altura (cara) só é lida perto de queda e fora dele. */
export function trechoMolhado(m: AguaDaFuga, p: Ponto, q: Ponto, mapa?: MapaDeFuga): boolean {
  const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.25);
  const nivelEm = (x: number, z: number): number => {
    if (!m.altura) return 0;
    if (mapa) {
      const i = Math.floor(x) - mapa.x0, l = Math.floor(z) - mapa.z0, c = l * mapa.lado + i;
      if (i >= 0 && l >= 0 && i < mapa.lado && l < mapa.lado && mapa.pai[c] >= 0 && !mapa.naQueda[c]) return mapa.nivel[c];
    }
    return m.altura(x, z);
  };
  let antes = nivelEm(p.x, p.z), sai: boolean | undefined;
  for (let k = 1; k <= n; k++) {
    const x = p.x + ((q.x - p.x) * k) / n, z = p.z + ((q.z - p.z) * k) / n;
    if (nadavel(m, x, z)) sai = false;
    else if (!(sai ??= presoEm(m, p.x, p.z)) || !presoEm(m, x, z)) return false;
    const y = nivelEm(x, z);
    if (ehQueda(antes, y)) return false;
    antes = y;
  }
  return true;
}

/**
 * O caminho pela água de `de` a `ate`, em poucos pontos (sem o de partida):
 * corta reto onde a água deixa, nunca passa a menos de `folga` m de `longe` nem por dentro de `pedras`.
 * `null`: não há, ou a água que havia secou.
 */
export function rotaPelaAgua(mapa: MapaDeFuga, m: AguaDaFuga, de: Ponto, ate: Ponto, longe: Ponto | null = null, folga = 0, pedras: readonly PedraNaAgua[] = []): Ponto[] | null {
  const a = celulaEm(mapa, de.x, de.z), b = celulaEm(mapa, ate.x, ate.z);
  if (a < 0 || b < 0) return null;
  const pts: Ponto[] = [de, ...ramo(mapa, a, b).slice(1, -1).map((c) => centro(mapa, c)), ate];
  const livre = (p: Ponto, q: Ponto): boolean => {
    if (longe && distAoSegmento(longe.x, longe.z, p.x, p.z, q.x, q.z) < folga) return false;
    if (pedras.some((k) => distAoSegmento(k.x, k.z, p.x, p.z, q.x, q.z) < k.raio)) return false;
    return trechoMolhado(m, p, q, mapa);
  };
  const rota: Ponto[] = [];
  for (let k = 0; k < pts.length - 1;) {
    let q = pts.length - 1;
    while (q > k + 1 && !livre(pts[k], pts[q])) q--;
    // (o passo de uma célula à vizinha: só o que ela barra ou o que secou o impede)
    if (q === k + 1 && !livre(pts[k], pts[q])) return null;
    rota.push(pts[q]);
    k = q;
  }
  return rota;
}

/** Onde ele some. */
export type Esconderijo = 'junco' | 'pedras' | 'fundo';
/** Para onde o peixe foge: os pontos do caminho; no último ele se esconde (`onde`) ou, sem esconderijo (`null`), segue à vista. */
export interface Fuga { rota: Ponto[]; onde: Esconderijo | null; cercado?: true }

/** O quanto (m de nota) vale cada metro de caminho a menos ou a mais que o alcance dele. */
const FORA_DO_ALCANCE = 0.5;
/** Sem lugar no alcance, ele tenta mais longe, tantas vezes o alcance de cada vez. */
const ALARGA = 1.6;
/** O que ele nada ao menos (m) numa arrancada à vista, e quanto (m) ela o deixa mais longe dela. */
const ARRANCADA_MIN = 1.5, GANHO_MIN = 1.5;
/** Quantos lugares ele prova, e a que distância (m) de um que não deu fica o próximo. */
const PROVAS = 12, OUTRO_LUGAR_M = 2;

/**
 * A fuga de quem está em `de` com ela em `ela`, até `alcance` m de caminho. O
 * feixe ou vão melhor é longe dela, em água funda e perto do alcance dele, e
 * o caminho não passa por ela; `fase` (0–1) espalha o cardume. Sem eles, o
 * fundo do lago; sem nada, o alcance se alarga. Sem esconderijo nenhum, nada
 * para longe; cercado, dispara por um lado (`disparar`).
 */
export function escolherFuga(mapa: MapaDeFuga, m: AguaDaFuga, de: Ponto, ela: Ponto, fase: number, D: DefsFuga, alcance: number): Fuga {
  const vaos = vaosDePedra(m, de, D.esconde_m);
  for (let ate = alcance; ; ate *= ALARGA) {
    const f = fugaAte(mapa, m, de, ela, fase, D, Math.min(ate, D.esconde_m), vaos);
    if (f) return f;
    if (ate < D.esconde_m) continue;
    const longe = nadarParaLonge(mapa, m, de, ela);
    return longe ? { rota: longe, onde: null } : { rota: disparar(mapa, m, de, ela), onde: null, cercado: true };
  }
}

/** Um vão: o meio dele, as duas pedras e, dos dois lados, por onde se entra (o lado mais perto primeiro). */
interface Vao extends Ponto { par: PedraNaAgua[]; portas: Ponto[] }

/** Os vãos com água entre duas pedras grandes a até `raio` m de `de`. */
function vaosDePedra(m: AguaDaFuga, de: Ponto, raio: number): Vao[] {
  const pedras = (m.pedras?.(de.x, de.z, raio) ?? []).filter((p) => p.raio >= PEDRA_QUE_ESCONDE), vaos: Vao[] = [];
  pedras.forEach((p, k) => {
    for (const q of pedras.slice(k + 1)) {
      const d = Math.hypot(q.x - p.x, q.z - p.z), vao = d - p.raio - q.raio;
      if (vao < VAO_QUE_ESCONDE[0] || vao > VAO_QUE_ESCONDE[1]) continue;
      const u = (p.raio + vao / 2) / d, meio = { x: p.x + (q.x - p.x) * u, z: p.z + (q.z - p.z) * u };
      if (!nadavel(m, meio.x, meio.z)) continue;
      const fora = Math.max(p.raio, q.raio) + 0.3, px = (-(q.z - p.z) / d) * fora, pz = ((q.x - p.x) / d) * fora;
      const portas = [{ x: meio.x + px, z: meio.z + pz }, { x: meio.x - px, z: meio.z - pz }].filter((e) => nadavel(m, e.x, e.z))
        .sort((e, f) => Math.hypot(e.x - de.x, e.z - de.z) - Math.hypot(f.x - de.x, f.z - de.z));
      if (portas.length) vaos.push({ ...meio, par: [p, q], portas });
    }
  });
  return vaos;
}

/** O caminho para a água mais longe dela, sem passar por ela; `null`: nenhuma o deixa bem mais longe do que já está. */
function nadarParaLonge(mapa: MapaDeFuga, m: AguaDaFuga, de: Ponto, ela: Ponto): Ponto[] | null {
  const agora = Math.hypot(de.x - ela.x, de.z - ela.z);
  return arrancar(mapa, m, de, ela, folgaDela(agora), agora + GANHO_MIN);
}

/** Cercado: a arrancada para o lado mais longe dela, rente a ela se preciso. Numa poça sem espaço, fica onde está. */
export function disparar(mapa: MapaDeFuga, m: AguaDaFuga, de: Ponto, ela: Ponto): Ponto[] {
  return arrancar(mapa, m, de, ela, 0.4, 0) ?? arrancar(mapa, m, de, ela, 0, 0) ?? [{ x: de.x, z: de.z }];
}

function arrancar(mapa: MapaDeFuga, m: AguaDaFuga, de: Ponto, ela: Ponto, folga: number, aoMenos: number): Ponto[] | null {
  const pontos = mapa.ordem.map((c) => {
    const p = centro(mapa, c), d = Math.hypot(p.x - ela.x, p.z - ela.z);
    return { ...p, nota: d < aoMenos || Math.hypot(p.x - de.x, p.z - de.z) < ARRANCADA_MIN ? -Infinity : d };
  });
  return provar(pontos, OUTRO_LUGAR_M, (p) => rotaPelaAgua(mapa, m, de, p, ela, folga))?.rota ?? null;
}

/** O melhor lugar da lista com caminho; cada prova fica a mais de `separa` m das que não deram. */
function provar<T extends Ponto & { nota: number }>(lista: T[], separa: number, rotaAte: (p: T) => Ponto[] | null): { ponto: T; rota: Ponto[] } | null {
  const naoDeu: T[] = [];
  for (const p of lista.sort((a, b) => b.nota - a.nota)) {
    if (p.nota === -Infinity || naoDeu.length >= PROVAS) return null;
    if (naoDeu.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < separa)) continue;
    const rota = rotaAte(p);
    if (rota) return { ponto: p, rota };
    naoDeu.push(p);
  }
  return null;
}

/** O caminho (m) de `de`, seguido de cada ponto da `rota`. */
function comprimento(de: Ponto, rota: readonly Ponto[]): number {
  return rota.reduce((s, p, k) => s + Math.hypot(p.x - (rota[k - 1] ?? de).x, p.z - (rota[k - 1] ?? de).z), 0);
}

function fugaAte(mapa: MapaDeFuga, m: AguaDaFuga, de: Ponto, ela: Ponto, fase: number, D: DefsFuga, alcance: number, vaos: readonly Vao[]): Fuga | null {
  const folga = folgaDela(Math.hypot(de.x - ela.x, de.z - ela.z));
  const nota = (x: number, z: number, fundo: number, pesoDoFundo: number): number => {
    const d = Math.hypot(x - ela.x, z - ela.z), reto = Math.hypot(x - de.x, z - de.z);
    if (d < LONGE_MIN || reto > alcance) return -Infinity;
    return Math.min(d, D.longe_m) + pesoDoFundo * Math.min(1, fundo) - FORA_DO_ALCANCE * (alcance - reto);
  };
  // (a volta em torno da terra conta: o caminho todo cabe no alcance, com a sobra das quinas)
  const rotaAte = (p: Ponto): Ponto[] | null => {
    const rota = rotaPelaAgua(mapa, m, de, p, ela, folga);
    return rota && comprimento(de, rota) <= 1.25 * alcance ? rota : null;
  };
  /** Pela porta do vão, sem atravessar as pedras dele. */
  const rotaAoVao = (v: Vao): Ponto[] | null => {
    for (const porta of v.portas) {
      const rota = rotaPelaAgua(mapa, m, de, porta, ela, folga, v.par);
      if (rota && comprimento(de, rota) <= 1.25 * alcance) return [...rota, { x: v.x, z: v.z }];
    }
    return null;
  };
  /** O cardume se espalha: a fase escolhe um dos pontos a até `raio` m do melhor. */
  const espalhar = (melhor: { ponto: Ponto; rota: Ponto[] }, pontos: readonly Ponto[], raio: number): Ponto[] => {
    const perto = pontos.filter((q) => Math.hypot(q.x - melhor.ponto.x, q.z - melhor.ponto.z) <= raio);
    const dele = perto[Math.floor(fase * perto.length) % perto.length];
    return (dele && rotaAte(dele)) || melhor.rota;
  };
  const abrigos = [
    ...mapa.juncos.map((j) => ({ x: j.x, z: j.z, onde: 'junco' as const, vao: null, nota: nota(j.x, j.z, j.fundo, 4) + 3 * Math.min(1, j.pes / CHEIO) })),
    ...vaos.map((v) => ({ x: v.x, z: v.z, onde: 'pedras' as const, vao: v, nota: nota(v.x, v.z, m.prof(v.x, v.z), 4) + 3 })),
  ];
  const abrigo = provar(abrigos, 0, (p) => (p.vao ? rotaAoVao(p.vao) : rotaAte(p)));
  if (abrigo) return { rota: abrigo.ponto.onde === 'junco' ? espalhar(abrigo, mapa.juncos, FEIXE_M) : abrigo.rota, onde: abrigo.ponto.onde };
  const fundos = mapa.ordem.filter((c) => mapa.some[c]).map((c) => {
    const p = centro(mapa, c);
    return { ...p, nota: nota(p.x, p.z, mapa.fundo[c], 8) };
  });
  const fundo = provar(fundos, OUTRO_LUGAR_M, rotaAte);
  return fundo && { rota: espalhar(fundo, fundos.filter((p) => p.nota > fundo.ponto.nota - 2), 1.5), onde: 'fundo' };
}
