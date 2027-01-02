/** A GARÇA: pernas finas, pescoço em S, bico comprido e a asa de três segmentos (`asa.ts`), que dobra em Z junto ao corpo. */
import { clamp01, smoothstep } from '../sim/rng';
import type { V3 } from '../sim/v3';
import { GRAU } from '../sim/vec';
import { altoDaBatida, asas, ASA_FECHADA, batida, juntasDaAsa, misturarAsas, moldeDaAsa, type Asa } from './asa';
import type { Forma, Momento, NoVoo, Osso } from './forma';
import { bola, casca, dosDoisLados, mecha, pena, type Anel, type Molde, type Preso } from './molde';
import { cadeia, entre, misturarPoses, onda, pisada, porChaves, type Junta, type Marcha, type NomePose, type Pose } from './pose';

/** O pescoço é uma fila de gomos curtos, e a curva dele, cinco rumos da base à cabeça: a dobra se reparte por igual entre os gomos, e nenhuma vira quina. */
const GOMOS = 18, LONGO = 0.54, GOMO = LONGO / GOMOS;
const PESCOCO = [...Array.from({ length: GOMOS }, (_, k) => `p${k}`), 'cabeca'];
const NUCA: V3 = [0, 0.84, 0.2], TOPO = NUCA[1] + LONGO;
const QUADRIL_Y = 0.62, JOELHO_Y = 0.34, PE_Y = 0.03, PERNA_X = 0.065;
/** O ombro esquerdo, onde a asa nasce. */
const OMBRO: V3 = [0.085, 0.82, 0.11];

