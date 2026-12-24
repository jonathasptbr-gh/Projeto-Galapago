/**
 * MA1: os degraus da montanha — paredões de 8 a 16 u, um gigante de ~30 u, as
 * rampas por onde se sobe e o relevo fino da rocha. Somam-se ao chão DEPOIS da
 * água (`relevo.alturaProcedural`): os rios são traçados sobre o maciço liso e
 * o degrau some perto deles, então nenhum fica no ar nem sobe.
 *
 * Puro em `(x, z, semente)`; zero fora da montanha e com a opção desligada.
 */
import { type Macico, MONTANHA, RAIO_MACICO, VAGAS, chaveDoMundo, cristas, primeiraMontanha, somaDaMontanha, vagaDoPonto } from './montanha';
import { sal } from './campo';
import { clamp01, naFaixa } from '../rng';
import { TAU } from '../vec';
import { abrirPassagens, naPassagem, type Passagem } from './passagens_montanha';
import { PAREDOES_NOVOS } from './relevo_opcao';
import { granitoEm, type DivisaDasRochas } from './rochas_montanha';
import { hash2, ruidoValor, smoothstep } from './ruido';

/** Desnível (u) de um degrau: o patamar sobe `RAMPA_PATAMAR` dele, e a parede, o resto. */
const DEGRAU = 16;
const RAMPA_PATAMAR = 0.2;
/** Fração da subida em que a parede cabe: quanto menor, mais a pique. */
const PAREDE = 0.3;
/** O degrau fica metade acima, metade abaixo da encosta lisa: junto da água e da rampa ele some para os dois lados. */
const CENTRO = (1 - RAMPA_PATAMAR) * (1 - PAREDE) * 0.5;
/** Soma (u) do maciço em que os degraus começam e em que são inteiros. */
const SOBE_DEGRAU: readonly [number, number] = [10, 20];
/** O mesmo para a rampa, que segue até o sopé: onde o maciço já é baixo o relevo por baixo ainda empina o chão. */
const SOBE_RAMPA: readonly [number, number] = [2, 7];
/** Faixa do ruído em que o degrau existe: abaixo dela a encosta é rampa. */
const ONDE: readonly [number, number] = [0.13, 0.25];

/** Os gigantes: quantos no máximo, o desnível (u) do primeiro, meia largura (u) ao longo da encosta e a do sumiço nas pontas, e a parede (fração da subida). */
const GIGANTES = 3;
const GIGANTE = 34;
const GIGANTE_LARGO: readonly [number, number] = [34, 56];
/** Até onde (u, morro acima e abaixo) ele vale inteiro e onde acaba: a soma lisa pode voltar à faixa dele mais longe. */
const GIGANTE_FUNDO: readonly [number, number] = [36, 64];
const GIGANTE_PAREDE = 0.15;
const GIGANTE_PATAMAR = 0.1;
/** Soma lisa (u) no meio da parede do primeiro gigante. */
const GIGANTE_SOMA = 52;
/** MA4: os outros gigantes: o desnível (u), a altura (soma lisa, u) do meio da parede e a largura (× a do primeiro), sorteados nestas faixas; o quanto o lugar tem de estar livre e íngreme, e o maior cosseno entre os rumos de dois. */
const OUTRO_ALTO: readonly [number, number] = [26, 32];
const OUTRO_SOMA: readonly [number, number] = [34, 66];
const OUTRO_LARGO: readonly [number, number] = [0.6, 0.95];
const OUTRO_LIVRE = 0.75;
const OUTRO_QUEDA = 0.5;
const COS_ENTRE_GIGANTES = 0.35;

/** MA4: os contrafortes do gigante de parede dobrada: quanto (fração da subida) avançam e recuam, e o comprimento (u) de cada um. */
const DOBRA = 0.22;
const LONGO_DA_DOBRA = 13;

/**
 * PAREDÕES NOVOS: o pé da parede em degraus. A fração da altura dela que vira escada, quantos degraus (gigante e
 * comum), o comprimento da escada em frações da subida, onde não há e onde é inteira, e o tamanho (u) dos
 * trechos: onde ela alarga e estreita, os degraus fazem leque.
 */
const ESCADA_ALTA = 0.33;
const ESCADA_DEGRAUS = { gigante: 4, comum: 2 } as const;
const ESCADA_LONGA: Record<'gigante' | 'comum', readonly [number, number]> = { gigante: [0.012, 0.37], comum: [0.03, 0.5] };
const ESCADA_TRECHO = 27;
/** Do degrau, quanto é piso. */
const PISO = 0.68;
/**
 * A subida a pé: uma faixa por conjunto de patamares, em que o degrau vira a reta entre os dois pisos. Meia largura (u)
 * inteira e onde some, o desvio (u) da faixa de um degrau ao outro (o ziguezague) e até onde (u) ela vale.
 */
