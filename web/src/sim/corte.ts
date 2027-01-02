/**
 * CORTE E QUEDA (VF1e) — LÓGICA PURA: o golpe que corta, a árvore que tomba e o que fica guardado.
 *
 * - **Golpe:** uma linha no chão, com largura e força. O mato fino sai na primeira passada, por célula, como no fogo; a árvore
 *   aguenta conforme a grossura do tronco, e cada golpe que não a derruba aprofunda o corte (`sim/entalhe`); a pedra não se corta.
 * - **Queda:** para onde o golpe ia, virando o mínimo para fugir de tronco de pé, de rampa forte ou do que lhe erga o pé. O tronco pousa no que houver embaixo:
 *   chão, pedra, barranco, outra caída ou as duas margens de um rio.
 * - **O que fica:** o toco e o tronco deitado, no formato das caídas do mapa (`sim/caidas`), que é o que o contato, a ponte e o abrigo
 *   leem. O plano da flora continua a receber a lista inteira, porque é por ela que decide o que nasce em volta, e quem desenha
 *   esconde a derrubada (`fogo_view`); todo o resto que lê as árvores (bloqueio, copas, alvos, fogo) recebe a lista sem as cortadas
 *   (`Cortes.dePe`).
 */
import corteJson from '../../../dados/corte.json';
import { TOCO, giroCortado, nomeDaCopaCortada, nomeDoToco, nomeDoTroncoCortado, type MedidaCortada } from './arvore_cortada';
import { DEITADA, SEP, eixoDeitadoEm, vetorNoMundo } from './arvore_deitada';
import { LADOS, type Embaixo } from './balanco_baque';
import { TOPOS_RECENTE, eixoDaCaida, type ItemCaida } from './caidas';
import { FORMA_CORTADA, PREFIXO_RECENTE, RECENTE } from './caidos_malha';
import { finito, numerosDe } from './cfg';
import type { Entalhe } from './entalhe';
import type { ColisorMundo } from './contato';
import type { CurvaArvore } from './curva_arvore';
import type { ItemFlora } from './flora_plano';
import { hash2 } from './mapa/ruido';
import { clamp01, distAoSegmento } from './rng';
import type { V3 } from './v3';
import { TAU, cellKey } from './vec';

/** Reserva do JSON (mesmos valores). */
export const CORTE = numerosDe(corteJson, {
  golpe: { raio_por_golpe: 0.11 },
  queda: { desvio_max_graus: 60, inclina_max_graus: 35, comeca_graus: 2 },
  guarda: { arvores: 2048, celulas: 4096 },
});
/** Um grau, em rad. */
const POR_GRAU = TAU / 360;

/** Um golpe que corta: de onde a onde vai (m), a meia largura (m) e a força (1: a lâmina fraca). */
export interface Golpe { x0: number; z0: number; x1: number; z1: number; meia: number; forca: number }
/** Uma árvore de pé: o tronco no chão, o raio dele na altura do corte e a altura até o topo da copa (u). */
export interface ArvoreDePe { x: number; z: number; raio: number; altura: number; queimada?: boolean }

/** Uma árvore cortada: para onde caiu e como pousou. O resto sai daqui e da espécie dela. */
export interface Queda {
  /** O tronco que estava de pé, e o raio do toco (u). */
  x: number; z: number; raio: number;
  /** A escala do tronco deitado (`DEITADA`, `RECENTE`). */
  escala: number;
  /** O rumo em que ela deitou (rad), quanto a ponta desce (rad; negativo, sobe) e o chão do pé (u). */
  rumo: number; desce: number; y: number;
  /** O fogo já tinha levado a copa dela: cai só o tronco, carbonizado. */
  queimada?: true;
}
/** O que basta para desenhar o tronco e a copa da que caiu, sem a árvore por perto. */
export type Deitada = Pick<Desenhada, 'tronco' | 'giro' | 'cor' | 'copa'>;
/** Onde está a que alguém tirou de onde caiu: a raiz (m), o giro (rad) e a subida por metro. */
export interface LugarDaLevada { x: number; y: number; z: number; giro: number; sobe: number }
/** Uma que alguém tirou de onde caiu: no lugar dela resta o toco. */
export interface Levada { readonly queda: Queda; readonly desenho: Deitada; lugar: LugarDaLevada }
/** Quanto da cor resta no tronco carbonizado, como no de pé (`fogo_view`). */
const CARVAO = 0.43;