function molde(m: Molde): void {
  const t = (z: number, y: number, w: number, cima: number, baixo: number): Anel => ({ c: [0, y, z], w, cima, baixo, j: 'tronco' });
  casca(m, [t(-0.36, 0.67, 0.03, 0.02, 0.03), t(-0.24, 0.7, 0.085, 0.065, 0.075), t(-0.06, 0.735, 0.13, 0.11, 0.125), t(0.1, 0.77, 0.12, 0.105, 0.12), t(0.2, 0.81, 0.075, 0.07, 0.085), t(0.25, 0.84, 0.045, 0.04, 0.05)], 8, (alto) => (alto > 0.2 ? 'dorso' : alto > -0.5 ? 'corpo' : 'ventre'));
  casca(m, [{ c: [0, 0.8, 0.19], w: 0.06, cima: 0.065, j: 'p0' }, ...Array.from({ length: GOMOS + 1 }, (_, k): Anel => {
    const r = 0.05 - 0.019 * (k / GOMOS);
    return { c: [0, NUCA[1] + k * GOMO, NUCA[2]], w: r, cima: r, j: k === 0 ? PESCOCO[0] : [PESCOCO[k - 1], PESCOCO[k], 0.5] };
  })], 8, (alto, k) => (k < 3 ? 'corpo' : alto > 0.6 && k > 4 && k < GOMOS - 1 ? 'mancha' : 'manta'));
  const cab = (z: number, y: number, w: number, cima: number, baixo = cima): Anel => ({ c: [0, TOPO + y, NUCA[2] + z], w, cima, baixo, j: 'cabeca' });
  casca(m, [cab(-0.07, 0.0, 0.03, 0.03), cab(-0.02, 0.012, 0.05, 0.05), cab(0.05, 0.01, 0.052, 0.05, 0.042), cab(0.12, 0, 0.032, 0.03)], 8, (alto) => (alto > 0.3 && alto < 0.95 ? 'mancha' : 'manta'));
  casca(m, [cab(0.1, 0.002, 0.026, 0.024, 0.006), cab(0.24, -0.006, 0.017, 0.016, 0.004)], 6, 'focinho', [0, TOPO - 0.014, 0.6]);
  casca(m, [{ c: [0, TOPO - 0.012, 0.29], w: 0.022, cima: 0.004, baixo: 0.016, j: 'bico' }, { c: [0, TOPO - 0.014, 0.42], w: 0.014, cima: 0.003, baixo: 0.011, j: 'bico' }], 6, 'boca', [0, TOPO - 0.016, 0.57]);
  // As duas penas compridas da nuca.
  for (const x of [-0.02, 0.02]) mecha(m, [x, TOPO + 0.035, 0.15], [x * 2.4, TOPO - 0.02, -0.1], 0.034, [0, 1, 0], 'cabeca', 'mancha');
  for (const x of [-0.04, 0, 0.04]) mecha(m, [x, 0.79, 0.24], [x * 0.7, 0.6, 0.25], 0.055, [0, 0, 1], 'p0', 'ventre', 'manta');
  for (const x of [-0.07, 0.07, -0.035, 0.035, 0]) pena(m, [x * 0.4, 0.7 - Math.abs(x) * 0.1, -0.26], [x * 1.1, 0.635 - Math.abs(x) * 0.15, -0.53 + Math.abs(x) * 0.3], 0.085, [0, 1, 0], 'cauda', 'corpo', 'dorso');
  dosDoisLados((s, l) => {
    bola(m, [s * 0.044, TOPO + 0.018, 0.275], [0.014, 0.016, 0.017], 6, 4, 'cabeca', 'olho');
    bola(m, [s * 0.053, TOPO + 0.024, 0.282], [0.005, 0.005, 0.006], 4, 3, 'cabeca', 'brilho');
    const perna = (y: number, r: number, j: Preso): Anel => ({ c: [s * PERNA_X, y, 0], w: r, cima: r, j });
    casca(m, [perna(QUADRIL_Y + 0.05, 0.05, `coxa${l}`), perna(QUADRIL_Y - 0.08, 0.04, `coxa${l}`), perna(JOELHO_Y + 0.1, 0.019, `coxa${l}`), perna(JOELHO_Y, 0.024, [`coxa${l}`, `canela${l}`, 0.5]), perna(JOELHO_Y - 0.06, 0.016, `canela${l}`), perna(PE_Y, 0.016, `canela${l}`)], 5, (_, k) => (k < 2 ? 'ventre' : 'casco'));
    for (const [dx, dz] of [[0.06, 0.13], [0, 0.16], [-0.06, 0.13], [0, -0.09]]) mecha(m, [s * PERNA_X, PE_Y - 0.012, 0], [s * PERNA_X + dx, 0.006, dz], 0.036, [0, 1, 0], `pe${l}`, 'casco');
  });
  moldeDaAsa(m, OMBRO);
  // As escapulares: a capa curta que cobre a raiz da asa, aberta ou fechada.
  dosDoisLados((s) => { for (const [x, longo] of [[0.075, 0.3], [0.035, 0.34]] as const) pena(m, [s * x, 0.862 + 0.01 * (0.075 - x) * 20, 0.15], [s * x * 0.75, 0.85, 0.15 - longo], 0.1, [s * 0.35, 1, 0], 'capa', 'dorso', 'dorso'); });
}

/** Os cinco rumos do pescoço (graus com o corpo), da base à cabeça. */
type Curva = readonly [number, number, number, number, number];
const S_ALTO: Curva = [52, -28, -14, 30, 4], S_BAIXO: Curva = [72, -66, -40, 62, 6], S_RECOLHIDO: Curva = [100, -56, -86, 93, 3];
/** O pescoço armado antes de ferir, e o bico que alcança o chão e o que alcança o alto. */
const S_ARMADO: Curva = [58, -58, -34, 66, 28];
const S_DORME: Curva = [84, -74, -80, 96, 52];
const S_CHAO: Curva = [104, 118, 126, 122, 58], S_COPA: Curva = [12, 2, -4, 2, -52];
/** Rente ao chão, no rasante, ele se estende à frente e para baixo. */
const S_RENTE: Curva = [96, 110, 118, 112, 46];

/** O pescoço nessa curva: cada gomo no rumo do lugar dele, e a cabeça no último. */
function pescoco(rumos: Curva): Record<string, Junta> {
  const gomos = Array.from({ length: GOMOS }, (_, k) => {
    const u = Math.max(0, Math.min(3, ((k + 0.5) / GOMOS) * 4 - 0.5)), i = Math.min(2, Math.floor(u));
    return entre(rumos[i], rumos[i + 1], u - i);
  });
  return cadeia(PESCOCO, [...gomos, rumos[4]]);
}
const curva = (f: (g: number, i: number) => number, de: Curva): Curva => de.map(f) as unknown as Curva;

