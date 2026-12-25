/**
 * R48: o traçado da água numa queda a prumo, em dados: a borda, os fios que
 * caem dela, onde cada um toca a pedra e o poço, e a malha que os desenha. Quem
 * muda o caminho da água muda só `tracoDaQueda`. Puro; o Worker o faz por chunk.
 */
import { sal } from './campo';
import { COM_DEGRAUS } from './blocos_queda';
import { cachoeirasNaArea, type Cachoeira } from './cachoeiras';
import { pedraEm } from './montanha_pedra';
import { LONGE_DO_RELEVO, aguaFixaEm } from './relevo';
import { clamp01, hash2 } from './ruido';

/** Um ponto do caminho da água: quanto (s) depois da borda ela chega ali, a parte da altura já caída, a meia largura (u), a normal e se corre sobre a pedra. */
export interface PontoDoFio { x: number; y: number; z: number; t: number; cai: number; meia: number; nx: number; ny: number; nz: number; pedra: number }
/** Uma folha de água, da borda ao poço, com o quanto ela tem de corpo. */
export interface FioDaQueda { pontos: PontoDoFio[]; volume: number }
/** Onde a água bate, na pedra de um degrau ou no poço: a força vai de 0 a 1. */
export interface Batida { x: number; y: number; z: number; meia: number; forca: number; noPoco: boolean }
export interface TracoDaQueda {
  /** O meio da água na borda, para onde ela vai (unitário) e a meia largura (u) dela. */
  borda: { x: number; z: number; dx: number; dz: number; meia: number };
  /** A água sai apertada entre as rochas (`passaApertado`): na borda ela não recua dos lados. */
  aperta: boolean;
  topo: number;
  baixo: number;
  fios: FioDaQueda[];
  batidas: Batida[];
}

const S = 94111;
const G = 9.8;
/** Onde (u da borda do nível) a água larga a soleira: um pouco além da laje que mais avança. */
const LARGA = 0.74;
/** Quanto (u) a água corre acima da pedra, e o passo (s) da conta. */
const FILME = 0.06;
const PASSO = 0.01;
/** De quanto em quanto a folha ganha uma linha: no ar (u de queda) e sobre a pedra (u). */
const LINHA_NO_AR = 0.36;
const LINHA_NA_PEDRA = 0.2;
/** Até onde (u) se procura a beira da água, para cada lado. */
const MEIA_MAX = 4;