const SUBIDA_LARGA: readonly [number, number] = [1.15, 2.6];
const SUBIDA_VAI_E_VEM = 2.6;
const SUBIDA_LONGE: readonly [number, number] = [17, 21];
/** A busca do lugar: o passo (u) da malha dos conjuntos, o menor deles (u²), a meia largura (u) olhada, lugares tentados, a distância (u) entre eles e a inclinação (u/u) que ainda se anda com folga. */
const CONJUNTO_PASSO = 3;
const CONJUNTO_MENOR = 60;
const SUBIDA_CORREDOR = 7;
const SUBIDAS_TENTADAS: readonly [number, number] = [8, 24];
const ENTRE_SUBIDAS = 4;
const SUBIDA_MANSA = 0.82;
const SUBIDA_BOA = 0.55;
/** O menor desnível (u) de uma subida. */
const SUBIDA_SOBE = 2.5;
/** Nela o recorte miúdo da parede é manso: a beira do degrau é uma curva. */
const MANSO = 0.3;

/** Rampas: quantas sobem da base ao cume, a meia largura (u) livre e onde o degrau volta inteiro. */
const RAMPAS = 2;
const RAMPA_LARGA: readonly [number, number] = [3.5, 13];
/** A inclinação (u por u) máxima da rampa: ~33°. */
const RAMPA_MAX = 0.65;
/** Até onde (u, do cume) a rampa vai: além do último cume menor, onde já não há degrau. */
const FIM_DA_RAMPA = 336;
/** O custo de cada ponto do eixo por u/u que a beira do rio passa de `RAMPA_MAX`: a rampa cruza o rio onde ele deixa. */
const BEIRA_INGREME = 40;
/** Passo (u) da altura guardada da rampa, rumos comparados e o cosseno do menor ângulo entre duas. */
const PASSO_RAMPA = 2;
const RUMOS = 48;
const COS_ENTRE_RAMPAS = -0.2;

/** Distância (u) do eixo do rio (ou da beira do lago) em que o degrau começa e em que é inteiro. */
const LONGE_DA_AGUA: readonly [number, number] = [6, 20];

/** Relevo fino (u): no patamar, e a mais na parede. */
const FINO_PATAMAR = 0.35;
const FINO_PAREDE = 2.2;
/** MA4: na rocha em camadas a parede tem um ressalto a cada `ESTRATO` u de altura, com esta força; no granito, contrafortes a prumo largos (u). */
const ESTRATO = 3.6;
const FORCA_ESTRATO = 0.6;
const FINO_GRANITO = 3.4;

const S_ONDE = 14083;
const S_FASE = 14107;
const S_FINO = 14143;
const S_RAMPA = 14159;
const S_GIGANTE = 14173;
const S_ROCHA = 14197;

/** Um paredão gigante: o meio da parede, o rumo (do cume para fora), a soma lisa ali, o desnível, a largura (× a do primeiro) e se a parede é dobrada em contrafortes. */
export interface Gigante { x: number; z: number; c: number; s: number; soma: number; alto: number; largo: number; dobrada: boolean }

/** Distância (u) à água em `(x, z)`, contínua, até `alcance`; `chao` é o chão ali, com a água e sem os paredões. */
export interface LongeDaAgua {
  (x: number, z: number, alcance: number, semente: number): number;
  chao(x: number, z: number, semente: number): number;
}

/**
 * Uma rampa: o rumo da base e a altura (soma do maciço, u) dela a cada
 * `PASSO_RAMPA` u do cume. A altura é a que deixa o chão inteiro (relevo,
 * maciço e vales) subindo no máximo `RAMPA_MAX`: por ela se chega ao cume, por
 * construção.
 */
interface Rampa { rumo: number; fase: number; altura: Float64Array }

/** O plano dos paredões de uma montanha: as rampas, os gigantes, a divisa das duas rochas e as passagens abertas nos degraus. */
export interface Plano { rampas: readonly Rampa[]; gigantes: readonly Gigante[]; divisa: DivisaDasRochas; passagens: readonly Passagem[]; subidas: readonly Subida[] }

/** Uma subida a pé pelos patamares: o meio dela, o rumo da descida, o lado (±1) do primeiro desvio (0: reta) e onde ela começa e acaba. */
export interface Subida { x: number; z: number; c: number; s: number; lado: number; pe: readonly [number, number]; topo: readonly [number, number] }
type Faixa = Omit<Subida, 'pe' | 'topo'>;

const memoPlano = new Map<number, Plano>();
let ultimoMundo = Number.NaN;
let ultimoPlano: Plano | null = null;

