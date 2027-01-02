/**
 * R48: o traçado da água numa queda a prumo, em dados: a borda, os fios que
 * caem dela, onde cada um toca a pedra e o poço, e a malha que os desenha. Quem
 * muda o caminho da água muda só `tracoDaQueda`. Puro; o Worker o faz por chunk.
 */
import { distAoSegmento } from '../rng';
import { sal } from './campo';
import { COM_DEGRAUS } from './blocos_queda';
import { cachoeirasNaArea, type Cachoeira } from './cachoeiras';
import { pedraEm } from './montanha_pedra';
import { LONGE_DO_RELEVO, aguaFixaEm } from './relevo';
import { clamp01, hash2 } from './ruido';

/** Um ponto do caminho da água: quanto (s) depois da borda ela chega ali, a parte da altura já caída, a meia largura (u) da folha, a normal, se corre sobre a pedra e quanto (u) falta dali à beira da folha ou ao rasgo mais perto. A normal e `toca` (0 a 1, o quanto encosta na pedra) mudam aos poucos entre vizinhos: são do desenho. */
export interface PontoDoFio { x: number; y: number; z: number; t: number; cai: number; meia: number; nx: number; ny: number; nz: number; pedra: number; toca: number; beira: number }
/**
 * Uma folha de água, da borda ao poço, com o quanto ela tem de corpo. Ela é feita de colunas, de um lado (`v` = -1) ao outro (1), e cada uma
 * acha o próprio caminho na pedra; todas têm o mesmo número de pontos. `rasgo[i][j]`: entre as colunas `i` e `i + 1` a água se separou no ponto `j`.
 */
export interface FioDaQueda { colunas: { v: number; pontos: PontoDoFio[] }[]; rasgo: boolean[][]; volume: number }
/** Onde a água bate, na pedra de um degrau ou no poço: a força vai de 0 a 1, e `parte` é o quanto da folha cai ali. */
export interface Batida { x: number; y: number; z: number; meia: number; forca: number; parte: number; noPoco: boolean }
export interface TracoDaQueda {
  /** O meio da água na borda, para onde ela vai (unitário) e a meia largura (u) dela. */
  borda: { x: number; z: number; dx: number; dz: number; meia: number };
  /** Onde ela larga a pedra, de um lado ao outro da borda: a quantos u do meio, a quantos u da borda e a altura (u). */
  labio: { lado: number; ao: number; y: number }[];
  /** A água sai apertada entre as rochas (`passaApertado`): na borda ela não recua dos lados. */
  aperta: boolean;
  topo: number;
  baixo: number;
  fios: FioDaQueda[];
  batidas: Batida[];
}

const S = 94111;
export const G = 9.8;
/** Entre que distâncias (u da borda do nível) se procura a quina da laje de onde a água larga, e o passo (u). */
const QUINA: readonly [number, number] = [0.2, 1];
const PASSO_DA_QUINA = 0.05;
/** Quanto (u) a lâmina desce até a quina, ao menos e ao mais, e de quantos u antes dela. */
const DOBRA: readonly [number, number] = [0.07, 0.28];
const DOBRA_DE = 0.55;
/** Quanto (u) antes da quina a folha já corre, por baixo da soleira. */
const ANTES_DA_QUINA = 0.3;
/** Quanto (u) a água corre acima da pedra, e o passo (s) da conta. */
const FILME = 0.06;
const PASSO = 0.02;
/** A queda (u/u) da pedra em que a água já não para: desliza por ela; e a subida (u) que ela ainda vence em cima da pedra. */
const DESLIZA = 1.5;
const VENCE = 0.25;
/** Duas colunas vizinhas a mais que isto (u) uma da outra se separam: a pedra partiu a folha. E até que distância (u) se procura onde. */
const ROMPE = 0.4;
const RASGO = 0.05;
/** Quantas linhas uma coluna pode vir atrasada da vizinha no mesmo caminho. */
const ATRASO = 2;
/** Quanto (u) além do rasgo a folha já se desfia. */
const DESFIA = 0.15;
/** Até quantos u de lado a folha passa aos poucos de solta a encostada na pedra. */
const PASSA = 0.5;
/** Quanto (u) a pedra pode passar da folha entre duas colunas antes de nascer outra no meio, e com quantas a folha já não ganha mais. */
const ENTRA = 0.02;
const COLUNAS = 30;
/** De quanto em quanto (u de caminho) a folha ganha uma linha. */
const LINHA = 0.36;
const LOGO = 0.18;
/** Largura (u) de cada tira da folha, e quantas no máximo antes de a pedra pedir mais. */
const TIRA = 0.42;
const TIRAS = 9;
const colunasDe = (meia: number): number => Math.max(3, Math.min(TIRAS, Math.ceil((2 * meia) / TIRA))) + 1;
/** Até onde (u) se procura a beira da água, para cada lado. */
const MEIA_MAX = 4;

