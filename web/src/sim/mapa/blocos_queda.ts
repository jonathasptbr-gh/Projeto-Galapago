/**
 * As pedras das cachoeiras na MONTANHA DE PEDRA, da mesma família dos blocos da
 * encosta. A soleira fica logo abaixo da água, que passa por cima e dobra na
 * beira dela; na larga, um espigão deitado com a cortina a divide da borda ao
 * pé; dos dois lados, ombros em degraus; no poço, o que já caiu, junto das
 * margens, com o meio livre para a água. Puro: uma lista por queda.
 */
import { MOLHADA } from '../pedra_peca';
import type { Plano } from '../rocha_gasta';
import { FORMAS, type Familia, type Pose, altoDoBloco, assentar } from './blocos_pedra';
import { sal } from './campo';
import { R48 } from './hidrografia';
import type { Bloco } from './montanha_pedra';
import { hash2 } from './ruido';

/** O que se lê de uma cachoeira (`cachoeiras.Cachoeira`). */
export interface Queda { linha: ReadonlyArray<readonly [number, number]>; meia: readonly number[]; alto: number }
/** O lugar dela: o chão sem blocos, o nível da água no ponto (`null` no seco) e a distância (u) à travessia de pedras. */
export interface LugarDaQueda {
  chao(x: number, z: number): number;
  nivel(x: number, z: number): number | null;

  passo(x: number, z: number): number;
  /** Quanto (u) o ponto está fora da boca de outra cachoeira. */
  boca(x: number, z: number): number;
}

/** R48 (ensaio): os degraus de pedra da versão B e as pedras que apertam a borda na C: do fundo à frente (u além da borda), de lado a lado e quanto abaixo do nível de cima. */
export const R48_DEGRAUS: ReadonlyArray<readonly [number, number, number, number, number]> = [[-0.4, 1.5, -2.0, -0.35, 3.0], [-0.4, 2.15, -0.35, 1.75, 5.5], [-0.4, 3.0, -1.6, 0.35, 8.0], [-0.4, 2.9, 1.15, 2.3, 9.35]];
export const R48_GARGALO: ReadonlyArray<readonly [number, number, number, number, number]> = [[-1.5, 0.95, -1.75, -0.72, -0.35], [-1.7, 0.7, -3.1, -1.7, -0.7], [-1.5, 0.8, 0.72, 1.7, -0.6], [-1.6, 1.0, 1.65, 2.9, -0.25]];
/** R48 (ensaio): as pedras da corredeira: x, z, meia largura e quanto (u) passam da água (negativo: a água sobe nelas). */
export const R48_PEDRAS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-876.9, -173.5, 0.5, 0.28], [-874.7, -175.1, 0.55, -0.05], [-873.1, -173.6, 0.6, 0.34], [-871.1, -174.7, 0.5, -0.04], [-869.6, -173.0, 0.5, -0.05], [-867.9, -174.0, 0.55, 0.3],
];
const S = 94001;
/** A largura (u) que cada laje da soleira cobre, e quanto (u) o alto dela fica abaixo da água, com e sem sulco. */
const POR_LAJE = 1.25;
const SOB_A_LAMINA: readonly [number, number] = [0.08, 0.3];
/** A largura (u) da cortina que um espigão divide, a que pede dois, e a parte dela que eles podem fechar. */
const DIVIDE: readonly [number, number] = [3.1, 5];
const FECHADA = 0.2;
/** A chance de a larga ter espigão. */
const COM_ESPIGAO = 0.65;
/** A altura (u) de cada pedaço do espigão. */
const PEDACO = 1.7;
/** Quantas vezes a meia largura dele, e mais um pouco, o bloco alcança em planta. */
const ESTICADO = 1.6;
/** Quanto (u) o espigão sai da cortina. */
const SAI = 0.3;
/** A altura (u) de queda por ombro de cada lado, e o maior número deles. */
const POR_OMBRO = 1.9;
const OMBROS = 5;


export const PASSO_NA_AGUA = 0.4;
const EM_VOLTA = Array.from({ length: 12 }, (_, k) => [Math.cos((k * Math.PI) / 6), Math.sin((k * Math.PI) / 6)] as const);
/** O bloco de meia largura `r` no ponto não entra na água desenhada: na cortina ela é mais larga que o rio. */
export const noSeco = (x: number, z: number, r: number, nivel: (x: number, z: number) => number | null): boolean =>
  nivel(x, z) === null && EM_VOLTA.every(([a, b]) => nivel(x + 1.05 * r * a, z + 1.05 * r * b) === null);