const FECHADAS = asas(ASA_FECHADA);
/** Um pé no espaço do corpo: de lado, acima e à frente do lugar dele, e quanto a ponta baixa (rad). */
const pe = (x: number, y: number, z: number, giro = 0): Junta => ({ d: [x, y, z], g: [giro, 0, 0] });
const EM_PE: Pose = { peE: pe(PERNA_X, PE_Y, 0.02), peD: pe(-PERNA_X, PE_Y, 0.02) };
const parada = (rumos: Curva, juntas: Pose = {}): Pose => ({ ...FECHADAS, ...EM_PE, ...pescoco(rumos), ...juntas });
const DE_PE = parada(S_ALTO);

/** O passo: um pé de cada vez, e a cabeça espera e se adianta a cada um. Depressa, o corpo se inclina e o pescoço se encolhe. */
function passo(f: number, marcha: Marcha, corre: boolean): Pose {
  const pisa = (x: number, desvio: number): Junta => { const p = pisada(f + desvio, marcha); return pe(x, PE_Y + p.y, 0.02 + p.z, p.noChao ? 0 : 1.1 * (p.y / Math.max(1e-3, marcha.alto))); };
  const vai = (corre ? 5 : 9) * onda(2 * f), de = corre ? curva((g, i) => entre(g, S_BAIXO[i], 0.5), S_ALTO) : S_ALTO;
  return parada(curva((g, i) => g + (i < 4 ? vai * (i % 2 ? -0.6 : 1) : 0), de), {
    tronco: { d: [0.012 * onda(f), 0.01 * onda(2 * f, 0.3) - 0.065, 0], g: [0.03 * onda(2 * f) + (corre ? 0.14 : 0), 0, 0] }, peE: pisa(PERNA_X, 0), peD: pisa(-PERNA_X, 0.5),
  });
}

/** O bico vai ao que ela come, no chão ou no alto; na metade do ciclo, está lá. */
function bocada(f: number, alvo: number): Pose {
  const alto = smoothstep(0.1, 1.7, alvo), curvaLa = curva((g, i) => entre(g, S_COPA[i], alto), S_CHAO);
  const arma = parada(curva((g, i) => entre(g, S_ALTO[i], alto), S_ARMADO), { tronco: { d: [0, -0.02, -0.03], g: [0.04, 0, 0] } });
  const fere = parada(curvaLa, { tronco: { d: [0, -0.05 * (1 - alto), 0.05], g: [entre(0.3, -0.25, alto), 0, 0] }, bico: { g: [0.22, 0, 0] } });
  return porChaves([[0, DE_PE], [0.3, arma], [0.5, fere], [0.62, misturarPoses(fere, DE_PE, 0.06)], [1, DE_PE]], f);
}

