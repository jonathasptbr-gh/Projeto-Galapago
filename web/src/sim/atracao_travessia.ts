/**
 * PT1: a atração da travessia. O traço do dedo é impreciso: se ele atravessa
 * a água, de terra a terra, perto de uma travessia de pedras ou de um
 * tronco-ponte, o trecho molhado da rota encaixa na linha dela, e dali em
 * diante a regra de aderir é a de sempre (`aderePonte`, `rumoNaTravessia`).
 * O traço longe, ao longo do rio ou que acaba na água fica como está. Puro.
 */
import { type Colisor, distanciaAoEixo } from './contato';
import { clamp01 } from './rng';
import { BEIRA_MOLHADA_M, aoLongo, eMargem, pedraEm } from './travessia';
import { arcosPontos, pontoEm } from './trajetoria';
import { type Vec2, add, distance, lerp, mul, normalized, sub } from './vec';

/** Quão longe da linha (m) o traço ainda é puxado: a média do trecho molhado, e cada ponta dele até a da travessia. */
export const ATRAI_MEDIA_M = 2.5;
export const ATRAI_PONTA_M = 5;
/** Com o dedo ainda na água, a média que basta para esperar: o traço que entra longe pode chegar às pedras. */
const ESPERA_MEDIA_M = 3.75;
/** Quanto os limites crescem depois de a rota já passar pela linha: o fim do traço não a tira do meio das pedras. */
const SEGURA = 1.5;
/** Quanto (m) o traço pode sobrar além da ponta do tronco e a menor parte do trecho molhado que ele cobre ao longo dele. */
const SOBRA_TRONCO_M = 1;
const COBRE_TRONCO = 0.6;
/** O seco (m) no meio do rio que não parte o trecho molhado em dois: a croa, a pedra à flor da água. */
const CROA_M = 2;
/** Quanto (m) terra adentro da margem ela pode dar a volta para não molhar as patas na beira. */
const RECUOS_M = [0, 0.5, 1, 1.5, 2];
/** A que distância (m) da água ela espera o dedo, e a folga dela no caminho por terra até a margem. */
export const ESPERA_M = 0.8;
const FOLGA_BEIRA_M = 0.3;
/** Passo (m) da leitura do traço. */
const PASSO_M = 0.15;

export interface Atraida {
  rota: Vec2[];
  /** Onde cada encaixe sai do traço (arco, px): o traço que cresce repete os mesmos. */
  cortes: number[];
  /** O traço que ainda cresce está no meio da água, perto de uma linha: o arco (px) em que ele deixa a terra, ou `null`. */
  espera: number | null;
}

/** De onde a onde (px, ao longo dele) o tronco passa sobre a água, lida ao lado dele: em cima, ela não conta. */
function aguaSob(t: Colisor, naAgua: (p: Vec2) => boolean, px: number): [number, number] | null {
  const L = distance(t.a, t.b), n = Math.ceil(L / (PASSO_M * px)), u = normalized(sub(t.b, t.a)), lado = mul({ x: -u.y, y: u.x }, t.raio + 0.3 * px);
  let de = Infinity, ate = -Infinity;
  for (let k = 0; k <= n; k++) {
    const p = lerp(t.a, t.b, k / n);
    if (!naAgua(add(p, lado)) && !naAgua(sub(p, lado))) continue;
    de = Math.min(de, (L * k) / n);
    ate = Math.max(ate, (L * k) / n);
  }
  return ate < de ? null : [de, ate];
}