/** O traçado da queda `q`; `null` se a água não chega a ela. */
export function tracoDaQueda(q: Cachoeira, semente: number): TracoDaQueda | null {
  const [bx, bz] = q.linha[0], [cx, cz] = q.linha[1], l = Math.hypot(cx - bx, cz - bz) || 1, dx = (cx - bx) / l, dz = (cz - bz) / l;
  const em = (ao: number, lado: number): [number, number] => [bx + dx * ao - dz * lado, bz + dz * ao + dx * lado];
  const nivel = (ao: number, lado: number): number | null => aguaFixaEm(...em(ao, lado), semente)?.nivel ?? null;
  const topo = nivel(-0.1, 0) ?? nivel(-0.35, 0), baixo = nivel(1.4, 0) ?? nivel(2, 0);
  if (topo === null || baixo === null || topo - baixo < 0.5) return null;
  const lado = (s: number): number => { let w = 0; while (w < MEIA_MAX && nivel(-0.3, s * (w + 0.1)) !== null) w += 0.1; return w; };
  const wa = lado(-1), wb = lado(1), meio = (wb - wa) / 2, w = Math.min((wa + wb) / 2 - 0.05, q.aperta ? q.meia[0] : MEIA_MAX), alto = topo - baixo;
  const s0 = sal(S, semente), h = (k: number): number => hash2(Math.floor(bx * 8) + 131 * k, Math.floor(bz * 8), s0);
  const pedra = (ao: number, a: number, meia: number): number => Math.max(...[-0.6, 0, 0.6].map((v) => pedraEm(...em(ao, a + v * meia), semente, LONGE_DO_RELEVO).alto));

  // Onde o rio passa apertado, um fio só, grosso, que sai longe da pedra, e um véu mais aberto por fora dele. A média abre-se
  // em dois fios largos, um para cada lado dos degraus, e um fino; a pequena cai inteira.
  const e = h(0) < 0.5 ? -1 : 1, partes: { a: number; meia0: number; meia1: number; v0: number; volume: number; veu?: true }[] = q.aperta
    ? [{ a: 0, meia0: w, meia1: 1.32 * w, v0: 1.9, volume: 1 }, { a: 0, meia0: 0.83 * w, meia1: 1.7 * w, v0: 2.15, volume: 1.2, veu: true }]
    : q.alto >= COM_DEGRAUS ? [{ a: e * 0.36 * w, meia0: 0.4 * w, meia1: 0.46 * w, v0: 1.2, volume: 0.8 }, { a: -e * 0.64 * w, meia0: 0.33 * w, meia1: 0.37 * w, v0: 1.2, volume: 0.8 }, { a: -e * 0.2 * w, meia0: 0.15 * w, meia1: 0.2 * w, v0: 1.35, volume: 0.6 }]
    : [{ a: 0, meia0: w, meia1: 0.96 * w, v0: 1.25, volume: 0.35 + 0.1 * alto }];
  // Dali em diante, sobre uma pedra do rio, a água já não é da queda.
  const acaba = 3 + 0.35 * alto;
  const fios: FioDaQueda[] = [], batidas: Batida[] = [], linhaNoAr = Math.max(LINHA_NO_AR, alto / 26);
  for (const p of partes) {
    const pontos: PontoDoFio[] = [], a = meio + p.a;
    let ao = LARGA, y = topo + 0.02, vx = p.v0, vy = 0, t = 0, solto = 0, noAr = true, ultimoY = Infinity, ultimoAo = -9;
    const ponha = (): void => {
      const cai = clamp01((topo - y) / alto), m = Math.hypot(vx, vy) || 1, [x, z] = em(ao, a);
      pontos.push({ x, y, z, t, cai, meia: p.meia0 + (p.meia1 - p.meia0) * cai, nx: (-vy / m) * dx, ny: vx / m, nz: (-vy / m) * dz, pedra: noAr ? 0 : 1 });
      ultimoY = y; ultimoAo = ao;
    };
    ponha();
    while (y > baixo - 0.12 && ao < acaba) {
      ao += vx * PASSO;
      t += PASSO;
      const chao = pedra(ao, a, p.meia0) + FILME, laje = chao > baixo + 0.25;
      if (noAr) {
        const antes = y;
        vy -= G * PASSO;
        y += vy * PASSO;
        solto += PASSO;
        if (laje && antes < chao - 0.3) {
          // De frente para uma face da pedra: escorre rente a ela.
          ao -= vx * PASSO;
          vx = 0;
        } else if (laje && y < chao) {
          if (solto > 0.3) { const [x, z] = em(ao, a); batidas.push({ x, z, y: chao - FILME, meia: p.meia0, forca: Math.min(1, 0.55 * solto + 0.15 * p.meia0), noPoco: false }); }
          y = Math.min(antes, chao); vy = 0; vx = p.meia0 < 0.45 ? 1.9 : 1.1; noAr = false;
          ponha();
        }
      } else if (laje && chao > y - 0.12) y = Math.max(Math.min(y, chao), y - 0.08);
      else { noAr = true; solto = 0; }
      if (ultimoY - y > linhaNoAr || (!noAr && ao - ultimoAo > LINHA_NA_PEDRA)) ponha();
    }
    ponha();
    const u = pontos[pontos.length - 1];
    fios.push({ pontos, volume: p.volume });
    if (y > baixo + 0.25 || p.veu) continue;
    batidas.push({ x: u.x, z: u.z, y: baixo, meia: q.aperta ? 1.7 * w : p.meia1, forca: Math.min(1, q.aperta ? 0.72 + 0.04 * alto : partes.length > 1 ? 0.45 + 0.35 * p.meia1 : 0.28 + 0.13 * alto), noPoco: true });
  }
  const [x, z] = em(0, meio);
  return { borda: { x, z, dx, dz, meia: w }, aperta: q.aperta, topo, baixo, fios, batidas };
}

/** O que a queda diz ao som: onde a água bate no poço, a força (0..1) e se é coluna. */
export interface VozDaQueda { x: number; y: number; z: number; forca: number; coluna: boolean }
/** A altura (u) em que a queda soa a menos, e a partir da qual a altura não soma mais; quanto da força a mais baixa tem. */
const VOZ_ALTO = [2, 12], VOZ_BAIXA = 0.45;

/** A voz da queda: a batida mais forte no poço, tanto mais quanto mais alto a água cai; `null` se ela não chega a ele. */
export function vozDaQueda(t: TracoDaQueda): VozDaQueda | null {
  let forca = 0, soma = 0, x = 0, z = 0;
  for (const b of t.batidas) {
    if (!b.noPoco) continue;
    forca = Math.max(forca, b.forca);
    soma += b.forca;
    x += b.x * b.forca;
    z += b.z * b.forca;
  }
  const alto = clamp01((t.topo - t.baixo - VOZ_ALTO[0]) / (VOZ_ALTO[1] - VOZ_ALTO[0]));
  return soma > 0 ? { x: x / soma, y: t.baixo, z: z / soma, forca: forca * (VOZ_BAIXA + (1 - VOZ_BAIXA) * alto), coluna: t.aperta } : null;
}

