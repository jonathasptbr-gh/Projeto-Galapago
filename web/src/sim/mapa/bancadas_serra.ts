/**
 * AS BANCADAS DA SERRA NOVA: a rocha em camadas que sai do chão em degraus
 * atravessados ao vento. O lado do vento sobe rente à relva e entra nela; o
 * lado abrigado quebra em blocos encaixados, com degraus mais baixos na frente
 * e pedras caídas adiante. No topo de cada serra, a coroa de pedra.
 *
 * São `Laje`s: vão na malha única das lajes do chunk, feita no Worker, com a
 * rocha dos paredões; o corpo sobe nelas, e planta nenhuma nasce por dentro.
 * Puro; memória por trecho.
 */
import { alturaJogoEm } from './altura_jogo';
import { clareirasPerto } from './clareiras';
import { FRESTA, area, cortar, quebrar, sobreALaje, type Laje, type Ponto } from './lajes_montanha';
import { noPeDaFormacao } from './formacoes_montanha';
import { chaveDoMundo, pesoDaMontanha, somaDaMontanha } from './montanha';
import { CASTELO, castelosNaArea, type Castelo } from './pedras_serra';
import { distanciaDaAguaDoRelevo } from './relevo';
import { sal } from './campo';
import { ENTRE_FIADAS, SERRA_VIVA, expostoEm, naFiada, pontoDaFiada, rumoDasFiadas, serraEm } from './serra_viva';
import { TRECHO, afloraEm, degrauDoTrecho } from './serra_nova';
import { clamp01, hash2, smoothstep } from './ruido';

const S_BANCO = 64063;
/** Quanto (u) o corpo da pedra entra no chão, e até onde (u) as pedras de um trecho se afastam do meio dele. */
const ENTRA = 0.25;
const ALCANCE = 11;
/** A maior face (u) em que ela ainda sobe andando, e a maior inclinação do topo (tangente). */
const FACE = 0.95;
const TOMBA = 0.3;
/** O mais alto (u) que a beira de um bloco que não barra fica do chão. */
const DEGRAU = 1.2;
const DA_AGUA = 1.6;

type Chao = (x: number, z: number) => number;

/** A pedra de contorno `cantos` com o topo no plano `y = a·x + b·z + c`; `null` se ela não aparece. */
function pedra(cantos: Ponto[], [a, b, pedido]: readonly [number, number, number], h: (q: number) => number, chao: Chao, musgo: number, barra = false): Laje | null {
  const inteira = area(cantos) > 0 ? cantos : [...cantos].reverse(), p = quebrar(inteira, h);
  let x = 0, z = 0, raio = 0, livre = Infinity, alto = -Infinity, c = pedido;
  for (const [px, pz] of p) { x += px / p.length; z += pz / p.length; }
  // Alto demais em algum canto, o bloco inteiro afunda até o degrau que ela sobe.
  if (!barra) for (const [px, pz] of p) c = Math.min(c, chao(px, pz) + DEGRAU - a * px - b * pz);
  const cos = 1 / Math.hypot(1, a, b), fundo: number[] = [];
  for (let i = 0; i < p.length; i++) {
    const [px, pz] = p[i], [qx, qz] = p[(i + 1) % p.length], face = a * px + b * pz + c - chao(px, pz);
    raio = Math.max(raio, Math.hypot(px - x, pz - z));
    livre = Math.min(livre, Math.abs((qx - px) * (z - pz) - (qz - pz) * (x - px)) / (Math.hypot(qx - px, qz - pz) || 1));
    alto = Math.max(alto, face);
    fundo.push(Math.max(0.12, face * cos + ENTRA));
  }
  return alto < 0.08 ? null : { borda: p.flat(), x, z, raio, livre, a, b, c, fundo, tom: h(83), musgo: clamp01(musgo), serra: true, ...(barra ? { barra: true } : {}) };
}

/** Área (u²) acima da qual o bloco racha; a `FRESTA` às vezes é larga. */
const RACHA = 1.35;

/** 1 no círculo, perto de 0 no caco comprido. */
function cheio(p: readonly Ponto[]): number {
  let volta = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; volta += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  return (4 * Math.PI * area(p)) / (volta * volta || 1);
}
/** A parte mais fina que isto não se desprende: o bloco fica inteiro. */
const CACO = 0.62;

