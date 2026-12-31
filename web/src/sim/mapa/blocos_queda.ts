/**
 * As pedras das cachoeiras na MONTANHA DE PEDRA, da mesma família dos blocos da
 * encosta. A soleira fica logo abaixo da água, avança um pouco no ar e desce
 * inteira até o poço: é a parede atrás da cortina. Na média, degraus em que a
 * água bate; dos dois lados, ombros que descem com ela; no poço, o que já caiu,
 * junto das margens, com o meio livre. Puro: uma lista por queda.
 */
import { MOLHADA } from '../pedra_peca';
import type { Plano } from '../rocha_gasta';
import { FORMAS, type Familia, type Pose, altoDoBloco, assentar } from './blocos_pedra';
import { sal } from './campo';
import type { Bloco } from './montanha_pedra';
import { hash2 } from './ruido';

/** O que se lê de uma cachoeira (`cachoeiras.Cachoeira`). */
export interface Queda { linha: ReadonlyArray<readonly [number, number]>; meia: readonly number[]; alto: number; topo: number; aperta: boolean }
/** O lugar dela: o chão sem blocos, o nível da água no ponto (`null` no seco) e a distância (u) à travessia de pedras. */
export interface LugarDaQueda {
  chao(x: number, z: number): number;
  nivel(x: number, z: number): number | null;

  passo(x: number, z: number): number;
  /** Quanto (u) o ponto está fora da boca de outra cachoeira. */
  boca(x: number, z: number): number;
}

const S = 94001;
/** A largura (u) que cada laje da soleira cobre, e quanto (u) o alto dela fica abaixo da água, com e sem sulco. */
const POR_LAJE = 1.25;
const SOB_A_LAMINA: readonly [number, number] = [0.08, 0.3];
/** Quanto (u) a soleira avança da borda da água, no ar: é dela que a água larga. */
const AVANCA: readonly [number, number] = [0.4, 0.68];
/** Até onde (u da borda) a laje vai rio acima: dali em diante a folha é clara demais para esconder a aresta dela, e o fundo é leito. Corta-se o fundo da laje; encolher a forma faria a pedra furar a água na quina. */
export const LAJE_ATE = 0.6;
/** Quantas vezes a meia largura dele, e mais um pouco, o bloco baixo alcança em planta. */
const ESTICADO = 1.6;
/** A altura (u) a partir da qual a queda bate em degraus, a altura de cada um, e o menor e o maior número deles. */
export const COM_DEGRAUS = 6;
const POR_DEGRAU = 2.7;
const DEGRAUS: readonly [number, number] = [2, 4];
/** Até onde (u da borda) o primeiro degrau e o último saem da parede. */
const DEGRAU_SAI: readonly [number, number] = [1.45, 3];
/** A altura (u) de queda por ombro de cada lado, e o maior número deles. */
const POR_OMBRO = 1.9;
const OMBROS = 6;
/** O gargalo da coluna: até onde (u da borda) vai cada rocha, para cima e para baixo do rio, e quanto (u) o alto dela passa da água. */
const GARGALO_AO: readonly [number, number] = [-1.6, 0.9];
const GARGALO_SOBE: readonly [number, number] = [0.25, 0.75];