function planoDosParedoes(semente: number, longe: LongeDaAgua): Plano {
  const mundo = chaveDoMundo(semente);
  if (mundo === ultimoMundo && ultimoPlano) return ultimoPlano;
  let p = memoPlano.get(mundo);
  if (!p) {
    const rampas = criarRampas(semente, longe);
    const gigantes = criarGigantes(semente, longe, rampas);
    const sem: Plano = { rampas, gigantes, divisa: criarDivisa(semente, gigantes), passagens: [], subidas: [] }, m = primeiraMontanha(semente);
    if (PAREDOES_NOVOS.ligada) sem.subidas = abrirSubidas(m, semente, longe, sem);
    p = { ...sem, passagens: abrirPassagens(m.x, m.z, RAIO_MACICO, {
      com: (x, z, passagens) => longe.chao(x, z, semente) + calcularParedao(m, x, z, semente, longe, { ...sem, passagens }),
      liso: (x, z) => longe.chao(x, z, semente),
      dentro: (x, z) => somaDaMontanha(x, z, semente) > SOBE_DEGRAU[0],
    }) };
    guardarPlano(mundo, p);
  }
  ultimoMundo = mundo;
  ultimoPlano = p;
  return p;
}

function guardarPlano(mundo: number, p: Plano): void {
  if (memoPlano.size > 16) memoPlano.clear();
  memoPlano.set(mundo, p);
}

/** O plano da montanha da semente, para levar de uma thread a outra: refazê-lo custa segundos. */
export const planoDaMontanha = planoDosParedoes;
/** Recebe o plano que outra thread já fez. */
export function receberPlano(semente: number, p: Plano): void {
  if (!memoPlano.has(chaveDoMundo(semente))) guardarPlano(chaveDoMundo(semente), p);
}

/** Por último, em `calcularParedao`: a altura na escada (0 no pé, 1 no patamar mais alto), a força dela ali, o degrau e quanto (u) a subida a pé o levantaria. */
const naEscada = { sobe: 0, forca: 0, k: 0, falta: 0 };

/** Uma subida a pé em cada conjunto grande de patamares: no lugar em que, andando, se vai do chão de baixo ao patamar mais alto. */
function abrirSubidas(m: Macico, semente: number, longe: LongeDaAgua, sem: Plano): Subida[] {
  const n = Math.ceil(RAIO_MACICO / CONJUNTO_PASSO) * 2, x0 = m.x - (n / 2) * CONJUNTO_PASSO, z0 = m.z - (n / 2) * CONJUNTO_PASSO;
  const sobe = new Float32Array(n * n).fill(-1);
  for (let k = 0; k < n * n; k++) {
    const x = x0 + (k % n) * CONJUNTO_PASSO, z = z0 + Math.floor(k / n) * CONJUNTO_PASSO;
    if (Math.hypot(x - m.x, z - m.z) >= RAIO_MACICO || somaDaMontanha(x, z, semente) <= SOBE_DEGRAU[0]) continue;
    calcularParedao(m, x, z, semente, longe, sem);
    if (naEscada.forca > 0.5 && naEscada.sobe > 0.02 && naEscada.sobe < 0.98) sobe[k] = naEscada.sobe;
  }
  const out: Subida[] = [], visto = new Uint8Array(n * n);
  for (let t = 0; t < n * n; t++) {
    if (sobe[t] < 0 || visto[t]) continue;
    const conjunto = [t];
    visto[t] = 1;
    for (let q = 0; q < conjunto.length; q++) for (const d of [-1, 1, -n, n]) {
      const w = conjunto[q] + d;
      if (w >= 0 && w < n * n && sobe[w] >= 0 && !visto[w]) { visto[w] = 1; conjunto.push(w); }
    }
    if (conjunto.length * CONJUNTO_PASSO ** 2 < CONJUNTO_MENOR) continue;
    // No meio da escada, onde a encosta nem empina a subida nem a estica demais.
    const lugares: Array<Faixa & { nota: number }> = [];
    for (const k of conjunto) {
      if (Math.abs(sobe[k] - 0.5) > 0.35) continue;
      const x = x0 + (k % n) * CONJUNTO_PASSO, z = z0 + Math.floor(k / n) * CONJUNTO_PASSO;
      const gx = somaDaMontanha(x - 3, z, semente) - somaDaMontanha(x + 3, z, semente), gz = somaDaMontanha(x, z - 3, semente) - somaDaMontanha(x, z + 3, semente), g = Math.hypot(gx, gz);
      if (g > 0) lugares.push({ x, z, c: gx / g, s: gz / g, lado: hash2(x, z, sal(S_ONDE, semente)) < 0.5 ? -1 : 1, nota: Math.abs(g / 6 - SUBIDA_BOA) });
    }
    lugares.sort((a, b) => a.nota - b.nota);
    const tentados: Faixa[] = [], lidos = new Map<number, PontoDaBusca>();
    procura: for (const { x, z, c, s, lado } of lugares) {
      if (tentados.length >= Math.min(SUBIDAS_TENTADAS[1], Math.max(SUBIDAS_TENTADAS[0], conjunto.length / 2))) break;
      if (tentados.some((o) => Math.hypot(o.x - x, o.z - z) < ENTRE_SUBIDAS)) continue;
      tentados.push({ x, z, c, s, lado });
      // Reta, só se nenhum dos dois ziguezagues serve.
      for (const l of [lado, -lado, 0]) {
        const nova = { x, z, c, s, lado: l }, pontas = sobeAPe(m, semente, longe, sem, nova, lidos);
        if (!pontas) continue;
        out.push({ ...nova, ...pontas });
        break procura;
      }
    }
  }
  return out;
}

