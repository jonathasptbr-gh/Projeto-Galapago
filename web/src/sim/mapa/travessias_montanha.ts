/**
 * MA3: as travessias dos rios da montanha — de 2 a 5 rochas de topo chato, de
 * margem a margem, desalinhadas do eixo (PT1b), com vãos que o pulo dela alcança em qualquer
 * fase. Só a regra e o dado: quem põe as pedras é `pedras_montanha`, e quem
 * guiar os pulos lê daqui a ordem e as duas margens.
 */
import type { ColisorMundo } from '../contato';
import { inclinacaoJogoEm } from './altura_jogo';
import { sal } from './campo';
import { AGUA_NO_RAIO, MENOR_CACHOEIRA, baciasDescritasNaArea, type Rio } from './hidrografia';
import { MONTANHA, chaveDaMontanha, guardarMontanha, montanhasNaArea, primeiraMontanha, somaDaMontanha, type Macico } from './montanha';
import { LONGE_DO_RELEVO, aguaFixaEm, baseJogo } from './relevo';
import { distAoSegmento } from '../rng';
import { hipot } from '../vec';
import { hash2 } from './ruido';
import { type AguasDaTrama, type Vau } from './trilhas_montanha';

export interface PedraDaTravessia {
  x: number;
  z: number;
  /** Raio (u) do topo onde ela pousa. */
  raio: number;
  /** Altura (u) do topo. */
  topo: number;
}

export interface Travessia {
  /** Onde ela sai e onde chega, em terra. */
  margens: readonly [readonly [number, number], readonly [number, number]];
  /** As pedras, na ordem da primeira margem à segunda. */
  pedras: PedraDaTravessia[];
}

/** Raio (u) do topo de cada pedra e o maior vão (u) de água entre dois apoios: o pulo parado de um corpo pequeno, com folga. */
export const RAIO_PASSO = 0.48;
export const VAO_PASSO = 0.95;
/** A distância (u) à travessia em que não nasce outra pedra que barre. */
export const LONGE_DO_PASSO = 1.9;
/** Quanto (u) o topo passa da água: o menor e o maior. */
const FORA_DAGUA: readonly [number, number] = [0.22, 0.36];
/** PT1b: quanto (u) a pedra pode sair do eixo, para os lados e ao longo dele, enquanto ficar na água e o vão couber em `VAO_PASSO`. */
const DESVIO_LADO = 0.26;
const DESVIO_AO_LONGO = 0.16;
/** O rio que pede travessia: a menor altura (u) do maciço ali, a menor largura (u), a maior descida (u) da água ao longo de ±2 pontos e a maior encosta (graus) das margens. */
const SOMA_MIN = 3;
const LARGURA_MIN = 3.3;
const CALMO = 0.6;
const MARGEM_GRAUS = 30;
/** A chegada a pé: até quantos u da margem, terra adentro, a encosta de pedra se abre, e até onde o chão se confere, com a maior encosta (graus) nele. */
const CHEGADA = 4;
const CONFERE = 2;
const CHEGADA_GRAUS = 45;
/** O maior degrau (u) entre o topo e a margem. */
const DEGRAU = 0.8;
/** Pontos do rio (2 u cada) entre uma travessia e a seguinte, e a chance de cada lugar que serve. */
const ENTRE = 14;
const CHANCE = 0.7;
const S_TRAVESSIA = 58207;
/** Até onde (u) uma travessia fora do retângulo pedido ainda conta nele. */
const ALCANCE = 6;
/** Duas travessias de rios que se juntam a menos que isto (u) uma da outra: fica a de sorteio maior. */
const SEPARA = 6;

/** A inclinação (graus) do chão liso, cortado pela água e sem a rocha da montanha. */
function inclinacaoLisa(x: number, z: number, semente: number): number {
  const y = (a: number, b: number): number => LONGE_DO_RELEVO.chao(a, b, semente);
  return (Math.atan(hipot(y(x + 0.5, z) - y(x - 0.5, z), y(x, z + 0.5) - y(x, z - 0.5))) * 180) / Math.PI;
}

