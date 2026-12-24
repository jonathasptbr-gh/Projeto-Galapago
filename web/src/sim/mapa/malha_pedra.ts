/**
 * A malha da MONTANHA DE PEDRA: cada célula de rocha (`montanha_pedra`) é um
 * bloco do `kit_rocha`, encostado nos vizinhos. Só existe a face que passa do
 * vizinho, e ela acaba logo abaixo do topo dele: nada enterrado. A coluna alta
 * parte-se em peças que recuam para cima. Uma malha por chunk, no Worker.
 */
import { TAMANHO_CHUNK } from './campo';
import { type MalhaKit, malhaVazia, porBloco, porFundo, porTufo } from './kit_rocha';
import { ALCANCE_DA_ROCHA, type Bloco, type Solta, cantosDaSolta, rochasPerto, soltasDe, topoDoBloco, vivoEm } from './montanha_pedra';
import type { LongeDaAgua } from './paredoes';
import { hash2 } from './ruido';

type P3 = readonly [number, number, number];
interface Canto { x: number; z: number; viz: Bloco | null; junta?: boolean }

/** O quanto (u) o topo passa do vizinho para a face existir, e o quanto ela entra abaixo dele. */
const PASSA = 0.05;
const ENTRA = 0.5;
/** A até quanto (u) do canto a divisa de uma rocha ainda conta como encontrada nele. */
const CANTO = 0.25;
/** Por u de altura, o quanto a face recua para cima, e o máximo (u). */
const DEITA = 0.05;
const DEITA_MAX = [0.3, 0.5, 0.9, 1.3] as const;
/** O degrau (u) a partir do qual o canto recua, e quanto por u dali para cima. */
const RECUA_DE = 1.2;
const RECUA_POR_U = 0.25;
/** A altura (u) de cada peça da coluna, e o recuo (u) de uma para a outra. */
const PECA: readonly [number, number] = [2.6, 6.5];
/** Por porte, a chance de a coluna se partir em cada altura: a grande é quase sempre inteira. */
const PARTE_SE = [0.45, 0.6, 0.45, 0.5] as const;
const RECUO: readonly [number, number] = [0.06, 0.3];
/** O quanto (u) o topo entra por baixo do vizinho mais alto, que recua: sem vão no pé da parede. */
const SOB = 0.95;

/**
 * O relevo da parede: a face larga e alta parte-se em colunas, umas mais para
 * dentro que as outras, com uma fenda funda entre elas. Tudo nasce na divisa, no
 * pé, e entra para cima. A largura (u) de cada coluna, a altura (u) a partir da
 * qual há relevo, quanto se entra por u de altura e no máximo (u), e a boca da fenda.
 */
const COLUNA: readonly [number, number] = [0.6, 1.7];
const RELEVO_DE = 1.5;
const ENTRA_POR_U = 0.24;
const COLUNA_FUNDO = 0.55;
const FENDA_FUNDO: readonly [number, number] = [0.3, 0.75];
const BOCA: readonly [number, number] = [0.06, 0.26];
/** O tufo no pé do bloco que sai da grama: um a cada tanto (u), e até quantos por aresta. */
const TUFO_NO_PE = 0.8;
const TUFOS_POR_ARESTA = 4;

const S = 92003;

/** Corta o contorno pela mediatriz com `v`; a aresta nova é dele. */
function cortar(p: Canto[], nx: number, nz: number, d: number, viz: Bloco, junta?: boolean): Canto[] {
  const out: Canto[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], fa = nx * a.x + nz * a.z - d, fb = nx * b.x + nz * b.z - d;
    if (fa <= 0) out.push(a);
    if (fa <= 0 !== fb <= 0) {
      const t = fa / (fa - fb);
      // Saindo, a aresta seguinte é a do vizinho; entrando, segue a que já era.
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, ...(fa <= 0 ? { viz, junta } : { viz: a.viz, junta: a.junta }) });
    }
  }
  return out;
}