/** Um tronco caído como o plano o entrega: a recente na encosta se desenha assentada. */
export type CaidaDoPlano = ItemCaida & Pick<ItemFlora, 'assenta'> & Partial<Pick<ItemFlora, 'cor'>> & { /** A copa deitada da recente: vai com ela aonde for. */ readonly copa?: ItemFlora; /** A malha com que a cortada se desenha, se não é a do nome. */ readonly peca?: string };

/** Os troncos caídos de um plano, só com o que a queda lê, e a cor e a copa, com que o tronco levado se redesenha. */
export const troncosNoChao = (itens: readonly ItemFlora[]): CaidaDoPlano[] => itens.flatMap(({ tipo, malha, x, y, z, giro, escala, inclina, assenta, cor, caida, copaVista }, i) => {
  // O plano põe a copa logo depois do tronco dela.
  const copa = itens[i + 1];
  return tipo !== 'tronco_caido' ? [] : [{ tipo, malha, x, y, z, giro, escala, cor, ...(inclina ? { inclina } : {}), ...(assenta ? { assenta } : {}), ...(caida === 'recente' ? { caida, copaVista } : {}), ...(copa?.tipo === 'copa_caida' ? { copa } : {}) }];
});

/** O que há em volta da árvore que cai. */
export interface EmVolta {
  /** O chão, sem a água: no rio, o leito. */
  chao: (x: number, z: number) => number;
  /** Os troncos de pé (ela mesma pode estar na lista). */
  arvores: readonly { x: number; z: number; raio: number }[];
  /** O que barra no chão, como o contato o conhece; daqui só servem as pedras e as raízes. */
  noChao: readonly ColisorMundo[];
  /** Os troncos caídos do mapa. Os cortados, o `Cortes` junta. */
  caidas: readonly CaidaDoPlano[];
}

/** É número e está entre os dois, sem contar as pontas? */
const medida = (v: unknown, de: number, ate: number): v is number => typeof v === 'number' && v > de && v < ate;
/** Arredonda ao milésimo, que é o que o save guarda (sem o zero negativo, que o texto não guarda). */
const milesimo = (v: number): number => Math.round(v * 1000) / 1000 + 0;
/** Quanto do raio um golpe desta força abre (u); sem força, nada. */
const fundoDoGolpe = (forca: number): number => (forca > 0 && finito(forca) ? Math.max(0.001, milesimo(CORTE.golpe.raio_por_golpe * forca)) : 0);

/** O entalhe que este golpe deixa. */
export const entalheDe = (g: Golpe): Entalhe => [milesimo(Math.atan2(g.z1 - g.z0, g.x1 - g.x0)), fundoDoGolpe(g.forca)];

/** As árvores que a linha do golpe toca, na ordem em que ela chega: ele atravessa todas. */
export function arvoresNoGolpe<T extends { x: number; z: number; raio: number }>(g: Golpe, arvores: readonly T[]): T[] {
  const dx = g.x1 - g.x0, dz = g.z1 - g.z0, ao = (a: T): number => (a.x - g.x0) * dx + (a.z - g.z0) * dz;
  return arvores.filter((a) => distAoSegmento(a.x, a.z, g.x0, g.z0, g.x1, g.z1) <= g.meia + a.raio).sort((a, b) => ao(a) - ao(b));
}

/** As células em que o golpe corta o mato fino: capim alto, moita, cipó e galho. */
export function celulasNoGolpe(g: Golpe): [number, number][] {
  const out: [number, number][] = [], de = (a: number, b: number): number => Math.floor(Math.min(a, b) - g.meia), ate = (a: number, b: number): number => Math.floor(Math.max(a, b) + g.meia);
  for (let z = de(g.z0, g.z1); z <= ate(g.z0, g.z1); z++) for (let x = de(g.x0, g.x1); x <= ate(g.x0, g.x1); x++) {
    // Meia célula de folga: a lâmina estreita não passa entre os centros.
    if (distAoSegmento(x + 0.5, z + 0.5, g.x0, g.z0, g.x1, g.z1) <= Math.max(g.meia, 0.5)) out.push([x, z]);
  }
  return out;
}

/** A escala do tronco deitado de uma árvore desta altura: o que ela tinha acima do toco. */
export const escalaDaDeitada = (altura: number): number => altura / (DEITADA.fim + TOCO);
/** A altura (u) em que se corta uma árvore desta altura. */
export const alturaDoCorte = (altura: number): number => TOCO * escalaDaDeitada(altura);
const comprimentoDe = (escala: number): number => RECENTE.comprimento * escala;