/** Um instante de uma coluna de água, no eixo da queda, e onde ela bate num degrau depois de `solto` s no ar. */
interface Passo { ao: number; l: number; y: number; t: number; vx: number; vy: number; pedra: number; u: number; desvio: number }
interface Bate { ao: number; l: number; y: number; solto: number }
interface Caminho { v: number; passos: Passo[]; bate: Bate[]; noPoco: boolean; amostra: Float64Array }
const fimDe = (c: Pick<Caminho, 'passos'>): Passo => c.passos[c.passos.length - 1];
/** Onde a coluna está depois de `u`. */
function noPasso(c: Pick<Caminho, 'passos'>, u: number): Passo {
  let a = 0, b = c.passos.length - 1;
  if (u >= c.passos[b].u) return c.passos[b];
  while (b - a > 1) { const m = (a + b) >> 1; if (c.passos[m].u <= u) a = m; else b = m; }
  const p = c.passos[a], q = c.passos[b], k = clamp01((u - p.u) / (q.u - p.u || 1)), e = (de: number, ate: number): number => de + (ate - de) * k;
  return { ao: e(p.ao, q.ao), l: e(p.l, q.l), y: e(p.y, q.y), t: e(p.t, q.t), vx: e(p.vx, q.vx), vy: e(p.vy, q.vy), pedra: k < 0.5 ? p.pedra : q.pedra, u, desvio: e(p.desvio, q.desvio) };
}
/** Os pontos de um caminho em fila, `CANAIS` de cada um: ao, y, lado e o quanto a pedra o desviou. */
const CANAIS = 4;
const emFila = (pontos: readonly Passo[]): Float64Array => Float64Array.from(pontos.flatMap((k) => [k.ao, k.y, k.l, k.desvio]));
/** Quanto (u) o ponto `j` de `a` está do caminho `b`, a até `perto` pontos dali: quem vem pelo mesmo caminho, só atrasado, não se separou. Até `basta` (u), não se procura mais perto. */
function doCaminho(a: Float64Array, b: Float64Array, j: number, perto: number, basta: number): number {
  const i = Math.min(CANAIS * j, a.length - CANAIS), m = Math.min(CANAIS * j, b.length - CANAIS);
  let d = Math.max(Math.hypot(a[i] - b[m], a[i + 1] - b[m + 1]), Math.abs(a[i + 3] - b[m + 3]));
  for (let k = Math.max(0, j - perto); k < j + perto && d > basta; k++) {
    const q = Math.min(CANAIS * k, b.length - CANAIS), r = Math.min(q + CANAIS, b.length - CANAIS);
    d = Math.min(d, Math.max(distAoSegmento(a[i], a[i + 1], b[q], b[q + 1], b[r], b[r + 1]), Math.abs(a[i + 3] - b[q + 3])));
  }
  return d;
}
/** A lâmina sobre a soleira: plana, dobra até a quina e, além dela, já cai. */
const naDobra = (ao: number, q: { ao: number; y: number }, topo: number): number => topo + 0.03 - (topo + 0.03 - q.y) * Math.max(0, (ao - q.ao) / DOBRA_DE + 1) ** 2;

/** A água na borda de `q`: o meio (u do eixo) e a meia largura dela, os dois níveis e o ponto a `ao` u da borda e `lado` u do eixo; `null` se ela não chega lá. A folha e a lâmina (`margem_chunk`) leem a mesma. */
export function bordaDaQueda(q: Cachoeira, semente: number): { em: (ao: number, lado: number) => [number, number]; dx: number; dz: number; topo: number; baixo: number; meio: number; w: number } | null {
  const [bx, bz] = q.linha[0], [cx, cz] = q.linha[1], l = Math.hypot(cx - bx, cz - bz) || 1, dx = (cx - bx) / l, dz = (cz - bz) / l;
  const em = (ao: number, lado: number): [number, number] => [bx + dx * ao - dz * lado, bz + dz * ao + dx * lado];
  const nivel = (ao: number, lado: number): number | null => aguaFixaEm(...em(ao, lado), semente)?.nivel ?? null;
  const topo = nivel(-0.1, 0) ?? nivel(-0.35, 0), baixo = nivel(1.4, 0) ?? nivel(2, 0);
  if (topo === null || baixo === null || topo - baixo < 0.5) return null;
  const lado = (s: number): number => { let w = 0; while (w < MEIA_MAX && nivel(-0.3, s * (w + 0.1)) !== null) w += 0.1; return w; };
  const wa = lado(-1), wb = lado(1);
  return { em, dx, dz, topo, baixo, meio: (wb - wa) / 2, w: Math.min((wa + wb) / 2 - 0.05, q.aperta ? q.meia[0] : MEIA_MAX) };
}

