/**
 * A MONTANHA DE PEDRA: uma rede de caminhos gramados, do cume ao pé, dando a
 * volta; entre eles, a encosta em andares (`miolo`): patamares verdes e
 * paredes. O que se vê da rocha são blocos convexos (`blocos_pedra`) deitados
 * contra a encosta e enterrados uns nos outros: colunas na parede, blocos na
 * beira do patamar e no pé dela, matacões soltos. O chão do jogo é o mais alto
 * dos dois, e a malha (`malha_pedra`) sai dos mesmos planos. Puro em `(x, z, semente)`.
 */
import { FAMILIAS, FORMAS, type Familia, type Pose, altoDoBloco, assentar } from './blocos_pedra';
import { PASSO_NA_AGUA, type Queda, blocosDaQueda, noSeco, tapaAgua } from './blocos_queda';
import type { Plano } from '../rocha_gasta';
import { sal } from './campo';
import { chaveDaMontanha, chaveDoMundo, guardarMontanha, montanhaEm, montanhasNaArea, primeiraMontanha, somaDaMontanha, type Macico } from './montanha';
import type { LongeDaAgua } from './paredoes';
import { hipot } from '../vec';
import { clamp01, hash2, ruidoValor, smoothstep } from './ruido';
import { type Caminho, MESMA_PERNA, OUTRO_NIVEL, PASSO_DO_TRACO, tracarTrilhas } from './trilhas_montanha';

/** Até onde (u) se procura o caminho em volta de um ponto, no mínimo, e a malha da busca. */
const ALCANCE = 16;
const GRADE = 16;

/** A soma (u) do maciço em que a rocha começa, e o quanto o ruído a move. */
const ROCHA_DE = 11;
const ROCHA_RUIDO = 9;
/**
 * Os quatro portes: o lado (u) da grade, a meia largura (u) e a chance de haver
 * um na casa, por lugar: na parede, na beira do patamar, no pé da parede e no aberto.
 */
const PORTES = [
  { lado: 1.7, raio: [0.3, 0.8], chance: [0.25, 0.45, 1, 0.04] },
  { lado: 2.5, raio: [0.8, 1.45], chance: [0.95, 0.65, 0.7, 0.03] },
  { lado: 4, raio: [1.45, 2.3], chance: [1, 0.4, 0.25, 0.04] },
  { lado: 7.6, raio: [2.2, 3], chance: [0.75, 0.04, 0.08, 0.03] },
] as const;
const TREME = 0.75;
/** O rumo da grade: as fendas não correm com os eixos da tela; e o quanto (casas) uma fiada foge da outra. */
const GIRO: readonly [number, number] = [Math.cos(0.45), Math.sin(0.45)];
const FIADA = 0.4;
/** A que fração da meia largura da maior a menor já estaria toda dentro dela; e a chance de, em vez de faltar, pousar em cima. */
const DENTRO = 0.62;
const POUSA = 0.22;
/** O quanto (u) do meio do caminho fica livre de pedra miúda: ela entra pela beira dele. */
export const NA_TRILHA = 1.5;

/** A chance de uma pedra pequena encostar na água; as outras deixam por onde beber. */
const NA_MARGEM = 0.6;
/** A meia largura (u) da trilha em que nenhum bloco entra. */
const TRILHA = 1.2;
/** A altura (u) a partir da qual a coluna leva outras encostadas. */
const ALTA = 3;
/** Mais uma encostada a cada tanto (u) de altura, até quantas. */
const ENTRE_ENCOSTADOS = 1.7;
const MAIS_ENCOSTADOS = 4;
/** A altura (u) de cada trecho em que a coluna comprida se parte, e a parte do tamanho dela que se perde a cada trecho acima do pé, até quanto. */
const TRECHO: readonly [number, number] = [1.9, 3.3];
const RECUO: readonly [number, number] = [0.13, 0.4];
/** Os degraus de grama entre o caminho e a parede: a largura (u) e a altura (u) de cada um, quantos, e a faixa do ruído (lado, u) em que existem. */
const ESCADA = { largo: 1.9, alto: 0.95, quantos: 3, onde: [0.5, 0.58], lado: 15 } as const;
/** O desnível (u) que já faz de um lugar beira ou pé para a pedra miúda: o do degrau. */
const DEGRAU_MIUDO = 0.6;

/** A altura (u) de um andar e as partes dele em que a parede começa e acaba. */
const ANDAR = 9;
const PAREDE: readonly [number, number] = [0.4, 0.82];
/** Largura (u) de chão vivo na beira d'água, e até onde (u) a encosta dali não tem andar. */
const BEIRA: readonly [number, number] = [2.6, 6];
/** Na chegada à travessia de pedras a encosta se abre: de quantos u do corredor em diante ela volta, e onde está inteira; e até quantos u da água isso se confere. */
const CORREDOR: readonly [number, number] = [1.2, 4];
const CORREDOR_ATE = 10;
const JUNTO_DA_AGUA: readonly [number, number] = [5, 16];
/** O desnível (u) para trás ou para a frente do bloco que faz do lugar um pé ou uma beira de parede. */
const DEGRAU = 1.3;
/** A queda (u/u) do miolo que já é parede: nem grama nem caminho. */
export const INGREME = 0.8;

const S = 91009;

export type Lugar = 'parede' | 'beira' | 'pe' | 'aberto' | 'queda';
const LUGARES: readonly Lugar[] = ['parede', 'beira', 'pe', 'aberto'];

/** Um bloco: a pose, os planos no mundo, até onde (u) de `x, z` ele chega, e o capim do alto (0..1). */
export interface Bloco { x: number; z: number; porte: number; raio: number; lugar: Lugar; familia: Familia; pose: Pose; planos: Plano[]; alcance: number; verde: number; tom: number; i: number; j: number; encostados: readonly Bloco[] }

interface Mundo {
  /** Por casa de `CASA_DA_AGUA`, a distância (u) do meio dela à água. */
  distantes: Map<number, number>;
  /** O chão e a distância à água na treliça de `LARGA`. */
  larga: Map<number, readonly [number, number]>;
  /** O nível da água na grade de `PASSO_NA_AGUA`. */
  agua: Map<number, number | null>;
  /** Que nós da treliça têm lâmina de água. */
  lamina: Map<number, Uint8Array | null>;
  daLamina: Map<number, Float32Array | null>;
  /** As pedras de cada cachoeira, pela borda dela. */
  quedas: Map<string, readonly Bloco[]>;

  caminhos: readonly Caminho[];
  grade: Map<number, number[]>;
  /** Por porte, o bloco de cada casa; os de cada telha; os que tocam cada azulejo; e o miolo em treliça de meia unidade. */
  casas: Array<Map<number, Bloco | null>>;
  telhas: Map<number, Bloco[]>;
  /** B102: os blocos das telhas que outra thread fez (`instalarPedras`), em números. */
  prontas: Map<number, Float64Array>;
  donos: Map<number, Bloco[]>;
  miolo: Map<number, Float32Array>;
}
/** Um por montanha, mais o de fora delas, sem trilha; e quantos ficam: cada um leva as pedras já levantadas. */
const mundos = new Map<number, Mundo>();
const MUNDOS = 4;
/** O nó que não é de montanha nenhuma, acima de toda `chaveDaMontanha`. */
const DE_FORA = 2 ** 50;
let chaveAberta = Number.NaN, aberto: Mundo | null = null;
/** Os caminhos que outra thread fez. */
const prontos = new Map<number, readonly Caminho[]>();
const chave = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;
/** O lado (u) da telha e o do azulejo; até onde (u) do meio do azulejo se procuram os blocos dele, e o maior alcance (u) de um bloco para nenhum escapar dessa busca. */
const TELHA = 8;
const AZULEJO = 2;
const BUSCA_DO_AZULEJO = 10;
const ALCANCE_DO_BLOCO = BUSCA_DO_AZULEJO - 0.71 * AZULEJO;
/** O passo (u) da treliça do miolo e o lado (nós) de um quadro dela. */
const NO = 0.5;
const QUADRO = 16;

/** O mundo do ponto: o da montanha em que ele está. */
const mundoEm = (x: number, z: number, semente: number, longe: LongeDaAgua): Mundo => mundoDe(montanhaEm(x, z, semente), semente, longe);

function mundoDe(m: Macico | null, semente: number, longe: LongeDaAgua): Mundo {
  const c = m ? chaveDaMontanha(m, semente) : DE_FORA + chaveDoMundo(semente);
  if (c === chaveAberta && aberto) return aberto;
  // A que volta a ser lida vai para o fim da fila de quem sai.
  const w = guardarMontanha(mundos, c, mundos.get(c) ?? criarMundo(c, m, semente, longe), MUNDOS);
  chaveAberta = c;
  return aberto = w;
}