/** A travessia que cabe no ponto `i` do rio, pelo rio e pelo chão liso: a rocha da montanha se abre para ela (`chegadaDaTravessia`). */
function travessiaNo(r: Rio, i: number, semente: number): Travessia | null {
  const [x, z] = [r.pontos[i * 2], r.pontos[i * 2 + 1]], dx = r.pontos[i * 2 + 2] - r.pontos[i * 2 - 2], dz = r.pontos[i * 2 + 3] - r.pontos[i * 2 - 1], l = hipot(dx, dz) || 1;
  const nx = -dz / l, nz = dx / l;
  // A linha d'água de verdade dos dois lados do eixo.
  const lado = (e: number): number => { let q = 0; while (q < 6 && aguaFixaEm(x + nx * e * q, z + nz * e * q, semente)) q += 0.1; return q; };
  const a = lado(-1), b = lado(1), largura = a + b, agua = aguaFixaEm(x, z, semente);
  if (!agua || largura < LARGURA_MIN) return null;
  const n = Math.max(2, Math.ceil((largura - VAO_PASSO) / (2 * RAIO_PASSO + VAO_PASSO)));
  if (n > 5) return null;
  const vao = (largura - 2 * RAIO_PASSO * n) / (n + 1), topo = agua.nivel + (FORA_DAGUA[0] + FORA_DAGUA[1]) / 2;
  const em = (q: number): [number, number] => [x + nx * q, z + nz * q];
  const margens = [em(-a - 0.35), em(b + 0.35)] as const;
  if (margens.some(([p, q]) => inclinacaoLisa(p, q, semente) > MARGEM_GRAUS || Math.abs(LONGE_DO_RELEVO.chao(p, q, semente) - topo) > DEGRAU || aguaFixaEm(p, q, semente))) return null;
  const h = (q: number): number => hash2(Math.floor(x * 4), Math.floor(z * 4), S_TRAVESSIA + 10 + q), comeca = h(0) < 0.5 ? 1 : -1;
  // Uma para cada lado do eixo, cada uma o seu tanto; se um vão passa do pulo, o desvio encolhe.
  for (let quanto = 1; ; quanto = quanto > 0.1 ? quanto * 0.8 : 0) {
    const pedras = Array.from({ length: n }, (_, k) => {
      const [p, q] = em(-a + vao * (k + 1) + RAIO_PASSO * (2 * k + 1) + quanto * DESVIO_AO_LONGO * (2 * h(3 * k + 1) - 1));
      const lado = quanto * DESVIO_LADO * (0.35 + 0.65 * h(3 * k + 2)) * (k % 2 ? -comeca : comeca);
      return { x: p + (dx / l) * lado, z: q + (dz / l) * lado, raio: RAIO_PASSO, topo: agua.nivel + FORA_DAGUA[0] + (FORA_DAGUA[1] - FORA_DAGUA[0]) * h(3 * k + 3) };
    });
    const apoios = [margens[0], ...pedras.map((p) => [p.x, p.z] as const), margens[1]];
    // Na margem, o apoio começa 0,35 u antes do ponto dela.
    if (!quanto || pedras.every((p) => aguaFixaEm(p.x, p.z, semente)) && apoios.every(([p, q], k) => !k || hipot(p - apoios[k - 1][0], q - apoios[k - 1][1]) - RAIO_PASSO - (k === 1 || k > n ? 0.35 : RAIO_PASSO) <= VAO_PASSO)) return { margens, pedras };
  }
}

/** No chão de verdade se chega a ela a pé, dos dois lados? */
function chegaSe({ margens: [a, b] }: Travessia, semente: number): boolean {
  const l = hipot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
  for (let d = 0; d <= CONFERE; d += 0.4) for (const [x, z] of [[a[0] - ux * d, a[1] - uz * d], [b[0] + ux * d, b[1] + uz * d]]) if (inclinacaoJogoEm(x, z, semente) > (d ? CHEGADA_GRAUS : MARGEM_GRAUS)) return false;
  return true;
}

/** Os lugares de cada rio já descrito, e os que valem no chão de verdade: o rio é da semente e da opção, e some com a memória das bacias. */
const lugares = new WeakMap<Rio, Travessia[]>(), doRio = new WeakMap<Rio, Travessia[]>();

/** Quantos pontos (2 u) abaixo de uma queda a travessia espera: na de 0 u, e a mais a cada tantas unidades de altura. */
const ABAIXO_DA_QUEDA: readonly [number, number] = [2, 4];
/** O poço de uma cachoeira ainda alcança o ponto `i`? */
function noPocoDaQueda(r: Rio, i: number): boolean {
  for (let k = 1; k <= 6 && i - k >= 0; k++) if (r.queda[i - k] > MENOR_CACHOEIRA && k <= ABAIXO_DA_QUEDA[0] + r.queda[i - k] / ABAIXO_DA_QUEDA[1]) return true;
  return false;
}