/** Onde fica o peso da árvore ao longo do tronco, e em quantos pontos se lê o chão embaixo dele. */
const PESO = 0.45, PONTOS = 36;
/** A descida (rad) da que não acha onde se apoiar: quase a prumo. */
const DESPENCA = 1.5;
/** O tronco deitado na parte `t` dele, do pé à ponta (u, escala 1): o topo, o raio e o vão até o chão, em que cabe o que é baixo. */
const topoEm = (t: number): number => {
  const n = TOPOS_RECENTE.length - 1, k = Math.min(n - 1, Math.floor(t * n));
  return TOPOS_RECENTE[k] + (TOPOS_RECENTE[k + 1] - TOPOS_RECENTE[k]) * (t * n - k);
};
const raioEm = (t: number): number => topoEm(t) - eixoDeitadoEm(t * RECENTE.comprimento);
const vaoEm = (t: number): number => topoEm(t) - 2 * raioEm(t);
/** Meia largura da copa deitada mais larga que há (u, escala 1). */
const MEIA_COPA = 3;
/** Quanto o pé pode sair do chão (u) para a árvore se apoiar no que está embaixo do meio dela. */
const PE_SOBE = 0.4;

/**
 * Como uma vara de comprimento `L`, de pé em 0, pousa no perfil `alto(s, t)` (a distância no chão e a parte da vara): tomba sobre o
 * pé até encostar em algo; se encostou antes do peso dela, tomba de novo sobre esse apoio, até achar um além do peso. Vale
 * igual para a encosta, a pedra embaixo, a vala que ela atravessa, a parede em que encosta e a borda em que vira.
 */
export function pousar(L: number, alto: (s: number, t: number) => number): { y: number; desce: number } {
  const h = Array.from({ length: PONTOS + 1 }, (_, i) => alto((i / PONTOS) * L, i / PONTOS)), passo = L / PONTOS;
  for (let i = 0; ;) {
    let sobe = -Infinity, em = i;
    for (let j = i + 1; j <= PONTOS; j++) {
      const ate = Math.acos(j / PONTOS), rumo = Math.atan((h[j] - h[i]) / ((j - i) * passo));
      // O que está fundo demais para a ponta não a segura; no alto demais, é a ponta que encosta.
      if (rumo < -ate || Math.min(rumo, ate) < sobe - 1e-9) continue;
      sobe = Math.min(rumo, ate);
      em = j;
    }
    // Nada mais a segura: despenca desse apoio.
    if (em === i) return { y: h[i], desce: DESPENCA };
    if (em >= PESO * PONTOS * Math.cos(sobe)) return { y: h[i] - Math.tan(sobe) * i * passo, desce: -sobe };
    i = em;
  }
}

/** Um tronco caído como apoio: o raio visto de cima e a altura do topo dele no mundo, onde quer que ele passe. */
function apoioDaCaida(c: CaidaDoPlano): { x: number; z: number; x1: number; z1: number; raio: number; topo: (t: number) => number } {
  // Como se desenha: a recente é mais alta no pé, e na encosta assenta no chão.
  const recente = c.malha.startsWith(PREFIXO_RECENTE), e = eixoDaCaida(recente ? { ...c, malha: `${PREFIXO_RECENTE}_0` } : c);
  const s = c.escala[0], em = (t: number, y: number): V3 => vetorNoMundo([(t * e.L) / s, y, 0], c.giro, s, c.inclina ?? c.assenta);
  const [px, , pz] = em(0, recente ? eixoDeitadoEm(0) : e.raio / s), [qx, , qz] = em(1, recente ? eixoDeitadoEm(RECENTE.comprimento) : e.raio / s);
  return { x: c.x + px, z: c.z + pz, x1: c.x + qx, z1: c.z + qz, raio: e.raio, topo: (t) => c.y + em(t, recente ? topoEm(t) : (2 * e.raio) / s)[1] };
}

/** A parte (0..1) do tronco caído mais perto de `(x, z)`. */
const parteEm = (c: { x: number; z: number; x1: number; z1: number }, x: number, z: number): number => {
  const ex = c.x1 - c.x, ez = c.z1 - c.z;
  return clamp01(((x - c.x) * ex + (z - c.z) * ez) / (ex * ex + ez * ez || 1));
};