function criarMundo(c: number, m: Macico | null, semente: number, longe: LongeDaAgua): Mundo {
  const pronto = m ? prontos.get(c) : [], caminhos = pronto ?? tracarTrilhas(semente, longe, longe.aguas(semente, m!), m!);
  const grade = new Map<number, number[]>();
  // Duas pernas lado a lado em níveis diferentes dão lugar à rocha entre elas: metade de cada uma ou, se a outra é estreita, o que ela deixa.
  const larga = caminhos.map((p) => p.meia.slice());
  if (!pronto) caminhos.forEach((p, q) => caminhos.forEach((o, r) => {
    for (let i = 0; i < p.x.length; i++) for (let k = 0; k < o.x.length; k++) {
      if ((q === r && Math.abs(i - k) <= MESMA_PERNA) || Math.abs(p.h[i] - o.h[k]) < OUTRO_NIVEL) continue;
      const d = hipot(p.x[i] - o.x[k], p.z[i] - o.z[k]);
      if (d < 24) p.meia[i] = Math.min(p.meia[i], Math.max(APERTADO, d / 2 - MURO, d - larga[r][k] - MURO));
    }
  }));
  caminhos.forEach((p, q) => {
    for (let i = 0; i + 1 < p.x.length; i++) {
      const [a0, a1, b0, b1] = [Math.min(p.x[i], p.x[i + 1]), Math.max(p.x[i], p.x[i + 1]), Math.min(p.z[i], p.z[i + 1]), Math.max(p.z[i], p.z[i + 1])], r = Math.max(ALCANCE, Math.max(p.meia[i], p.meia[i + 1]) + ATE_ONDE);
      for (let b = Math.floor((b0 - r) / GRADE); b <= Math.floor((b1 + r) / GRADE); b++) for (let a = Math.floor((a0 - r) / GRADE); a <= Math.floor((a1 + r) / GRADE); a++) {
        const e = chave(a, b), l = grade.get(e);
        if (l) l.push(q * 65536 + i); else grade.set(e, [q * 65536 + i]);
      }
    }
  });
  // Traçados aqui, ficam como os que vêm de fora: o mundo pode sair da memória, eles não.
  if (!pronto) guardarMontanha(prontos, c, caminhos);
  return { caminhos, grade, casas: PORTES.map(() => new Map<number, Bloco | null>()), telhas: new Map(), prontas: new Map(), donos: new Map(), miolo: new Map(), quedas: new Map(), agua: new Map(), lamina: new Map(), daLamina: new Map(), distantes: new Map(), larga: new Map() };
}

/** Recebe os caminhos que outra thread já fez: refazê-los custa segundos. */
export function receberCaminhos(semente: number, caminhos: readonly Caminho[], m = primeiraMontanha(semente)): void {
  guardarMontanha(prontos, chaveDaMontanha(m, semente), caminhos);
}

/** Esta thread já tem os caminhos da montanha? Sem eles, a primeira leitura do chão no maciço os traça, em segundos. */
export const temCaminhos = (semente: number, m = primeiraMontanha(semente)): boolean => prontos.has(chaveDaMontanha(m, semente));

/** Os caminhos da montanha `m`. */
export const caminhosDaMontanha = (semente: number, longe: LongeDaAgua, m = primeiraMontanha(semente)): readonly Caminho[] => mundoDe(m, semente, longe).caminhos;

/**
 * O caminho mais perto do ponto: a distância (u) à beira dele (negativa dentro), à linha do meio e a altura ali.
 * `chao` é a altura que o chão vivo segue: entre dois caminhos passa aos poucos da de um à do outro, e `h` troca de uma vez, no meio.
 */
export interface NoCaminho { beira: number; meio: number; h: number; chao: number; id: number }
/** Quanto (u) mais longe um trecho ainda pesa na altura. */
const MISTURA = 3;
/** Até que distância (u) da beira a grade tem todos os trechos. */
const ATE_ONDE = 12;
/** A meia largura (u) de que uma perna não passa para baixo quando outra corre ao lado, noutro nível, e a rocha que fica entre as duas. */
const APERTADO = 1.5;
const MURO = 1.6;
/** Duas pernas do caminho em níveis diferentes pedem rocha entre elas, até esta distância (u) de onde se encontram. */
const ENTRE_PERNAS = 2.6;
/** Em quantos u, de altura e de distância, essa rocha começa aos poucos. */
const AOS_POUCOS: readonly [number, number] = [0.6, 2.4];

/**
 * 0..1: quanto o ponto está onde duas pernas do caminho, em níveis diferentes, se encostam. A conta é por pares de trechos, os dois lados iguais:
 * comparar só o mais perto com os outros faria a rocha entrar e sair de uma vez onde o mais perto troca, no encontro de duas trilhas.
 */
function entrePernas(w: Mundo, x: number, z: number, c: NoCaminho): number {
  if (c.meio <= APERTADO) return 0;
  const n = 3 * medirTrechos(w, x, z), ate = c.beira + ENTRE_PERNAS + AOS_POUCOS[1];
  let quanto = 0;
  for (let a = 0; a < n && quanto < 1; a += 3) {
    const junto = 1 - smoothstep(0, AOS_POUCOS[1], perto[a] - c.beira);
    if (junto > quanto) for (let b = 0; b < n; b += 3) {
      const sobe = Math.abs(perto[a + 1] - perto[b + 1]) - OUTRO_NIVEL + AOS_POUCOS[0];
      if (sobe <= 0 || perto[b] >= ate || Math.abs(perto[a + 2] - perto[b + 2]) <= MESMA_PERNA) continue;
      quanto = Math.max(quanto, junto * smoothstep(0, AOS_POUCOS[0], sobe) * smoothstep(0, AOS_POUCOS[1], ate - perto[b]));
    }
  }
  return quanto;
}

/** Rascunho de `medirTrechos`: a distância à beira, a altura e o número de cada trecho perto. */
let perto = new Float64Array(1536);
/** A distância (u) do ponto à linha do meio do trecho mais perto dela, na última medida. */
let doMeio = Infinity;

/** Põe em `perto` os trechos da casa do ponto; devolve quantos. */
function medirTrechos(w: Mundo, x: number, z: number): number {
  const ids = w.grade.get(chave(Math.floor(x / GRADE), Math.floor(z / GRADE)));
  doMeio = Infinity;
  if (!ids) return 0;
  if (perto.length < 3 * ids.length) perto = new Float64Array(6 * ids.length);
  let n = 0;
  for (const id of ids) {
    const p = w.caminhos[id >> 16], i = id & 65535, dx = p.x[i + 1] - p.x[i], dz = p.z[i + 1] - p.z[i];
    const t = clamp01(((x - p.x[i]) * dx + (z - p.z[i]) * dz) / (dx * dx + dz * dz)), d = hipot(x - p.x[i] - t * dx, z - p.z[i] - t * dz);
    if (d < doMeio) doMeio = d;
    perto[n++] = d - p.meia[i] - t * (p.meia[i + 1] - p.meia[i]);
    perto[n++] = p.h[i] + t * (p.h[i + 1] - p.h[i]);
    perto[n++] = id;
  }
  return ids.length;
}

function noCaminho(w: Mundo, x: number, z: number): NoCaminho {
  const o: NoCaminho = { beira: Infinity, meio: Infinity, h: 0, chao: 0, id: -1 }, n = 3 * medirTrechos(w, x, z);
  if (!n) return o;
  let ali = 0;
  o.meio = doMeio;
  for (let k = 0; k < n; k += 3) if (perto[k] < o.beira) { o.beira = perto[k]; ali = perto[k + 1]; o.id = perto[k + 2]; }
  // A altura é a média dos trechos quase tão perto quanto o primeiro, da mesma perna ou de outra no mesmo nível: sem degrau na passagem de um ao outro.
  // Fora dele, para o chão vivo, o que pesa se alarga, e entram os outros caminhos, em qualquer nível.
  const larga = Math.min(ATE_ONDE, o.beira + MISTURA * (1 + clamp01(o.beira / MISTURA)));
  let soma = 0, peso = 0, todos = 0, total = 0;
  for (let k = 0; k < n; k += 3) {
    const v = Math.max(0, larga - perto[k]) ** 2;
    if (!v) continue;
    todos += v * perto[k + 1];
    total += v;
    let q = Math.max(0, o.beira + MISTURA - perto[k]) ** 2;
    if (q && Math.abs(perto[k + 2] - o.id) > MESMA_PERNA) q *= 1 - smoothstep(OUTRO_NIVEL / 2, OUTRO_NIVEL, Math.abs(perto[k + 1] - ali));
    soma += q * perto[k + 1];
    peso += q;
  }
  o.h = peso ? soma / peso : 0;
  o.chao = total ? todos / total : 0;
  return o;
}

/** A distância (u, até `alcance` ≤ `LONGE_MESMO`) à água. Longe dela responde a casa grande, sem medir ponto a ponto. */
const CASA_DA_AGUA = 4;
const LONGE_MESMO = JUNTO_DA_AGUA[1];
const daAgua = (w: Mundo, x: number, z: number, alcance: number, semente: number, longe: LongeDaAgua): number =>
  (casaDaAgua(w, Math.floor(x / CASA_DA_AGUA), Math.floor(z / CASA_DA_AGUA), semente, longe) >= LONGE_MESMO + CASA_DA_AGUA ? alcance : longe(x, z, alcance, semente));
