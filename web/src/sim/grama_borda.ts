/**
 * A BORDA DO GRAMADO NA BEIRA: onde a grama acaba na água e na lama ela não é cortada, ela se desfaz.
 *
 * O gramado cheio transborda: perto da linha o painel do carpete se parte em pedaços menores, de tamanho sorteado, que tombam
 * para fora; por cima e além dela seguem touceirinhas de fios soltos, do denso ao ralo, sobre a lama. Nenhum canto de painel
 * fica à vista, e a linha não se lê.
 * Puro: sem `three`, DOM ou `Math.random`; roda no Worker.
 */
import { direcaoLocal } from './curva_arvore';
import { hash2, ruidoValor, smoothstep } from './mapa/ruido';

/** O que a borda muda numa planta: largura e altura (fatores), o tombo (rad) e para onde (x, z), e quanto o pé leva a cor da terra (0 a 1). */
export interface NaBorda { larg: number; alto: number; tombo: number; dx: number; dz: number; terra: number }

/** As casas por unidade da chave de um pé, e o passo entre as linhas dela. */
const POR_U = 512, LINHA = 2 ** 26;
/** A chave do pé em (x, z): um número, que custa bem menos que um texto. */
export const chaveDoPe = (x: number, z: number): number => Math.round(x * POR_U) * LINHA + Math.round(z * POR_U);
/** Os pés que podem cair no quadrado de canto (x0, z0) e lado `lado`; `undefined` sem nenhum. */
export function pesNoQuadrado(pes: ReadonlyMap<number, number>, x0: number, z0: number, lado: number): Map<number, number> | undefined {
  const out = new Map<number, number>(), folga = 1 / POR_U;
  for (const [k, terra] of pes) {
    const q = Math.round(k / LINHA), x = q / POR_U - x0, z = (k - q * LINHA) / POR_U - z0;
    if (x >= -folga && z >= -folga && x <= lado + folga && z <= lado + folga) out.set(k, terra);
  }
  return out.size ? out : undefined;
}

type Onde = (x: number, z: number) => boolean;

/** Os aros (u) em volta do pé em que se procura a linha, e os pontos de cada um: o rumo, o raio e o deslocamento. */
const AROS = [0.14, 0.32, 0.55, 0.85, 1.2] as const, PONTOS = 12;
const VOLTA = Float64Array.from(AROS.flatMap((r, a) => Array.from({ length: PONTOS }, (_, i) => {
  const t = ((i + (a % 2) / 2) * 2 * Math.PI) / PONTOS;
  return [Math.cos(t) * r, Math.sin(t) * r, Math.cos(t) / r, Math.sin(t) / r];
}).flat()));
/** Os aros que dizem primeiro se há linha por perto. */
const SONDA = [4, 2] as const;

/** Quão perto da linha está o ponto (1 nela, 0 além do último aro), e para que lado fica o que não é `aqui` (unitário; 0, 0 sem lado). `aqui`: `onde` responde `vale`. */
export function beirada(onde: Onde, x: number, z: number, vale = true): { perto: number; dx: number; dz: number } {
  let soma = 0, dx = 0, dz = 0, linha = false;
  // A maioria está longe: dois aros inteiros sem linha bastam.
  for (let s = 0; s < SONDA.length && !linha; s++) for (let i = SONDA[s] * PONTOS * 4, fim = i + PONTOS * 4; i < fim; i += 4) {
    if (onde(x + VOLTA[i], z + VOLTA[i + 1]) !== vale) { linha = true; break; }
  }
  if (!linha) return { perto: 0, dx, dz };
  for (let a = 0, i = 0; a < AROS.length; a++) {
    let n = 0;
    for (const fim = i + PONTOS * 4; i < fim; i += 4) {
      if (onde(x + VOLTA[i], z + VOLTA[i + 1]) === vale) continue;
      n++; dx += VOLTA[i + 2]; dz += VOLTA[i + 3];
    }
    soma += Math.min(1, (2 * n) / PONTOS);
  }
  const l = Math.hypot(dx, dz);
  return { perto: soma / AROS.length, dx: l > 1e-6 ? dx / l : 0, dz: l > 1e-6 ? dz / l : 0 };
}