/** O trecho molhado `i..j` das amostras segue a linha `t`? Devolve a média da distância a ela e os pontos por onde passar. */
function encaixe(t: Colisor, naAgua: (p: Vec2) => boolean, ps: readonly Vec2[], i: number, j: number, fim: boolean, px: number, folga: number): { media: number; por: Vec2[] } | null {
  const L = distance(t.a, t.b), a = ps[i], b = ps[j], perto = (p: Vec2, q: Vec2): boolean => distance(p, q) <= folga;
  let media = 0;
  for (let k = i; k <= j; k++) {
    const d = distanciaAoEixo(ps[k], t);
    if (d > folga) return null;
    media += d / (j - i + 1);
  }
  if (media > (fim ? ATRAI_MEDIA_M : ESPERA_MEDIA_M) * (folga / ATRAI_PONTA_M)) return null;
  if (t.passos) {
    const n = t.passos.length + 1, de = pedraEm(a, t) || (distance(a, t.a) < distance(a, t.b) ? 0 : n), ate = fim ? (distance(b, t.a) < distance(b, t.b) ? 0 : n) : de === 0 ? n : 0;
    const apoios = [t.a, ...t.passos, t.b];
    if (de === ate || (eMargem(t, de) && !perto(a, apoios[de])) || (fim && !perto(b, apoios[ate]))) return null;
    return { media, por: de < ate ? apoios.slice(de, ate + 1) : apoios.slice(ate, de + 1).reverse() };
  }
  const qa = aoLongo(a, t), qb = aoLongo(b, t), sobra = SOBRA_TRONCO_M * px;
  if (Math.min(qa, qb) < -sobra || Math.max(qa, qb) > L + sobra || Math.abs(qa - qb) < COBRE_TRONCO * distance(a, b)) return null;
  const agua = aguaSob(t, naAgua, px);
  if (!agua) return null;
  const em = (q: number): Vec2 => lerp(t.a, t.b, clamp01(q / L));
  // Entra e sai dele em terra, mesmo que o traço corte só o meio do tronco em diagonal.
  const seco = PASSO_M * 2 * px, de = Math.min(qa, qb, agua[0] - seco), ate = Math.max(qa, qb, agua[1] + seco), por = [em(de), em(ate)];
  if (qa > qb) por.reverse();
  // Quem só molha a pata volta à margem de que saiu: entre ele e a outra ponta do tronco há o rio.
  const mesmaMargem = (p: Vec2, q: Vec2): boolean => [0.25, 0.5, 0.75].filter((u) => naAgua(lerp(p, q, u))).length < 2;
  return perto(a, por[0]) && mesmaMargem(a, por[0]) && (!fim || (perto(b, por[1]) && mesmaMargem(b, por[1]))) ? { media, por } : null;
}

export interface Andada {
  /** Até onde (arco, px) ela já andou, que não muda mais. */
  vai: number;
  /** Os cortes da vez passada, do mesmo traço. */
  cortes: readonly number[];
  /** Ela está em cima de uma das linhas? */
  emCima: boolean;
}

/**
 * A rota com cada travessia da água encaixada na linha mais perto dela, se ela
 * consegue andar (`passa`) do traço até a linha e de volta.
 */