/** A distância (u) à água no meio da casa `(i, j)`. */
function casaDaAgua(w: Mundo, i: number, j: number, semente: number, longe: LongeDaAgua): number {
  const e = chave(i, j);
  let d = w.distantes.get(e);
  if (d === undefined) {
    if (w.distantes.size > 100_000) w.distantes.clear();
    w.distantes.set(e, d = longe((i + 0.5) * CASA_DA_AGUA, (j + 0.5) * CASA_DA_AGUA, LONGE_MESMO + CASA_DA_AGUA, semente));
  }
  return d;
}

/** O chão cortado pela água e a distância (u, até `LONGE_MESMO`) a ela. A mais de `PERTO_DA_AGUA` saem de uma treliça de `LARGA` u: ali o vale é liso. Quem diz se está perto é também `daLamina`: por `daAgua`, que erra, a treliça grossa cobria a beira e a lâmina. */
const PERTO_DA_AGUA = 8;
const LARGA = 2;
/** O quanto (u) a distância de `longe` pode passar da verdadeira. */
const ERRA = 9;
function chaoEAgua(w: Mundo, x: number, z: number, semente: number, longe: LongeDaAgua): readonly [number, number] {
  const agua = (a: number, b: number): number => daAgua(w, a, b, LONGE_MESMO, semente, longe);
  const ci = Math.floor(x / CASA_DA_AGUA), cj = Math.floor(z / CASA_DA_AGUA), casa = casaDaAgua(w, ci, cj, semente, longe);
  if (casa < PERTO_DA_AGUA || (casa < PERTO_DA_AGUA + ERRA && daLamina(w, (ci + 0.5) * CASA_DA_AGUA, (cj + 0.5) * CASA_DA_AGUA, semente, longe) < PERTO_DA_AGUA)) return [longe.chao(x, z, semente), agua(x, z)];
  const no = (i: number, j: number): readonly [number, number] => {
    const e = chave(i, j);
    let v = w.larga.get(e);
    if (!v) {
      if (w.larga.size > 100_000) w.larga.clear();
      w.larga.set(e, v = [longe.chao(i * LARGA, j * LARGA, semente), agua(i * LARGA, j * LARGA)]);
    }
    return v;
  };
  const u = x / LARGA, v = z / LARGA, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, a = no(i, j), b = no(i + 1, j), c = no(i, j + 1), d = no(i + 1, j + 1);
  const mistura = (k: 0 | 1): number => (a[k] * (1 - fx) + b[k] * fx) * (1 - fz) + (c[k] * (1 - fx) + d[k] * fx) * fz;
  return [mistura(0), mistura(1)];
}

/** Quanto (0..1) o ponto está fora do corredor de uma travessia; `agua`, a distância (u) a ela. */
const foraDoCorredor = (x: number, z: number, semente: number, agua: number, longe: LongeDaAgua): number =>
  agua < CORREDOR_ATE ? smoothstep(CORREDOR[0], CORREDOR[1], longe.chegada(x, z, semente)) : 1;

/** Há lâmina de água em cada nó do quadro `(a, b)` da treliça; `null`, em nenhum. */
function laminaDoQuadro(w: Mundo, a: number, b: number, semente: number, longe: LongeDaAgua): Uint8Array | null {
  const e = chave(a, b);
  let q = w.lamina.get(e);
  if (q === undefined) {
    if (w.lamina.size > 6000) w.lamina.clear();
    q = null;
    const n = CASA_DA_AGUA / NO;
    for (let j = 0; j < QUADRO; j++) for (let i = 0; i < QUADRO; i++) {
      // Longe da água, não há o que ler nó a nó.
      if (casaDaAgua(w, Math.floor((a * QUADRO + i) / n), Math.floor((b * QUADRO + j) / n), semente, longe) < CASA_DA_AGUA + ERRA && longe.nivel((a * QUADRO + i) * NO, (b * QUADRO + j) * NO, semente) !== null) (q ??= new Uint8Array(QUADRO * QUADRO))[j * QUADRO + i] = 1;
    }
    w.lamina.set(e, q);
  }
  return q;
}

/** Até onde (u) se mede a distância à lâmina. */
const DA_LAMINA = 12;
/**
 * A distância (u, até `DA_LAMINA`) do nó da treliça à lâmina de água, contada nó a nó. A de `daAgua` erra uns 4 u e salta até 8 de um nó
 * ao outro; esta nunca muda mais do que se anda, e por isso o que o chão segue por ela não faz degrau.
 */
function daLamina(w: Mundo, x: number, z: number, semente: number, longe: LongeDaAgua): number {
  const i = Math.round(x / NO), j = Math.round(z / NO), a = Math.floor(i / QUADRO), b = Math.floor(j / QUADRO), e = chave(a, b);
  let d = w.daLamina.get(e);
  if (d === undefined) {
    if (w.daLamina.size > 6000) w.daLamina.clear();
    w.daLamina.set(e, d = medirQuadro(w, a, b, semente, longe));
  }
  return d ? d[(j - b * QUADRO) * QUADRO + i - a * QUADRO] : DA_LAMINA;
}
function medirQuadro(w: Mundo, a: number, b: number, semente: number, longe: LongeDaAgua): Float32Array | null {
  const r = DA_LAMINA / NO, viz = Math.ceil(r / QUADRO), n = QUADRO * (2 * viz + 1), agua = new Uint8Array(n * n);
  let tem = false;
  for (let v = 0; v <= 2 * viz; v++) for (let u = 0; u <= 2 * viz; u++) {
    const q = laminaDoQuadro(w, a + u - viz, b + v - viz, semente, longe);
    if (!q) continue;
    tem = true;
    for (let j = 0; j < QUADRO; j++) agua.set(q.subarray(j * QUADRO, (j + 1) * QUADRO), (v * QUADRO + j) * n + u * QUADRO);
  }
  if (!tem) return null;
  // Primeiro a mais perto em cada linha, depois entre as linhas.
  const de = viz * QUADRO, out = new Float32Array(QUADRO * QUADRO), linha = new Float32Array(n * QUADRO).fill(r);
  for (let j = 0; j < n; j++) for (let i = 0; i < QUADRO; i++) {
    let d = 0;
    while (d < r && !agua[j * n + de + i - d] && !agua[j * n + de + i + d]) d++;
    linha[j * QUADRO + i] = d;
  }
  for (let j = 0; j < QUADRO; j++) for (let i = 0; i < QUADRO; i++) {
    let d = r * r;
    for (let k = -r; k <= r; k++) {
      const l = linha[(de + j + k) * QUADRO + i];
      if (l < r) d = Math.min(d, l * l + k * k);
    }
    out[j * QUADRO + i] = NO * Math.sqrt(d);
  }
  return out;
}

/** Quanto (u) o caminho pode erguer ou cavar o chão a `d` u da lâmina: nada nela, pouco na margem e mais depressa dali em diante; de `DA_LAMINA` para fora, uns 9 u, tudo o que as trilhas pedem. */
const NA_MARGEM_MEXE = 0.4;
const MARGEM_ATE = 3;
const FORA_MEXE = 1;
const mexeAte = (d: number): number => NA_MARGEM_MEXE * d + (FORA_MEXE - NA_MARGEM_MEXE) * Math.max(0, d - MARGEM_ATE);
/** O corte começa a esta distância (u) da lâmina: mais perto, baixaria a margem, e a água ficaria acima do chão ao lado. */
const CORTA_DE = 1.5;
/** Quanto (u) mexe por unidade de distância de uma travessia, a partir de `CORREDOR[0]`: mais inclinada, a chegada não serviria de passagem. O limite se abre até sumir em `CHEGADA_ATE`, onde a distância a ela para de crescer. */
const CHEGADA_MEXE = 1.2;
const CHEGADA_ATE = 6;
const chegadaMexe = (d: number): number => (d >= CHEGADA_ATE ? Infinity : (CHEGADA_MEXE * Math.max(0, d - CORREDOR[0]) * (CHEGADA_ATE - CORREDOR[0])) / (CHEGADA_ATE - d));
/** Da beira do caminho, onde (u) o aplainado começa a se desfazer e onde acaba; e, com o caminho `DESNIVEL_ALTO` u acima ou abaixo do chão, onde: o talude fica mais largo, em vez de mais íngreme. */
const OMBRO: readonly [number, number] = [2.4, 7];
const OMBRO_ALTO: readonly [number, number] = [0, 9];
const DESNIVEL_ALTO: readonly [number, number] = [3, 8];

/**
 * O chão vivo no nó: o da montanha, `h`, com o caminho aplainado nele. No campo do pé o caminho se desfaz no chão em volta;
 * junto da rocha segue plano até ela. Perto da água, quem limita é `mexeAte`: a margem é a do rio, e o aplainado começa nela em rampa.
 */