/** Um ponto do chão guardado na busca: a altura sem subida, `naEscada.sobe` (−1 fora dela), o degrau e quanto (u) a subida o levanta. */
interface PontoDaBusca { h: number; sobe: number; k: number; falta: number }

/** Andando pela subida `p` a partir do meio dela, chega-se ao chão de baixo e ao patamar mais alto? De onde a onde. Só se lê o chão a que se chega; `lidos` vale para o conjunto todo. */
function sobeAPe(m: Macico, semente: number, longe: LongeDaAgua, sem: Plano, p: Faixa, lidos: Map<number, PontoDaBusca>): Pick<Subida, 'pe' | 'topo'> | null {
  const passo = 0.5, n = Math.ceil(SUBIDA_LONGE[0] / passo) * 2, w = n + 1, faixas = [p], altos = new Float64Array(w * w).fill(Number.NaN);
  const lugar = (i: number, j: number): readonly [number, number] => [p.x + (i - n / 2) * passo, p.z + (j - n / 2) * passo];
  const ler = (i: number, j: number): PontoDaBusca => {
    const [x, z] = lugar(i, j), chave = Math.round((x - m.x) / passo) * 8192 + Math.round((z - m.z) / passo);
    let q = lidos.get(chave);
    if (!q) {
      const h = longe.chao(x, z, semente) + calcularParedao(m, x, z, semente, longe, sem);
      lidos.set(chave, q = { h, sobe: naEscada.forca > 0.5 ? naEscada.sobe : -1, k: naEscada.k, falta: naEscada.falta });
    }
    return q;
  };
  const alto = (i: number, j: number): number => {
    const v = j * w + i;
    if (Number.isNaN(altos[v])) { const q = ler(i, j), [x, z] = lugar(i, j); altos[v] = q.h + (q.falta ? q.falta * naSubida(faixas, x, z, q.k) : 0); }
    return altos[v];
  };
  const livre = (i: number, j: number): boolean => {
    const a = alto(i, j), b = alto(i + 1, j), c = alto(i, j + 1), d = alto(i + 1, j + 1);
    return Math.max(Math.hypot(b - a, d - b), Math.hypot(d - c, c - a)) <= SUBIDA_MANSA * passo;
  };
  // Começa no meio da faixa do degrau em que o meio dela cai.
  const ao = p.lado * (ler(n / 2, n / 2).k % 2 ? 1 : -1) * SUBIDA_VAI_E_VEM, comeco = Math.round(n / 2 + (ao * p.c) / passo) * w + Math.round(n / 2 - (ao * p.s) / passo);
  const visto = new Uint8Array(w * w), fila = [comeco];
  if (!livre(comeco % w, Math.floor(comeco / w))) return null;
  visto[comeco] = 1;
  let pe = -1, topo = -1;
  for (let q = 0; q < fila.length; q++) {
    const i = fila[q] % w, j = (fila[q] - i) / w, { sobe } = ler(i, j), desce = ((i - n / 2) * p.c + (j - n / 2) * p.s) * passo;
    if (pe < 0 && sobe >= 0 && sobe <= 0.02 && desce > 0) pe = fila[q];
    if (topo < 0 && sobe > 0.8 && sobe < 1 && desce < 0) topo = fila[q];
    if (pe >= 0 && topo >= 0) return alto(topo % w, Math.floor(topo / w)) - alto(pe % w, Math.floor(pe / w)) < SUBIDA_SOBE ? null : { pe: lugar(pe % w, Math.floor(pe / w)), topo: lugar(topo % w, Math.floor(topo / w)) };
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
      if (a < 0 || b < 0 || a >= n || b >= n || visto[b * w + a]) continue;
      visto[b * w + a] = 1;
      if (Math.abs((b - n / 2) * p.c - (a - n / 2) * p.s) * passo <= SUBIDA_CORREDOR && livre(a, b)) fila.push(b * w + a);
    }
  }
  return null;
}

/** O rumo (rad) da rampa a `r` u do cume: serpenteia. */
function rumoDaRampa(p: { rumo: number; fase: number }, r: number): number {
  return p.rumo + 0.3 * Math.sin(r / 41 + p.fase) * smoothstep(10, 80, r);
}

/** O perfil `h` com a inclinação limitada a `max` por passo, o mais perto possível dele, sem mexer na ponta 0. */
function limitarInclinacao(h: Float64Array, max: number): Float64Array {
  const baixo = Float64Array.from(h), alto = Float64Array.from(h), n = h.length;
  for (let i = 1; i < n; i++) { baixo[i] = Math.min(baixo[i], baixo[i - 1] + max); alto[i] = Math.max(alto[i], alto[i - 1] - max); }
  for (let i = n - 2; i >= 0; i--) { baixo[i] = Math.min(baixo[i], baixo[i + 1] + max); alto[i] = Math.max(alto[i], alto[i + 1] - max); }
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.max(h[0] - max * i, Math.min(h[0] + max * i, (baixo[i] + alto[i]) / 2));
  return out;
}