export function atrair(rota: Vec2[], linhas: readonly Colisor[], naAgua: (p: Vec2) => boolean, passa: (p: Vec2, q: Vec2) => boolean, { vai, cortes, emCima }: Andada, px: number): Atraida {
  const out: Atraida = { rota, cortes: [], espera: null };
  const folga = ATRAI_PONTA_M * px * (cortes.length || emCima ? SEGURA : 1);
  const perto = linhas.filter((t) => rota.some((p, i) => i > 0 && segmentoPerto(rota[i - 1], p, t, folga)));
  if (!perto.length) return out;
  const molhado = (p: Vec2): boolean => naAgua(p) || perto.some((t) => distanciaAoEixo(p, t) <= t.raio || (t.passos && pedraEm(p, t) > 0));
  const arcos = arcosPontos(rota), total = arcos[arcos.length - 1], passo = PASSO_M * px, n = Math.max(1, Math.ceil(total / passo));
  const ps: Vec2[] = [], ss: number[] = [];
  for (let k = 0; k <= n; k++) {
    ss.push((total * k) / n);
    ps.push(pontoEm(rota, ss[k])!);
  }
  const agua = ps.map((p) => perto.some((t) => distanciaAoEixo(p, t) <= folga + t.raio) && molhado(p));
  const croa = Math.round((CROA_M * px) / (total / n || 1));
  for (let i = 1, ult = -1; i <= n; i++) {
    if (!agua[i]) continue;
    // O traço que ainda está na água depois da croa não desfaz a travessia já feita: a emenda espera a outra margem.
    if (ult >= 0 && i - ult <= croa && !agua.every((x, k) => k < i || x)) agua.fill(true, ult, i);
    ult = i;
  }
  const nova: Vec2[] = [];
  let desde = 0, anda = 0; // de onde o traço segue, e quanto a rota nova já tem
  const copia = (ate: number): void => {
    nova.push(pontoEm(rota, desde)!, ...rota.filter((_, i) => arcos[i] > desde + 0.01 && arcos[i] < ate - 0.01), pontoEm(rota, ate)!);
    anda = arcosPontos(nova)[nova.length - 1];
  };
  for (let i = 0; i <= n; i++) {
    if (!agua[i]) continue;
    let j = i;
    while (j < n && agua[j + 1]) j++;
    const antes = i > 0 ? i - 1 : 0, fim = j < n, depois = fim ? j + 1 : n;
    // sai de terra firme ou de cima de uma das pedras
    const melhor = i === 0 && !perto.some((t) => t.passos && pedraEm(ps[0], t)) ? null : perto
      .filter((t) => i > 0 || (t.passos && pedraEm(ps[0], t) > 0))
      .map((t) => encaixe(t, naAgua, ps, antes, depois, fim, px, cortes[out.cortes.length] === undefined && !emCima ? ATRAI_PONTA_M * px : folga)).reduce((m, e) => (e && (!m || e.media < m.media) ? e : m), null);
    i = j;
    if (!melhor || ss[antes] < desde) continue;
    // Ela já entrou na água por ali: segue a nado, sem voltar à margem.
    if (cortes[out.cortes.length] === undefined && !emCima && (antes > 0 || !agua[0]) && vai > anda + ss[antes] - desde + BEIRA_MOLHADA_M * px) continue;
    if (!fim) {
      if (antes > 0 || !agua[0]) out.espera = anda + ss[antes] - desde;
      continue;
    }
    // Em diagonal até a margem da travessia, e dela de volta ao traço, por terra.
    const seco = (p: Vec2, q: Vec2): boolean => [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].every((u) => !naAgua(lerp(p, q, u)));
    const vale = (p: Vec2, q: Vec2): boolean => seco(p, q) && passa(p, q);
    const a = melhor.por[0], b = melhor.por[melhor.por.length - 1], desvio = distance(ps[antes], a), volta = distance(ps[depois], b), eixo = normalized(sub(b, a));
    /** O ponto por onde ir de `p` à margem `m` sem pisar na água, terra adentro no rumo `e`; `null` se nenhum serve. */
    const porTerra = (p: Vec2, m: Vec2, e: number): Vec2 | null => {
      const folga = mul(eixo, -e * FOLGA_BEIRA_M * px), em = RECUOS_M.map((r) => add(m, mul(eixo, e * r * px))).filter((q) => !naAgua(q) && vale(p, q) && vale(q, m));
      return em.find((q) => seco(add(p, folga), add(q, folga))) ?? em[em.length - 1] ?? null;
    };
    const cedo = Math.max(desde, ss[antes] - desvio, Math.min(ss[antes], desde + vai - anda)), tarde = Math.min(total, ss[depois] + volta);
    /** De onde do traço (arco) sai o desvio, e por que ponto; sem caminho seco, o reto da beira, se ela passa. */
    const ligar = (arcosDele: readonly number[], m: Vec2, e: number): { s: number; q: Vec2 } | null => {
      for (const s of arcosDele) {
        const q = porTerra(pontoEm(rota, s)!, m, e);
        if (q) return { s, q };
      }
      const s = arcosDele[arcosDele.length - 1];
      return passa(pontoEm(rota, s)!, m) ? { s, q: m } : null;
    };
    const guardado = cortes[out.cortes.length], preso = guardado !== undefined || emCima;
    const fixo = guardado === undefined ? ss[antes] : Math.max(desde, Math.min(ss[antes], desde + guardado - anda));
    const entra = ligar(preso ? [fixo] : [cedo, (cedo + ss[antes]) / 2, ss[antes]], a, -1) ?? (preso ? { s: fixo, q: a } : null);
    const sai = ligar([tarde, (tarde + ss[depois]) / 2, ss[depois]], b, 1) ?? (preso ? { s: ss[depois], q: b } : null);
    if (!entra || !sai) continue;
    out.cortes.push(anda + entra.s - desde);
    copia(entra.s);
    nova.push({ ...entra.q }, ...melhor.por.map((p) => ({ ...p })), { ...sai.q });
    desde = sai.s;
    anda = arcosPontos(nova)[nova.length - 1] + distance(nova[nova.length - 1], pontoEm(rota, desde)!);
  }
  if (!out.cortes.length) return out;
  copia(total);
  out.rota = nova.filter((p, i) => i === 0 || distance(p, nova[i - 1]) > 0.5);
  return out;
}

/** O segmento p→q passa a até `folga` do eixo de `t`? */
function segmentoPerto(p: Vec2, q: Vec2, t: Colisor, folga: number): boolean {
  const L = distance(p, q), n = Math.max(1, Math.ceil(L / folga));
  const u = L > 0 ? mul(normalized(sub(q, p)), L / n) : { x: 0, y: 0 };
  for (let k = 0; k <= n; k++) if (distanciaAoEixo(add(p, mul(u, k)), t) <= folga * 1.5 + t.raio) return true;
  return false;
}