function chaoVivo(w: Mundo, x: number, z: number, c: NoCaminho, h: number, semente: number, longe: LongeDaAgua): number {
  if (c.beira >= OMBRO_ALTO[1]) return h;
  const falta = c.chao - h, alto = smoothstep(DESNIVEL_ALTO[0], DESNIVEL_ALTO[1], Math.abs(falta));
  const mexe = falta * (1 - smoothstep(OMBRO[0] + (OMBRO_ALTO[0] - OMBRO[0]) * alto, OMBRO[1] + (OMBRO_ALTO[1] - OMBRO[1]) * alto, c.beira));
  if (mexe === 0) return h;
  const d = daLamina(w, x, z, semente, longe), ate = mexeAte(mexe < 0 ? Math.max(0, d - CORTA_DE) : d);
  const passo = d < CORREDOR_ATE && ate > 0 ? chegadaMexe(longe.chegada(x, z, semente)) : Infinity;
  return h + Math.sign(mexe) * Math.min(Math.abs(mexe), ate, passo);
}

/** Quanto (0..1) o ponto é encosta de pedra: fora do caminho, da beira d'água e do campo do pé. */
const encostaAli = (w: Mundo, x: number, z: number, semente: number, c: NoCaminho, agua: number, longe: LongeDaAgua): number => rochaAli(w, x, z, semente, c, agua, longe)[0];
/** O mesmo, e quanto seria sem o caminho; onde não há rocha, os dois são zero. */
function rochaAli(w: Mundo, x: number, z: number, semente: number, c: NoCaminho, agua: number, longe: LongeDaAgua): readonly [number, number] {
  const s0 = sal(S + 1, semente), pe = ROCHA_DE + ROCHA_RUIDO * (ruidoValor(x / 26, z / 26, s0) - 0.5) + 3 * (ruidoValor(x / 7, z / 7, s0 + 1) - 0.5);
  let q = smoothstep(pe - 1, pe + 5, somaDaMontanha(x, z, semente));
  if (q <= 0) return SEM_ROCHA;
  // Longe da beira e do meio, o ponto é rocha com outra perna ao lado ou sem ela.
  const entre = c.beira >= 2.6 && c.meio >= APERTADO + 1 ? 0 : entrePernas(w, x, z, c), foge = entre * smoothstep(APERTADO, APERTADO + 1, c.meio) + (1 - entre) * smoothstep(0.3, 2.6, c.beira);
  if (foge <= 0) return SEM_ROCHA;
  const beira = BEIRA[0] + (BEIRA[1] - BEIRA[0]) * smoothstep(0.35, 0.75, ruidoValor(x / 19, z / 19, s0 + 2));
  q *= smoothstep(beira, beira + 3, agua);
  if (q <= 0) return SEM_ROCHA;
  q *= foraDoCorredor(x, z, semente, agua, longe);
  return [q * foge, q];
}
const SEM_ROCHA = [0, 0] as const;

/** A altura da encosta em andares: o patamar quase plano e a parede. */
function andar(x: number, z: number, y: number, s0: number): number {
  // Onde o ruído manda, dois andares numa parede só; o ruído curto faz a parede avançar e recuar.
  const anda = 0.7 * (ruidoValor(x / 38, z / 38, s0 + 11) - 0.5) + 0.24 * (ruidoValor(x / 9, z / 9, s0 + 12) - 0.5);
  const perfil = (alto: number): number => {
    const u = y / alto + anda, k = Math.floor(u), f = u - k;
    return alto * (k + 0.1 * Math.min(1, f / PAREDE[0]) + 0.9 * smoothstep(PAREDE[0], PAREDE[1], f) - u + 0.42);
  };
  // Misturam-se os perfis, não as alturas do andar: estas, mudando, fariam a encosta plana atravessar vários andares, um serrilhado de paredes.
  const dois = smoothstep(0.5, 0.62, ruidoValor(x / 60, z / 60, s0 + 10));
  return y + (dois < 1 ? perfil(ANDAR) * (1 - dois) : 0) + (dois > 0 ? perfil(1.7 * ANDAR) * dois : 0);
}

/** Quanto (0..1) o lado de cima do caminho é escada de grama ali; `sobe` é o quanto (u) a encosta passa dele. */
const escadaAli = (x: number, z: number, sobe: number, semente: number): number =>
  smoothstep(-0.7, 0.7, sobe) * smoothstep(ESCADA.onde[0], ESCADA.onde[1], ruidoValor(x / ESCADA.lado, z / ESCADA.lado, sal(S + 4, semente)));

function noDoMiolo(w: Mundo, x: number, z: number, semente: number, longe: LongeDaAgua): number {
  // Fora da montanha o chão é o de sempre, ponto a ponto.
  const c = noCaminho(w, x, z), [h, agua] = somaDaMontanha(x, z, semente) > ROCHA_DE - ROCHA_RUIDO ? chaoEAgua(w, x, z, semente, longe) : [longe.chao(x, z, semente), daAgua(w, x, z, LONGE_MESMO, semente, longe)], vivo = chaoVivo(w, x, z, c, h, semente, longe);
  if (somaDaMontanha(x, z, semente) <= 0) return vivo;
  const [q, inteira] = rochaAli(w, x, z, semente, c, agua, longe);
  // Junto da água não há andar nem parede de caminho: ali o chão é o vivo. Na margem confere a lâmina de fato, que `agua` erra.
  let seco = q > 0 ? smoothstep(JUNTO_DA_AGUA[0], JUNTO_DA_AGUA[1], agua) : 0;
  if (seco > 0 && seco < 1) seco *= smoothstep(1, 9, daLamina(w, x, z, semente, longe));
  if (seco <= 0) return vivo;
  let y = andar(x, z, h, sal(S + 2, semente));
  if (c.beira < 9) {
    // O caminho é um banco na encosta: morro acima há parede, abaixo nada o tapa.
    const junto = 1 - smoothstep(2.5, 9, c.beira), cima = smoothstep(-0.7, 0.7, h - c.h);
    y = Math.min(y, c.h + 0.15 + 8 * (1 - junto)) * (1 - cima) + Math.max(y, c.h + 2.6 * junto) * cima;
    // Aqui e ali, morro acima, a parede recua e deixa degraus de grama, que acompanham o caminho.
    const escada = escadaAli(x, z, h - c.h, semente);
    if (escada > 0) {
      let degraus = c.h;
      for (let k = 0; k < ESCADA.quantos; k++) degraus += ESCADA.alto * smoothstep(-0.3, 0.3, c.beira - 0.9 - k * ESCADA.largo);
      const fim = 0.9 + ESCADA.quantos * ESCADA.largo;
      y += (degraus + Math.max(0, y - degraus) * smoothstep(fim - 0.3, fim + 1.6, c.beira) - y) * escada;
      return vivo + (y - vivo) * seco * (q + (inteira * smoothstep(0.3, 0.9, c.beira) - q) * escada);
    }
  }
  return vivo + (y - vivo) * seco * q;
}

/** O miolo no ponto: a encosta em andares e o caminho, sem os blocos. Lido da mesma treliça que se desenha. */
function mioloEm(w: Mundo, x: number, z: number, semente: number, longe: LongeDaAgua): number {
  const u = x / NO, v = z / NO, i = Math.floor(u), j = Math.floor(v), a = Math.floor(i / QUADRO), b = Math.floor(j / QUADRO), e = chave(a, b), n = QUADRO + 1;
  let q = w.miolo.get(e);
  if (!q) {
    if (w.miolo.size > 6000) w.miolo.clear();
    q = new Float32Array(n * n).fill(Number.NaN);
    w.miolo.set(e, q);
  }
  const k = (j - b * QUADRO) * n + i - a * QUADRO, fx = u - i, fz = v - j;
  // A diagonal é a da malha do terreno (`terreno_relevo_view`). Só se calculam os três nós dela: o bloco longe da janela lê poucos de cada quadro.
  const m = fx > fz ? k + 1 : k + n;
  if (q[k] !== q[k]) q[k] = noDoMiolo(w, i * NO, j * NO, semente, longe);
  if (q[m] !== q[m]) q[m] = fx > fz ? noDoMiolo(w, (i + 1) * NO, j * NO, semente, longe) : noDoMiolo(w, i * NO, (j + 1) * NO, semente, longe);
  if (q[k + n + 1] !== q[k + n + 1]) q[k + n + 1] = noDoMiolo(w, (i + 1) * NO, (j + 1) * NO, semente, longe);
  return fx > fz ? q[k] + (q[m] - q[k]) * fx + (q[k + n + 1] - q[m]) * fz : q[k] + (q[k + n + 1] - q[m]) * fx + (q[m] - q[k]) * fz;
}

/** O bloco da casa `(i, j)` do porte, ou nada: o que falta, o que some dentro de um maior e o que taparia caminho ou água. */
function naCasa(w: Mundo, porte: number, i: number, j: number, semente: number, longe: LongeDaAgua): Bloco | null {
  const e = chave(i, j), m = w.casas[porte], ja = m.get(e);
  if (ja !== undefined) return ja;
  if (m.size > 200_000) m.clear();
  const c = fazer(w, porte, i, j, semente, longe);
  m.set(e, c);
  return c;
}