/** O bloco rachado em até quatro, cada parte um pouco mais alta, baixa ou torta que a outra: `solto` diz quanto (u). */
function rachada(cantos: Ponto[], plano: readonly [number, number, number], h: (q: number) => number, chao: Chao, musgo: number, solto: number, barra = false, vezes = 2, q = 0): Laje[] {
  const inteira = area(cantos) > 0 ? cantos : [...cantos].reverse(), s = area(inteira), meu = (w: number): number => h(w + 100 * q);
  const so = (): Laje[] => { const l = pedra(inteira, plano, meu, chao, musgo, barra); return l ? [l] : []; };
  if (!vezes || s < RACHA * (0.8 + 0.9 * meu(90))) return so();
  let x = 0, z = 0, longe = 0, ux = 1, uz = 0;
  for (const p of inteira) { x += p[0] / inteira.length; z += p[1] / inteira.length; }
  for (const p of inteira) { const l = Math.hypot(p[0] - x, p[1] - z); if (l > longe) { longe = l; ux = (p[0] - x) / l; uz = (p[1] - z) / l; } }
  const g = 0.9 * (meu(91) - 0.5), nx = ux * Math.cos(g) - uz * Math.sin(g), nz = ux * Math.sin(g) + uz * Math.cos(g), d = nx * x + nz * z + 0.3 * longe * (meu(92) - 0.5), f = FRESTA[0] + (FRESTA[1] - FRESTA[0]) * meu(93) ** 2;
  const partes = ([1, -1] as const).map((e) => cortar([...inteira], e * nx, e * nz, e * d - f));
  if (partes.some((p) => p.length < 3 || area(p) < 0.2 || cheio(p) < CACO)) return so();
  return partes.flatMap((parte, j) => {
    const a = plano[0] + 0.16 * (meu(94 + j) - 0.5), b = plano[1] + 0.16 * (meu(96 + j) - 0.5);
    let mx = 0, mz = 0;
    for (const p of parte) { mx += p[0] / parte.length; mz += p[1] / parte.length; }
    // Só desce: a parte mais alta é a do bloco inteiro.
    return rachada(parte, [a, b, plano[0] * mx + plano[1] * mz + plano[2] - solto * meu(98 + j) - a * mx - b * mz], h, chao, musgo, 0.6 * solto, barra, vezes - 1, 2 * q + 1 + j);
  });
}

/** O contorno torto de uma pedra solta. */
function redondo(x: number, z: number, raio: number, giro: number, comprida: number, h: (q: number) => number): Ponto[] {
  const n = 5 + Math.floor(2 * h(1)), c = Math.cos(giro), s = Math.sin(giro);
  return Array.from({ length: n }, (_, i) => {
    const g = ((i + 0.55 * (h(10 + i) - 0.5)) * 2 * Math.PI) / n, r = raio * (0.85 + 0.3 * h(20 + i)), u = Math.cos(g) * r * comprida, v = Math.sin(g) * r;
    return [x + u * c - v * s, z + u * s + v * c] as const;
  });
}

/** No pé da montanha os degraus seguem, mais raros na beira de fora e mais juntos onde a rocha dela começa; a altura (u) em que as lajes dela tomam o lugar. */
const NO_PE: readonly [number, number] = [0.16, 0.5];
const PE_ATE = 12;

/** 0..1: quanto o lugar é de degrau. Na serra, ela própria; no pé da montanha, o sorteio `sorte` do trecho. */
function deDegrau(x: number, z: number, semente: number, sorte: number): number {
  const serra = serraEm(x, z, semente), peso = pesoDaMontanha(x, z, semente);
  if (peso <= 0) return serra;
  const h = somaDaMontanha(x, z, semente);
  if (h > PE_ATE || noPeDaFormacao(x, z, semente, 1)) return 0;
  // O que ali já seria serra não fosse a montanha segue com os degraus dela.
  const pe = serra / Math.max(0.05, 1 - peso) > 0.5 || sorte < NO_PE[0] + (NO_PE[1] - NO_PE[0]) * smoothstep(1, 9, h);
  return pe ? 1 : 0;
}

/** Para que lado (1: sotavento) a camada quebra. Com o morro subindo forte para sotavento ela quebra para o outro: a face nunca olha para dentro da encosta. */
function ladoDaFace(meio: { x: number; z: number }, semente: number): 1 | -1 {
  const r = rumoDasFiadas(semente), nx = -Math.sin(r), nz = Math.cos(r), chao: Chao = (x, z) => alturaJogoEm(x, z, semente);
  return (chao(meio.x + 2 * nx, meio.z + 2 * nz) - chao(meio.x - 2 * nx, meio.z - 2 * nz)) / 4 > 0.16 ? -1 : 1;
}