/** O traçado da queda `q`; `null` se a água não chega a ela. */
export function tracoDaQueda(q: Cachoeira, semente: number): TracoDaQueda | null {
  const borda = bordaDaQueda(q, semente);
  if (!borda) return null;
  const { em, topo, baixo, meio, w } = borda, [bx, bz] = q.linha[0], { dx, dz } = borda, alto = topo - baixo;
  const s0 = sal(S, semente), h = (k: number): number => hash2(Math.floor(bx * 8) + 131 * k, Math.floor(bz * 8), s0);
  const pedra = (ao: number, lado: number): number => pedraEm(...em(ao, lado), semente, LONGE_DO_RELEVO).alto;
  // A quina da laje que está ali, ou da vizinha que avança mais: entre as duas a folha não corta canto.
  const quina = (l: number): { ao: number; y: number } => {
    let ao = 0, y = -Infinity;
    for (const p of [l - 0.2, l, l + 0.2]) for (let d = QUINA[1]; d > QUINA[0]; d -= PASSO_DA_QUINA) {
      const alto = pedra(d, p);
      if (alto < topo - 0.5) continue;
      // Fina: colunas vizinhas largam juntas.
      let fora = d + PASSO_DA_QUINA;
      for (let k = 0; k < 3; k++) { const m = (d + fora) / 2; if (pedra(m, p) < topo - 0.5) fora = m; else d = m; }
      ao = Math.max(ao, fora);
      y = Math.max(y, alto);
      break;
    }
    return { ao: ao || 0.5 * (QUINA[0] + QUINA[1]), y: topo - Math.max(DOBRA[0], Math.min(DOBRA[1], topo - y - FILME)) };
  };

  // Onde o rio passa apertado, um fio só, grosso, que sai longe da pedra, e um véu mais aberto por fora dele. A média abre-se
  // em dois fios largos, um para cada lado dos degraus, e um fino, devagar, para bater neles e não passar pela frente; a pequena cai inteira.
  const e = h(0) < 0.5 ? -1 : 1, partes: { a: number; meia0: number; meia1: number; v0: number; volume: number; veu?: true }[] = q.aperta
    ? [{ a: 0, meia0: w, meia1: 1.32 * w, v0: 2.1, volume: 1 }, { a: 0, meia0: 0.83 * w, meia1: 1.7 * w, v0: 2.35, volume: 1.2, veu: true }]
    : q.alto >= COM_DEGRAUS ? [{ a: e * 0.36 * w, meia0: 0.4 * w, meia1: 0.46 * w, v0: 0.85, volume: 0.8 }, { a: -e * 0.64 * w, meia0: 0.33 * w, meia1: 0.37 * w, v0: 0.85, volume: 0.8 }, { a: -e * 0.2 * w, meia0: 0.15 * w, meia1: 0.2 * w, v0: 0.85, volume: 0.6 }]
    : [{ a: 0, meia0: w, meia1: 0.96 * w, v0: 1.25, volume: 0.35 + 0.1 * alto }];
  // Dali em diante, sobre uma pedra do rio, a água já não é da queda.
  const acaba = 3 + 0.35 * alto;
  const fios: FioDaQueda[] = [], batidas: Batida[] = [], passo = Math.max(LINHA, alto / 26);

  /** O caminho de uma coluna da folha: cada instante, até o poço ou até a pedra que a segura, e onde ela bate num degrau. `u` só cresce: o quanto ela desceu e andou. */
  const descer = (p: (typeof partes)[number], v: number): Caminho => {
    const passos: Passo[] = [], bate: Bate[] = [], meiaEm = (y: number): number => p.meia0 + (p.meia1 - p.meia0) * clamp01((topo - y) / alto);
    let l = meio + p.a + v * p.meia0, t = 0, vx = p.v0, vy = 0, solto = 0, noAr = true, desvio = 0, piso = Infinity;
    const q = quina(l), chao = (ao: number, lado: number): number => Math.max(pedra(ao, lado), pedra(ao - 0.05, lado)) + FILME;
    let ao = q.ao - ANTES_DA_QUINA, y = topo;
    const ponha = (): void => { passos.push({ ao, l, y, t, vx, vy, pedra: noAr ? 0 : 1, u: 0, desvio }); };
    for (; ao < q.ao; ao += vx * PASSO, t += PASSO) { y = naDobra(ao, q, topo) - 0.01; ponha(); }
    ponha();
    while (y > baixo - 0.12 && ao < acaba && t < 8) {
      const antes = y, para = ao + vx * PASSO, abre = meio + p.a + v * meiaEm(y) + desvio;
      t += PASSO;
      // Ela se abre para os lados até onde a pedra deixa.
      let c = chao(para, abre);
      if (abre !== l && c > y) {
        const reto = chao(para, l);
        if (reto <= y) c = reto; else l = abre;
      } else l = abre;
      const laje = c > baixo + 0.25;
      if (noAr) {
        vy -= G * PASSO;
        y += vy * PASSO;
        solto += PASSO;
        // De frente para uma face da pedra ela não avança: escorre rente a ela.
        const face = laje && antes < c, aqui = face ? chao(ao, l) : c;
        if (!face) ao = para;
        if (aqui > baixo + 0.25 && y < aqui) {
          y = Math.min(antes, aqui);
          const plana = (aqui - chao(ao + 0.1, l)) / 0.1 < DESLIZA;
          if (plana || face) {
            // Só roçando numa face ela não quebra nem ganha impulso.
            if (plana && solto > 0.3) bate.push({ ao, l, y: aqui - FILME, solto });
            if (plana) vx = p.meia0 < 0.45 ? 1.9 : 1.1;
            vy = 0; noAr = false; solto = 0; piso = Math.min(piso, y);
          } else vx = Math.max(vx, 0.3);
        }
      } else {
        // Diante de uma pedra mais alta que o degrau ela desvia para o lado mais perto; sem saída, acaba ali.
        if (laje && c > piso + VENCE) {
          const lado = [0.05, -0.05, 0.1, -0.1, 0.15, -0.15, 0.2, -0.2].find((d) => chao(para, l + d) <= piso + VENCE);
          if (lado === undefined) break;
          l += lado;
          desvio += lado;
          continue;
        }
        ao = para;
        if (laje && c > y - 0.12) { y = c; piso = Math.min(piso, y); }
        else { noAr = true; solto = 0; }
      }
      ponha();
    }
    fimDe({ passos }).y = Math.max(y, baixo - 0.12);
    // Atrás da parte mais alta da pedra a água empoça na altura dela.
    for (let i = passos.length - 2; i >= 0; i--) passos[i].y = Math.max(passos[i].y, passos[i + 1].y);
    for (let i = 1; i < passos.length; i++) { const a = passos[i - 1], b = passos[i]; b.u = a.u + a.y - b.y + b.ao - a.ao + Math.abs(b.desvio - a.desvio); }
    // Para comparar colunas: onde ela está a cada meia linha.
    const n = Math.ceil((2 * fimDe({ passos }).u) / passo) + 1, amostra = emFila(Array.from({ length: n }, (_, j) => noPasso({ passos }, 0.5 * passo * j)));
    return { v, passos, bate, noPoco: y < baixo + 0.25, amostra };
  };
  /** O mais que (u) uma coluna se afasta do caminho da outra. */
  const longe = ({ amostra: a }: Caminho, { amostra: b }: Caminho): number => {
    let d = 0;
    for (let j = 0; CANAIS * j < Math.max(a.length, b.length); j++) { d = Math.max(d, doCaminho(a, b, j, 2 * ATRASO, d)); d = Math.max(d, doCaminho(b, a, j, 2 * ATRASO, d)); }
    return d;
  };
  /** Quanto (u) a pedra passa da folha a meio caminho das duas colunas, onde ela está inteira. */
  const entra = ({ amostra: a }: Caminho, { amostra: b }: Caminho): number => {
    let d = -Infinity;
    for (let i = 0; i < Math.min(a.length, b.length); i += CANAIS) {
      const y = (a[i + 1] + b[i + 1]) / 2;
      if (y > baixo + 0.1 && Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1]) < ROMPE) d = Math.max(d, pedra((a[i] + b[i]) / 2, (a[i + 2] + b[i + 2]) / 2) - y);
    }
    return d;
  };

  /** O par de colunas largo que sobra sozinho entre dois rasgos: sem outra no meio ele é só beira, e some. */
  const semMeio = ({ colunas: c, rasgo }: FioDaQueda, largo: number): number => rasgo.findIndex((_, i) => (c[i + 1].v - c[i].v) * largo > 2 * RASGO && rasgo[i].some((r, j) => !r && (i > 0 || i + 2 < c.length) && (!i || rasgo[i - 1][j]) && (i + 2 === c.length || rasgo[i + 1][j])));

  /** As colunas nas mesmas linhas, com a quina de cada degrau num ponto delas, e onde a folha se rasga. */
  const folha = (cols: readonly Caminho[], volume: number, largo: number): FioDaQueda => {
    const linhas = Math.ceil(Math.max(...cols.map((c) => fimDe(c).u)) / passo) + 1;
    const nas = cols.map((c) => {
      const us = Array.from({ length: linhas }, (_, j) => Math.min(j * passo, fimDe(c).u)), presas = new Set([0]);
      for (let i = 1; i < c.passos.length; i++) {
        if (c.passos[i].pedra === c.passos[i - 1].pedra) continue;
        // Roçar numa face íngreme não é quina: prender a linha ali torceria a folha.
        const de = c.passos[c.passos[i].pedra ? i : Math.max(0, i - 5)], ate = c.passos[c.passos[i].pedra ? Math.min(i + 4, c.passos.length - 1) : i - 1];
        if (de.y - ate.y > DESLIZA * (ate.ao - de.ao)) continue;
        const u = c.passos[c.passos[i].pedra ? i : i - 1].u, j = [Math.floor(u / passo), Math.ceil(u / passo)].sort((a, b) => Math.abs(us[a] - u) - Math.abs(us[b] - u)).find((k) => !presas.has(k) && k < linhas);
        if (j === undefined) continue;
        us[j] = u;
        presas.add(j);
        // Largando a pedra ela dobra depressa: a linha seguinte vem logo, para a folha não cortar a quina.
        if (!c.passos[i].pedra && j + 1 < linhas) { us[j + 1] = Math.min(u + LOGO, fimDe(c).u); presas.add(j + 1); }
      }
      return us.map((u) => noPasso(c, u));
    });
    const planas = nas.map(emFila), rompe = ROMPE / 2;
    const rasgo = nas.slice(1).map((b, i) => b.map((_, j) => (cols[i + 1].v - cols[i].v) * largo <= 2 * RASGO && (doCaminho(planas[i], planas[i + 1], j, ATRASO, rompe) > rompe || doCaminho(planas[i + 1], planas[i], j, ATRASO, rompe) > rompe)));
    // A beira some já uma linha antes e uma depois do rasgo: o que falta não deixa quina.
    const some = rasgo.map((c) => c.map((r, j) => r || c[j - 1] || c[j + 1]));
    return {
      volume, rasgo, colunas: cols.map((c, i) => { let ate = 0; return {
        v: c.v, pontos: nas[i].map((k, j) => {
          let e = i, d = i;
          while (e > 0 && !some[e - 1][j]) e--;
          while (d < cols.length - 1 && !some[d][j]) d++;
          // Um salto de solta a encostada entre duas colunas faria dentes na folha: vale a média dos vizinhos da mesma tira.
          let nh = 0, ny = 0, toca = 0, soma = 0, t = 0, somaAqui = 0;
          for (let c = e; c <= d; c++) for (let n = Math.max(0, j - 1); n <= Math.min(linhas - 1, j + 1); n++) {
            const v = nas[c][n], peso = Math.max(0, 1 - Math.abs(nas[c][j].l - k.l) / PASSA) * (n === j ? 2 : 1), r = Math.hypot(v.vx, v.vy) || 1;
            nh -= (peso * v.vy) / r; ny += (peso * v.vx) / r; toca += peso * v.pedra; soma += peso;
            if (n === j) { t += peso * v.t; somaAqui += peso; }
          }
          // Ao longo da coluna o tempo só cresce, também onde a tira muda de vizinhas.
          ate = Math.max(ate, t / somaAqui);
          const [x, z] = em(k.ao, k.l);
          const m = Math.hypot(nh, ny) || 1;
          // No rasgo ela se desfia, a tira estreita menos e a coluna sozinha de todo; na beira da folha, não.
          const desfia = d > e ? Math.min(DESFIA, 0.15 * Math.abs(nas[d][j].l - nas[e][j].l)) : DESFIA;
          const beira = Math.min(Math.abs(k.l - nas[e][j].l) - (e ? desfia : 0), Math.abs(nas[d][j].l - k.l) - (d < cols.length - 1 ? desfia : 0));
          return {
            x, y: k.y, z, t: ate, cai: clamp01((topo - k.y) / alto), meia: (nas[cols.length - 1][j].l - nas[0][j].l) / 2, nx: (nh / m) * dx, ny: ny / m, nz: (nh / m) * dz,
            pedra: k.pedra, toca: toca / soma, beira: e || d < cols.length - 1 ? beira : Math.max(0, beira),
          };
        }),
      }; }),
    };
  };

  for (const p of partes) {
    const n = colunasDe(p.meia0), cols = Array.from({ length: n }, (_, i) => descer(p, (i / (n - 1)) * 2 - 1));
    for (let i = 0; i + 1 < cols.length && cols.length < COLUNAS;) {
      let a = cols[i], b = cols[i + 1];
      if ((b.v - a.v) * p.meia0 <= 2 * RASGO) i++;
      else if (longe(a, b) > ROMPE) {
        // Onde a pedra parte a folha: uma coluna rente de cada lado.
        const meia = descer(p, (a.v + b.v) / 2);
        for (let m = meia; (b.v - a.v) * p.meia0 > RASGO; m = descer(p, (a.v + b.v) / 2)) { if (longe(a, m) < longe(m, b)) a = m; else b = m;
        }
        // Os dois lados voltam à conta: a pedra pode partir a folha mais de uma vez. Sem quebra ali, só abre aos poucos: basta a do meio.
        if (longe(a, b) < ROMPE / 2) cols.splice(i + 1, 0, meia);
        else cols.splice(i + 1, 0, ...[a, b].filter((c) => c !== cols[i] && c !== cols[i + 1]));
      } else if (entra(a, b) > ENTRA) cols.splice(i + 1, 0, descer(p, (a.v + b.v) / 2));
      else i++;
    }
    let f = folha(cols, p.volume, p.meia0);
    for (let i = semMeio(f, p.meia0); i >= 0 && cols.length < COLUNAS; i = semMeio(f, p.meia0)) {
      cols.splice(i + 1, 0, descer(p, (cols[i].v + cols[i + 1].v) / 2));
      f = folha(cols, p.volume, p.meia0);
    }
    fios.push(f);
    // Onde colunas vizinhas batem juntas, uma batida só.
    const espaco = (2 * p.meia0) / (n - 1), junta = (lista: readonly (Bate & { i: number })[], perto: number): Bate[][] => {
      const grupos: (Bate & { i: number })[][] = [];
      for (const b of lista) {
        const g = grupos.find((k) => { const u = k[k.length - 1]; return b.i - u.i === 1 && Math.abs(b.y - u.y) < 0.35 && Math.abs(b.ao - u.ao) < perto; });
        if (g) g.push(b); else grupos.push([b]);
      }
      return grupos;
    };
    const mancha = (g: readonly Bate[]): { x: number; z: number; y: number; meia: number; parte: number } => {
      // No lugar da coluna do meio, que está mesmo na pedra: a média de várias podia cair fora dela.
      const m = g[g.length >> 1], largo = g[g.length - 1].l - g[0].l, [x, z] = em(m.ao, m.l);
      return { x, z, y: m.y, meia: Math.min(p.meia1, largo / 2 + 0.25 * espaco), parte: Math.min(1, (largo + 0.5 * espaco) / (2 * p.meia0)) };
    };
    for (const g of junta(cols.flatMap((c, i) => c.bate.map((b) => ({ ...b, i }))), 0.5)) {
      batidas.push({ ...mancha(g), forca: Math.min(1, 0.55 * Math.max(...g.map((b) => b.solto)) + 0.15 * p.meia0), noPoco: false });
    }
    if (p.veu) continue;
    const pes = cols.flatMap((c, i) => (c.noPoco ? [{ ...fimDe(c), y: baixo, solto: 0, i }] : []));
    for (const g of q.aperta && pes.length ? [pes] : junta(pes, 0.6)) {
      const m = mancha(g);
      batidas.push({ ...m, ...(q.aperta ? { meia: 1.7 * w, parte: 1 } : {}), forca: Math.min(1, q.aperta ? 0.72 + 0.04 * alto : partes.length > 1 ? 0.45 + 0.35 * p.meia1 : 0.28 + 0.13 * alto), noPoco: true });
    }
  }

  const labio = Array.from({ length: colunasDe(w) }, (_, i) => {
    const lado = ((i / (colunasDe(w) - 1)) * 2 - 1) * (w + 0.04), c = quina(meio + lado);
    return { lado, ...c };
  });
  const [x, z] = em(0, meio);
  return { borda: { x, z, dx, dz, meia: w }, labio, aperta: q.aperta, topo, baixo, fios, batidas };
}