/** O contorno da rocha, com a vizinha de cada aresta (a que sai de cada canto). */
export function contornoDoBloco(c: Bloco, semente: number, longe: LongeDaAgua): Canto[] {
  const r = c.raio + 5;
  let p: Canto[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: c.x + r * a, z: c.z + r * b, viz: null }));
  for (const v of rochasPerto(c.x, c.z, c.raio + ALCANCE_DA_ROCHA, semente, longe)) {
    if (v === c) continue;
    const dx = v.x - c.x, dz = v.z - c.z, l = Math.hypot(dx, dz), ate = (l * l + c.peso - v.peso) / (2 * l);
    if (ate < 1.5 * r) p = cortar(p, dx / l, dz / l, (dx * c.x + dz * c.z) / l + ate, v);
  }
  return p.filter((q, i) => { const o = p[(i + 1) % p.length]; return Math.hypot(q.x - o.x, q.z - o.z) > 0.04; });
}

/** Os blocos com o sítio no chunk, a partir do canto dele; `null` sem rocha. `fora` tira os que uma cratera alcança. */
export function pedraDoChunk(cx: number, cz: number, semente: number, longe: LongeDaAgua, fora?: (x: number, z: number) => boolean): MalhaKit | null {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK, out = malhaVazia();
  for (const c of rochasPerto(x0 + TAMANHO_CHUNK / 2, z0 + TAMANHO_CHUNK / 2, 0.71 * TAMANHO_CHUNK, semente, longe)) {
    if (c.x < x0 || c.x >= x0 + TAMANHO_CHUNK || c.z < z0 || c.z >= z0 + TAMANHO_CHUNK || fora?.(c.x, c.z)) continue;
    if (c.rocha) por(out, c, x0, z0, semente, longe);
    for (const p of soltasDe(c, semente, longe)) porSolta(out, p, x0, z0);
  }
  return out.pos.length ? out : null;
}

/** A altura (u) da mais baixa das que se encontram num canto: as que têm a divisa a quase nada dele. */
function maisBaixo(x: number, z: number, perto: readonly Bloco[], semente: number, longe: LongeDaAgua): number {
  let dona = perto[0], d = Infinity, y = Infinity;
  const conta = (v: Bloco): number => (v.x - x) ** 2 + (v.z - z) ** 2 - v.peso;
  for (const v of perto) if (conta(v) < d) { d = conta(v); dona = v; }
  for (const v of perto) if (v === dona || (conta(v) - d) / (2 * Math.hypot(v.x - dona.x, v.z - dona.z)) < CANTO) y = Math.min(y, v.rocha ? topoDoBloco(v, x, z) : vivoEm(x, z, semente, longe));
  return y;
}

/** As lajes em que as quebras do topo partem a rocha: cada uma é uma rocha de topo plano, com a irmã como vizinha na junta. */
function lajes(c: Bloco, p: Canto[]): Array<{ c: Bloco; p: Canto[] }> {
  let todas = [{ c, p }];
  // A irmã de uma junta leva as quebras que ainda faltam: o topo dela muda ao longo da aresta.
  c.cortes.forEach((k, i) => { todas = todas.flatMap((l) => {
    const cortes = c.cortes.slice(i + 1), d = k.d + k.nx * c.x + k.nz * c.z, ca0: Bloco = { ...l.c, cortes }, la: Bloco = { ...ca0, y: l.c.y + k.sobe - k.torce * k.d, a: l.c.a + k.torce * k.nx, b: l.c.b + k.torce * k.nz };
    const ca = cortar(l.p, k.nx, k.nz, d, la, true), acola = cortar(l.p, -k.nx, -k.nz, -d, ca0, true);
    return [{ c: ca0, p: ca }, { c: la, p: acola }].filter((q) => q.p.length > 2);
  }); });
  return todas;
}