const abrigos = new Map<number, boolean>();
let mundoDosAbrigos = Number.NaN;
/** Há pedra no trecho, com a face para o lado sem vento? Só ali a planta acha abrigo. */
export function trechoAbriga(k: number, i: number, semente: number): boolean {
  const mundo = chaveDoMundo(semente), chave = k * 1048576 + i;
  if (mundo !== mundoDosAbrigos || abrigos.size > 20_000) { abrigos.clear(); mundoDosAbrigos = mundo; }
  let v = abrigos.get(chave);
  if (v === undefined) {
    const degrau = degrauDoTrecho(k, i, semente);
    abrigos.set(chave, v = !!degrau && pedrasDoTrecho(k, i, semente).length > 0 && ladoDaFace(pontoDaFiada(k, degrau.t, semente), semente) > 0);
  }
  return v;
}

function fazerTrecho(k: number, i: number, semente: number): Laje[] {
  const banco = degrauDoTrecho(k, i, semente);
  if (!banco) return [];
  const meio = pontoDaFiada(k, banco.t, semente);
  const sorte = hash2(k, i, sal(S_BANCO + 23, semente));
  if (deDegrau(meio.x, meio.z, semente, sorte) < 0.55 || !afloraEm(k, i, meio.x, meio.z, semente)) return [];
  if (castelosNaArea(meio.x, meio.z, meio.x, meio.z, semente, CASTELO.ocupa + 4).length) return [];
  if (clareirasPerto(meio.x - 5, meio.z - 5, meio.x + 5, meio.z + 5, semente, 1).length) return [];
  const chao: Chao = (x, z) => alturaJogoEm(x, z, semente), s = sal(S_BANCO, semente);
  const r = rumoDasFiadas(semente), nx = -Math.sin(r), nz = Math.cos(r);
  const lado = ladoDaFace(meio, semente);
  // No pé da montanha o chão é de campo e a grama, alta: o degrau é o do lugar exposto, para não sumir nela.
  const exposto = Math.max(expostoEm(meio.x, meio.z, semente), pesoDaMontanha(meio.x, meio.z, semente)), out: Laje[] = [];
  /** O ponto a `t` u ao longo da fiada e `u` u para o lado da face. */
  const em = (t: number, u: number): Ponto => { const p = pontoDaFiada(k, t, semente); return [p.x + u * lado * nx, p.z + u * lado * nz]; };
  const por = (...lajes: Array<Laje | null>): void => {
    for (const l of lajes) if (l && deDegrau(l.x, l.z, semente, sorte) > 0.45 && distanciaDaAguaDoRelevo(l.x, l.z, l.raio + DA_AGUA, semente) >= l.raio + DA_AGUA) out.push(l);
  };
  /** O bloco entre `t0` e `t1`, de `u0` (atrás) a `u1` (a face): `alta` é a altura da face, e o fundo entra na relva. */
  const bloco = (t0: number, t1: number, u0: number, u1: number, alta: number, rente: boolean, h: (q: number) => number, musgo: number): void => {
    const f = 0.02 + 0.05 * h(70), t = (t0 + t1) / 2, [fx, fz] = em(t, u1), [ax, az] = em(t, u0);
    const frente = chao(fx, fz) + Math.min(FACE, alta), cai = frente - (chao(ax, az) + (rente ? 0.04 : 0.1));
    const inclina = Math.max(-0.12, Math.min(TOMBA, cai / (u1 - u0))), torce = 0.09 * (h(71) - 0.5);
    const a = inclina * lado * nx + torce * nz, b = inclina * lado * nz - torce * nx;
    por(...rachada([em(t0 + f, u0 - 0.25 * h(72)), em(t1 - f, u0 - 0.25 * h(73)), em(t1 - f, u1 + 0.18 * (h(74) - 0.5)), em(t0 + f, u1 + 0.18 * (h(75) - 0.5))], [a, b, frente - a * fx - b * fz], h, chao, musgo, 0.3 * alta));
  };
  const comeca = banco.t - banco.meia, comprimento = 2 * banco.meia;
  let t = comeca, q = 0;
  while (t < comeca + comprimento - 0.5) {
    const h = (w: number): number => hash2(k * 512 + q * 128 + w, i, s), largura = Math.min(comeca + comprimento - t, 0.95 + 1.5 * h(0) ** 1.2);
    // O degrau é mais alto no meio e se afunda no chão nas pontas.
    const e = 1 - Math.abs((2 * (t + largura / 2 - comeca)) / comprimento - 1) ** 2.2;
    const alta = 0.2 + (0.42 + 0.3 * exposto) * e * (0.7 + 0.6 * h(1)), funda = 1 + 1.1 * h(2) * (0.4 + 0.6 * e), sai = 0.55 * (h(3) - 0.5);
    bloco(t, t + largura, sai - funda, sai, alta, true, h, 0.15 + 0.5 * h(4));
    const g = (w: number): number => h(w + 200);
    if (e > 0.3 && h(5) < 0.72) bloco(t + 0.15 * h(6), t + largura - 0.15 * h(7), sai - 0.05, sai + 0.55 + 0.6 * h(8), alta * (0.4 + 0.2 * h(9)), false, g, 0.55 + 0.45 * h(10));
    if (e > 0.6 && h(11) < 0.4) {
      const y = (w: number): number => h(w + 330), [bx, bz] = em(t + largura / 2, sai - 0.62 * funda), topo = chao(bx, bz) + alta * 0.9 + 0.3 + 0.4 * h(12);
      const tx = 0.12 * (h(13) - 0.5), tz = 0.12 * (h(14) - 0.5);
      por(pedra([em(t + 0.12, sai - 0.95 * funda), em(t + largura * (0.65 + 0.3 * h(15)), sai - 0.95 * funda), em(t + largura * (0.6 + 0.3 * h(16)), sai - 0.35 * funda), em(t + 0.16, sai - 0.3 * funda)], [tx, tz, topo - tx * bx - tz * bz], y, chao, 0.3 * h(17)));
    }
    t += largura;
    q++;
  }
  // As que se soltaram da face: grandes perto dela, menores adiante, meio enterradas.
  const soltas = 1 + Math.floor(3.4 * hash2(k, i, s + 5));
  for (let j = 0; j < soltas; j++) {
    const h = (w: number): number => hash2(k * 512 + 400 + w, i * 16 + j, s + 6), longe = 0.9 + 2.9 * h(0), raio = (0.3 + 0.5 * h(2) ** 1.5) * (1.1 - 0.12 * longe);
    const [x, z] = em(comeca + comprimento * (0.08 + 0.84 * h(3)), longe), tomba = 0.12 + 0.24 * h(4), vira = h(5) * 6.28, a = tomba * Math.cos(vira), b = tomba * Math.sin(vira);
    por(pedra(redondo(x, z, raio, h(6) * 3.14, 1 + 0.5 * h(7), h), [a, b, chao(x, z) + raio * (0.45 + 0.45 * h(8)) - a * x - b * z], h, chao, 0.6 * h(9)));
  }
  return out;
}