/** O que segura o tronco de uma árvore deste lugar que deita no rumo `(dx, dz)`. */
function apoiosEm(a: { x: number; z: number }, escala: number, { noChao, caidas }: Pick<EmVolta, 'noChao' | 'caidas'>, chao: EmVolta['chao']) {
  const L = comprimentoDe(escala);
  const pedras = noChao.filter((c) => (c.tipo === 'pedra' || c.tipo === 'raizes') && distAoSegmento(a.x, a.z, c.ax, c.az, c.bx, c.bz) < L + c.raio);
  const troncos = caidas.map(apoioDaCaida).filter((c) => distAoSegmento(a.x, a.z, c.x, c.z, c.x1, c.z1) < L + c.raio + RECENTE.raio * escala);
  /** O pé fica no toco: o tronco encostado nele não conta se ela cai para longe dele, a menos de 45° da saída mais curta. */
  const larga = (c: typeof troncos[number], dx: number, dz: number): boolean => {
    const t = parteEm(c, a.x, a.z), fx = a.x - c.x - (c.x1 - c.x) * t, fz = a.z - c.z - (c.z1 - c.z) * t, d = Math.hypot(fx, fz);
    return d > 0.02 && d < c.raio + RECENTE.raio * escala && fx * dx + fz * dz > 0.7 * d;
  };
  /** O chão em `(x, z)` e o mais alto do que há ali, menos o vão do tronco na parte `t` dele: `-Infinity`, nada. */
  return (dx: number, dz: number) => {
    const embaixo = troncos.filter((c) => !larga(c, dx, dz));
    return (x: number, z: number, t: number): { piso: number; coisa: number } => {
      const piso = chao(x, z), vao = vaoEm(t) * escala, meu = raioEm(t) * escala;
      let coisa = -Infinity;
      for (const c of pedras) if (distAoSegmento(x, z, c.ax, c.az, c.bx, c.bz) < c.raio) coisa = Math.max(coisa, piso + c.altura - vao);
      for (const c of embaixo) if (distAoSegmento(x, z, c.x, c.z, c.x1, c.z1) < c.raio + meu) coisa = Math.max(coisa, c.topo(parteEm(c, x, z)) - vao);
      return { piso, coisa };
    };
  };
}

/** O que há embaixo do tronco que já deitou: o vão (u) até o chão, a pedra ou o outro tronco, e onde ele se apoia. */
export function embaixoDaQueda(q: Queda, emVolta: Pick<EmVolta, 'chao' | 'noChao' | 'caidas'>): Embaixo {
  const L = comprimentoDe(q.escala), dx = Math.cos(q.rumo), dz = Math.sin(q.rumo), em = apoiosEm(q, q.escala, emVolta, emVolta.chao)(dx, dz), vaos: number[] = [];
  let apoio = 1, menos = Infinity;
  for (let i = 0; i <= PONTOS; i++) {
    const t = i / PONTOS, d = t * L * Math.cos(q.desce), linha = q.y - t * L * Math.sin(q.desce), { piso, coisa } = em(q.x + dx * d, q.z + dz * d, t);
    vaos.push(Math.max(0, linha - Math.max(piso - vaoEm(t) * q.escala, coisa)));
    // Encosta em vários pontos ao mesmo tempo: vale o mais longe do pé.
    const folga = linha - Math.max(piso, coisa);
    if (t >= PESO && folga < menos + 0.01) { menos = Math.min(menos, folga); apoio = t; }
  }
  const { giro, inclina } = troncoCortado(q, ''), chao: number[] = [];
  for (let i = 0; i <= PONTOS; i++) for (let k = 0; k < LADOS.quantos; k++) {
    const [x, y, z] = vetorNoMundo([(i / PONTOS) * RECENTE.comprimento, 0, LADOS.ate * ((2 * k) / (LADOS.quantos - 1) - 1)], giro, q.escala, inclina as number[]);
    chao.push((emVolta.chao(q.x + x, q.z + z) - q.y - y) * Math.cos(q.desce));
  }
  return { vaos, apoio, chao };
}