/** O bloco passa da água desenhada em algum ponto dela a até `alcance` u? `nivel` lê o ponto `(a, b)` da grade de `PASSO_NA_AGUA`. Com `rente`, a pedra da margem pode entrar um passo da grade na água, se dali em diante ainda há mais dois. */
export function tapaAgua(planos: readonly Plano[], x: number, z: number, alcance: number, nivel: (a: number, b: number) => number | null, rente = false): boolean {
  // Numa grade fixa do mundo: quem lê a água pode guardá-la.
  for (let b = Math.ceil((z - alcance) / PASSO_NA_AGUA); b * PASSO_NA_AGUA <= z + alcance; b++) for (let a = Math.ceil((x - alcance) / PASSO_NA_AGUA); a * PASSO_NA_AGUA <= x + alcance; a++) {
    const alto = altoDoBloco(planos, a * PASSO_NA_AGUA, b * PASSO_NA_AGUA);
    if (alto === -Infinity) continue;
    const agua = nivel(a, b);
    if (agua !== null && alto > agua && !(rente && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([p, q]) => nivel(a + p, b + q) === null && nivel(a - p, b - q) !== null && nivel(a - 2 * p, b - 2 * q) !== null))) return true;
  }
  return false;
}

/** A parte da largura da água que fica livre em qualquer ponto da queda. */
const LIVRE = 0.55;
/** Tira os blocos que, somados, fechariam a água numa seção dela: primeiro o que mais tapa. */
function abrir(blocos: Bloco[], secoes: readonly (readonly (readonly [number, number, number])[])[]): Bloco[] {
  let ficam = blocos;
  for (const secao of secoes) for (;;) {
    const tapa = ficam.map((b) => secao.reduce((q, [x, z, nivel]) => q + (altoDoBloco(b.planos, x, z) > nivel ? 1 : 0), 0));
    const fechados = secao.filter(([x, z, nivel]) => ficam.some((b) => altoDoBloco(b.planos, x, z) > nivel)).length;
    if (fechados <= (1 - LIVRE) * secao.length) break;
    const pior = tapa.indexOf(Math.max(...tapa));
    ficam = ficam.filter((_, i) => i !== pior);
  }
  return ficam;
}