/** A coroa de pedra do topo: blocos altos em ferradura aberta para sotavento, com degraus na volta. Os altos barram. */
function fazerCoroa(c: Castelo, semente: number): Laje[] {
  const chao: Chao = (x, z) => alturaJogoEm(x, z, semente), out: Laje[] = [], s = sal(S_BANCO + 9, semente);
  const ALTOS = [2.7, 2.1, 2.35, 1.5, 1.7, 1.1, 1.2] as const, VOLTAS = [0, 0.52, -0.5, 1.02, -1.0, 1.5, -1.5] as const;
  for (let j = 0; j < ALTOS.length; j++) {
    const h = (q: number): number => hash2(Math.floor(c.x) * 64 + q, Math.floor(c.z) * 8 + j, s), g = c.abre + Math.PI + VOLTAS[j] + 0.1 * (h(0) - 0.5), r = CASTELO.raio + 0.35 * (h(1) - 0.5);
    const x = c.x + r * Math.cos(g), z = c.z + r * Math.sin(g), raio = 0.95 + 0.35 * h(2), tomba = 0.05 + 0.1 * h(3), a = -tomba * Math.cos(g), b = -tomba * Math.sin(g);
    const ls = rachada(redondo(x, z, raio, g + Math.PI / 2, 1.15, h), [a, b, chao(x, z) + ALTOS[j] * (0.9 + 0.2 * h(4)) - a * x - b * z], h, chao, 0.25 * h(5), 0.75, true);
    out.push(...ls);
    // Por fora, o degrau que encosta nela.
    const f = (q: number): number => h(q + 60), gx = c.x + (r + 1.35) * Math.cos(g + 0.18), gz = c.z + (r + 1.35) * Math.sin(g + 0.18), d = 0.75 + 0.3 * f(2), ta = 0.1 * (f(3) - 0.5), tb = 0.1 * (f(4) - 0.5);
    out.push(...rachada(redondo(gx, gz, d, g + Math.PI / 2, 1.3, f), [ta, tb, chao(gx, gz) + 0.35 + 0.45 * f(5) - ta * gx - tb * gz], f, chao, 0.4 + 0.5 * f(6), 0.2));
  }
  return out;
}