/** Para onde e como cai a árvore cortada por um golpe que ia no rumo `golpe` (rad). */
export function cair(a: ArvoreDePe, golpe: number, { chao, arvores, noChao, caidas }: EmVolta): Queda {
  const escala = escalaDaDeitada(a.altura), L = comprimentoDe(escala), { desvio_max_graus, inclina_max_graus } = CORTE.queda, noRumo = apoiosEm(a, escala, { noChao, caidas }, chao);
  // Dos dois lados do golpe, a começar pelo que o lugar sorteia.
  const lado = hash2(Math.floor(a.x), Math.floor(a.z), 0x0c0e) < 0.5 ? 1 : -1;
  let melhor: Queda | null = null, menos = Infinity;
  for (let k = 0; k * 5 <= desvio_max_graus; k++) for (const s of k ? [lado, -lado] : [1]) {
    const rumo = golpe + s * k * 5 * POR_GRAU, dx = Math.cos(rumo), dz = Math.sin(rumo);
    const em = noRumo(dx, dz);
    const { y, desce } = pousar(L, (d, t) => { const { piso, coisa } = em(a.x + dx * d, a.z + dz * d, t); return Math.max(piso, coisa); }), horiz = L * Math.cos(desce);
    // Quanto ela entra no tronco dos outros, passa da rampa que se aceita ou fica no ar: sem lugar bom, vale o menos ruim.
    let ruim = Math.max(0, Math.abs(desce) / POR_GRAU - inclina_max_graus) + 100 * Math.max(0, y - chao(a.x, a.z) - PE_SOBE);
    for (const o of arvores) {
      if (o.x === a.x && o.z === a.z) continue;
      ruim += 100 * Math.max(0, RECENTE.raio * escala + o.raio - distAoSegmento(o.x, o.z, a.x, a.z, a.x + dx * horiz, a.z + dz * horiz));
    }
    if (ruim < menos) {
      menos = ruim;
      melhor = { x: a.x, z: a.z, raio: a.raio, escala, rumo: Math.atan2(dz, dx), desce, y };
    }
    if (ruim <= 0) return melhor!;
  }
  return melhor!;
}

/** O tronco que ficou, como as caídas do mapa: a recente da espécie (`Troncos_<Espécie>_<n>`) sem as raízes de pé. */
export function troncoCortado(q: Queda, tronco: string, copaVista?: ItemCaida['copaVista']): ItemCaida {
  const copa = q.queimada ? null : copaVista;
  const dx = Math.cos(q.rumo), dz = Math.sin(q.rumo);
  return {
    tipo: 'tronco_caido', malha: `${FORMA_CORTADA}${SEP}${tronco}`, caida: 'recente', x: q.x, y: q.y, z: q.z, giro: Math.atan2(-dz, dx),
    escala: [q.escala, q.escala, q.escala], inclina: [q.desce, dx, dz], corte: q.raio, ...(copa !== undefined ? { copaVista: copa } : {}),
  };
}
/** O toco para o contato: redondo e baixo, no lugar das raízes do tronco, para ela subir por ele na ponte. */
export const tocoCortado = (q: Queda): ColisorMundo => ({ tipo: 'raizes', ax: q.x, az: q.z, bx: q.x, bz: q.z, raio: q.raio, altura: TOCO * q.escala, pe: { x: q.x, z: q.z } });

/**
 * A queda no tempo: quanto ela já girou da vertical (rad) sobre o topo do toco, e a parte do caminho (0..1). Uma vara de pé que cai
 * só pelo peso: hesita, depois acelera, e a alta demora mais.
 */
export function girarNaQueda(q: Queda, t: number): { angulo: number; parte: number } {
  const { fim, de, k } = ritmoDaQueda(q);
  const parte = Math.min(1, (4 * Math.atan(Math.tan(de / 4) * Math.exp(k * Math.max(0, t))) - de) / (fim - de));
  return { angulo: parte * fim, parte };
}
/** Quando (s) ela chega a este ângulo (rad): o inverso de `girarNaQueda`. */
export function quandoGira(q: Queda, angulo: number): number {
  const { fim, de, k } = ritmoDaQueda(q);
  return Math.log(Math.tan((de + clamp01(angulo / fim) * (fim - de)) / 4) / Math.tan(de / 4)) / k;
}
/** Onde a queda acaba e de onde parte (rad), e o quanto ela acelera (1/s). */
const ritmoDaQueda = (q: Queda): { fim: number; de: number; k: number } => ({ fim: Math.PI / 2 + q.desce, de: CORTE.queda.comeca_graus * POR_GRAU, k: Math.sqrt((1.5 * 9.8) / (DEITADA.fim * q.escala)) });

/** A árvore como o plano a desenhava (`arvoreDesenhada`), com o lugar e o giro dela, e o tamanho da copa sobre o do tronco (`MedidaCortada.k`). */
export interface Desenhada { x: number; z: number; giro: number; tronco: string; y: number; largura: number; altura: number; cor: number; curva: CurvaArvore | null; copa: number }

/** O tronco da árvore de pé, como o plano o põe. */
export const troncoDePeDe = (d: Desenhada): ItemFlora => ({
  tipo: 'tronco', malha: d.tronco, x: d.x, y: d.y, z: d.z, giro: d.giro, escala: [d.largura, d.altura, d.largura], cor: d.cor, sombra: true,
  ...(d.curva ? { curva: [d.curva.dx, d.curva.dz, d.curva.angulo, d.curva.comprimento] } : {}),
});