/** As rampas: os rumos em que a encosta pede menos corte e que menos cruzam a água e a beira íngreme dela, bem separados. */
function criarRampas(semente: number, longe: LongeDaAgua): Rampa[] {
  const m = primeiraMontanha(semente), s0 = sal(S_RAMPA, semente);
  const n = Math.ceil(FIM_DA_RAMPA / PASSO_RAMPA) + 1;
  const candidatas: Array<Rampa & { custo: number }> = [];
  for (let i = 0; i < RUMOS; i++) {
    const rumo = (TAU * i) / RUMOS, fase = TAU * hash2(i, 1, s0);
    const lisa = new Float64Array(n), chao = new Float64Array(n);
    let custo = 0;
    for (let k = 0; k < n; k++) {
      const r = k * PASSO_RAMPA, a = rumoDaRampa({ rumo, fase }, r), x = m.x + r * Math.cos(a), z = m.z + r * Math.sin(a);
      lisa[k] = somaDaMontanha(x, z, semente);
      chao[k] = longe.chao(x, z, semente);
      const d = longe(x, z, LONGE_DA_AGUA[1], semente);
      if (k % 2 === 0) custo += 2 * (1 - smoothstep(2, 16, d));
      // Perto da água a rampa não mexe no chão: a beira tem de ser mansa por si, de frente e de lado.
      if (d < LONGE_DA_AGUA[1] && lisa[k] > SOBE_RAMPA[0]) {
        const g = Math.hypot(longe.chao(x + 1, z, semente) - longe.chao(x - 1, z, semente), longe.chao(x, z + 1, semente) - longe.chao(x, z - 1, semente)) / 2;
        custo += BEIRA_INGREME * Math.max(0, g - RAMPA_MAX) * (1 - smoothstep(LONGE_DA_AGUA[0], LONGE_DA_AGUA[1], d));
      }
    }
    const altura = limitarInclinacao(chao, RAMPA_MAX * PASSO_RAMPA);
    // A correção acaba aos poucos no fim da rampa, sem degrau.
    for (let k = 0; k < n; k++) altura[k] = lisa[k] + (altura[k] - chao[k]) * smoothstep(0, 40, FIM_DA_RAMPA - k * PASSO_RAMPA);
    for (let k = 0; k < n; k++) custo += Math.abs(altura[k] - lisa[k]) / 4;
    candidatas.push({ rumo, fase, altura, custo });
  }
  candidatas.sort((a, b) => a.custo - b.custo);
  const out: Rampa[] = [];
  for (const c of candidatas) {
    if (out.every((o) => Math.cos(o.rumo - c.rumo) < COS_ENTRE_RAMPAS)) out.push(c);
    if (out.length === RAMPAS) break;
  }
  return out;
}

/** Num ponto da montanha: 0 no meio de uma rampa e 1 fora delas, e quanto (u) a rampa muda a encosta lisa. */
const naRampa = { fora: 1, soma: 0 };
function medirRampas(rampas: readonly Rampa[], dx: number, dz: number, r: number, lisa: number): void {
  naRampa.fora = 1;
  naRampa.soma = 0;
  const ang = Math.atan2(dz, dx);
  let pesos = 0;
  for (const p of rampas) {
    let d = (ang - rumoDaRampa(p, r)) % TAU;
    if (d > Math.PI) d -= TAU;
    else if (d < -Math.PI) d += TAU;
    // A distância à linha da rampa, pela volta do cume; do outro lado dele não há rampa.
    const longe = Math.abs(d) >= Math.PI / 2 ? r : r * Math.sin(Math.abs(d));
    const fora = smoothstep(RAMPA_LARGA[0], RAMPA_LARGA[1], longe);
    const w = 1 - fora, k = r / PASSO_RAMPA, i = Math.floor(k);
    naRampa.fora = Math.min(naRampa.fora, fora);
    if (w <= 0 || i + 1 >= p.altura.length) continue;
    naRampa.soma += w * (p.altura[i] + (p.altura[i + 1] - p.altura[i]) * (k - i) - lisa);
    pesos += w;
  }
  if (pesos > 1) naRampa.soma /= pesos;
}