/** Por porte, a chance de um bloco na beirada da escada. */
const QUINA_DA_ESCADA = [0.8, 1] as const;
/** O tamanho (u) da miúda que fecha um vão da parede. */
const TAPA: readonly [number, number] = [0.85, 1.4];
/** A pedra da margem, que reveste o degrau rente à água: até onde (u) dela se procura, a que distância (u) da linha fica o meio, o menor degrau (u) e o tamanho (u). */
const RENTE = 1.2;
const NA_LINHA = 0.3;
const DEGRAU_DA_MARGEM = 0.4;
const DA_MARGEM: readonly [number, number] = [0.6, 1];
/** Onde (u, do meio da casa) ela procura o vão. */
const VAOS = [[0, 0], [0.55, 0.25], [-0.25, 0.55], [-0.55, -0.25], [0.25, -0.55]] as const;
/** Algum dos maiores que o `porte` passa do chão no ponto? Pergunta primeiro aos blocos já feitos: um que cobre poupa fazer os outros. */
function coberto(w: Mundo, x: number, z: number, semente: number, longe: LongeDaAgua, porte = 0): boolean {
  const y = mioloEm(w, x, z, semente, longe), faltam: number[] = [];
  const cobre = (g: Bloco | null | undefined, alcance: number): boolean => !!g && hipot(g.x - x, g.z - z) <= alcance && (altoDoBloco(g.planos, x, z) > y || g.encostados.some((e) => altoDoBloco(e.planos, x, z) > y));
  for (let p = porte + 1; p < PORTES.length; p++) {
    const alcance = 3 * PORTES[p].raio[1], [i0, i1, j0, j1] = casasPerto(p, x, z, alcance);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const g = w.casas[p].get(chave(i, j));
      if (g === undefined) faltam.push(p, i, j);
      else if (cobre(g, alcance)) return true;
    }
  }
  for (let k = 0; k < faltam.length; k += 3) if (cobre(naCasa(w, faltam[k], faltam[k + 1], faltam[k + 2], semente, longe), 3 * PORTES[faltam[k]].raio[1])) return true;
  return false;
}

/** O bloco passa do chão em cima da trilha de algum caminho? */
function tapaTrilha(w: Mundo, planos: readonly Plano[], x: number, z: number, alcance: number, semente: number, longe: LongeDaAgua): boolean {
  const vistos = new Set<number>();
  for (const [a, b] of [[-alcance, -alcance], [-alcance, alcance], [alcance, -alcance], [alcance, alcance], [0, 0]]) for (const id of w.grade.get(chave(Math.floor((x + a) / GRADE), Math.floor((z + b) / GRADE))) ?? []) {
    const p = w.caminhos[id >> 16], i = id & 65535;
    if (vistos.has(id) || hipot(p.x[i] - x, p.z[i] - z) > alcance + PASSO_DO_TRACO + TRILHA) continue;
    vistos.add(id);
    const dx = (p.x[i + 1] - p.x[i]) / PASSO_DO_TRACO, dz = (p.z[i + 1] - p.z[i]) / PASSO_DO_TRACO;
    for (let t = 0; t < PASSO_DO_TRACO; t += 0.5) for (const l of [0, -TRILHA, TRILHA, -TRILHA / 2, TRILHA / 2]) {
      const px = p.x[i] + t * dx - l * dz, pz = p.z[i] + t * dz + l * dx;
      if (altoDoBloco(planos, px, pz) > mioloEm(w, px, pz, semente, longe)) return true;
    }
  }
  return false;
}

/** A até quantos u de uma cachoeira a margem é dela: ali as pedras são as de `blocosDaQueda`. */
const DA_QUEDA = 3;
function naQueda(x: number, z: number, semente: number, longe: LongeDaAgua): boolean {
  return longe.quedas(x - 12, z - 12, x + 12, z + 12, semente).some(({ linha, meia }) => linha.some(([ax, az], k) => {
    const [bx, bz] = linha[Math.min(k + 1, linha.length - 1)], dx = bx - ax, dz = bz - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
    return hipot(x - ax - t * dx, z - az - t * dz) < meia[k] + DA_QUEDA;
  }));
}