/** Uma queda pronta para o desenho: a esfera que a contém, a malha da água e os grãos (gotas e névoa). */
export interface QuedaPronta {
  centro: [number, number, number];
  raio: number;
  pos: Float32Array;
  normal: Float32Array;
  /** Por vértice: a folha é (de lado, s, u até a beira, parte caída); a espuma, (de lado, para fora, altura, u até a beira). */
  dado: Float32Array;
  /** Por vértice: o que ele é (`LENCOL`, `SOLEIRA` ou `ESPUMA`), o volume, a força ou, na soleira, 1 se a água sai apertada, e se corre na pedra. */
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
/** Largura (u) de cada tira da folha, e quantas no máximo. */
const TIRA = 0.42;
const TIRAS = 9;

/** A malha e os grãos do traçado `t`. */
export function malhaDaQueda(t: TracoDaQueda, semente: number): QuedaPronta {
  const pos: number[] = [], normal: number[] = [], dado: number[] = [], tipo: number[] = [], indices: number[] = [], graos: number[] = [];
  const { x: bx, z: bz, dx, dz, meia: w } = t.borda, lx = -dz, lz = dx, s0 = sal(S + 1, semente);
  let sorteios = 0;
  const acaso = (): number => hash2(Math.floor(bx * 8) + 131 * sorteios++, Math.floor(bz * 8), s0);
  const grade = (linhas: number, colunas: number, vertice: (j: number, i: number) => void): void => {
    const de = pos.length / 3;
    for (let j = 0; j < linhas; j++) for (let i = 0; i < colunas; i++) vertice(j, i);
    for (let j = 0; j + 1 < linhas; j++) for (let i = 0; i + 1 < colunas; i++) {
      const a = de + j * colunas + i, c = a + colunas;
      indices.push(a, a + 1, c, a + 1, c + 1, c);
    }
  };
  const colunasDe = (meia: number): number => Math.max(3, Math.min(TIRAS, Math.ceil((2 * meia) / TIRA))) + 1;
  // A lâmina fina sobre a soleira: emenda na água de cima e dobra na beira.
  const beira = [[-0.7, 0], [-0.35, 0], [-0.05, 0.004], [0.2, 0.012], [0.5, 0.035], [LARGA, 0.1], [LARGA + 0.1, 0.2]], n0 = colunasDe(w), sal0 = 40 * acaso();
  grade(beira.length, n0, (j, i) => {
    const [ao, desce] = beira[j], v = (i / (n0 - 1)) * 2 - 1, meia = w + 0.04;
    pos.push(bx + dx * ao + lx * v * meia, t.topo + 0.03 - desce, bz + dz * ao + lz * v * meia);
    normal.push(dx * desce * 3, 1, dz * desce * 3);
    dado.push(v * meia + sal0, (ao - LARGA) / 1.25, meia * (1 - Math.abs(v)), 0);
    tipo.push(SOLEIRA, t.aperta ? 1 : 0, 1);
  });
  for (const f of t.fios) {
    const n = colunasDe(f.pontos[0].meia), meia0 = f.pontos[0].meia, sal1 = 40 * acaso();
    grade(f.pontos.length, n, (j, i) => {
      const p = f.pontos[j], v = (i / (n - 1)) * 2 - 1;
      pos.push(p.x + lx * v * p.meia, p.y, p.z + lz * v * p.meia);
      normal.push(p.nx, p.ny, p.nz);
      dado.push(v * (0.6 * meia0 + 0.4 * p.meia) + sal1, p.t, p.meia * (1 - Math.abs(v)), p.cai);
      tipo.push(LENCOL, f.volume, p.pedra);
    });
  }
  for (const b of t.batidas) {
    const F = b.forca, alto = (b.noPoco ? 0.62 : 0.34) * F, meia = b.meia + (b.noPoco ? 0.7 : 0.15) * (0.4 + 0.6 * F), fora = (b.noPoco ? 1.9 : 0.7) * (0.4 + 0.6 * F), tras = 0.55 * (0.4 + 0.6 * F), sal2 = 40 * acaso();
    if (b.meia > 0.28) grade(ESPUMA_FORA, ESPUMA_LADO, (j, i) => {
      const a = (i / (ESPUMA_LADO - 1)) * 2 - 1, s = -tras + (j / (ESPUMA_FORA - 1)) * (tras + fora), r = s < 0 ? s / tras : s / fora, d = Math.hypot(a * Math.min(1, Math.abs(a) + 0.15), r);
      pos.push(b.x + dx * s + lx * a * meia, b.y + 0.03, b.z + dz * s + lz * a * meia);
      normal.push(0.5 * dx * r + 0.4 * lx * a, 1, 0.5 * dz * r + 0.4 * lz * a);
      dado.push(a * meia + sal2, s, Math.max(0, 1 - d * d), Math.max(0, 1 - d));
      tipo.push(ESPUMA, alto, 0);
    });
    for (let k = Math.round((b.noPoco ? 34 : 9) * F * (0.5 + 0.5 * b.meia)); k > 0; k--) {
      const v = (acaso() * 2 - 1) * b.meia, atras = 0.4 * acaso() - 0.1, sai = 0.5 + 1.6 * acaso(), giro = (acaso() - 0.5) * 2.4, c = Math.cos(giro), s = Math.sin(giro);
      graos.push(b.x + dx * atras + lx * v, b.y + 0.08, b.z + dz * atras + lz * v, acaso(), (dx * c - dz * s) * sai, (dz * c + dx * s) * sai, (1.3 + 2.5 * acaso()) * Math.sqrt(F), (0.035 + 0.06 * acaso() ** 2) * (0.6 + 0.4 * F));
    }
    if (t.topo - t.baixo > 1.6 && b.noPoco) for (let k = Math.round(6 * F); k > 0; k--) {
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