/** No pulo, um bater de asas só, e as pernas penduradas. */
const SALTO: Pose = { ...asas(batida(0.05, 0.7)), ...pescoco(S_BAIXO), tronco: { g: [-0.12, 0, 0] }, peE: pe(PERNA_X, 0.14, -0.1, 0.7), peD: pe(-PERNA_X, 0.1, -0.14, 0.7) };
const SALTO_BAIXO: Pose = { ...SALTO, ...asas(batida(0.42, 0.7)) };
/** Quanto ela afunda além do nado dos outros, que têm a perna mais curta (m do molde). */
const BOIA = 0.27;
/** Nadando, a coxa vai deitada para trás, rente à barriga, e quase não se move: o rumo dela (rad, 0 para baixo), quanto cede ao empurrar e quanto se encosta ao corpo (m). */
const DEITA = 1.45, CEDE = 0.1, ENCOSTA = 0.04;
/** A parte da volta em que o pé empurra a água, e o rumo da canela à frente e atrás (rad), parada e depressa. */
const EMPURRA = 0.58, REMA_FRENTE = [0.05, 0.65], REMA_ATRAS = [0.4, 0.65];
/** Um pé na remada, que é da junta para baixo: a canela empurra a água para trás, com o pé aberto, e volta à frente com os dedos fechados. */
function remada(x: number, fase: number, forca: number): Junta {
  const f = fase - Math.floor(fase), empurra = f < EMPURRA, u = smoothstep(0, 1, empurra ? f / EMPURRA : (1 - f) / (1 - EMPURRA)), meio = Math.sin(Math.PI * u);
  const coxa = DEITA - (empurra ? CEDE * forca * meio : 0), canela = entre(-entre(REMA_FRENTE[0], REMA_FRENTE[1], forca), entre(REMA_ATRAS[0], REMA_ATRAS[1], forca), u), longo = QUADRIL_Y - JOELHO_Y, curto = JOELHO_Y - PE_Y;
  return { ...pe(x, QUADRIL_Y + ENCOSTA - BOIA - Math.cos(coxa) * longo - Math.cos(canela) * curto, -Math.sin(coxa) * longo - Math.sin(canela) * curto, entre(0.5, 1.5, u) + (empurra ? 0 : 1.1 * meio)), e: [empurra ? 1 : 1 - 0.65 * meio, 1, 1] };
}
/** Boiando, o corpo desce até a água lhe chegar à barriga, e as canelas remam por baixo, uma de cada vez. */
const boia = (f: number, forca: number): Pose => parada(curva((g, i) => entre(g, S_BAIXO[i], 0.35) + 2 * onda(f, i * 0.1), S_ALTO), {
  raiz: { d: [0, -BOIA, 0] }, tronco: { d: [0, 0.012 * onda(f), 0], g: [0.03 * onda(f, 0.25), 0, 0.03 * onda(f)] }, peE: remada(PERNA_X, f, forca), peD: remada(-PERNA_X, f + 0.5, forca),
  coxaE: { d: [0, ENCOSTA, 0] }, coxaD: { d: [0, ENCOSTA, 0] },
});

/** Quanto ela desce para se sentar nas pernas dobradas (m do molde). */
const SENTA = 0.53;
/** Dormindo ela senta, recolhe o pescoço e encosta o bico no peito. */
const dorme = (f: number): Pose => parada(S_DORME, { tronco: { d: [0, 0.006 * onda(f) - SENTA, 0] }, peE: pe(PERNA_X, PE_Y, 0.05), peD: pe(-PERNA_X, PE_Y, 0.05) });

function pose(nome: NomePose, f: number, { marcha, alvo = 0, rema = 0 }: Momento): Pose {
  switch (nome) {
    case 'andar': return passo(f, marcha!, false);
    case 'correr': return passo(f, marcha!, true);
    case 'pular': return porChaves([[0, DE_PE], [0.25, SALTO], [0.6, SALTO_BAIXO], [1, parada(S_BAIXO)]], f);
    case 'pousar': return porChaves([[0, parada(S_BAIXO, { tronco: { d: [0, -0.09, 0] } })], [1, DE_PE]], f);
    case 'nadar': return boia(f, rema);
    case 'comer': return bocada(f, alvo);
    case 'dormir': return dorme(f);
    case 'parado': return parada(curva((g, i) => g + (i < 4 ? 1.5 * onda(f) : 5 * onda(f, 0.4)), S_ALTO), { cabeca: olhando(f), tronco: { d: [0, 0.003 * onda(f), 0] } });
  }
}
/** A cabeça parada, de um lado ao outro. */
const olhando = (f: number): Junta => ({ g: [-26 * GRAU + 0.05 * onda(f), 0.28 * onda(f, 0.1), 0] });