/** Os gigantes da montanha: o primeiro, na encosta mais livre; MA4: até mais dois, noutras faces, cada um com a sua altura, largura e feitio. */
function criarGigantes(semente: number, longe: LongeDaAgua, rampas: readonly Rampa[]): Gigante[] {
  const s0 = sal(S_GIGANTE, semente), h = (q: number): number => hash2(q, 7, s0);

  const out = lugaresDoGigante(semente, longe, rampas, { soma: GIGANTE_SOMA, alto: GIGANTE, largo: 1, dobrada: false }, []).slice(0, 1);

  for (let k = 1; k < GIGANTES; k++) {
    // O segundo é dobrado em contrafortes; o terceiro, reto como o primeiro.
    const f = { soma: naFaixa(OUTRO_SOMA, h(4 * k)), alto: naFaixa(OUTRO_ALTO, h(4 * k + 1)), largo: naFaixa(OUTRO_LARGO, h(4 * k + 2)), dobrada: k === 1 };
    const g = lugaresDoGigante(semente, longe, rampas, f, out)[0];
    if (g) out.push(g);
  }
  return out;
}

/** A divisa das duas rochas: a meio caminho dos dois gigantes de rumos mais opostos; com um só, pelo cume, com ele de um lado. */
function criarDivisa(semente: number, gigantes: readonly Gigante[]): DivisaDasRochas {
  const s0 = sal(S_ROCHA, semente), m = primeiraMontanha(semente), a = gigantes[0];
  const b = [...gigantes.slice(1)].sort((p, q) => p.c * a.c + p.s * a.s - (q.c * a.c + q.s * a.s))[0];
  const x = b ? (a.x + b.x) / 2 : m.x, z = b ? (a.z + b.z) / 2 : m.z, lado = hash2(0, 0, s0) < 0.5 ? 1 : -1;
  const l = Math.hypot(a.x - x, a.z - z) || 1;
  return { x, z, nx: (lado * (a.x - x)) / l, nz: (lado * (a.z - z)) / l, fase: TAU * hash2(1, 0, s0) };
}

/** Os lugares de um gigante de feitio `f`, do melhor ao pior: na encosta mais longe da água e das rampas, onde a soma lisa é `f.soma`; vazio se nenhum longe dos `outros` serve (o primeiro sempre tem lugar). */
function lugaresDoGigante(semente: number, longe: LongeDaAgua, rampas: readonly Rampa[], f: Pick<Gigante, 'soma' | 'alto' | 'largo' | 'dobrada'>, outros: readonly Gigante[]): Gigante[] {
  const m = primeiraMontanha(semente), s0 = sal(S_GIGANTE, semente);
  const achados: Array<{ nota: number; g: Gigante }> = [];
  for (let i = 0; i < 48; i++) {
    const a = TAU * ((i + hash2(i, 0, s0)) / 48), c = Math.cos(a), s = Math.sin(a);
    if (outros.some((o) => o.c * c + o.s * s > COS_ENTRE_GIGANTES)) continue;
    let r = 20;
    while (r < RAIO_MACICO && somaDaMontanha(m.x + r * c, m.z + r * s, semente) > f.soma) r += 1;
    const x = m.x + r * c, z = m.z + r * s;
    // O quanto a parede fica livre: o pior ponto dela para a água e para a rampa.
    let livre = 1;
    for (let u = -40; u <= 40; u += 10) {
      const px = x - s * u, pz = z + c * u;
      medirRampas(rampas, px - m.x, pz - m.z, Math.hypot(px - m.x, pz - m.z), 0);
      livre = Math.min(livre, naRampa.fora, smoothstep(0, 24, longe(px, pz, 24, semente)));
    }
    // A encosta íngreme dá parede curta e alta; a inclinação é a da faixa do gigante.
    const queda = somaDaMontanha(x - 12 * c, z - 12 * s, semente) - somaDaMontanha(x + 12 * c, z + 12 * s, semente);
    const v = 3 * livre + Math.min(1, queda / 16);
    if (outros.length && (livre < OUTRO_LIVRE || queda < OUTRO_QUEDA * 16)) continue;
    achados.push({ nota: v, g: { x, z, c, s, ...f } });
  }
  return achados.sort((a, b) => b.nota - a.nota).map((a) => a.g);
}

/** Os paredões gigantes da montanha da semente; o primeiro é o mais alto. */
export function gigantesDaMontanha(semente: number, longe: LongeDaAgua): readonly Gigante[] {
  return planoDosParedoes(semente, longe).gigantes;
}

/** A divisa das duas rochas da montanha da semente. */
export function divisaDaMontanha(semente: number, longe: LongeDaAgua): DivisaDasRochas {
  return planoDosParedoes(semente, longe).divisa;
}

/** O eixo de cada rampa, do cume a `FIM_DA_RAMPA`, um ponto a cada `PASSO_RAMPA` u: por ele se sobe andando. */
export function eixosDasRampas(semente: number, longe: LongeDaAgua): Array<Array<readonly [number, number]>> {
  const m = primeiraMontanha(semente);
  return planoDosParedoes(semente, longe).rampas.map((p) => Array.from(p.altura, (_, k) => {
    const r = k * PASSO_RAMPA, a = rumoDaRampa(p, r);
    return [m.x + r * Math.cos(a), m.z + r * Math.sin(a)] as const;
  }));
}