export function blocosDaQueda(q: Queda, onde: LugarDaQueda, semente: number): Bloco[] {
  const out: Bloco[] = [], n = q.linha.length - 1, [bx, bz] = q.linha[0], s = sal(S, semente), i0 = Math.floor(bx * 8), j0 = Math.floor(bz * 8);
  let sorteios = 0;
  const h = (): number => hash2(i0 + 131 * sorteios++, j0, s);
  /** O ponto a `ao` u da borda pela linha (antes dela, negativo) e `lado` u do eixo; `c`, `s`: para onde a água vai. */
  const em = (ao: number, lado: number): { x: number; z: number; c: number; s: number; meia: number } => {
    let i = 0, resta = ao;
    for (;;) {
      const [ax, az] = q.linha[i], [cx, cz] = q.linha[i + 1], l = Math.hypot(cx - ax, cz - az) || 1;
      if (resta <= l || i === n - 1) {
        const c = (cx - ax) / l, d = (cz - az) / l;
        return { x: ax + c * resta - d * lado, z: az + d * resta + c * lado, c, s: d, meia: q.meia[resta > l / 2 ? i + 1 : i] };
      }
      resta -= l;
      i++;
    }
  };
  let comprida = 0;
  for (let i = 0; i < n; i++) comprida += Math.hypot(q.linha[i + 1][0] - q.linha[i][0], q.linha[i + 1][1] - q.linha[i][1]);
  const ponha = (familia: Familia, porte: number, pose: Pose, tom: number): void => {
    if (onde.passo(pose.x, pose.z) < Math.max(pose.largo, pose.fundo) + 0.9) return;
    const formas = FORMAS[familia], { planos, alcance } = assentar(formas[Math.floor(h() * formas.length)], pose, onde.chao, false);
    // O que se estica até o chão, deitado, viraria uma viga.
    if (!(R48 && pose.desce > 2.5) && alcance > ESTICADO * Math.max(pose.largo, pose.fundo) + 0.9) return;
    out.push({
      porte, lugar: 'queda', familia, pose, x: pose.x, z: pose.z, raio: Math.max(pose.largo, pose.fundo), i: i0 + 7 * out.length, j: j0, planos, alcance, verde: 0, tom: tom * (0.92 + 0.16 * h()), encostados: [],
    });
  };
  /** O chão mais baixo a até `r` u do ponto. */
  const fundo = (x: number, z: number, r: number): number => Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => onde.chao(x + a, z + b)));

  // A soleira: de lado a lado, sob a água.
  const largura = 2 * q.meia[0], lajes = Math.max(2, Math.round((largura + 0.5) / POR_LAJE)), cortes = [0];
  for (let k = 0; k < lajes; k++) cortes.push(cortes[k] + 0.5 + h());
  for (let k = 0; k < lajes; k++) {
    const de = (cortes[k] / cortes[lajes] - 0.5) * (largura + 0.5), ate = (cortes[k + 1] / cortes[lajes] - 0.5) * (largura + 0.5), meia = 0.56 * (ate - de), funda = 0.5 + 0.35 * h(), p = em(-funda - 0.1 - 0.35 * h(), (de + ate) / 2);
    let nivel = Infinity;
    for (const a of [-0.9, 0, 0.9]) for (const b of [-0.8, 0, 0.8]) nivel = Math.min(nivel, onde.nivel(p.x + a * funda * p.c - b * meia * p.s, p.z + a * funda * p.s + b * meia * p.c) ?? Infinity);
    if (nivel === Infinity) continue;
    const y = nivel - (h() < 0.35 ? SOB_A_LAMINA[1] : SOB_A_LAMINA[0]), pe = em(0.8, (de + ate) / 2);
    // R48 (ensaio): a soleira avança e desce até o poço, e a parede atrás da água é pedra, não o corte da treliça.
    const sai = R48 && q.alto > 2 ? 0.45 + 0.35 * h() : 0;
    ponha('bloco', 1, { x: p.x + sai * p.c, y, z: p.z + sai * p.s, dx: p.c, dz: p.s, deita: R48 ? 0 : 0.03 * h(), tomba: 0.04 * (h() - 0.5), largo: meia, fundo: funda, alto: 0.6, desce: Math.max(0.6, y - onde.chao(pe.x, pe.z) + 0.3) }, R48 ? 0.76 * MOLHADA : MOLHADA);
  }

  const soleira = out.length;
  // O espigão: segue a cortina por trecho, sempre um pouco fora dela.
  if (!R48 && largura >= DIVIDE[0] && h() < COM_ESPIGAO) {
    const dois = largura >= DIVIDE[1], r = (FECHADA * largura) / (dois ? 4 : 2), qual = h() < 0.5 ? -1 : 1;
    for (const v of dois ? [0.24 * qual, -0.2 * qual] : [0.12 * qual]) {
      const lado = v * largura, meia = r * (0.85 + 0.15 * h());
      for (let i = 0; i < n; i++) {
        const [ax, az] = q.linha[i], [cx, cz] = q.linha[i + 1], l = Math.hypot(cx - ax, cz - az) || 1, c = (cx - ax) / l, d = (cz - az) / l;
        const alto = onde.nivel(ax - d * lado, az + c * lado), baixo = onde.nivel(cx - d * lado, cz + c * lado);
        if (alto === null || baixo === null || alto - baixo < 0.3) continue;
        // Em pedaços desencontrados, um em cima do outro.
        const deita = Math.atan2(l, alto - baixo), k = Math.max(1, Math.round((alto - baixo) / PEDACO));
        for (let t = 0; t < k; t++) {
          const ao = (t + (t ? 0.3 * (h() - 0.5) : 0)) / k, y = alto - ao * (alto - baixo) + 0.14 + 0.3 * h(), funda = 0.6 + 0.4 * h(), atras = ao * l - 0.95 * funda + SAI * (0.7 + 0.6 * h()), v2 = lado + 0.5 * meia * (h() - 0.5), giro = 0.7 * (h() - 0.5);
          ponha(h() < 0.6 ? 'coluna' : 'bloco', 1, {
            x: ax + c * atras - d * v2, y, z: az + d * atras + c * v2, dx: c * Math.cos(giro) - d * Math.sin(giro), dz: d * Math.cos(giro) + c * Math.sin(giro), deita, tomba: 0.24 * (h() - 0.5),
            largo: meia * (0.75 + 0.45 * h()), fundo: funda, alto: 0.5, desce: ((alto - baixo) / k + 0.5) / Math.cos(deita) + 0.5,
          }, MOLHADA);
        }
      }
    }
  }

  // Os ombros: em degraus que descem com a cortina, rente à água.
  const ombros = Math.min(OMBROS, 1 + Math.floor(q.alto / POR_OMBRO));
  for (const e of [-1, 1]) for (let k = 0; k < ombros; k++) {
    let r = (0.55 + 0.06 * Math.min(8, q.alto)) * (0.75 + 0.6 * h()), p = em(0, 0);
    const ao = -0.5 + ((k + 0.2 + 0.6 * h()) / ombros) * (comprida + 0.9), sobe = 0.15 + 0.75 * h(), eixo = em(ao, 0);
    let cabe = false;
    for (let t = 0; t < 9 && !cabe; t++) {
      if (t) r *= 0.94;
      p = em(ao, e * (eixo.meia + 0.9 * r + 0.25 * t));
      cabe = noSeco(p.x, p.z, r, onde.nivel);
    }
    if (!cabe) continue;
    // Olha para baixo e para a água.
    const gira = 0.35 + 0.5 * h(), dx = p.c * Math.cos(gira) + e * p.s * Math.sin(gira), dz = p.s * Math.cos(gira) - e * p.c * Math.sin(gira), nivel = onde.nivel(eixo.x, eixo.z) ?? onde.chao(p.x, p.z);
    const y = Math.min(Math.max(nivel + sobe, onde.chao(p.x, p.z) + 0.3 * r), nivel + 2.6), largo = r * (0.85 + 0.3 * h());
    if (y < onde.chao(p.x, p.z) + 0.1) continue;
    ponha(h() < 0.6 ? 'coluna' : 'bloco', r > 0.9 ? 2 : 1, { x: p.x, y, z: p.z, dx, dz, deita: 0.02, tomba: 0.14 * (h() - 0.5), largo, fundo: r, alto: r, desce: y - fundo(p.x, p.z, 1.2 * r) + 0.4 }, 0.5 * (1 + MOLHADA));
  }

  // O poço: o que já caiu, junto das margens.
  const caidos = Math.min(6, 2 + Math.floor(q.alto / 1.8));
  for (let k = 0; k < caidos; k++) {
    const e = k % 2 ? 1 : -1, r = (0.32 + 0.07 * Math.min(6, q.alto) * h()) * (k < 2 ? 1.25 : 1), ao = comprida + 0.25 + 1.5 * h(), p = em(ao, e * q.meia[n] * (0.92 + 0.3 * h())), nivel = onde.nivel(p.x, p.z);
    if (onde.boca(p.x, p.z) < r) continue;
    const y = nivel === null ? onde.chao(p.x, p.z) + 0.5 * r : nivel + 0.12 + 0.28 * h(), giro = h() * Math.PI * 2;
    ponha(h() < 0.7 ? 'matacao' : 'bloco', r > 0.5 ? 1 : 0, { x: p.x, y, z: p.z, dx: Math.cos(giro), dz: Math.sin(giro), deita: 0.4 * (h() - 0.5), tomba: 0.4 * (h() - 0.5), largo: r, fundo: r * (0.8 + 0.4 * h()), alto: r, desce: Math.max(0.3, y - fundo(p.x, p.z, r)) + 0.3 }, MOLHADA);
  }
  const secoes: (readonly [number, number, number])[][] = [];
  for (let ao = -1.5; ao <= comprida + 2.5; ao += 0.4) {
    const secao: (readonly [number, number, number])[] = [], { meia } = em(ao, 0);
    for (let lado = -meia - 0.4; lado <= meia + 0.4; lado += 0.2) {
      const p = em(ao, lado), nivel = onde.nivel(p.x, p.z);
      if (nivel !== null) secao.push([p.x, p.z, nivel]);
    }
    if (secao.length) secoes.push(secao);
  }
  const ficam = R48 ? [...out.slice(0, soleira), ...abrir(out.slice(soleira), secoes)] : abrir(out, secoes);
  if (!R48 || q.alto < 9 || Math.hypot(bx + 887.7, bz + 177.8) > 1) return ficam;
  out.length = 0;
  const topo = onde.nivel(em(-0.3, 0).x, em(-0.3, 0).z) ?? 40.5;
  for (const [ao0, frente, lado0, lado1, desce] of R48 === 'B' ? R48_DEGRAUS : R48 === 'C' ? R48_GARGALO : []) {
    const p = em((ao0 + frente) / 2, (lado0 + lado1) / 2), y = topo - desce;
    ponha('bloco', 1, { x: p.x, y, z: p.z, dx: p.c, dz: p.s, deita: 0.03, tomba: 0.03 * (h() - 0.5), largo: (lado1 - lado0) / 2, fundo: (frente - ao0) / 2, alto: 0.6, desce: Math.max(0.6, y - fundo(p.x, p.z, 0.5) + 0.3) }, 0.85 * MOLHADA);
  }
  for (const [x, z, r, sobe] of R48_PEDRAS) {
    const nivel = onde.nivel(x, z) ?? onde.chao(x, z), giro = h() * 6.28;
    ponha('matacao', 1, { x, y: nivel + sobe, z, dx: Math.cos(giro), dz: Math.sin(giro), deita: 0.3 * (h() - 0.5), tomba: 0.3 * (h() - 0.5), largo: r, fundo: r * 0.85, alto: r, desce: 0.8 }, MOLHADA);
  }
  return [...ficam, ...out];
}