/** O que da cortada se deita: o tronco e a copa. Com a copa queimada, só ele. */
export function itensDeitados(q: Queda, d: Deitada): [tronco: ItemFlora] | [tronco: ItemFlora, copa: ItemFlora] {
  const t = troncoCortado(q, d.tronco), { k } = giroCortado(d.giro, t.giro), c = q.escala * d.copa;
  const escala: [number, number, number] = [q.escala, q.escala, q.escala], inclina = t.inclina as [number, number, number];
  const comum = { cor: corDaCortada(q, d), sombra: true }, tronco: ItemFlora = { ...comum, tipo: 'tronco_caido', malha: nomeDoTroncoCortado(d.tronco, k), x: q.x, y: q.y, z: q.z, giro: t.giro, escala, inclina };
  return q.queimada ? [tronco] : [tronco, { ...comum, tipo: 'copa_caida', malha: nomeDaCopaCortada(d.tronco, k), x: q.x, y: q.y, z: q.z, giro: t.giro, escala: [c, c, c], inclina }];
}
function corDaCortada(q: Queda, { cor }: Pick<Desenhada, 'cor'>): number {
  const canal = (s: number): number => Math.round(((cor >> s) & 255) * CARVAO) << s;
  return q.queimada ? canal(16) | canal(8) | canal(0) : cor;
}
/** O que a cortada deixa para desenhar: o toco, o tronco e a copa deitada. */
export function itensDaCortada(q: Queda, d: Desenhada): [toco: ItemFlora, tronco: ItemFlora] | [toco: ItemFlora, tronco: ItemFlora, copa: ItemFlora] {
  return [{ cor: corDaCortada(q, d), sombra: true, tipo: 'tronco_caido', malha: nomeDoToco(d.tronco), x: d.x, y: d.y, z: d.z, giro: d.giro, escala: [d.largura, d.altura, d.largura] }, ...itensDeitados(q, d)];
}

/**
 * Onde estão o tronco e a copa da que tomba, na parte `parte` do caminho: gira em volta do meio do
 * corte, que sai do topo do toco e acaba onde a deitada o tem.
 */
export function poseNaQueda(q: Queda, d: Desenhada, m: MedidaCortada, { angulo, parte }: { angulo: number; parte: number }): { x: number; y: number; z: number; giro: number; inclina: [number, number, number] } {
  const { giro, inclina: fim } = troncoCortado(q, d.tronco), [, dx, dz] = fim as [number, number, number], pe: V3 = [0, m.pe, 0];
  const agora: [number, number, number] = [angulo - Math.PI / 2, dx, dz], w = Math.sin((parte * Math.PI) / 2);
  const ate = vetorNoMundo(pe, giro, q.escala, fim as number[]), ergue = vetorNoMundo(pe, giro, q.escala, agora);
  const em = (de: number, para: number, i: number): number => de + (para - de) * w - ergue[i];
  return { x: em(d.x, q.x + ate[0], 0), y: em(d.y + m.corte * d.altura, q.y + ate[1], 1), z: em(d.z, q.z + ate[2], 2), giro, inclina: agora };
}

interface Golpeada { x: number; z: number; entalhes: Entalhe[]; queda: Queda | null }
/** A célula de mundo (`x,z`) da árvore ou do mato. */
export const chaveDe = (x: number, z: number): string => cellKey({ x: Math.floor(x), y: Math.floor(z) });

/** O QUE JÁ FOI CORTADO NO MUNDO, em metros dele: não muda na troca de janela e vai ao save como texto. Uma árvore por célula. */
export class Cortes {
  private readonly arvores = new Map<string, Golpeada>();
  private readonly mato = new Set<string>();
  /** As que alguém tirou de onde caíram: no lugar delas resta o toco. */
  private readonly foram = new Map<Queda, Levada>();
  /** Muda a cada golpe que corta algo. */
  versao = 0;

  /** O tronco que caiu deste lugar foi levado dali: quem o leva escreve em `lugar` onde ele está. */
  levar(x: number, z: number, { tronco, giro, cor, copa }: Deitada): Levada | null {
    const q = this.quedaDe(x, z);
    if (!q) return null;
    const l: Levada = this.foram.get(q) ?? { queda: q, desenho: { tronco, giro, cor, copa }, lugar: { x: q.x, y: q.y, z: q.z, giro: Math.atan2(-Math.sin(q.rumo), Math.cos(q.rumo)), sobe: -Math.tan(q.desce) } };
    this.foram.set(q, l);
    this.versao++;
    return l;
  }
  foiLevada(q: Queda): boolean {
    return this.foram.has(q);
  }
  levadas(): readonly Levada[] {
    return [...this.foram.values()];
  }