/** Um degrau de pedra dentro da queda: de `atras` a `frente` (u da borda), de `lado0` a `lado1` (u do eixo), com o alto `desce` u abaixo do nível de cima. */
export interface Degrau { atras: number; frente: number; lado0: number; lado1: number; desce: number }
/** Os degraus de uma queda média, do mais alto ao mais baixo, ora de um lado, ora do outro; a pequena e a coluna caem inteiras. */
export function degrausDaQueda(q: Queda, semente: number): Degrau[] {
  if (q.alto < COM_DEGRAUS || q.aperta) return [];
  const [x, z] = q.linha[0], s = sal(S + 1, semente), h = (k: number): number => hash2(Math.floor(x * 8) + 131 * k, Math.floor(z * 8), s);
  const n = Math.max(DEGRAUS[0], Math.min(DEGRAUS[1], Math.round(q.alto / POR_DEGRAU - 0.4 + 0.8 * h(0)))), w = q.meia[0], comeca = h(1) < 0.5 ? -1 : 1;
  return Array.from({ length: n }, (_, k) => {
    const e = k % 2 ? -comeca : comeca, t = k / (n - 1), dentro = e * w * (0.3 * h(10 + 4 * k) - 0.15), fora = e * w * (0.85 + 0.25 * h(11 + 4 * k));
    return {
      atras: -0.4, frente: DEGRAU_SAI[0] + (DEGRAU_SAI[1] - DEGRAU_SAI[0]) * t + 0.3 * (h(12 + 4 * k) - 0.5),
      lado0: Math.min(dentro, fora), lado1: Math.max(dentro, fora), desce: (q.alto * (k + 1 + 0.4 * (h(13 + 4 * k) - 0.5))) / (n + 0.65),
    };
  });
}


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
  /** `atras`: a quanto (u) do meio o bloco acaba rio acima, cortado a prumo; o resto da forma não muda. */
  const ponha = (familia: Familia, porte: number, pose: Pose, tom: number, atras = Infinity): void => {
    if (onde.passo(pose.x, pose.z) < Math.max(pose.largo, pose.fundo) + 0.9) return;
    const formas = FORMAS[familia], forma = formas[Math.floor(h() * formas.length)];
    const { planos, alcance } = assentar(atras < pose.fundo ? { planos: [...forma.planos, { n: [0, 0, -1], d: atras / pose.fundo }] } : forma, pose, onde.chao, false);
    // O que se estica até o chão, deitado, viraria uma viga.
    if (pose.desce < 2.5 && alcance > ESTICADO * Math.max(pose.largo, pose.fundo) + 0.9) return;
    out.push({
      porte, lugar: 'queda', familia, pose, x: pose.x, z: pose.z, raio: Math.max(pose.largo, pose.fundo), i: i0 + 7 * out.length, j: j0, planos, alcance, verde: 0, tom: tom * (0.92 + 0.16 * h()), encostados: [],
    });
  };
  /** O chão mais baixo a até `r` u do ponto. */
  const fundo = (x: number, z: number, r: number): number => Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => onde.chao(x + a, z + b)));

  /** O nível de cima e o do poço a `lado` u do eixo. */
  const deCima = (lado: number): number => Math.min(...[-0.9, -0.3].map((ao) => { const p = em(ao, lado); return onde.nivel(p.x, p.z) ?? q.topo; })), baixo = q.topo - q.alto;
  // A soleira: de lado a lado, sob a água; e a parede, até o fundo do poço.
  const largura = 2 * q.meia[0], lajes = Math.max(2, Math.round((largura + 0.5) / POR_LAJE)), cortes = [0];
  for (let k = 0; k < lajes; k++) cortes.push(cortes[k] + 0.5 + h());
  for (let k = 0; k < lajes; k++) {
    const de = (cortes[k] / cortes[lajes] - 0.5) * (largura + 0.5), ate = (cortes[k + 1] / cortes[lajes] - 0.5) * (largura + 0.5), meia = 0.56 * (ate - de), funda = 0.6 + 0.3 * h();
    const ao = AVANCA[0] + (AVANCA[1] - AVANCA[0]) * h() - 0.9 * funda, p = em(ao, (de + ate) / 2), y = Math.min(deCima(de), deCima((de + ate) / 2), deCima(ate)) - (h() < 0.35 ? SOB_A_LAMINA[1] : SOB_A_LAMINA[0]), pe = em(0.9, (de + ate) / 2);
    ponha('bloco', 1, { x: p.x, y, z: p.z, dx: p.c, dz: p.s, deita: 0, tomba: 0.04 * (h() - 0.5), largo: meia, fundo: funda, alto: 0.6, desce: Math.max(0.6, y - Math.min(baixo - 0.3, fundo(pe.x, pe.z, 0.5)) + 0.3) }, 0.8 * MOLHADA, ao + LAJE_ATE);
  }

  const soleira = out.length;
  // Os ombros: do nível de cima ao do poço, em degraus que descem dos dois lados da cortina.
  const ombros = Math.min(OMBROS, 1 + Math.ceil(q.alto / POR_OMBRO));
  for (const e of [-1, 1]) for (let k = 0; k < ombros; k++) {
    let r = (0.55 + 0.06 * Math.min(8, q.alto)) * (0.75 + 0.6 * h()), p = em(0, 0);
    const t = (k + 0.2 + 0.6 * h()) / ombros, ao = -0.5 + t * Math.min(comprida, 3), sobe = 0.15 + 0.75 * h(), eixo = em(ao, 0);
    let cabe = false;
    for (let v = 0; v < 9 && !cabe; v++) {
      if (v) r *= 0.94;
      p = em(ao, e * (eixo.meia + 0.9 * r + 0.25 * v));
      cabe = noSeco(p.x, p.z, r, onde.nivel);
    }
    if (!cabe) continue;
    // Olha para baixo e para a água.
    const gira = 0.35 + 0.5 * h(), dx = p.c * Math.cos(gira) + e * p.s * Math.sin(gira), dz = p.s * Math.cos(gira) - e * p.c * Math.sin(gira), solo = onde.chao(p.x, p.z);
    const y = Math.max(Math.min(q.topo - q.alto * t, solo + 2.6) + sobe, solo + 0.3 * r), largo = r * (0.85 + 0.3 * h());
    ponha(h() < 0.6 ? 'coluna' : 'bloco', r > 0.9 ? 2 : 1, { x: p.x, y, z: p.z, dx, dz, deita: 0.02, tomba: 0.14 * (h() - 0.5), largo, fundo: r, alto: r, desce: y - fundo(p.x, p.z, 1.2 * r) + 0.4 }, 0.5 * (1 + MOLHADA));
  }

  // O gargalo: duas rochas de cada lado da borda, a de dentro na beira do rio, que passa apertada entre elas.
  if (q.aperta) for (const e of [-1, 1]) {
    let de = q.meia[0] + 0.03;
    for (let k = 0; k < 2; k++) {
      const largo = 0.45 + 0.2 * h(), frente = GARGALO_AO[1] - 0.25 * h(), atras = GARGALO_AO[0] + 0.3 * h(), p = em((atras + frente) / 2, e * (de + largo));
      const y = q.topo + GARGALO_SOBE[0] + (GARGALO_SOBE[1] - GARGALO_SOBE[0]) * h(), pe = em(frente, e * (de + largo));
      ponha('bloco', 1, { x: p.x, y, z: p.z, dx: p.c, dz: p.s, deita: 0.04 * h(), tomba: 0.08 * (h() - 0.5), largo, fundo: (frente - atras) / 2, alto: 0.7, desce: Math.max(0.6, y - Math.min(baixo - 0.3, fundo(pe.x, pe.z, 0.5)) + 0.3) }, 0.5 * (1 + MOLHADA));
      de += 2 * largo - 0.1;
    }
  }

  // O poço: o que já caiu, junto das margens.
  const caidos = Math.min(6, 2 + Math.floor(q.alto / 1.8));
  for (let k = 0; k < caidos; k++) {
    const e = k % 2 ? 1 : -1, r = (0.32 + 0.07 * Math.min(6, q.alto) * h()) * (k < 2 ? 1.25 : 1), ao = comprida - 0.6 + 1.4 * h(), p = em(ao, e * q.meia[n] * (0.92 + 0.3 * h())), nivel = onde.nivel(p.x, p.z);
    if (onde.boca(p.x, p.z) < r) continue;
    const y = nivel === null ? onde.chao(p.x, p.z) + 0.5 * r : nivel + 0.12 + 0.28 * h(), giro = h() * Math.PI * 2;
    ponha(h() < 0.7 ? 'matacao' : 'bloco', r > 0.5 ? 1 : 0, { x: p.x, y, z: p.z, dx: Math.cos(giro), dz: Math.sin(giro), deita: 0.4 * (h() - 0.5), tomba: 0.4 * (h() - 0.5), largo: r, fundo: r * (0.8 + 0.4 * h()), alto: r, desce: Math.max(0.3, y - fundo(p.x, p.z, r)) + 0.3 }, MOLHADA);
  }
  // Os degraus em que a água bate, encostados na parede.
  const degraus = out.length;
  for (const d of degrausDaQueda(q, semente)) {
    const p = em((d.atras + d.frente) / 2, (d.lado0 + d.lado1) / 2), y = q.topo - d.desce;
    ponha('bloco', 1, { x: p.x, y, z: p.z, dx: p.c, dz: p.s, deita: 0.03, tomba: 0.03 * (h() - 0.5), largo: (d.lado1 - d.lado0) / 2, fundo: (d.frente - d.atras) / 2, alto: 0.6, desce: Math.max(0.6, y - Math.min(baixo - 0.3, fundo(p.x, p.z, 0.5)) + 0.3) }, 0.85 * MOLHADA);
  }
  const secoes: (readonly [number, number, number])[][] = [];
  // Entre a borda e a frente da soleira a pedra é a parede: ali não se conta.
  for (let ao = -1.5; ao <= comprida + 2.5; ao += 0.4) {
    if (ao > -0.1 && ao < 0.9) continue;
    const secao: (readonly [number, number, number])[] = [], { meia } = em(ao, 0);
    for (let lado = -meia - 0.4; lado <= meia + 0.4; lado += 0.2) {
      const p = em(ao, lado), nivel = onde.nivel(p.x, p.z);
      if (nivel !== null) secao.push([p.x, p.z, nivel]);
    }
    if (secao.length) secoes.push(secao);
  }
  // A soleira e os degraus ficam sempre: a água passa por cima deles.
  return [...out.slice(0, soleira), ...abrir([...out.slice(soleira, degraus)], secoes), ...out.slice(degraus)];
}