function por(out: MalhaKit, inteira: Bloco, x0: number, z0: number, semente: number, longe: LongeDaAgua): void {
  const contorno = contornoDoBloco(inteira, semente, longe);
  if (contorno.length < 3) return;
  const vizinhas = rochasPerto(inteira.x, inteira.z, inteira.raio + ALCANCE_DA_ROCHA, semente, longe), partes = lajes(inteira, contorno);
  // Até onde desce a fenda que cada vizinha, recuando nas pontas, abre ao lado desta.
  const fundos = new Map<Bloco, number>();
  contorno.forEach((q, i) => {
    const o = contorno[(i + 1) % contorno.length], v = q.viz!;
    if (!v.rocha) return;
    for (const e of [q, o]) {
      const y = maisBaixo(e.x, e.z, vizinhas, semente, longe);
      if (topoDoBloco(v, e.x, e.z) - y > RECUA_DE) fundos.set(v, Math.min(fundos.get(v) ?? Infinity, y));
    }
  });
  for (const l of partes) porLaje(out, l.c, l.p, vizinhas, partes.length === 1, fundos, x0, z0, semente, longe);
}

/** O alto da rocha pousada (fração do contorno), o pé dela, que entra por baixo, e o chanfro (u). */
const ALTO_SOLTA = 0.66;
const PE_SOLTA = 0.8;
const CHANFRO_SOLTA = 0.07;

/** A rocha pousada: da cintura para baixo ela fecha, para cima cai em facetas do topo. */
function porSolta(out: MalhaKit, p: Solta, x0: number, z0: number): void {
  const cantos = cantosDaSolta(p), sim = cantos.map(() => true), nao = cantos.map(() => false);
  const anel = (k: number, y: (x: number, z: number) => number): P3[] => cantos.map(([x, z]) => { const X = p.x + (x - p.x) * k, Z = p.z + (z - p.z) * k; return [X - x0, y(X, Z), Z - z0]; });
  const topo = (x: number, z: number): number => p.y + p.a * (x - p.x) + p.b * (z - p.z), cintura = anel(1, (x, z) => Math.max(p.fundo + 0.2, topo(x, z) - (p.y - p.meio)));
  porBloco(out, { topo: anel(ALTO_SOLTA, topo), pe: cintura, faces: sim, tom: p.tom, verde: 0, chanfro: CHANFRO_SOLTA, grande: true });
  porBloco(out, { topo: cintura, pe: anel(PE_SOLTA, () => p.fundo), faces: sim, expostas: nao, tom: 0.86 * p.tom, verde: 0, chanfro: 0, grande: true, semTopo: true });
}