/** O degrau de perfil patamar e parede: `u` em desníveis; devolve quanto o chão se afasta da encosta lisa, em desníveis. */
export function perfil(f: number, patamar: number, parede: number): number {
  return patamar * f + (1 - patamar) * smoothstep(1 - parede, 1, f) - f;
}

/** 0..1: quanto o degrau `k` é subida a pé em `(x, z)`: a faixa troca de lado a cada degrau. */
export function naSubida(subidas: readonly Faixa[], x: number, z: number, k: number): number {
  let w = 0;
  for (const p of subidas) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d >= SUBIDA_LONGE[1]) continue;
    const ao = Math.abs(dz * p.c - dx * p.s - p.lado * (k % 2 ? 1 : -1) * SUBIDA_VAI_E_VEM);
    w = Math.max(w, (1 - smoothstep(SUBIDA_LARGA[0], SUBIDA_LARGA[1], ao)) * (1 - smoothstep(SUBIDA_LONGE[0], SUBIDA_LONGE[1], d)));
  }
  return w;
}

/** A subida (0..1) da parede entre `ini` e `fim` da faixa, com o pé em escada: `trecho` (0..1) diz o quanto ela é funda ali. */
function subidaEmEscada(f: number, ini: number, fim: number, tipo: 'gigante' | 'comum', trecho: number, subidas: readonly Subida[], x: number, z: number): number {
  const n = ESCADA_DEGRAUS[tipo], longa = naFaixa(ESCADA_LONGA[tipo], trecho), t = clamp01((f - ini) / longa + 1) * n;
  const k = Math.min(n - 1, Math.floor(t));
  naEscada.sobe = t / n;
  naEscada.k = k;
  const degrau = smoothstep(PISO, 1, t - k), w = subidas.length && t < n ? naSubida(subidas, x, z, k) : 0;
  naEscada.falta = (ESCADA_ALTA * (t - k - degrau)) / n;
  return (1 - ESCADA_ALTA) * smoothstep(ini, fim, f) + (ESCADA_ALTA * (k + degrau + (t - k - degrau) * w)) / n;
}

/** 0..1: quanto `(x, z)` está numa rampa da montanha (ali não cai pedra que barre). */
export function naRampaDaMontanha(x: number, z: number, semente: number, longe: LongeDaAgua): number {
  const m = primeiraMontanha(semente), dx = x - m.x, dz = z - m.z;
  const { rampas, passagens, subidas } = planoDosParedoes(semente, longe);
  medirRampas(rampas, dx, dz, Math.hypot(dx, dz), 0);
  return Math.max(1 - naRampa.fora, naPassagem(passagens, x, z), naSubida(subidas, x, z, 0), naSubida(subidas, x, z, 1));
}

/** Memória do último ponto de cada vaga (`x`, `z`, soma), como a do maciço liso (`montanha.ts`): só poupa conta. */
let vagas: Float64Array | null = null;
let sementeDasVagas = Number.NaN;

/** O que os degraus somam ao chão em `(x, z)`; `longe` é a distância à água. */
export function paredaoEm(x: number, z: number, semente: number, longe: LongeDaAgua): number {
  if (!MONTANHA.ligada) return 0;
  const m = primeiraMontanha(semente);
  // No sopé não há degrau nem rampa: nem se pede o plano.
  if (Math.hypot(x - m.x, z - m.z) >= RAIO_MACICO || somaDaMontanha(x, z, semente) <= SOBE_RAMPA[0]) return 0;
  if (!vagas || semente !== sementeDasVagas) {
    vagas = (vagas ?? new Float64Array(VAGAS * 3)).fill(Number.NaN);
    sementeDasVagas = semente;
  }
  const v = vagaDoPonto(x, z) * 3;
  if (vagas[v] !== x || vagas[v + 1] !== z) {
    vagas[v + 2] = calcularParedao(m, x, z, semente, longe, planoDosParedoes(semente, longe));
    vagas[v] = x;
    vagas[v + 1] = z;
  }
  return vagas[v + 2];
}