/** O rio, no ponto `i`, pede travessia? Só do traço dele: o chão ainda pode recusá-la. */
function podeAli(r: Rio, i: number, semente: number, s: number): boolean {
  const x = r.pontos[i * 2], z = r.pontos[i * 2 + 1];
  return !!r.lago && r.lago[i] <= 0.3 && !noPocoDaQueda(r, i) && r.niveis[i - 2] - r.niveis[i + 2] <= CALMO && somaDaMontanha(x, z, semente) > SOMA_MIN && hash2(Math.floor(x), Math.floor(z), s) < CHANCE;
}

const possiveis = new WeakMap<Rio, Array<readonly [number, number, number, number]>>();
/**
 * Distância (u, até `alcance`) a onde uma travessia pode nascer, margem a margem.
 * Sai só do rio: os blocos da montanha de pedra a leem, e a travessia lê o chão com eles.
 */
export function pertoDeTravessia(x: number, z: number, alcance: number, semente: number): number {
  let d = alcance;
  for (const b of baciasDescritasNaArea(x - alcance, z - alcance, x + alcance, z + alcance, semente, baseJogo)) for (const r of b.rios) {
    const c = r.caixa;
    if (!r.lago || c[0] > x + alcance || c[2] < x - alcance || c[1] > z + alcance || c[3] < z - alcance) continue;
    let l = possiveis.get(r);
    if (!l) {
      possiveis.set(r, l = []);
      const s = sal(S_TRAVESSIA, semente);
      for (let i = 3; i < r.niveis.length - 3; i++) if (podeAli(r, i, semente, s)) {
        const px = r.pontos[i * 2], pz = r.pontos[i * 2 + 1], tx = r.pontos[i * 2 + 2] - r.pontos[i * 2 - 2], tz = r.pontos[i * 2 + 3] - r.pontos[i * 2 - 1], q = (r.raios[i] + 1) / (hipot(tx, tz) || 1);
        l.push([px - tz * q, pz + tx * q, px + tz * q, pz - tx * q]);
      }
    }
    for (const t of l) d = Math.min(d, distAoSegmento(x, z, ...t));
  }
  return d;
}

/** Distância (u, até `alcance`) ao corredor de uma travessia: ela e a chegada, `CHEGADA` u terra adentro dos dois lados. Ali não há bloco nem parede da montanha de pedra. */
export function chegadaDaTravessia(x: number, z: number, alcance: number, semente: number): number {
  const longe = alcance + CHEGADA + 1;
  let d = alcance;
  for (const b of baciasDescritasNaArea(x - longe, z - longe, x + longe, z + longe, semente, baseJogo)) for (const r of b.rios) {
    const c = r.caixa;
    if (!r.lago || c[0] > x + longe || c[2] < x - longe || c[1] > z + longe || c[3] < z - longe) continue;
    for (const { margens: [p, q] } of lugaresDoRio(r, semente)) {
      const l = hipot(q[0] - p[0], q[1] - p[1]), ux = (CHEGADA * (q[0] - p[0])) / l, uz = (CHEGADA * (q[1] - p[1])) / l;
      d = Math.min(d, distAoSegmento(x, z, p[0] - ux, p[1] - uz, q[0] + ux, q[1] + uz));
    }
  }
  return d;
}

/** B115: as travessias de um rio, prontas para outra thread: os lugares dele e quais valem no chão de verdade. */
export interface TravessiasDoRio { rio: string; lugares: Travessia[]; valem: number[] }
/** As que outra thread já fez, por montanha e por rio: ficam mesmo quando a bacia sai da memória e volta. */
const prontas = new Map<number, Map<string, TravessiasDoRio>>();
/** O rio pela nascente: o mesmo em toda thread. */
const nomeDoRio = (r: Rio): string => `${r.pontos[0]},${r.pontos[1]}`;
function prontasDo(r: Rio, semente: number): TravessiasDoRio | undefined {
  const nome = nomeDoRio(r);
  // O rio é da montanha em que nasce; o que só passa pela beira de uma está na lista dela.
  for (const m of montanhasNaArea(...r.caixa, semente)) {
    const t = prontas.get(chaveDaMontanha(m, semente))?.get(nome);
    if (t) return t;
  }
  return undefined;
}