/** Um número 0 a 1 do lugar: o mesmo em qualquer janela. */
const sorte = (x: number, z: number, sal: number): number => hash2(Math.round(x * 512), Math.round(z * 512), sal);
const SAL = 88211;

/** O tombo (rad) da planta na linha: o menor e o maior. */
const TOMBA: readonly [number, number] = [0.25, 1.0];

/** Um pedaço do painel: o pé, o que muda nele e o giro. */
export interface Pedaco { x: number; z: number; giro: number; em: NaBorda }

/**
 * O painel de pé (x, z) e largura `w`, desfeito para a borda: `null` longe dela. `seco`: o ponto está em terra? Só o que está na
 * linha se parte em dois: um passo para dentro o carpete já tapa o pé dele.
 */
export function painelNaBorda(grama: Onde, seco: Onde, x: number, z: number, w: number, giro: number): Pedaco[] | null {
  const b = beirada(grama, x, z);
  if (b.perto < 0.06) return null;
  const c = b.perto, n = c > 0.72 ? 2 : 1, out: Pedaco[] = [];
  for (let i = 0; i < n; i++) {
    const r = (k: number): number => sorte(x, z, SAL + i * 16 + k);
    const larg = 1 + ((n === 1 ? 0.8 : 0.48) + 0.34 * r(0) - 1) * Math.min(1, c * 1.5);
    // Os pedaços cobrem o lugar do painel: o primeiro no pé dele, o outro de um lado, ao longo da linha.
    const lado = i === 0 ? 0 : (r(7) < 0.5 ? 1 : -1) * (0.26 + 0.16 * r(1)) * w, fundo = i === 0 ? 0 : (0.16 * r(2) - 0.12) * w;
    let px = x - b.dz * lado + b.dx * fundo, pz = z + b.dx * lado + b.dz * fundo;
    const [dx, dz] = direcaoLocal(b.dx, b.dz, (r(3) - 0.5) * 1.5);
    let k = larg;
    // O pé fica em terra: o que não cabe recua, e por fim encolhe.
    for (let t = 0; t < 5 && !peSeco(seco, px, pz, (w * k) / 2); t++) { px -= b.dx * 0.07; pz -= b.dz * 0.07; if (t > 1) k *= 0.75; }
    if (!seco(px, pz)) {
      if (i) continue;
      px = x; pz = z;
    }
    out.push({
      x: px, z: pz, giro: giro + i * 1.9 + r(4) * 0.8,
      em: { larg: k, alto: 1 - c * (0.1 + 0.45 * r(5)), tombo: c * (TOMBA[0] + (TOMBA[1] - TOMBA[0]) * r(6)), dx, dz, terra: c * 0.3 },
    });
  }
  return out;
}

/** Os quatro lados do pé, de meia largura `m`, estão em terra? */
const peSeco = (seco: Onde, x: number, z: number, m: number): boolean =>
  seco(x, z) && seco(x + m, z) && seco(x - m, z) && seco(x, z + m) && seco(x, z - m);

/** O fio do semeio perto da borda: tomba como ela; `null` longe. */
export function fioNaBorda(grama: Onde, x: number, z: number): NaBorda | null {
  const b = beirada(grama, x, z);
  if (b.perto < 0.06) return null;
  const c = b.perto, r = (k: number): number => sorte(x, z, SAL + 64 + k), [dx, dz] = direcaoLocal(b.dx, b.dz, (r(0) - 0.5) * 1.8);
  return { larg: 1, alto: 1 - c * 0.5 * r(1), tombo: c * (TOMBA[0] + (TOMBA[1] - TOMBA[0]) * r(2)), dx, dz, terra: c * 0.3 };
}