function porLaje(out: MalhaKit, c: Bloco, p: Canto[], vizinhas: readonly Bloco[], inteira: boolean, fundos: ReadonlyMap<Bloco, number>, x0: number, z0: number, semente: number, longe: LongeDaAgua): void {
  const n = p.length;
  const h = (q: number): number => hash2(c.i, c.j, S + 1000 * c.porte + q + semente);
  // Cada aresta: até onde a face desce, e se há face.
  const desce: number[] = [], cai: boolean[] = [];
  const alto: boolean[] = [];
  let fundo = c.y;
  for (let k = 0; k < n; k++) {
    const a = p[k], b = p[(k + 1) % n], v = a.viz;
    // A vizinha de topo quebrado muda de nível no meio da aresta.
    const passos = v?.cortes.length ? 14 : 1;
    let passa = -Infinity, sobe = -Infinity, menor = Infinity;
    for (let t = 0; t <= passos; t++) {
      const x = a.x + ((b.x - a.x) * t) / passos, z = a.z + ((b.z - a.z) * t) / passos, meu = topoDoBloco(c, x, z), dela = v?.rocha ? topoDoBloco(v, x, z) : vivoEm(x, z, semente, longe);
      passa = Math.max(passa, meu - dela);
      sobe = Math.max(sobe, dela - meu);
      menor = Math.min(menor, dela);
    }
    cai.push(passa > PASSA);
    alto.push(!!v?.rocha && !a.junta && sobe > PASSA);
    desce.push(passa > PASSA || a.junta ? menor - ENTRA : c.y);
    if (passa > PASSA) fundo = Math.min(fundo, desce[k]);
  }

  // Em cada canto, o mais baixo dos que se encontram ali: é igual para todos eles, e a fenda entre dois altos desce até lá dos dois lados.
  const baixo = p.map((q, k) => Math.min(maisBaixo(q.x, q.z, vizinhas, semente, longe), ...[q, p[(k + n - 1) % n]].map((e) => (e.junta ? topoDoBloco(e.viz!, q.x, q.z) : Infinity)))), aberto = p.map((q, k) => topoDoBloco(c, q.x, q.z) - baixo[k] > PASSA);
  const fendido = p.map((q, k) => topoDoBloco(c, q.x, q.z) - baixo[k] > RECUA_DE);
  // O canto entra por baixo da vizinha mais alta. Na ponta de uma junta quem diz é a altura ali, e não a da aresta: as duas irmãs respondem igual.
  const entra = p.map((q, k) => {
    const u = p[(k + n - 1) % n];
    if (!q.junta && !u.junta) return alto[k] || alto[(k + n - 1) % n];
    const v = q.junta ? (u.junta ? null : u.viz) : q.viz;
    return !!v?.rocha && topoDoBloco(v, q.x, q.z) > topoDoBloco(c, q.x, q.z) + PASSA;
  });
  // As quinas de fora partidas: a face estreita entre duas à vista é a que pega a luz.
  interface V { x: number; z: number; k: number; quina: boolean; px: number; pz: number; meio?: { nx: number; nz: number; mete: number; piso: number; fenda: boolean } }
  const vs: V[] = [];
  let gx = 0, gz = 0;
  for (const q of p) { gx += q.x / n; gz += q.z / n; }
  const colunas = (k: number): void => {
    const a = p[k], b = p[(k + 1) % n], v = a.viz, largo = Math.hypot(b.x - a.x, b.z - a.z), q = (i: number): number => h(300 + 30 * k + i);
    if (!cai[k] || a.junta || !c.porte || largo < COLUNA[0] * 1.9) return;
    const ux = (b.x - a.x) / largo, uz = (b.z - a.z) / largo, nx = -uz, nz = ux, funda = 0.65 * ((gx - a.x) * nx + (gz - a.z) * nz);
    let antes = 0;
    for (let i = 0, s = COLUNA[0] + (COLUNA[1] - COLUNA[0]) * q(0); s < largo - 0.6 * COLUNA[0] && i < 5; i++, s += COLUNA[0] + (COLUNA[1] - COLUNA[0]) * q(i)) {
      const x = a.x + ux * s, z = a.z + uz * s, piso = v?.rocha ? topoDoBloco(v, x, z) : vivoEm(x, z, semente, longe), teto = Math.min(funda, ENTRA_POR_U * (topoDoBloco(c, x, z) - piso - RELEVO_DE + 0.8));
      if (topoDoBloco(c, x, z) - piso < RELEVO_DE || teto < 0.12) { antes = 0; continue; }
      const depois = s + COLUNA[1] < largo ? Math.min(teto, COLUNA_FUNDO * q(10 + i)) : 0, fundo = Math.min(teto, Math.max(antes, depois) + FENDA_FUNDO[0] + (FENDA_FUNDO[1] - FENDA_FUNDO[0]) * q(15 + i)), boca = BOCA[0] + (BOCA[1] - BOCA[0]) * q(20 + i);
      for (const [d, mete, fenda] of [[-boca, antes, true], [0, fundo, true], [boca, depois, false]] as const) vs.push({ x: x + ux * d, z: z + uz * d, k, quina: false, px: x + ux * d, pz: z + uz * d, meio: { nx, nz, mete: Math.min(mete, teto), piso, fenda } });
      antes = depois;
    }
  };
  for (let k = 0; k < n; k++) {
    const a = p[(k + n - 1) % n], b = p[k], q = p[(k + 1) % n], l0 = Math.hypot(a.x - b.x, a.z - b.z), l1 = Math.hypot(q.x - b.x, q.z - b.z), corta = Math.min(0.25 * l0, 0.25 * l1, (0.08 + 0.12 * h(20 + k)) * (0.7 + 0.8 * c.porte));
    if (cai[k] && cai[(k + n - 1) % n] && !b.junta && !a.junta && corta > 0.05) vs.push({ x: b.x + ((a.x - b.x) * corta) / l0, z: b.z + ((a.z - b.z) * corta) / l0, k, quina: true, px: b.x, pz: b.z }, { x: b.x + ((q.x - b.x) * corta) / l1, z: b.z + ((q.z - b.z) * corta) / l1, k, quina: false, px: b.x, pz: b.z });
    else vs.push({ x: b.x, z: b.z, k, quina: false, px: b.x, pz: b.z });
    colunas(k);
  }
  const m = vs.length, tom = 0.78 + 0.4 * h(1), cotas: number[] = [];
  // As peças da coluna, do chão ao topo.
  for (let y = fundo + ENTRA; inteira;) {
    y += (PECA[0] + (PECA[1] - PECA[0]) * h(40 + cotas.length)) * (0.8 + 0.5 * c.porte);
    if (y > c.y - 1.4) break;
    if (h(60 + cotas.length) < PARTE_SE[c.porte]) cotas.push(y);
  }
  cotas.push(Infinity);
  let de = -Infinity, recuo = 0;
  for (let t = 0; t < cotas.length; t++) {
    const ultimo = t === cotas.length - 1, topo: P3[] = [], pe: P3[] = [], faces: boolean[] = [], expostas: boolean[] = [], fendas: boolean[] = [];
    const deita = Math.min(DEITA_MAX[c.porte], DEITA * (0.4 + h(3)) * Math.max(0, c.y - fundo)) * ((t + 1) / cotas.length) + recuo;
    for (let k = 0; k < m; k++) {
      const v = vs[k];
      if (v.meio) {
        const { nx, nz, mete, piso, fenda } = v.meio, cume = topoDoBloco(c, v.x, v.z), cabe = RECUA_POR_U * Math.max(0, cume - piso - RECUA_DE), pe0 = desce[v.k];
        const em = (y: number, r: number): number => mete * Math.max(0, Math.min(1, (y - pe0) / (cume - pe0))) + Math.min(cabe, r);
        const alvo = ultimo ? cume : Math.min(cume, cotas[t] + c.a * (v.x - c.x) + c.b * (v.z - c.z)), d = em(alvo, deita), X = v.x + nx * d, Z = v.z + nz * d, y = Math.min(topoDoBloco(c, X, Z), alvo);
        const segue = t > 0 && pe0 < de, d0 = segue ? em(de, recuo) : 0;
        topo.push([X - x0, y, Z - z0]);
        pe.push([v.x + nx * d0 - x0, Math.min(y - 0.05, Math.max(de, pe0)), v.z + nz * d0 - z0]);
        faces.push(y > pe0 + 0.05);
        expostas.push(!fenda && y > pe0 + ENTRA + 0.2);
        fendas.push(fenda);
        continue;
      }
      fendas.push(false);
      const u = (v.k + n - 1) % n, sob = entra[v.k], solta = aberto[v.k] && !p[v.k].junta && !p[u].junta && (cai[v.k] || cai[u] || !sob);
      // O canto que mal passa do vizinho mal recua: senão a fenda ao lado ficaria sem fundo.
      const cabe = solta ? RECUA_POR_U * Math.max(0, topoDoBloco(c, v.x, v.z) - baixo[v.k] - RECUA_DE) : 0;
      const l = Math.hypot(c.x - v.x, c.z - v.z) || 1, w = solta ? Math.min(0.3, Math.min(cabe, deita) / l) : sob ? -SOB / l : 0, X = v.x + (c.x - v.x) * w, Z = v.z + (c.z - v.z) * w, w0 = solta ? Math.min(0.3, Math.min(cabe, recuo) / l) : 0;
      const y = Math.min(topoDoBloco(c, X, Z), ultimo ? Infinity : cotas[t] + c.a * (X - c.x) + c.b * (Z - c.z));
      // Entre dois blocos altos as quinas recuam e abrem uma fenda: a face dela vai do canto aberto ao fechado, também na terceira rocha do canto, que não recua.
      const seg = vs[(k + 1) % m], fenda = !v.quina && !p[v.k].junta && (fendido[v.k] || fendido[seg.k]);
      // A junta também tem face: é o fundo do risco entre as duas irmãs.
      const face = v.quina || cai[v.k] || fenda || (ultimo && !!p[v.k].junta), ate = Math.min(baixo[v.k], baixo[(v.k + 1) % n], baixo[(v.k + n - 1) % n]) - ENTRA, livre = v.quina ? Math.min(desce[v.k], desce[(v.k + n - 1) % n]) : desce[v.k];
      topo.push([X - x0, y, Z - z0]);
      // A primeira peça que se vê nasce na divisa da célula; as de cima, já recuadas.
      const segue = t > 0 && ate < de, bx = segue ? v.x + (c.x - v.x) * w0 : v.px, bz = segue ? v.z + (c.z - v.z) * w0 : v.pz;
      pe.push([bx - x0, Math.min(y - 0.05, Math.max(de, ate)), bz - z0]);
      faces.push(face && y > (fenda ? ate : livre) + 0.05);
      expostas.push(face && (v.quina || cai[v.k]) && y > livre + ENTRA + 0.2);
    }
    if (ultimo || faces.some(Boolean)) porBloco(out, { topo, pe, faces, expostas, fendas, tom: tom * (0.93 + 0.14 * h(80 + t)), verde: ultimo ? c.verde : 0.15 * c.verde, chanfro: 0.05 + 0.06 * h(5), grande: true });
    if (!ultimo) { de = cotas[t] - 0.25; recuo += RECUO[0] + (RECUO[1] - RECUO[0]) * h(90 + t); }
  }
  for (let k = 0; k < n; k++) {
    const a = p[k], b = p[(k + 1) % n], y = a.viz && cai[k] ? fundos.get(a.viz) : undefined;
    if (y !== undefined && y < desce[k]) porFundo(out, [a.x - x0, desce[k] + 0.1, a.z - z0], [b.x - x0, desce[k] + 0.1, b.z - z0], y - ENTRA, tom);
  }
  // O capim sobe na pedra: tufos no pé das faces que saem do chão vivo.
  for (let k = 0; k < n; k++) {
    const a = p[k], b = p[(k + 1) % n], largo = Math.hypot(b.x - a.x, b.z - a.z);
    if (!cai[k] || a.viz?.rocha || a.junta) continue;
    for (let i = 0; i < Math.min(TUFOS_POR_ARESTA, Math.round(largo / TUFO_NO_PE)); i++) {
      const q = (j: number): number => h(700 + 60 * k + 11 * i + j), w = q(0), x = a.x + (b.x - a.x) * w, z = a.z + (b.z - a.z) * w;
      if (q(1) < 0.8) porTufo(out, x - x0, vivoEm(x, z, semente, longe), z - z0, 0.28 + 0.4 * q(2) ** 2, 4, (j) => h(900 + 60 * k + 11 * i + j));
    }
  }
  // Capim na beira do bloco verde.
  if (c.verde > 0.4) for (let t = 0; t < 2; t++) {
    const v = vs[Math.floor(h(7 + t) * m)], w = 0.35 + 0.4 * h(9 + t), X = v.x + (c.x - v.x) * w, Z = v.z + (c.z - v.z) * w;
    porTufo(out, X - x0, topoDoBloco(c, X, Z), Z - z0, 0.3 + 0.25 * h(11 + t), 6, (q) => h(200 + 40 * t + q));
  }
}