/** Sem `procuraLinha`, a casa cuja pedra de margem não coube tenta a pedra comum. */
function fazer(w: Mundo, porte: number, i: number, j: number, semente: number, longe: LongeDaAgua, procuraLinha = true): Bloco | null {
  const { lado, chance, raio } = PORTES[porte], h = (q: number): number => hash2(i, j, S + 7 + 1000 * porte + q + semente), y0 = (a: number, b: number): number => mioloEm(w, a, b, semente, longe);
  if (porte && h(0) > Math.max(...chance)) return null;
  const u = (i + 0.5 + FIADA * ((j & 1) - 0.5) + TREME * (h(1) - 0.5)) * lado, v = (j + 0.5 + TREME * (h(2) - 0.5)) * lado;
  let x = u * GIRO[0] - v * GIRO[1], z = u * GIRO[1] + v * GIRO[0];
  if (somaDaMontanha(x, z, semente) < 3) return null;
  let r = raio[0] + (raio[1] - raio[0]) * h(3) ** 1.3, e = Math.max(0.8, 0.7 * r);
  // Que lugar é este: a queda debaixo dele, e o que há logo atrás e logo à frente.
  let gx = (y0(x - e, z) - y0(x + e, z)) / (2 * e), gz = (y0(x, z - e) - y0(x, z + e)) / (2 * e), queda = hipot(gx, gz);
  let aqui = y0(x, z), lugar: Lugar = 'aberto';
  if (queda > 0.62) lugar = 'parede';
  else {
    // O rumo da parede mais perto manda no da pedra.
    let sobe = 0, desce = 0, sx = 0, sz = 0, bx = 0, bz = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a), d = r + (porte ? 1.3 : 0.7), q = y0(x + d * c, z + d * s) - aqui;
      if (q > sobe) { sobe = q; sx = c; sz = s; }
      if (-q > desce) { desce = -q; bx = c; bz = s; }
    }
    const minimo = porte < 2 ? DEGRAU_MIUDO : DEGRAU;
    if (desce > minimo && desce > sobe) { lugar = 'beira'; gx = bx; gz = bz; }
    else if (sobe > minimo) { lugar = 'pe'; gx = -sx; gz = -sz; }
    queda = hipot(gx, gz);
  }
  // Na escada de grama só há beirada: blocos pequenos, na quina de cada degrau, de frente para o caminho.
  const ali = noCaminho(w, x, z), naEscada = ali.beira > 0 && ali.beira < 0.9 + (ESCADA.quantos - 0.4) * ESCADA.largo && escadaAli(x, z, longe.chao(x, z, semente) - ali.h, semente) > 0.6;
  if (naEscada) {
    if (porte > 1 || h(0) > QUINA_DA_ESCADA[porte]) return null;
    r = 0.5 + 0.4 * h(3) + 0.4 * porte;
    const vx = noCaminho(w, x + 0.3, z).beira - noCaminho(w, x - 0.3, z).beira, vz = noCaminho(w, x, z + 0.3).beira - noCaminho(w, x, z - 0.3).beira, l = hipot(vx, vz);
    if (!(l > 0.1)) return null;
    const q = 0.9 + ESCADA.largo * Math.max(0, Math.round((ali.beira - 0.9) / ESCADA.largo)) + 0.55 * r - ali.beira;
    x += (q * vx) / l; z += (q * vz) / l;
    gx = -vx; gz = -vz; queda = l; lugar = 'beira';
  }
  const alto01 = smoothstep(55, 95, aqui);
  // Na parede, a miúda é a que fecha: onde nenhuma maior cobre o chão, ela nasce sempre, e do tamanho do vão.
  let tapa = false;
  let naLinha = false;
  if (procuraLinha && !naEscada && porte < 2 && daAgua(w, x, z, RENTE + 1, semente, longe) < RENTE + 1) for (const [a, b] of VAOS) {
    const vx = x + a, vz = z + b, d = longe(vx, vz, RENTE, semente);
    if (d <= 0 || d >= RENTE) continue;
    const ix = longe(vx - 0.2, vz, 2, semente) - longe(vx + 0.2, vz, 2, semente), iz = longe(vx, vz - 0.2, 2, semente) - longe(vx, vz + 0.2, 2, semente), l = hipot(ix, iz);
    if (l < 0.1) continue;
    const c = ix / l, s = iz / l, px = vx + (d - NA_LINHA) * c, pz = vz + (d - NA_LINHA) * s, alto = y0(px - 0.4 * c, pz - 0.4 * s);
    if (alto - y0(px + 0.6 * c, pz + 0.6 * s) < DEGRAU_DA_MARGEM || coberto(w, px, pz, semente, longe, porte) || naQueda(px, pz, semente, longe)) continue;
    tapa = naLinha = true;
    x = px; z = pz; gx = c; gz = s; queda = 1; lugar = 'parede'; aqui = alto;
    break;
  }
  if (!tapa && !naEscada && !porte && lugar !== 'aberto') for (const [a, b] of VAOS) {
    // Procura o vão pela casa toda.
    const vx = x + a, vz = z + b, ix = y0(vx - e, vz) - y0(vx + e, vz), iz = y0(vx, vz - e) - y0(vx, vz + e), q = hipot(ix, iz) / (2 * e);
    if (q < 0.62 || coberto(w, vx, vz, semente, longe)) continue;
    tapa = true;
    x = vx; z = vz; gx = ix; gz = iz; queda = q; lugar = 'parede'; aqui = y0(x, z);
    break;
  }
  if (naEscada) { /* Já se decidiu. */ } else if (tapa) { const [de, ate] = naLinha ? DA_MARGEM : TAPA; r = de + (ate - de) * h(3); }
  else if (h(0) > chance[LUGARES.indexOf(lugar)] * (lugar === 'aberto' ? 1 + 3 * alto01 : 1)) return null;
  const semLugar = (): Bloco | null => (naLinha ? fazer(w, porte, i, j, semente, longe, false) : null);
  // O que cairia dentro de um maior falta, ou pousa nele.
  let sobre: Bloco | null = null;
  if (!tapa) for (let p = porte + 1; p < PORTES.length; p++) for (const g of dasCasas(w, p, x, z, PORTES[p].raio[1], semente, longe)) if (hipot(g.x - x, g.z - z) < DENTRO * g.raio) {
    if (porte > 1 || h(4) > POUSA || sobre) return null;
    sobre = g;
  }
  const g0 = queda > 0.05 ? Math.atan2(gz, gx) : h(5) * Math.PI * 2, gira = g0 + (h(6) - 0.5) * (lugar === 'parede' ? 0.7 : lugar === 'aberto' ? 6 : 1.3), dx = Math.cos(gira), dz = Math.sin(gira);
  const familia: Familia = naEscada ? 'bloco' : sobre || lugar === 'aberto' ? (h(7) < 0.75 ? 'matacao' : 'bloco') : lugar === 'parede' ? (porte === 3 || h(7) < 0.72 ? 'coluna' : 'bloco') : lugar === 'beira' ? (h(7) < 0.75 ? 'bloco' : 'coluna') : h(7) < 0.6 ? 'bloco' : 'matacao';
  // O que taparia caminho ou água afasta-se morro acima e encolhe, até caber; ou falta.
  const naMargem = porte < 2 && (tapa || h(19) < NA_MARGEM), livre = (a: number, b: number, q: number): boolean => {
    const c = noCaminho(w, a, b);
    return (c.beira > 0.85 * q || (porte < 2 && lugar !== 'parede' && c.meio > q + NA_TRILHA) || (lugar === 'parede' && porte < 2 && c.meio > q + NA_TRILHA && (c.beira > 0 || entrePernas(w, a, b, c) > 0.5))) && (daAgua(w, a, b, q + 1.4, semente, longe) >= q + 1.2 || (naMargem && longe(a, b, q + 1.4, semente) >= (naLinha ? 0.1 : 0.55 * q) && (naLinha || noSeco(a, b, q, (u, v) => longe.nivel(u, v, semente))) && longe.passo(a, b, semente) > q + 0.9)) && (daAgua(w, a, b, CORREDOR_ATE, semente, longe) >= CORREDOR_ATE || longe.chegada(a, b, semente) > Math.min(5.9, q + 0.9));
  };
  for (let t = 0; !livre(x, z, r); t++) {
    if (t === 4) return semLugar();
    const c = noCaminho(w, x, z), q = c.beira < 6 ? 0.45 * r : 0;
    // Para longe da beira do caminho, que é para onde a folga cresce.
    const vx = noCaminho(w, x + 0.3, z).beira - noCaminho(w, x - 0.3, z).beira, vz = noCaminho(w, x, z + 0.3).beira - noCaminho(w, x, z - 0.3).beira, l = hipot(vx, vz) || 1;
    if (Number.isFinite(vx + vz)) { x += (q * vx) / l; z += (q * vz) / l; }
    r *= 0.88;
  }
  const aqui1 = y0(x, z);
  const largo = r * (0.8 + 0.4 * h(8)), fundo = r * (naLinha ? 0.55 : 0.75 + 0.45 * h(9)), frente = y0(x + fundo * dx, z + fundo * dz), atras = y0(x - fundo * dx, z - fundo * dz);
  aqui = aqui1;
  const rente = daAgua(w, x, z, r + 1.2, semente, longe) < r + 1.2;
  let y = aqui, deita = rente ? 0.02 : 0.05 + 0.2 * h(10), tomba = 0.16 * (h(11) - 0.5), desce: number, verde = 0;
  const capim = 1 - smoothstep(60, 88, aqui);
  if (sobre) {
    const base = altoDoBloco(sobre.planos, x, z);
    if (!(base > aqui)) return null;
    y = base + r * (0.45 + 0.6 * h(12));
    desce = y - base + 0.5 * r;
    deita = 0.5 * (h(10) - 0.5);
    tomba = 0.6 * (h(11) - 0.5);
  } else if (lugar === 'parede') {
    // Sobe até perto do que há atrás dele: os da frente ficam baixos, os de trás altos, em degraus.
    y = aqui + (atras - aqui) * (0.15 + 0.75 * h(12)) + 0.2 + 0.5 * h(13) * r;
    if (!rente) deita = 0.08 + 0.24 * h(10);
    desce = y - y0(x + (fundo + 0.8) * dx, z + (fundo + 0.8) * dz);
    if (h(14) < 0.45 * capim) verde = 0.3 + 0.3 * h(17);
  } else if (lugar === 'beira') {
    y = naEscada ? Math.max(aqui, atras) + 0.02 + 0.2 * h(12) : aqui + 0.08 + 0.55 * h(12) ** 2 * (0.6 + 0.5 * porte);
    desce = y - y0(x + (fundo + 1) * dx, z + (fundo + 1) * dz);
    if (h(14) < 0.55 * capim) verde = 0.3 + 0.3 * h(17);
  } else if (lugar === 'pe') {
    // Os menores ficam no pé, meio enterrados; os maiores encostam na parede.
    y = aqui + r * (0.35 + 1.15 * h(12));
    if (!rente) deita = 0.05 + 0.4 * h(10);
    desce = y - Math.min(aqui, frente);
    if (h(14) < 0.3 * capim) verde = 0.25 + 0.3 * h(17);
  } else {
    y = aqui + r * (0.35 + 0.75 * h(12));
    deita = 0.5 * (h(10) - 0.5);
    tomba = 0.5 * (h(11) - 0.5);
    desce = y - Math.min(aqui, frente);
  }
  // Morro abaixo do caminho, nenhum passa do nível dele: não o tapa de quem olha. Onde a encosta em andares já passa, há parede a revestir.
  const trilha = noCaminho(w, x, z), abaixo = longe.chao(x, z, semente) < trilha.h - 0.2 && aqui < trilha.h + 0.6;
  if (abaixo && trilha.beira < 9) { const teto = trilha.h + 0.3 * h(18) + 0.8 * Math.max(0, trilha.beira - 3); if (y > teto) { desce -= y - teto; y = teto; } }
  const meia = Math.max(largo, fundo);
  // Até o chão mais baixo debaixo dele, contando o quanto o pé sai para a frente.
  for (let t = 0; t < 3; t++) {
    const s = desce * Math.sin(Math.max(0, deita)) + fundo;
    for (const [a, b] of [[s, 0], [s, largo], [s, -largo], [0, largo], [0, -largo]]) desce = Math.max(desce, y - y0(x + a * dx - b * dz, z + a * dz + b * dx));
  }
  desce = Math.max(desce, 0.3) + 0.45 + 0.25 * r;
  // Deitado, o pé sai para a frente: endireita até ele também caber.
  while (deita > 0.02 && !livre(x + desce * Math.sin(deita) * dx, z + desce * Math.sin(deita) * dz, 0.85 * meia)) deita = deita > 0.06 ? 0.6 * deita : 0.02;
  const pose: Pose = { x, y, z, dx, dz, deita, tomba, largo, fundo, alto: r, desce }, forma = FORMAS[familia][Math.floor(h(15) * FORMAS[familia].length)];
  // O que pousa noutro assenta nele.
  const debaixo = sobre ? (a: number, b: number): number => Math.max(y0(a, b), altoDoBloco(sobre.planos, a, b)) : y0;
  let { planos, alcance } = assentar(forma, pose, debaixo);
  const longeDaTrilha = trilha.beira > alcance + 2 * meia, nivel = (a: number, b: number): number | null => {
    const e = chave(a, b);
    let v = w.agua.get(e);
    if (v === undefined) {
      if (w.agua.size > 100_000) w.agua.clear();
      w.agua.set(e, v = longe.nivel(a * PASSO_NA_AGUA, b * PASSO_NA_AGUA, semente));
    }
    return v;
  }, junto = daAgua(w, x, z, Math.min(LONGE_MESMO, 2 * alcance + 1), semente, longe) < Math.min(LONGE_MESMO, 2 * alcance + 0.9);
  if (junto && tapaAgua(planos, x, z, alcance, nivel, naLinha)) return semLugar();
  if (!longeDaTrilha && tapaTrilha(w, planos, x, z, alcance, semente, longe)) return semLugar();
  const encostados: Bloco[] = [], base = { porte, lugar, i, j };
  // A coluna comprida parte-se em trechos, um em cima do outro: o de baixo tem o tamanho dela, e cada um acima recua, vira um pouco e sai para um lado.
  if (lugar === 'parede' && porte && desce > TRECHO[1]) {
    const cortes: number[] = [], sd = Math.sin(deita);
    for (let cai = 0, t = 0; t < 9; t++) { cai += TRECHO[0] + (TRECHO[1] - TRECHO[0]) * h(200 + t); if (desce - cai < 1.2) break; cortes.push(cai); }
    const n = cortes.length, recua = n ? Math.min(RECUO[1], RECUO[0] * n) * r : 0, tamanho = (t: number): number => recua * (1 - t / n);
    cortes.forEach((cai, k) => {
      const q = 220 + 10 * k, menos = tamanho(k + 1), lado = 1.6 * menos * (h(q) - 0.5), s = cai * sd - menos * h(q + 1), ex = x + s * dx - lado * dz, ez = z + s * dz + lado * dx, vira = (h(q + 2) - 0.5) * (k + 1 < n ? 0.7 : 0.15), vx = dx * Math.cos(vira) - dz * Math.sin(vira), vz = dz * Math.cos(vira) + dx * Math.sin(vira);
      const p: Pose = { x: ex, y: y - cai, z: ez, dx: vx, dz: vz, deita, tomba, largo: largo - menos, fundo: fundo - menos, alto: r, desce: desce - cai };
      const { planos, alcance } = assentar(FORMAS.coluna[Math.floor(h(q + 3) * FORMAS.coluna.length)], p, y0);
      if ((longeDaTrilha || !tapaTrilha(w, planos, ex, ez, alcance, semente, longe)) && !(junto && tapaAgua(planos, ex, ez, alcance, nivel))) encostados.push({ ...base, x: ex, z: ez, raio: r, familia: 'coluna', pose: p, planos, alcance, verde: h(q + 4) < 0.5 * capim ? 0.4 + 0.2 * h(q + 5) : 0, tom: 0.84 + 0.3 * h(q + 6), j: j + 0.01 * (k + 1), encostados: [] });
    });
    // O de cima, o próprio bloco, é o mais recuado.
    if (encostados.length) { pose.largo -= recua; pose.fundo -= recua; ({ planos, alcance } = assentar(forma, pose, debaixo)); }
  }
  // A alta leva ainda outras encostadas na frente, cada uma até uma altura: a parede quebra-se em degraus.
  if (lugar === 'parede' && porte && desce > ALTA) for (let t = 0, n = Math.min(MAIS_ENCOSTADOS, porte + Math.floor((desce - ALTA) / ENTRE_ENCOSTADOS)); t < n; t++) {
    const q = 40 + 10 * t, e = r * (0.38 + 0.3 * h(q)), cai = desce * (0.14 + 0.7 * ((t + h(q + 1)) / n)), lado = ((t & 1) === (h(39) < 0.5 ? 1 : 0) ? 1 : -1) * largo * (0.25 + 0.6 * h(q + 2)), sd = Math.sin(deita);
    // No plano da frente dela, à altura do alto da encostada.
    const s = cai * sd + fundo * 0.95 - e * (0.35 + 0.5 * h(q + 3)), ex = x + s * dx - lado * dz, ez = z + s * dz + lado * dx, vira = (h(q + 4) - 0.5) * 0.9, vx = dx * Math.cos(vira) - dz * Math.sin(vira), vz = dz * Math.cos(vira) + dx * Math.sin(vira);
    const px = ex + (desce - cai) * sd * dx, pz = ez + (desce - cai) * sd * dz;
    if (noCaminho(w, px, pz).meio < e + NA_TRILHA || longe(px, pz, e + 1.4, semente) < e + 1.2) continue;
    const p: Pose = { x: ex, y: y - cai, z: ez, dx: vx, dz: vz, deita: deita * (0.6 + 0.8 * h(q + 5)), tomba: 0.14 * (h(q + 6) - 0.5), largo: e * (0.85 + 0.4 * h(q + 7)), fundo: e, alto: e, desce: desce - cai };
    const { planos, alcance } = assentar(FORMAS.coluna[Math.floor(h(q + 8) * FORMAS.coluna.length)], p, y0);
    if ((longeDaTrilha || !tapaTrilha(w, planos, ex, ez, alcance, semente, longe)) && !(junto && tapaAgua(planos, ex, ez, alcance, nivel))) encostados.push({ ...base, porte: Math.max(0, porte - 1), x: ex, z: ez, raio: e, familia: 'coluna', pose: p, planos, alcance, verde: h(q + 9) < 0.6 * capim ? 0.5 + 0.2 * h(q + 5) : 0, tom: 0.84 + 0.3 * h(q + 6), j: j + 0.1 * (t + 1), encostados: [] });
  }
  // Passando do alcance, o pedaço de lá sumiria da casa vizinha.
  if (alcance > ALCANCE_DO_BLOCO) return semLugar();
  // Na chegada à travessia não fica nem a encostada.
  const livres = encostados.filter((e) => e.alcance <= ALCANCE_DO_BLOCO && foraDaChegada(e.x, e.z, e.raio, semente, longe));
  return { ...base, x, z, raio: r, familia, pose, planos, alcance, verde, tom: 0.84 + 0.3 * h(16), encostados: livres };
}