/** No molde o corpo descansa de peito erguido: isto (rad) o põe na horizontal. */
const NIVEL = 0.27;
/** O plano da asa: a frente um pouco acima de trás (rad). */
const ATAQUE = 0.07;
/** A asa aberta do planeio, o braço erguido e a ponta caindo um nada. */
const PLANANDO: Asa = { ergue: [0.13, 0.05, -0.02], dobra: [0.04, 0.05, 0.08], leque: 0.04, torce: 0, verga: 0.12 };
/** Recolhida a meio para descer: o punho à frente, a mão para trás e as penas juntas. */
const CAINDO: Asa = { ergue: [0.2, 0.12, -0.04], dobra: [0.42, 0.52, 0.66], leque: 0.6, torce: 0, verga: 0.05 };
/** Segurando a queda, as asas abertas cedem ao ar: cada segmento sobe mais que o de dentro (rad), as pontas vergam, e o peito se ergue (rad). */
const CEDE_AO_AR = [0.12, 0.26, 0.42] as const, CEDE_VERGA = 0.22, FREIA_ERGUE = 0.16;
/** A flecha do rasante: o punho junto ao corpo, e as pontas para trás, ao lado da cauda. */
const FLECHA: Asa = { ergue: [0.05, 0, -0.02], dobra: [1, 0.78, 1.08], leque: 1.15, torce: 0, verga: 0, deita: 0.15 };
/** Caindo, ela aponta o bico para baixo até isto a mais (rad). */
const APONTA = 0.34;
/** O quadril e o eixo do corpo no molde, e a perna esticada (m). */
const EIXO_Y = 0.72, PERNA = QUADRIL_Y - PE_Y;
/** Esticada para trás, a coxa entra na barriga (m). */
const COXA: V3 = [0, 0.05, -0.09];
/** Subindo, ela ergue o peito até isto (rad). */
const SOBE_ERGUE = 0.22;
/** Subindo, quanto as pernas baixam com o corpo que se ergue, para não furar a cauda. */
const SEGUE_A_CAUDA = 1.1;
/** Rente, com as pernas para trás, o corpo desce para perto do chão (m). */
const ABAIXA = 0.28;
/** Quanto o corpo sobe e desce contra a asa (m). */
const BALANCO = 0.1;

/**
 * O voo: o corpo deitado, o pescoço recolhido em S e as pernas para trás no alinhamento dele. Batendo, ele sobe quando a asa desce; na curva,
 * deita para dentro; descendo, recolhe as asas a meio, e no rasante as fecha em flecha; perto do chão as abre, e elas seguram a queda; rente a ele, plana, baixa o corpo e estende o pescoço, com o bico ao alcance dele; ao saltar do chão, vai esticada para cima e para a frente; ao pousar, ergue o peito e põe as pernas à frente.
 */
function voo({ f, bate, recolhe, flecha, segura, ergue: sobeAsas, rente, freia, pernas, salta, inclina, sobe }: NoVoo): Pose {
  const cede = segura * (1 - flecha), peito = FREIA_ERGUE * cede * (1 - rente), ergue = Math.max(-SOBE_ERGUE, Math.min(0, -0.1 * sobe)) * (1 - freia) - peito, aponta = Math.max(-SOBE_ERGUE, Math.min(0.34 + APONTA * Math.max(recolhe, flecha), -0.1 * sobe)) * (1 - freia) - 0.55 * freia - 0.25 * salta - peito, corpo = NIVEL + aponta + 0.05 * bate * altoDaBatida(f - 0.1);
  const rumos = curva((g, i) => entre(entre(g, S_BAIXO[i], 0.75 * Math.max(freia, salta)), S_RENTE[i], rente) - (corpo / GRAU) * (i === 4 ? 1 : 0.7), S_RECOLHIDO);
  const y = -BALANCO * bate * altoDaBatida(f - 0.07) - ABAIXA * rente;
  // A curva gira em volta do corpo, e não dos pés.
  const raiz: V3 = [Math.sin(inclina) * EIXO_Y, EIXO_Y * (1 - Math.cos(inclina)) + y, 0];
  // Uma perna vai um pouco depois da outra.
  const atras = clamp01(pernas * 1.15 - 0.15 * (1 - pernas));
  const asa = misturarAsas(misturarAsas(misturarAsas(PLANANDO, batida(f, 0.72), bate), CAINDO, recolhe), FLECHA, flecha);
  const perna = (x: number, p: number): Junta => {
    // Em flecha, as pernas seguem a linha do corpo, também de bico para baixo. Subindo, seguem a cauda, que baixa com o peito erguido, e passam por baixo dela. Do pouso para trás ela dobra o joelho no meio do caminho; no salto, a perna que empurrou o chão já segue para trás.
    const giro = entre(1.05 * salta - 0.5 * freia, Math.PI / 2 - 0.05 + (aponta - ergue) * entre(-0.8, 0.9, flecha) + ergue * SEGUE_A_CAUDA, p), longo = PERNA * (1 - 0.3 * Math.sin(Math.PI * p) * (1 - salta) * (1 + ergue / SOBE_ERGUE) - 0.12 * freia * (1 - p) * (1 - salta));
    const s = Math.sin(corpo), c = Math.cos(corpo), hy = QUADRIL_Y + COXA[1] * p - EIXO_Y, hz = COXA[2] * p, qy = EIXO_Y + hy * c - hz * s, qz = hy * s + hz * c;
    const px = entre(x, x * 0.45, p), py = qy - Math.cos(giro) * longo, pz = qz - Math.sin(giro) * longo, si = Math.sin(inclina), co = Math.cos(inclina);
    return pe(raiz[0] + px * co - py * si, raiz[1] + px * si + py * co, pz, entre(Math.max(0.25 * (1 - freia), 0.9 * salta), 2.5, p));
  };
  return {
    ...asas({ ...asa, ergue: asa.ergue.map((g, i) => g + CEDE_AO_AR[i] * cede + sobeAsas) as unknown as Asa['ergue'], verga: asa.verga! + CEDE_VERGA * cede, torce: (asa.torce ?? 0) - ATAQUE - NIVEL - 0.1 * freia }), ...pescoco(rumos),
    raiz: { d: raiz, g: [0, 0, inclina] }, tronco: { g: [corpo, 0, 0] }, capa: { g: [-0.8 * NIVEL, 0, 0] }, cauda: { g: [-0.1 - 0.45 * freia, 0, 0], e: [1 + 0.5 * Math.max(freia, 0.35), 1, 1] },
    ...Object.fromEntries(([['E', PERNA_X, pernas], ['D', -PERNA_X, atras]] as const).flatMap(([l, x, p]) => [[`pe${l}`, perna(x, p)], [`coxa${l}`, { d: [0, COXA[1] * p, COXA[2] * p] }]])),
  };
}