const trechos = new Map<string, Laje[]>();
let mundoDosTrechos = Number.NaN;
function guardado(chave: string, semente: number, faz: () => Laje[]): Laje[] {
  const mundo = chaveDoMundo(semente);
  if (mundo !== mundoDosTrechos || trechos.size > 6000) { trechos.clear(); mundoDosTrechos = mundo; }
  let v = trechos.get(chave);
  if (!v) trechos.set(chave, v = faz());
  return v;
}

/** Chance do trecho com degrau ter pinheiro, e a de ele ter um companheiro menor. */
const PINHEIRO = 0.4;
const DOIS = 0.35;

/** As células (`x,z`) dos pinheiros solitários do retângulo: na ponta do degrau, do lado abrigado, longe da pedra e do castelo. */
export function pinheirosNaArea(x0: number, z0: number, x1: number, z1: number, semente: number): Set<string> {
  const out = new Set<string>();
  if (!SERRA_VIVA.nova || !Number.isFinite(semente)) return out;
  const s = sal(S_BANCO + 17, semente), r = rumoDasFiadas(semente);
  for (const [k, i] of trechosNaArea(x0, z0, x1, z1, semente)) {
    const h = (q: number): number => hash2(k * 32 + q, i, s), degrau = degrauDoTrecho(k, i, semente);
    if (!degrau || h(0) >= PINHEIRO || !pedrasDoTrecho(k, i, semente).length) continue;
    const ponta = h(1) < 0.5 ? -1 : 1;
    for (let q = 0; q < (h(2) < DOIS ? 2 : 1); q++) {
      const p = pontoDaFiada(k, degrau.t + ponta * (degrau.meia - 0.4 - 1.7 * q), semente), d = 2 + 0.9 * h(3 + q), x = Math.floor(p.x - d * Math.sin(r)), z = Math.floor(p.z + d * Math.cos(r)), mx = x + 0.5, mz = z + 0.5;
      if (serraEm(mx, mz, semente) + pesoDaMontanha(mx, mz, semente) < 0.5 || castelosNaArea(mx, mz, mx, mz, semente, CASTELO.ocupa).length) continue;
      if (bancadasNaArea(mx - 1, mz - 1, mx + 1, mz + 1, semente).some((l) => sobreALaje(l, mx, mz, 0.7))) continue;
      out.add(`${x},${z}`);
    }
  }
  return out;
}

/** A coroa de um castelo. */
export const coroaDoCastelo = (c: Castelo, semente: number): Laje[] => guardado(`c${c.x},${c.z}`, semente, () => fazerCoroa(c, semente));

/** Os trechos de degrau (fiada, trecho) que podem chegar ao retângulo. */
function trechosNaArea(x0: number, z0: number, x1: number, z1: number, semente: number): Array<[number, number]> {
  const cantos = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => naFiada(x, z, semente)), out: Array<[number, number]> = [], F = 5;
  const ws = cantos.map((c) => c.w), ts = cantos.map((c) => c.t);
  // A ondulação varia dentro de uma área grande: a folga cobre a diferença.
  const G = F + Math.min(5, 0.3 * (x1 - x0));
  for (let k = Math.floor((Math.min(...ws) - G) / ENTRE_FIADAS); k * ENTRE_FIADAS <= Math.max(...ws) + G; k++) for (let i = Math.floor((Math.min(...ts) - F) / TRECHO); i * TRECHO <= Math.max(...ts) + F; i++) {
    const p = pontoDaFiada(k, (i + 0.5) * TRECHO, semente);
    if (p.x < x0 - ALCANCE || p.x > x1 + ALCANCE || p.z < z0 - ALCANCE || p.z > z1 + ALCANCE) continue;
    out.push([k, i]);
  }
  return out;
}

const pedrasDoTrecho = (k: number, i: number, semente: number): Laje[] => guardado(`${k},${i}`, semente, () => fazerTrecho(k, i, semente));

/** As pedras da serra nova que podem tocar o retângulo. */
export function bancadasNaArea(x0: number, z0: number, x1: number, z1: number, semente: number): Laje[] {
  if (!SERRA_VIVA.nova || !Number.isFinite(semente)) return [];
  const out: Laje[] = [], toca = (l: Laje): boolean => l.x + l.raio > x0 && l.x - l.raio < x1 && l.z + l.raio > z0 && l.z - l.raio < z1;
  for (const [k, i] of trechosNaArea(x0, z0, x1, z1, semente)) for (const l of pedrasDoTrecho(k, i, semente)) if (toca(l)) out.push(l);
  for (const c of castelosNaArea(x0, z0, x1, z1, semente)) for (const l of coroaDoCastelo(c, semente)) if (toca(l)) out.push(l);
  return out;
}