/** As casas do porte em que o meio de um bloco pode estar a até `alcance` u do ponto: da primeira à última coluna e linha. */
function casasPerto(porte: number, x: number, z: number, alcance: number): [number, number, number, number] {
  const L = PORTES[porte].lado, u = (x * GIRO[0] + z * GIRO[1]) / L, v = (z * GIRO[0] - x * GIRO[1]) / L, r = alcance / L + 0.6;
  return [Math.floor(u - r), Math.floor(u + r), Math.floor(v - r), Math.floor(v + r)];
}

/** Os blocos do porte com o meio a até `alcance` u do ponto. */
function dasCasas(w: Mundo, porte: number, x: number, z: number, alcance: number, semente: number, longe: LongeDaAgua): Bloco[] {
  const out: Bloco[] = [], [i0, i1, j0, j1] = casasPerto(porte, x, z, alcance);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const c = naCasa(w, porte, i, j, semente, longe);
    if (c && hipot(c.x - x, c.z - z) <= alcance) out.push(c);
  }
  return out;
}

/** A pedra de meia largura `raio` deixa livre a chegada à travessia? */
const foraDaChegada = (x: number, z: number, raio: number, semente: number, longe: LongeDaAgua): boolean =>
  longe(x, z, CORREDOR_ATE, semente) >= CORREDOR_ATE || longe.chegada(x, z, semente) > Math.min(5.9, raio + 0.9);

/** As pedras da cachoeira, menos a que taparia a trilha ou a chegada à travessia. */
function daQueda(w: Mundo, q: Queda, semente: number, longe: LongeDaAgua): readonly Bloco[] {
  const e = q.linha[0].join();
  let t = w.quedas.get(e);
  if (t) return t;
  // Onde o rio cai logo de novo, o que há no poço desta não entope a boca da seguinte.
  const [px, pz] = q.linha[q.linha.length - 1], bocas = longe.quedas(px - 5, pz - 5, px + 5, pz + 5, semente).filter((o) => o.linha[0].join() !== e);
  w.quedas.set(e, t = blocosDaQueda(q, {
    chao: (x, z) => mioloEm(w, x, z, semente, longe), nivel: (x, z) => longe.nivel(x, z, semente), passo: (x, z) => longe.passo(x, z, semente),
    boca: (x, z) => bocas.reduce((d, { linha: [[a, b]], meia }) => Math.min(d, hipot(x - a, z - b) - meia[0]), Infinity),
  }, semente).filter((c) => foraDaChegada(c.x, c.z, c.raio, semente, longe) && !tapaTrilha(w, c.planos, c.x, c.z, c.alcance, semente, longe)));
  return t;
}

/** Os blocos de todos os portes numa telha. */
function daTelha(w: Mundo, i: number, j: number, semente: number, longe: LongeDaAgua): Bloco[] {
  const e = chave(i, j);
  let t = w.telhas.get(e);
  if (!t) {
    if (w.telhas.size > 8000) w.telhas.clear();
    const pronta = w.prontas.get(e);
    if (pronta) {
      w.telhas.set(e, t = desempacotar(pronta));
      return t;
    }
    const x = (i + 0.5) * TELHA, z = (j + 0.5) * TELHA;
    t = [3, 2, 1, 0].flatMap((p) => dasCasas(w, p, x, z, 0.71 * TELHA, semente, longe)).filter((c) => Math.floor(c.x / TELHA) === i && Math.floor(c.z / TELHA) === j).flatMap((c) => [c, ...c.encostados]);
    for (const q of longe.quedas(i * TELHA, j * TELHA, (i + 1) * TELHA, (j + 1) * TELHA, semente)) t.push(...daQueda(w, q, semente, longe).filter((c) => Math.floor(c.x / TELHA) === i && Math.floor(c.z / TELHA) === j));
    w.telhas.set(e, t);
  }
  return t;
}

/** Os blocos com o meio a até `alcance` u do ponto. */
export function blocosPerto(x: number, z: number, alcance: number, semente: number, longe: LongeDaAgua): Bloco[] {
  // Nenhum bloco nasce na beira do disco: a área só alcança os da montanha mais perto.
  const m = montanhasNaArea(x - alcance, z - alcance, x + alcance, z + alcance, semente)[0];
  return m ? blocosDo(mundoDe(m, semente, longe), x, z, alcance, semente, longe) : [];
}