/** O que a queda diz ao som: onde a água bate no poço, a força (0..1) e se é coluna. */
export interface VozDaQueda { x: number; z: number; forca: number; coluna: boolean }
/** A altura (u) em que a queda soa a menos, e a partir da qual a altura não soma mais; quanto da força a mais baixa tem. */
const VOZ_ALTO = [2, 12], VOZ_BAIXA = 0.6;

/** A voz da queda: a batida mais forte no poço, tanto mais quanto mais alto a água cai; `null` se ela não chega a ele. */
export function vozDaQueda(t: TracoDaQueda): VozDaQueda | null {
  let forca = 0, soma = 0, x = 0, z = 0;
  for (const b of t.batidas) {
    if (!b.noPoco) continue;
    forca = Math.max(forca, b.forca);
    const peso = b.forca * b.parte;
    soma += peso;
    x += b.x * peso;
    z += b.z * peso;
  }
  const alto = clamp01((t.topo - t.baixo - VOZ_ALTO[0]) / (VOZ_ALTO[1] - VOZ_ALTO[0]));
  return soma > 0 ? { x: x / soma, z: z / soma, forca: forca * (VOZ_BAIXA + (1 - VOZ_BAIXA) * alto), coluna: t.aperta } : null;
}

/** Uma queda pronta para o desenho: a esfera que a contém, a malha da água e os grãos (gotas e névoa). */
export interface QuedaPronta {
  centro: [number, number, number];
  raio: number;
  pos: Float32Array;
  normal: Float32Array;
  /** Por vértice: a folha é (de lado, s, u até a beira, parte caída); a espuma, (de lado, para fora, altura, u até a beira). */
  dado: Float32Array;
  /** Por vértice: o que ele é (`LENCOL`, `SOLEIRA` ou `ESPUMA`), o volume, a força ou, na soleira, 1 se a água sai apertada, e o quanto encosta na pedra. */
  tipo: Float32Array;
  indices: Uint16Array;
  /** Por grão, `CANAIS_GRAO`: onde nasce, sorteio; para onde vai (x, z), quanto sobe (u/s) e o tamanho (u; negativo, névoa). */
  graos: Float32Array;
  voz: VozDaQueda | null;
}
export const LENCOL = 0, SOLEIRA = 1, ESPUMA = 2;
export const CANAIS_GRAO = 8;
/** Vértices ao longo e para fora em cada mancha de espuma. */
const ESPUMA_LADO = 9, ESPUMA_FORA = 7;
/** A malha e os grãos do traçado `t`. */
export function malhaDaQueda(t: TracoDaQueda, semente: number): QuedaPronta {
  const pos: number[] = [], normal: number[] = [], dado: number[] = [], tipo: number[] = [], indices: number[] = [], graos: number[] = [];
  const { x: bx, z: bz, dx, dz, meia: w } = t.borda, lx = -dz, lz = dx, s0 = sal(S + 1, semente);
  let sorteios = 0;
  const acaso = (): number => hash2(Math.floor(bx * 8) + 131 * sorteios++, Math.floor(bz * 8), s0);
  const grade = (linhas: number, colunas: number, vertice: (j: number, i: number) => void, falta?: (j: number, i: number) => boolean): void => {
    const de = pos.length / 3;
    for (let j = 0; j < linhas; j++) for (let i = 0; i < colunas; i++) vertice(j, i);
    for (let j = 0; j + 1 < linhas; j++) for (let i = 0; i + 1 < colunas; i++) {
      if (falta?.(j, i)) continue;
      const a = de + j * colunas + i, c = a + colunas;
      indices.push(a, a + 1, c, a + 1, c + 1, c);
    }
  };
  // A lâmina fina sobre a soleira: emenda na água de cima e dobra na quina da laje.
  const beira = [-1.5, -0.8, -DOBRA_DE, -0.3, -0.12, 0, 0.1], n0 = t.labio.length, sal0 = 40 * acaso();
  grade(beira.length, n0, (j, i) => {
    const q = t.labio[i], ao = q.ao + beira[j], y = naDobra(ao, q, t.topo), cai = (2 * (t.topo + 0.03 - q.y) * Math.max(0, beira[j] / DOBRA_DE + 1)) / DOBRA_DE;
    pos.push(bx + dx * ao + lx * q.lado, y, bz + dz * ao + lz * q.lado);
    normal.push(dx * cai, 1, dz * cai);
    dado.push(q.lado + sal0, beira[j] / 1.25, w + 0.04 - Math.abs(q.lado), 0);
    tipo.push(SOLEIRA, t.aperta ? 1 : 0, 1);
  });
  // A folha começa por baixo da soleira: sem profundidade escrita, quem vem depois na lista fica por cima.
  const daSoleira = indices.splice(0);
  for (const f of t.fios) {
    const n = f.colunas.length, meia0 = f.colunas[0].pontos[0].meia, sal1 = 40 * acaso();
    grade(f.colunas[0].pontos.length, n, (j, i) => {
      const { v, pontos } = f.colunas[i], p = pontos[j];
      pos.push(p.x, p.y, p.z);
      normal.push(p.nx, p.ny, p.nz);
      dado.push(v * (0.6 * meia0 + 0.4 * p.meia) + sal1, p.t, p.beira, p.cai);
      tipo.push(LENCOL, f.volume, p.toca);
    }, (j, i) => f.rasgo[i][j] || f.rasgo[i][j + 1]);
  }
  indices.push(...daSoleira);
  for (const b of t.batidas) {
    const F = b.forca, alto = (b.noPoco ? 0.62 : 0.34) * F, meia = b.meia + (b.noPoco ? 0.7 : 0.15) * (0.4 + 0.6 * F), fora = (b.noPoco ? 1.9 : 0.7) * (0.4 + 0.6 * F), tras = 0.55 * (0.4 + 0.6 * F), sal2 = 40 * acaso();
    if (b.meia > 0.2) grade(ESPUMA_FORA, ESPUMA_LADO, (j, i) => {
      const a = (i / (ESPUMA_LADO - 1)) * 2 - 1, s = -tras + (j / (ESPUMA_FORA - 1)) * (tras + fora), r = s < 0 ? s / tras : s / fora, d = Math.hypot(a * Math.min(1, Math.abs(a) + 0.15), r);
      const x = b.x + dx * s + lx * a * meia, z = b.z + dz * s + lz * a * meia, pedra = b.noPoco ? b.y : pedraEm(x, z, semente, LONGE_DO_RELEVO).alto, fica = Math.abs(pedra - b.y) < 0.25;
      pos.push(x, (fica ? pedra : b.y) + 0.03, z);
      normal.push(0.5 * dx * r + 0.4 * lx * a, 1, 0.5 * dz * r + 0.4 * lz * a);
      // A do degrau acaba na quina dele.
      dado.push(a * meia + sal2, s, fica ? Math.max(0, 1 - d * d) : 0, fica ? Math.max(0, 1 - d) : 0);
      tipo.push(ESPUMA, alto, 0);
    });
    for (let k = Math.round((b.noPoco ? 34 : 9) * F * 0.5 * (b.parte + b.meia)); k > 0; k--) {
      const v = (acaso() * 2 - 1) * b.meia, atras = 0.4 * acaso() - 0.1, sai = 0.5 + 1.6 * acaso(), giro = (acaso() - 0.5) * 2.4, c = Math.cos(giro), s = Math.sin(giro);
      graos.push(b.x + dx * atras + lx * v, b.y + 0.08, b.z + dz * atras + lz * v, acaso(), (dx * c - dz * s) * sai, (dz * c + dx * s) * sai, (1.3 + 2.5 * acaso()) * Math.sqrt(F), (0.035 + 0.06 * acaso() ** 2) * (0.6 + 0.4 * F));
    }
    if (t.topo - t.baixo > 1.6 && b.noPoco) for (let k = Math.round(6 * F * b.parte); k > 0; k--) {
      const v = (acaso() * 2 - 1) * (b.meia + 0.3), atras = 0.2 + 1.1 * acaso();
      graos.push(b.x + dx * atras + lx * v, b.y + 0.35, b.z + dz * atras + lz * v, acaso(), dx, dz, 0.24, -(0.8 + 0.7 * acaso()) * (0.4 + 0.6 * F));
    }
  }
  const centro: [number, number, number] = [bx + 2 * dx, (t.topo + t.baixo) / 2, bz + 2 * dz];
  let raio = 0;
  for (let i = 0; i < pos.length; i += 3) raio = Math.max(raio, Math.hypot(pos[i] - centro[0], pos[i + 1] - centro[1], pos[i + 2] - centro[2]));
  return {
    centro, raio: raio + 1.2, pos: Float32Array.from(pos), normal: Float32Array.from(normal), dado: Float32Array.from(dado), tipo: Float32Array.from(tipo),
    indices: Uint16Array.from(indices), graos: Float32Array.from(graos), voz: vozDaQueda(t),
  };
}

/** As quedas cuja borda está no retângulo, prontas: cada uma sai de um chunk só. */
export function quedasDoChunk(x0: number, z0: number, lado: number, semente: number): QuedaPronta[] {
  const out: QuedaPronta[] = [];
  for (const q of cachoeirasNaArea(x0, z0, x0 + lado, z0 + lado, semente)) {
    const [x, z] = q.linha[0];
    if (x < x0 || x >= x0 + lado || z < z0 || z >= z0 + lado) continue;
    const t = tracoDaQueda(q, semente);
    if (t) out.push(malhaDaQueda(t, semente));
  }
  return out;
}