function calcularParedao(m: Macico, x: number, z: number, semente: number, longe: LongeDaAgua, { rampas, gigantes, divisa, passagens, subidas }: Plano): number {
  naEscada.forca = naEscada.falta = 0;
  const dx = x - m.x, dz = z - m.z, r = Math.hypot(dx, dz);
  const lisa = somaDaMontanha(x, z, semente);
  if (lisa <= SOBE_RAMPA[0]) return 0;
  const seco = smoothstep(LONGE_DA_AGUA[0], LONGE_DA_AGUA[1], longe(x, z, LONGE_DA_AGUA[1], semente));
  if (seco <= 0) return 0;
  const c = r > 0 ? dx / r : 1, s = r > 0 ? dz / r : 0;
  const so = sal(S_ONDE, semente), sf = sal(S_FASE, semente), sn = sal(S_FINO, semente);
  medirRampas(rampas, dx, dz, r, lisa);
  // Na passagem o degrau some como na rampa: fica a encosta lisa.
  const fora = passagens.length ? Math.min(naRampa.fora, 1 - naPassagem(passagens, x, z)) : naRampa.fora;
  const alto = smoothstep(SOBE_DEGRAU[0], SOBE_DEGRAU[1], lisa);
  const emEscada = PAREDOES_NOVOS.ligada ? smoothstep(0.4, 0.68, ruidoValor(x / ESCADA_TRECHO, z / ESCADA_TRECHO, so + 3)) : 0;
  const n9 = ruidoValor(x / 9, z / 9, sf + 1) - 0.5, n3 = (ruidoValor(x / 3.1, z / 3.1, sf + 2) - 0.5) * (PAREDOES_NOVOS.ligada ? MANSO : 1);
  let soma = naRampa.soma * smoothstep(SOBE_RAMPA[0], SOBE_RAMPA[1], lisa), parede = 0, resto = 1;


  // Cada gigante toma o lugar dos degraus na faixa dele.
  for (const g of gigantes) {
    const ao = -(x - g.x) * g.s + (z - g.z) * g.c, lado = Math.abs(ao) / g.largo, frente = (x - g.x) * g.c + (z - g.z) * g.s;
    if (lado >= GIGANTE_LARGO[1] || Math.abs(frente) >= GIGANTE_FUNDO[1]) continue;
    const v = (lisa - g.soma) / g.alto + 0.05 * n9 + 0.03 * n3 + (g.dobrada ? DOBRA * (ruidoValor(ao / LONGO_DA_DOBRA, 0.5, so + 2) - 0.5) : 0);
    const dele = (1 - smoothstep(GIGANTE_LARGO[0], GIGANTE_LARGO[1], lado)) * (1 - smoothstep(GIGANTE_FUNDO[0], GIGANTE_FUNDO[1], Math.abs(frente)));
    resto = Math.min(resto, 1 - dele * (1 - smoothstep(0.42, 0.62, Math.abs(v))));
    if (Math.abs(v) >= 0.5) continue;
    const fv = v + 0.5, meio = 0.5 - GIGANTE_PAREDE / 2, forca = dele * fora;
    soma += forca * g.alto * (GIGANTE_PATAMAR * fv + (1 - GIGANTE_PATAMAR) * (PAREDOES_NOVOS.ligada ? subidaEmEscada(fv, meio, 1 - meio, 'gigante', emEscada, subidas, x, z) : smoothstep(meio, 1 - meio, fv)) - fv);
    naEscada.forca = forca * emEscada;
    naEscada.falta *= forca * g.alto * (1 - GIGANTE_PATAMAR) * seco;
    parede = Math.max(parede, forca * smoothstep(meio - 0.03, meio + 0.03, fv) * (1 - smoothstep(1 - meio - 0.03, 1 - meio + 0.03, fv)));
  }

  const onde = 0.7 * ruidoValor(c * 1.6 + 30 + lisa / 60, s * 1.6 + 30, so) + 0.3 * ruidoValor(x / 34, z / 34, so + 1);
  const forca = alto * smoothstep(ONDE[0], ONDE[1], onde) * fora * resto;
  if (forca > 0) {
    const u = lisa / DEGRAU + 0.4 * (ruidoValor(x / 46, z / 46, sf) - 0.5) + 0.17 * n9 + 0.1 * n3;
    const f = u - Math.floor(u);
    // Onde o gigante já manda, a escada que conta é a dele.
    const doGigante = naEscada.forca > forca * emEscada ? { ...naEscada } : null;
    const p = PAREDOES_NOVOS.ligada ? RAMPA_PATAMAR * f + (1 - RAMPA_PATAMAR) * subidaEmEscada(f, 1 - PAREDE, 1, 'comum', emEscada, subidas, x, z) - f : perfil(f, RAMPA_PATAMAR, PAREDE);
    naEscada.forca = forca * emEscada;
    naEscada.falta *= forca * DEGRAU * (1 - RAMPA_PATAMAR) * seco;
    if (doGigante) Object.assign(naEscada, doGigante);
    soma += forca * DEGRAU * (p + CENTRO);
    parede = Math.max(parede, forca * smoothstep(1 - PAREDE - 0.04, 1 - PAREDE + 0.04, f));
  }
  const granito = parede > 0 ? granitoEm(divisa, x, z) : 0;
  soma += (cristas(x, z, sn, 1 / 4.3) - 0.5) * (FINO_PATAMAR * alto * (0.3 + 0.7 * fora) + FINO_PAREDE * parede * (1 - 0.6 * granito));
  if (parede > 0) {
    if (granito > 0) soma += granito * parede * FINO_GRANITO * (cristas(x, z, sn + 7, 1 / 9) - 0.5);
    if (granito < 1) {
      const e = (lisa + soma) / ESTRATO, f = e - Math.floor(e);
      soma += (1 - granito) * parede * FORCA_ESTRATO * ESTRATO * (smoothstep(0.35, 1, f) - f);
    }
  }
  return soma * seco;
}