function blocosDo(w: Mundo, x: number, z: number, alcance: number, semente: number, longe: LongeDaAgua): Bloco[] {
  const out: Bloco[] = [];
  for (let j = Math.floor((z - alcance) / TELHA); j <= Math.floor((z + alcance) / TELHA); j++) for (let i = Math.floor((x - alcance) / TELHA); i <= Math.floor((x + alcance) / TELHA); i++) for (const c of daTelha(w, i, j, semente, longe)) if ((c.x - x) ** 2 + (c.z - z) ** 2 <= alcance * alcance) out.push(c);
  return out;
}

/** O que há em `(x, z)`: a altura, a do miolo e o bloco que está por cima dele, se há. */
export function pedraEm(x: number, z: number, semente: number, longe: LongeDaAgua): { bloco: Bloco | null; alto: number; miolo: number } {
  const w = mundoEm(x, z, semente, longe), i = Math.floor(x / AZULEJO), j = Math.floor(z / AZULEJO), e = chave(i, j), miolo = mioloEm(w, x, z, semente, longe);
  let l = w.donos.get(e);
  if (!l) {
    if (w.donos.size > 60_000) w.donos.clear();
    const cx = (i + 0.5) * AZULEJO, cz = (j + 0.5) * AZULEJO;
    w.donos.set(e, l = blocosDo(w, cx, cz, BUSCA_DO_AZULEJO, semente, longe).filter((c) => hipot(c.x - cx, c.z - cz) < c.alcance + 0.71 * AZULEJO));
  }
  let bloco: Bloco | null = null, alto = miolo;
  for (const c of l) {
    if ((c.x - x) ** 2 + (c.z - z) ** 2 > c.alcance * c.alcance) continue;
    const y = altoDoBloco(c.planos, x, z);
    if (y > alto) { alto = y; bloco = c; }
  }
  return { bloco, alto, miolo };
}

/** A queda (u/u) do miolo no ponto. */
export function quedaDoMiolo(x: number, z: number, semente: number, longe: LongeDaAgua): number {
  const w = mundoEm(x, z, semente, longe), y = (a: number, b: number): number => mioloEm(w, a, b, semente, longe);
  return hipot(y(x + NO, z) - y(x - NO, z), y(x, z + NO) - y(x, z - NO)) / (2 * NO);
}

/** A altura do miolo no ponto: o chão que se desenha, haja bloco nele ou não. */
export const chaoDoMiolo = (x: number, z: number, semente: number, longe: LongeDaAgua): number => mioloEm(mundoEm(x, z, semente, longe), x, z, semente, longe);
/** O caminho mais perto do ponto (`noCaminho`); fora das montanhas não há nenhum. */
export const caminhoEm = (x: number, z: number, semente: number, longe: LongeDaAgua): NoCaminho => noCaminho(mundoEm(x, z, semente, longe), x, z);
/** Quanto (0..1) o ponto é encosta de pedra. */
export function encostaDePedra(x: number, z: number, semente: number, longe: LongeDaAgua): number {
  const w = mundoEm(x, z, semente, longe);
  return encostaAli(w, x, z, semente, noCaminho(w, x, z), daAgua(w, x, z, LONGE_MESMO, semente, longe), longe);
}

/**
 * B102: as pedras de uma área, prontas para outra thread (levantar uma telha a frio custa dezenas de ms no
 * quadro): por telha com montanha, `i, j` e onde acabam os números dela; os blocos em números; e o miolo inteiro.
 */
export interface PedrasProntas { telhas: Int32Array; blocos: Float64Array; miolo: Float32Array }
const NOS_DO_QUADRO = (QUADRO + 1) ** 2;
/** Teto de telhas prontas guardadas: a janela com a margem tem 324. */
const TETO_PRONTAS = 2000;
const LUGARES_PRONTOS: readonly Lugar[] = [...LUGARES, 'queda'];

/** Um bloco em números; os encostados dele vêm logo a seguir na lista da telha. */
function empacotar(out: number[], { x, z, porte, raio, lugar, familia, pose: p, planos, alcance, verde, tom, i, j, encostados }: Bloco): void {
  out.push(x, z, porte, raio, LUGARES_PRONTOS.indexOf(lugar), FAMILIAS.indexOf(familia), p.x, p.y, p.z, p.dx, p.dz, p.deita, p.tomba, p.largo, p.fundo, p.alto, p.desce, alcance, verde, tom, i, j, encostados.length, planos.length);
  for (const { n, d } of planos) out.push(n[0], n[1], n[2], d);
}

function desempacotar(b: Float64Array): Bloco[] {
  const out: Bloco[] = [], quantos: number[] = [];
  for (let k = 0; k < b.length;) {
    // Lido vaga a vaga, na ordem de `empacotar` (DS23): desmontar uma fatia do vetor cria um objeto por número.
    const o = k, n = b[o + 23];
    k += 24;
    const planos: Plano[] = [];
    for (let q = 0; q < n; q++, k += 4) planos.push({ n: [b[k], b[k + 1], b[k + 2]], d: b[k + 3] });
    out.push({
      x: b[o], z: b[o + 1], porte: b[o + 2], raio: b[o + 3], lugar: LUGARES_PRONTOS[b[o + 4]], familia: FAMILIAS[b[o + 5]],
      pose: { x: b[o + 6], y: b[o + 7], z: b[o + 8], dx: b[o + 9], dz: b[o + 10], deita: b[o + 11], tomba: b[o + 12], largo: b[o + 13], fundo: b[o + 14], alto: b[o + 15], desce: b[o + 16] },
      planos, alcance: b[o + 17], verde: b[o + 18], tom: b[o + 19], i: b[o + 20], j: b[o + 21], encostados: [],
    });
    quantos.push(b[o + 22]);
  }
  quantos.forEach((m, k) => { if (m) out[k].encostados = out.slice(k + 1, k + 1 + m); });
  return out;
}

/** O mundo de uma telha com montanha: o disco que a toca, que é um só. */
const mundoDaTelha = (i: number, j: number, semente: number, longe: LongeDaAgua): Mundo =>
  mundoDe(montanhasNaArea(i * TELHA, j * TELHA, (i + 1) * TELHA, (j + 1) * TELHA, semente)[0] ?? null, semente, longe);

/** As pedras das telhas da área que têm montanha; `undefined` sem nenhuma. */
export function pedrasNaArea(x0: number, z0: number, x1: number, z1: number, semente: number, longe: LongeDaAgua): PedrasProntas | undefined {
  const telhas: number[] = [], blocos: number[] = [], miolos: Float32Array[] = [], MEIOS = [0, 0.5, 1];
  for (let j = Math.floor(z0 / TELHA); j < Math.ceil(z1 / TELHA); j++) for (let i = Math.floor(x0 / TELHA); i < Math.ceil(x1 / TELHA); i++) {
    if (!MEIOS.some((b) => MEIOS.some((a) => somaDaMontanha((i + a) * TELHA, (j + b) * TELHA, semente) > 0))) continue;
    const w = mundoDaTelha(i, j, semente, longe);
    // Um ponto em cada triângulo da treliça: o quadro fica sem nó por fazer.
    for (let b = 0; b < QUADRO; b++) for (let a = 0; a < QUADRO; a++) for (const f of [0.25, 0.75]) mioloEm(w, i * TELHA + (a + f) * NO, j * TELHA + (b + 1 - f) * NO, semente, longe);
    miolos.push(w.miolo.get(chave(i, j))!.slice());
    for (const c of daTelha(w, i, j, semente, longe)) empacotar(blocos, c);
    telhas.push(i, j, blocos.length);
  }
  if (!telhas.length) return undefined;
  const miolo = new Float32Array(miolos.length * NOS_DO_QUADRO);
  miolos.forEach((q, k) => miolo.set(q, k * NOS_DO_QUADRO));
  return { telhas: Int32Array.from(telhas), blocos: Float64Array.from(blocos), miolo };
}

/** Põe na memória desta thread as pedras prontas; os blocos de cada telha só viram objetos na primeira leitura dela. */
export function instalarPedras(semente: number, longe: LongeDaAgua, { telhas, blocos, miolo }: PedrasProntas): void {
  const cheio = new Set<Mundo>();
  for (let k = 0, de = 0; k < telhas.length; k += 3) {
    const w = mundoDaTelha(telhas[k], telhas[k + 1], semente, longe);
    if (!cheio.has(w)) {
      cheio.add(w);
      // O miolo sai junto: longe do teto dele, que o largaria entre uma janela e outra.
      if (w.prontas.size > TETO_PRONTAS) { w.prontas.clear(); w.miolo.clear(); }
    }
    const e = chave(telhas[k], telhas[k + 1]), ate = telhas[k + 2], q = (k / 3) * NOS_DO_QUADRO;
    if (!w.prontas.has(e)) {
      // Cópias: um pedaço do buffer seguraria a janela inteira na memória.
      w.prontas.set(e, blocos.slice(de, ate));
      w.miolo.set(e, miolo.slice(q, q + NOS_DO_QUADRO));
    }
    de = ate;
  }
}