/** O impulso: o corpo baixa de peito à frente sobre os pés parados, e ao esticar as pernas se joga para cima e para a frente. */
function impulso(p: Pose, quanto: number): Pose {
  const { d = [0, 0, 0], g = [0, 0, 0] } = p.tronco ?? {};
  return { ...p, tronco: { d: [d[0], d[1] - 0.16 * quanto, d[2] + 0.2 * Math.max(0, -quanto)], g: [g[0] + (quanto > 0 ? 0.16 : 0.3) * quanto, g[1], g[2]] } };
}

function esqueleto(): Record<string, Osso> {
  const juntas: Record<string, Osso> = { raiz: { pai: null, em: [0, 0, 0] }, tronco: { pai: 'raiz', em: [0, 0.72, 0] }, cauda: { pai: 'tronco', em: [0, 0.69, -0.28] }, capa: { pai: 'tronco', em: [0, 0.86, 0.12] } };
  PESCOCO.forEach((n, k) => { juntas[n] = { pai: k ? PESCOCO[k - 1] : 'tronco', em: [0, NUCA[1] + k * GOMO, NUCA[2]] }; });
  juntas.bico = { pai: 'cabeca', em: [0, TOPO - 0.01, 0.29] };
  dosDoisLados((s, l) => {
    juntas[`coxa${l}`] = { pai: 'tronco', em: [s * PERNA_X, QUADRIL_Y, 0] };
    juntas[`canela${l}`] = { pai: `coxa${l}`, em: [s * PERNA_X, JOELHO_Y, 0] };
    juntas[`pe${l}`] = { pai: `canela${l}`, em: [s * PERNA_X, PE_Y, 0] };
  });
  return { ...juntas, ...juntasDaAsa('tronco', OMBRO) };
}

export const GARCA: Forma = {
  juntas: esqueleto(), molde, pose, voo, impulso, boca: { junta: 'bico', em: [0, TOPO - 0.016, 0.57] },
  pernas: [{ coxa: 'coxaE', canela: 'canelaE', pe: 'peE', joelho: -1 }, { coxa: 'coxaD', canela: 'canelaD', pe: 'peD', joelho: -1 }],
  pisa: [{ fase: 0, lado: PERNA_X }, { fase: 0.5, lado: -PERNA_X }],
  ponta: { lado: 1.25, alto: EIXO_Y - ABAIXA + 0.14 },
  noChao: () => true,
};