  /** O golpe chega à árvore: devolve a queda, se foi o último que ela aguentava. A que já caiu não muda; golpe sem força ou sem rumo não corta. */
  golpear(a: ArvoreDePe, g: Golpe, emVolta: EmVolta): Queda | null {
    const chave = chaveDe(a.x, a.z), tem = this.arvores.get(chave) ?? { x: a.x, z: a.z, entalhes: [], queda: null };
    const entalhe = entalheDe(g), [rumo, fundo] = entalhe;
    if (tem.queda || !fundo || !(Math.hypot(g.x1 - g.x0, g.z1 - g.z0) > 0) || !medida(a.altura, 0, 100) || !medida(a.raio, 0, 10)) return null;
    tem.entalhes.push(entalhe);
    if (tem.entalhes.reduce((s, e) => s + e[1], 0) >= a.raio - 1e-9) {
      // As que já caíram não estão mais de pé: contam como tronco no chão.
      const q = cair(a, rumo, { ...emVolta, arvores: this.dePe(emVolta.arvores), caidas: this.comCortadas(a, comprimentoDe(escalaDaDeitada(a.altura)), emVolta.caidas) });
      tem.queda = { x: q.x, z: q.z, raio: milesimo(q.raio), escala: milesimo(q.escala), rumo: milesimo(q.rumo), desce: milesimo(q.desce), y: milesimo(q.y), ...(a.queimada ? { queimada: true } : {}) };
      tem.entalhes = [];
    }
    this.arvores.delete(chave);
    this.arvores.set(chave, tem);
    this.aparar();
    this.versao++;
    return tem.queda;
  }

  /** As caídas do mapa e as cortadas a até `L` deste lugar, menos a daqui. */
  private comCortadas({ x, z }: { x: number; z: number }, L: number, caidas: EmVolta['caidas']): CaidaDoPlano[] {
    return [...caidas, ...this.quedasEm(x - L, z - L, x + L, z + L).filter((c) => c.x !== x || c.z !== z).map((c) => troncoCortado(c, ''))];
  }

  /** O que há embaixo de uma que caiu, com as outras cortadas. */
  embaixo(q: Queda, emVolta: Pick<EmVolta, 'chao' | 'noChao' | 'caidas'>): Embaixo {
    return embaixoDaQueda(q, { ...emVolta, caidas: this.comCortadas(q, comprimentoDe(q.escala), emVolta.caidas) });
  }

  /** O golpe corta o mato das células por onde passa. */
  cortarMato(g: Golpe): void {
    let novo = false;
    for (const [x, z] of celulasNoGolpe(g)) {
      const c = chaveDe(x, z);
      if (!this.mato.delete(c)) novo = true;
      this.mato.add(c);
    }
    this.aparar();
    if (novo) this.versao++;
  }

  matoCortado(x: number, z: number): boolean {
    return this.mato.has(chaveDe(x, z));
  }

  /** Os entalhes da árvore ainda de pé. */
  entalhes(x: number, z: number): readonly Entalhe[] {
    return this.arvores.get(chaveDe(x, z))?.entalhes ?? [];
  }

  /** A árvore deste lugar foi derrubada? */
  caiu(x: number, z: number): boolean {
    return !!this.arvores.get(chaveDe(x, z))?.queda;
  }

  /** Como caiu a árvore deste lugar; `null` se está de pé. */
  quedaDe(x: number, z: number): Queda | null {
    return this.arvores.get(chaveDe(x, z))?.queda ?? null;
  }

  /** As árvores golpeadas que seguem de pé, com os entalhes. */
  entalhadas(): { x: number; z: number; entalhes: readonly Entalhe[] }[] {
    return [...this.arvores.values()].filter((a) => !a.queda);
  }

  /** Onde estavam as que caíram. */
  derrubadas(): { x: number; z: number }[] {
    return [...this.arvores.values()].filter((a) => a.queda);
  }

  /** As células (`x,z`) de mato cortado. */
  matoCortadoEm(): ReadonlySet<string> {
    return this.mato;
  }

  /** As que continuam de pé: a lista para tudo que lê as árvores, menos o plano da flora. A mesma lista, se nenhuma caiu. */
  dePe<T extends { x: number; z: number }>(arvores: readonly T[]): readonly T[] {
    return arvores.some((a) => this.caiu(a.x, a.z)) ? arvores.filter((a) => !this.caiu(a.x, a.z)) : arvores;
  }