/** O lado (u) da casa em que nasce no máximo uma touceirinha, e o tamanho das manchas em que elas se juntam. */
const CASA = 0.21, MANCHA = 1.1;
/** Até onde (u) do centro dela a touceirinha põe um fio. */
export const TOUCEIRA = 0.09;
/** Dentro do gramado, as touceirinhas começam a esta proximidade da linha. */
const DE_DENTRO = 0.68;
/** Fora dele, são cheias até a primeira proximidade e somem na segunda: nenhuma fica perdida no meio da lama. */
const DE_FORA: readonly [number, number] = [0.85, 0.07];
/** A que distância (u) tem de haver painel do carpete: a margem deixa grama em ilhas em que o semeio não planta, e ali o fio nasceria sozinho na lama. */
const TAPETE_DENTRO = 0.6, TAPETE_FORA = 1;

/**
 * As touceirinhas soltas de uma área: fios que cobrem a linha e seguem para fora dela, mais ralos, mais baixos e mais tombados. `daBeira`: o
 * ponto está onde a linha pode passar? `podeCair`: nele o solto nasce (em terra, fora de pedra e de parede)? `aros`: a mesma `grama`, lembrada.
 * `tapete`: há painel a menos de tanto (u) do ponto?
 */
export function* fiosSoltos(grama: Onde, aros: Onde, daBeira: Onde, podeCair: Onde, tapete: (x: number, z: number, raio: number) => boolean, x0: number, z0: number, largura: number, altura: number): Generator<Pedaco[]> {
  for (let j = Math.floor(z0 / CASA); j < (z0 + altura) / CASA; j++) for (let i = Math.floor(x0 / CASA); i < (x0 + largura) / CASA; i++) {
    const r = (k: number): number => hash2(i, j, SAL + 128 + k);
    const x = (i + r(0)) * CASA, z = (j + r(1)) * CASA;
    if (x < x0 || z < z0 || x >= x0 + largura || z >= z0 + altura || !daBeira(x, z)) continue;
    const dentro = grama(x, z), b = beirada(aros, x, z, dentro), c = b.perto;
    const mancha = ruidoValor(x / MANCHA, z / MANCHA, SAL);
    if (r(2) > (dentro ? (c - DE_DENTRO) * 3 : smoothstep(DE_FORA[1], DE_FORA[0], c) * (0.45 + 1.1 * mancha))) continue;
    // Por último, o que mais custa: poucas casas chegam aqui.
    if (!tapete(x, z, dentro ? TAPETE_DENTRO : TAPETE_FORA) || !podeCair(x, z)) continue;
    // De fora, a linha fica para trás.
    const fx = dentro ? b.dx : -b.dx, fz = dentro ? b.dz : -b.dz, n = (dentro ? 1 : 2) + Math.floor(r(3) * (dentro ? 2 : 2.8 - 1.8 * c)), fios: Pedaco[] = [];
    for (let k = 0; k < n; k++) {
      const s = (q: number): number => hash2(i * 8 + k, j, SAL + 160 + q), a = ((k + s(0) * 0.8) / n) * 2 * Math.PI, raio = 0.02 + (TOUCEIRA - 0.02) * s(1);
      const px = x + Math.cos(a) * raio, pz = z + Math.sin(a) * raio;
      if (!podeCair(px, pz)) continue;
      // A touceira abre em leque e pende para fora do gramado.
      const ux = fx + Math.cos(a) * 0.7, uz = fz + Math.sin(a) * 0.7, l = Math.hypot(ux, uz) || 1;
      fios.push({
        x: px, z: pz, giro: s(2) * 2 * Math.PI,
        em: { larg: dentro ? 1 + 0.7 * s(3) : 0.55 + 0.4 * s(3), alto: (0.5 + 0.6 * s(4)) * (dentro ? 1 : 0.4 + 0.45 * c), tombo: 0.25 + 0.75 * s(5), dx: ux / l, dz: uz / l, terra: dentro ? 0.4 : 0.8 },
      });
    }
    if (fios.length) yield fios;
  }
}