/** Algum ponto do rio está no disco de `m`? O canto do retângulo em volta dela já pode ser de outra montanha. */
function noDisco(r: Rio, m: Macico): boolean {
  for (let i = 0; i < r.pontos.length; i += 2) if (hipot(r.pontos[i] - m.x, r.pontos[i + 1] - m.z) < m.raio) return true;
  return false;
}

/** Os rios com lago no maciço `m`, até `R` u do cume. */
export function riosDaMontanha(semente: number, m: Macico, R = m.raio): Rio[] {
  if (!MONTANHA.ligada) return [];
  return baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, semente, baseJogo).flatMap((b) => b.rios.filter((r) => r.lago && noDisco(r, m)));
}

/** Quantos pontos (2 u) de rio em volta do vau não têm queda, o quanto (u) dele a margem fica e o maior degrau (u) dela até a água. */
const SEM_QUEDA = 4;
const DA_MARGEM = 4.4;
const MARGEM_BAIXA = 1.7;
const DE_OUTRA = 8;
/** R49: por onde as trilhas passam os rios, nos trechos mansos e longe das quedas, e um lugar à beira de cada lago do alto. */
export function aguasDaTrama(semente: number, m: Macico): AguasDaTrama {
  const vaus: Vau[] = [], lagos: Array<readonly [number, number]> = [], chao = (x: number, z: number): number => LONGE_DO_RELEVO.chao(x, z, semente);
  for (const r of riosDaMontanha(semente, m, m.trilhas)) {
    /** As duas margens do rio no ponto `i`, a `d` u da água. */
    const lados = (i: number, d: number): Vau => {
      const x = r.pontos[i * 2], z = r.pontos[i * 2 + 1], tx = r.pontos[i * 2 + 2] - r.pontos[i * 2 - 2], tz = r.pontos[i * 2 + 3] - r.pontos[i * 2 - 1], q = (r.raios[i] * AGUA_NO_RAIO + d) / (hipot(tx, tz) || 1);
      return [x - tz * q, z + tx * q, x + tz * q, z - tx * q];
    };
    let entra = -1;
    for (let i = 3; i < r.niveis.length - 3; i++) {
      if (r.lago![i] === 1) { if (entra < 0) entra = i; continue; }
      if (entra >= 0) {
        // Do lado em que a margem é mais baixa.
        const [ax, az, bx, bz] = lados((entra + i - 1) >> 1, DA_MARGEM);
        lagos.push(chao(ax, az) <= chao(bx, bz) ? [ax, az] : [bx, bz]);
        entra = -1;
      }
      if (r.lago![i] > 0.3 || r.niveis[i - 2] - r.niveis[i + 2] > CALMO || noPocoDaQueda(r, i) || r.queda.slice(Math.max(0, i - SEM_QUEDA), i + SEM_QUEDA).some((h) => h > MENOR_CACHOEIRA)) continue;
      const v = lados(i, DA_MARGEM), [x, z] = [r.pontos[i * 2], r.pontos[i * 2 + 1]];
      // O rio desce muito além da montanha; e a queda pode ser de outro rio, que se junta a este.
      if (hipot(x - m.x, z - m.z) > m.trilhas || LONGE_DO_RELEVO.quedas(x - DE_OUTRA, z - DE_OUTRA, x + DE_OUTRA, z + DE_OUTRA, semente).some((q) => hipot(q.linha[0][0] - x, q.linha[0][1] - z) < DE_OUTRA)) continue;
      if (Math.max(Math.abs(chao(v[0], v[1]) - r.niveis[i]), Math.abs(chao(v[2], v[3]) - r.niveis[i])) < MARGEM_BAIXA) vaus.push(v);
    }
  }
  return { vaus, lagos };
}

/** As travessias de cada rio da montanha: segundos na primeira vez, porque cada chegada levanta as pedras em volta dela. */
export const travessiasProntas = (semente: number, m = primeiraMontanha(semente)): TravessiasDoRio[] => riosDaMontanha(semente, m).map((r) => {
  const valem = travessiasDoRio(r, semente), todos = lugaresDoRio(r, semente);
  return { rio: nomeDoRio(r), lugares: todos, valem: valem.map((t) => todos.indexOf(t)) };
});