  /** As quedas que podem tocar o retângulo, com a copa: também a que nasceu fora dele e deitou para dentro. */
  quedasEm(x0: number, z0: number, x1: number, z1: number): Queda[] {
    const out: Queda[] = [];
    for (const { queda: q } of this.arvores.values()) {
      if (!q || this.foram.has(q)) continue;
      const L = DEITADA.fim * q.escala * Math.cos(q.desce), px = q.x + Math.cos(q.rumo) * L, pz = q.z + Math.sin(q.rumo) * L, m = MEIA_COPA * q.escala;
      if (Math.max(q.x, px) + m >= x0 && Math.min(q.x, px) - m <= x1 && Math.max(q.z, pz) + m >= z0 && Math.min(q.z, pz) - m <= z1) out.push(q);
    }
    return out;
  }

  /** Acima do teto, saem as mais antigas. */
  private aparar(): void {
    for (const [guardado, teto] of [[this.arvores, CORTE.guarda.arvores], [this.mato, CORTE.guarda.celulas]] as const) for (const k of guardado.keys()) {
      if (guardado.size <= teto) break;
      const q = guardado === this.arvores && this.arvores.get(k)?.queda;
      if (q) this.foram.delete(q);
      guardado.delete(k);
    }
  }

  /** O texto do save; vazio se nada foi cortado. */
  texto(): string {
    if (!this.arvores.size && !this.mato.size) return '';
    return JSON.stringify({
      arvores: [...this.arvores.values()].map(({ x, z, entalhes, queda: q }) => {
        if (!q) return [x, z, entalhes];
        const l = this.foram.get(q), { lugar: a, desenho: d } = l ?? {};
        return [x, z, q.raio, q.escala, q.rumo, q.desce, q.y, ...(q.queimada || l ? [q.queimada ? 1 : 0] : []), ...(a && d ? [[...[a.x, a.y, a.z, a.giro, a.sobe].map(milesimo), d.giro, d.cor, d.copa, d.tronco]] : [])];
      }),
      mato: [...this.mato].join(' '),
    });
  }

  /** Troca o que há pelo texto do save; o que não se entende é corte nenhum. */
  ler(texto: string | null | undefined): void {
    this.arvores.clear();
    this.mato.clear();
    this.foram.clear();
    try {
      const d = JSON.parse(texto || '{}') as { arvores?: unknown; mato?: unknown };
      for (const v of Array.isArray(d.arvores) ? d.arvores : []) {
        if (!Array.isArray(v) || !finito(v[0]) || !finito(v[1])) continue;
        const [x, z, ...resto] = v as [number, number, ...unknown[]], levada = resto.length === 7 && Array.isArray(resto[6]) ? resto.pop() as unknown[] : null;
        if ((resto.length === 5 || resto.length === 6) && resto.every(finito)) {
          const [raio, escala, rumo, desce, y, queimada] = resto as number[];
          if (!medida(raio, 0, 10) || !medida(escala, 0, 100) || !medida(rumo, -4, 4) || !medida(desce, -1.6, 1.6) || !medida(y, -1e4, 1e4)) continue;
          const queda: Queda = { x, z, raio, escala, rumo, desce, y, ...(queimada ? { queimada: true as const } : {}) };
          this.arvores.set(chaveDe(x, z), { x, z, entalhes: [], queda });
          const tronco = levada?.[8], n = levada?.slice(0, 8);
          if (typeof tronco !== 'string' || !n || n.length < 8 || !n.every(finito)) continue;
          const [lx, ly, lz, lgiro, sobe, giro, cor, copa] = n as number[];
          this.foram.set(queda, { queda, desenho: { tronco, giro, cor, copa }, lugar: { x: lx, y: ly, z: lz, giro: lgiro, sobe } });
        } else if (Array.isArray(resto[0])) {
          const entalhes = resto[0].filter((e): e is [number, number] => Array.isArray(e) && e.length === 2 && medida(e[0], -4, 4) && medida(e[1], 0, 10));
          this.arvores.set(chaveDe(x, z), { x, z, entalhes, queda: null });
        }
      }
      for (const c of typeof d.mato === 'string' ? d.mato.split(' ') : []) if (/^-?\d+,-?\d+$/.test(c)) this.mato.add(c);
    } catch {
      // Não é JSON: o mundo abre inteiro.
    }
    this.aparar();
    this.versao++;
  }
}