/** As travessias da montanha, de outra thread, já chegaram? */
export const temTravessias = (semente: number, m = primeiraMontanha(semente)): boolean => prontas.has(chaveDaMontanha(m, semente));

/** Guarda as travessias que outra thread já fez: aqui elas não se refazem. */
export function receberTravessias(semente: number, lista: readonly TravessiasDoRio[], m = primeiraMontanha(semente)): void {
  const chave = chaveDaMontanha(m, semente);
  guardarMontanha(prontas, chave, prontas.get(chave) ?? new Map(lista.map((t) => [t.rio, t])));
}

function travessiasDoRio(r: Rio, semente: number): Travessia[] {
  let lista = doRio.get(r);
  if (lista) return lista;
  const feitas = prontasDo(r, semente), todos = lugaresDoRio(r, semente);
  doRio.set(r, lista = feitas ? feitas.valem.map((i) => todos[i]) : todos.filter((t) => chegaSe(t, semente)));
  return lista;
}

function lugaresDoRio(r: Rio, semente: number): Travessia[] {
  let lista = lugares.get(r);
  if (lista) return lista;
  const feitas = prontasDo(r, semente);
  if (feitas) {
    lugares.set(r, feitas.lugares);
    return feitas.lugares;
  }
  lugares.set(r, lista = []);
  const n = r.niveis.length - 1, s = sal(S_TRAVESSIA, semente);
  for (let i = 3; r.lago && i < n - 2; i++) {
    if (!podeAli(r, i, semente, s)) continue;
    const t = travessiaNo(r, i, semente);
    if (t) { lista.push(t); i += ENTRE; }
  }
  return lista;
}

function perto(a: Travessia, b: Travessia): boolean {
  return a.pedras.some((p) => b.pedras.some((q) => hipot(p.x - q.x, p.z - q.z) < SEPARA));
}

function sorteio(t: Travessia): number {
  return hash2(Math.floor(t.pedras[0].x * 16), Math.floor(t.pedras[0].z * 16), S_TRAVESSIA + 1);
}

/** As travessias com alguma parte a menos de `ALCANCE` do retângulo; vazia com a opção desligada. */
export function travessiasNaArea(x0: number, z0: number, x1: number, z1: number, semente: number): Travessia[] {
  if (!montanhasNaArea(x0, z0, x1, z1, semente).length) return [];
  // As vizinhas entram na busca além do alcance: a disputa sai igual em qualquer janela.
  const longe = ALCANCE + SEPARA, achadas: Travessia[] = [];
  for (const b of baciasDescritasNaArea(x0 - longe, z0 - longe, x1 + longe, z1 + longe, semente, baseJogo)) for (const r of b.rios) {
    const c = r.caixa;
    if (r.lago && c[0] <= x1 + longe && c[2] >= x0 - longe && c[1] <= z1 + longe && c[3] >= z0 - longe) achadas.push(...travessiasDoRio(r, semente));
  }
  return achadas.filter((t) => t.pedras.some((p) => p.x > x0 - ALCANCE && p.x < x1 + ALCANCE && p.z > z0 - ALCANCE && p.z < z1 + ALCANCE)
    && !achadas.some((v) => v !== t && sorteio(v) > sorteio(t) && perto(t, v)));
}

/** Todas as travessias da montanha `m`. */
export function travessiasDaMontanha(semente: number, m = primeiraMontanha(semente)): Travessia[] {
  const R = m.raio;
  return travessiasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, semente);
}

/** As travessias cuja primeira pedra está no chunk de canto (x, z) e lado `lado`, como o corpo as lê: cada uma sai de um chunk só. */
export function colisoresDasTravessias(x: number, z: number, lado: number, semente: number): ColisorMundo[] {
  return travessiasNaArea(x, z, x + lado, z + lado, semente)
    .filter(({ pedras: [p] }) => p.x >= x && p.x < x + lado && p.z >= z && p.z < z + lado)
    .map(({ margens: [a, b], pedras }) => ({
      tipo: 'travessia', ax: a[0], az: a[1], bx: b[0], bz: b[1], raio: RAIO_PASSO, altura: 0, passos: pedras.map((p) => ({ x: p.x, z: p.z, topo: p.topo })),
    }));
}
