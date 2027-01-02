/**
 * TL1: os lugares do TELEPORTE, um botão por bioma ou região. A regra do mapa dá o
 * CANDIDATO: o ponto do bioma mais perto dela, longe dos já visitados, em anéis cada
 * vez maiores. O ponto exato, de onde ela anda livre, sai do chão pronto da janela de
 * lá (`sim/saida_a_pe.ts`): nenhuma rocha da montanha se lê aqui. Puro em
 * `(semente, de onde, visitados)`.
 */
import { caminhoEm, caminhosDaMontanha, temCaminhos } from './montanha_pedra';
import { LADO_DA_MALHA, montanhasPorPerto, pesoDaMontanha, somaDaMontanha, type Macico } from './montanha';
import { alturaJogoEm } from './altura_jogo';
import { cachoeirasNaArea, type Cachoeira } from './cachoeiras';
import { fluxoDaCorredeira } from '../agua_fluidez';
import { florestaLonga } from './campo';
import { mataEm, type Mata } from './mata_zonas';
import { serraEm } from './serra';
import { biomaDaCelula } from './habitat';
import { lugarDoRelevo } from './lugares_relevo';
import { terraNua } from './terra_nua';
import { pesDasTrilhas } from './trilhas_montanha';
import { hash2 } from './ruido';
import { LONGE_DO_RELEVO, aguaFixaEm, distanciaDaAguaDoRelevo, gigantesDoRelevo, lagoDoRelevo } from './relevo';
import type { PontoXZ } from '../saida_a_pe';

/** Os biomas e regiões, na ordem dos botões. */
export const BIOMAS_DO_TELEPORTE = ['campo', 'mata', 'serra', 'montanha', 'cachoeira', 'pantano', 'rio', 'corredeira', 'lago', 'colina', 'ravina', 'terra'] as const;
export type BiomaDoTeleporte = (typeof BIOMAS_DO_TELEPORTE)[number];
/** As partes da montanha, uma por toque. */
export const PARTES_DA_MONTANHA = ['pe', 'encosta', 'trilha', 'cume'] as const;
export type ParteDaMontanha = (typeof PARTES_DA_MONTANHA)[number];
/** As matas da floresta longa, uma por toque. */
export const PARTES_DA_MATA = ['betulal', 'salgueiral', 'encosta', 'castanhal', 'carvalhal'] as const satisfies readonly Mata['nome'][];
export type ParteDaMata = (typeof PARTES_DA_MATA)[number];
/** A terra nua, uma por toque: a trilha de bicho da mata e a clareira de terra do campo. */
export const PARTES_DA_TERRA = ['trilha_da_mata', 'clareira_do_campo'] as const;
export type ParteDaTerra = (typeof PARTES_DA_TERRA)[number];

export interface LugarDoBioma extends PontoXZ {
  bioma: BiomaDoTeleporte;
  /** Da montanha, qual parte dela; da mata e da terra, qual delas. */
  parte?: ParteDaMontanha | ParteDaMata | ParteDaTerra;
  /** O que ela e a câmera olham dali. */
  mira?: PontoXZ;
  /** Até onde (u) do ponto o lugar ainda é ele: é onde se procura o chão livre. */
  raio: number;
}

/** A que distância (u) de todo lugar visitado o próximo fica. */
export const OUTRO_LUGAR = 60;
/** O passo (u) entre dois pontos da procura e até onde (u) ela vai. */
const PASSO = 10;
const ALCANCE = 1800;
/** Meio (u) do bioma: a esta distância do candidato ainda é ele, dos quatro lados. */
const DENTRO = 6;
/** Na mata, a esta distância (u) dos quatro lados ainda é floresta longa: o lugar é o meio dela, não um bosque de beira de lago. */
const FUNDO_DA_MATA = 40;
/** E a esta (u) as árvores ainda são as da mesma mata. */
const MESMA_MATA = 16;
/** Da água (u): longe dela, no campo, na mata e na serra; e até onde é a beira, no rio, no lago e no pântano. */
const LONGE_DA_AGUA = 4;
const DA_BEIRA = 5;
/** Além disto (u) do contorno do lago, a beira dele não é ali. */
const PERTO_DO_LAGO = 8;
/** R48: a força das ondas e a água (u) de cada lado do ponto que fazem uma corredeira de se ver. */
const CORREDEIRA_FORTE = 0.6;
const CORREDEIRA_LARGA = 0.75;
/** Turbidez da água do pântano. */
const TURVA = 0.9;

const LADOS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const longe = (p: PontoXZ, vistos: readonly PontoXZ[]): boolean => vistos.every((v) => Math.hypot(v.x - p.x, v.z - p.z) >= OUTRO_LUGAR);

/** A água que serve ao bioma da beira, a até `DA_BEIRA` u do ponto seco. */
function aguaDaBeira(bioma: 'pantano' | 'rio' | 'corredeira' | 'lago', x: number, z: number, semente: number): PontoXZ | null {
  // O lago da bacia se procura pelo contorno dele, que é barato de ler.
  if (bioma === 'lago' && (lagoDoRelevo(x, z, semente)?.contorno ?? -Infinity) < -PERTO_DO_LAGO) return null;
  if (aguaFixaEm(x, z, semente) || distanciaDaAguaDoRelevo(x, z, DA_BEIRA, semente) >= DA_BEIRA) return null;
  for (const d of [2.5, DA_BEIRA]) for (let k = 0; k < 12; k++) {
    const p = { x: x + d * Math.cos((k * Math.PI) / 6), z: z + d * Math.sin((k * Math.PI) / 6) }, a = aguaFixaEm(p.x, p.z, semente);
    if (!a) continue;
    if (bioma === 'corredeira') {
      if (fluxoDaCorredeira(a, 1)[2] < CORREDEIRA_FORTE) continue;
      const { x: dx, y: dz } = a.direcao;
      if ([1, -1].every((e) => aguaFixaEm(p.x - dz * CORREDEIRA_LARGA * e, p.z + dx * CORREDEIRA_LARGA * e, semente))) return p;
      continue;
    }
    const turva = (a.turvo ?? 0) > TURVA;
    // A lagoa em que o rio se alarga também é `lago`, mas sem o fundo de um: o lugar é o lago da bacia.
    if (bioma === 'lago' && (lagoDoRelevo(p.x, p.z, semente)?.contorno ?? 0) <= 0) continue;
    if (bioma === 'pantano' ? turva : a.tipo === bioma && !turva) return p;
  }
  return null;
}

/** R48: a cachoeira média, a que tem degraus (u de altura), e a menor que ainda serve de reserva; de quanto além do pé (u) se olha, e até onde (u) o lugar ainda é ela. */
const CACHOEIRA_MEDIA: readonly [number, number] = [6, 15];
const CACHOEIRA_RESERVA = 2.5;
const OLHA_DE = 6;
const PERTO_DA_QUEDA = 13;
/** Quanto (u) o chão de quem olha pode passar da água do poço. */
const ACIMA_DO_POCO = 2.5;
const pontaDaQueda = (q: Cachoeira): readonly [number, number] => q.linha[q.linha.length - 1];

/** O ponto é o pé de uma cachoeira: seco, no nível do poço e do lado de baixo da parede? */
function noPeDaCachoeira(x: number, z: number, semente: number): boolean {
  if (aguaFixaEm(x, z, semente)) return false;
  return cachoeirasNaArea(x - PERTO_DA_QUEDA, z - PERTO_DA_QUEDA, x + PERTO_DA_QUEDA, z + PERTO_DA_QUEDA, semente).some((q) => {
    const [bx, bz] = q.linha[0], [px, pz] = pontaDaQueda(q);
    return q.alto >= CACHOEIRA_RESERVA && Math.hypot(x - px, z - pz) < PERTO_DA_QUEDA && (x - bx) * (px - bx) + (z - bz) * (pz - bz) > 0
      && alturaJogoEm(x, z, semente) < q.topo - q.alto + ACIMA_DO_POCO;
  });
}

/** A coluna (u) que o TELEPORTE procura primeiro: na mais baixa mal se vê o fio. */
const COLUNA_BOA = 3;

/** Uma vez a cachoeira média em degraus, outra a coluna (`vez` ímpar): a mais perto de `de` entre as não vistas; vistas todas, a visitada há mais tempo. Sem nenhuma longe dela, a mais alta das outras. É da montanha mais perto de `de`. */
function daCachoeira(semente: number, de: PontoXZ, vistos: readonly PontoXZ[], vez: number): LugarDoBioma | null {
  const [m] = montanhasPorPerto(de.x, de.z, LADO_DA_MALHA, semente), R = m?.raio;
  if (!m) return null;
  const todas = cachoeirasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, semente).filter(({ linha: [[x, z]] }) => Math.hypot(x - m.x, z - m.z) < R).sort((a, b) => b.alto - a.alto);
  let melhor: { lugar: LugarDoBioma; media: boolean } | null = null, quando = Infinity, dm = Infinity;
  for (const media of [true, false]) for (const q of todas) {
    if (!media && melhor?.media) break;
    if (q.alto < CACHOEIRA_RESERVA || (vez % 2 ? !q.aperta || (media && q.alto < COLUNA_BOA) : q.aperta || (media && (q.alto < CACHOEIRA_MEDIA[0] || q.alto > CACHOEIRA_MEDIA[1])))) continue;
    const [bx, bz] = q.linha[0], [px, pz] = pontaDaQueda(q), l = Math.hypot(px - bx, pz - bz) || 1;
    const p = { x: px + (OLHA_DE * (px - bx)) / l, z: pz + (OLHA_DE * (pz - bz)) / l };
    if (!longe(p, [de])) continue;
    const visto = vistos.reduce((ultimo, v, i) => (longe(p, [v]) ? ultimo : i), -1), d = media ? Math.hypot(p.x - de.x, p.z - de.z) : -q.alto;
    if (visto < quando || (visto === quando && d < dm)) { melhor = { lugar: { ...p, bioma: 'cachoeira', mira: { x: bx, z: bz }, raio: 9 }, media }; quando = visto; dm = d; }
  }
  return melhor?.lugar ?? (vez % 2 ? daCachoeira(semente, de, vistos, vez - 1) : null);
}

/** O ponto é do bioma? Só a regra: se ela cabe e anda ali, diz o chão pronto. */
export function ehDoBioma(l: Pick<LugarDoBioma, 'bioma' | 'parte'>, x: number, z: number, semente: number): boolean {
  if (l.bioma === 'montanha') {
    if (somaDaMontanha(x, z, semente) <= 0 || aguaFixaEm(x, z, semente)) return false;
    return l.parte !== 'trilha' || caminhoEm(x, z, semente, LONGE_DO_RELEVO).beira <= 0;
  }
  if (l.bioma === 'cachoeira') return noPeDaCachoeira(x, z, semente);
  if (l.bioma === 'corredeira') return aguaDaBeira('corredeira', x, z, semente) !== null;
  if (l.bioma === 'terra') return terraNua(x, z, semente) > 0.9 && biomaDaCelula(Math.floor(x), Math.floor(z), semente) === (l.parte === 'clareira_do_campo' ? 'planicie' : 'floresta')
    && distanciaDaAguaDoRelevo(x, z, LONGE_DA_AGUA, semente) >= LONGE_DA_AGUA;
  if (pesoDaMontanha(x, z, semente) > 0 || (l.bioma === 'mata' && l.parte && mataEm(x, z, semente) !== l.parte)) return false;
  switch (l.bioma) {
    case 'rio': case 'lago': case 'pantano': return aguaDaBeira(l.bioma, x, z, semente) !== null;
    case 'colina': case 'ravina': return !aguaFixaEm(x, z, semente);
    case 'serra': return serraEm(x, z, semente) >= 0.75 && distanciaDaAguaDoRelevo(x, z, LONGE_DA_AGUA, semente) >= LONGE_DA_AGUA;
    default: return biomaDaCelula(Math.floor(x), Math.floor(z), semente) === (l.bioma === 'mata' ? 'floresta' : 'planicie')
      && distanciaDaAguaDoRelevo(x, z, LONGE_DA_AGUA, semente) >= LONGE_DA_AGUA;
  }
}

/** Onde (fração da altura do cume) fica a encosta, e a inclinação (u/u) do maciço liso que ainda se anda à vontade. */
const NA_ENCOSTA: readonly [number, number] = [0.15, 0.8];
const MANSA = 0.55;
/** Quantos sorteios da encosta e da trilha antes de desistir da parte. */
const SORTEIOS = 240;
/** A soma (u) do maciço em que a trilha já está na encosta, e a quantos u do cume ela ainda não é ele. */
const NA_TRILHA = 14;
const FORA_DO_CUME = 25;

/** Os candidatos de uma parte da montanha `m`, na ordem; só o plano dela e o maciço liso, sem ler a rocha. O cume nem o plano lê. */
function* naMontanha(parte: ParteDaMontanha, semente: number, m: Macico): Generator<Omit<LugarDoBioma, 'bioma' | 'parte'>> {
  const sorte = (k: number, q: number): number => hash2(k, q, m.sorte);
  if (parte === 'cume') {
    for (const c of m.cumes) yield { x: c.x, z: c.z, raio: 16 };
    return;
  }
  const caminhos = caminhosDaMontanha(semente, LONGE_DO_RELEVO, m);
  if (parte === 'pe') {
    // O pé de cada paredão gigante, olhando a parede, e cada saída das trilhas.
    const paredes = gigantesDoRelevo(semente, m).map((g) => ({ x: g.x + 14 * g.c, z: g.z + 14 * g.s, mira: { x: g.x, z: g.z }, raio: 24 }));
    const comecos = pesDasTrilhas(caminhos, semente).map((p) => ({ ...p, mira: { x: m.x, z: m.z }, raio: 16 }));
    for (let i = 0; i < Math.max(paredes.length, comecos.length); i++) {
      if (paredes[i]) yield paredes[i];
      if (comecos[i]) yield comecos[i];
    }
    return;
  }
  for (let k = 0; k < SORTEIOS; k++) {
    if (parte === 'trilha') {
      const c = caminhos[k % caminhos.length], n = c.x.length - 1, i = Math.round(n * sorte(k, 1));
      if (somaDaMontanha(c.x[i], c.z[i], semente) < NA_TRILHA || Math.hypot(c.x[i] - m.x, c.z[i] - m.z) < FORA_DO_CUME) continue;
      // Olha para o lado que sobe.
      const a = Math.max(0, i - 6), b = Math.min(n, i + 6), acima = c.h[a] >= c.h[b] ? a : b;
      yield { x: c.x[i], z: c.z[i], mira: { x: c.x[acima], z: c.z[acima] }, raio: 12 };
      continue;
    }
    const a = sorte(k, 2) * 2 * Math.PI, r = 40 + 320 * Math.sqrt(sorte(k, 3)), x = m.x + r * Math.cos(a), z = m.z + r * Math.sin(a);
    const alto = somaDaMontanha(x, z, semente) / m.cumes[0].alto, chao = (px: number, pz: number): number => LONGE_DO_RELEVO.chao(px, pz, semente);
    if (alto < NA_ENCOSTA[0] || alto > NA_ENCOSTA[1] || caminhoEm(x, z, semente, LONGE_DO_RELEVO).beira < 8) continue;
    if (Math.hypot(chao(x + 3, z) - chao(x - 3, z), chao(x, z + 3) - chao(x, z - 3)) / 6 < MANSA) yield { x, z, mira: { x: m.x, z: m.z }, raio: 24 };
  }
}

/** Por quantas montanhas o botão passa, das mais perto do começo, uma volta das partes em cada, e até onde (u) as procura. */
export const MONTANHAS_DO_TELEPORTE = 6;
const ATE_A_MONTANHA = 2 * LADO_DA_MALHA;

/**
 * O próximo candidato da montanha, da parte da `vez`: um lugar novo ou, vistos todos (os cumes são
 * dois ou três), o visitado há mais tempo. A parte seguinte só entra se esta não tem nada longe de `de`.
 * Vistas as partes de uma montanha, a volta seguinte é na próxima. Da que ainda não tem plano (`semPlano`),
 * o cume, que não o lê: fazê-lo aqui pararia o jogo por segundos.
 */
function daMontanha(semente: number, de: PontoXZ, vistos: readonly PontoXZ[], vez: number, semPlano: (m: Macico) => boolean): LugarDoBioma | null {
  const montes = montanhasPorPerto(0, 0, ATE_A_MONTANHA, semente).slice(0, MONTANHAS_DO_TELEPORTE), m = montes[Math.floor(vez / PARTES_DA_MONTANHA.length) % montes.length];
  for (let i = 0; m && i < PARTES_DA_MONTANHA.length; i++) {
    const parte = PARTES_DA_MONTANHA[(vez + i) % PARTES_DA_MONTANHA.length];
    if (parte !== 'cume' && semPlano(m)) continue;
    let melhor: LugarDoBioma | null = null, quando = Infinity;
    for (const l of naMontanha(parte, semente, m)) {
      if (!longe(l, [de])) continue;
      const visto = vistos.reduce((ultimo, v, i) => (longe(l, [v]) ? ultimo : i), -1);
      if (visto < quando) { melhor = { ...l, bioma: 'montanha', parte }; quando = visto; }
      if (visto < 0) break;
    }
    if (melhor) return melhor;
  }
  return null;
}

/** O próximo candidato da mata, da vez da `vez`; a seguinte só entra se não há dessa por perto. */
function daMata(semente: number, de: PontoXZ, vistos: readonly PontoXZ[], vez: number): LugarDoBioma | null {
  const noFundo = (x: number, z: number): boolean => florestaLonga(x, z, semente) === 1 && LADOS.every(([a, b]) => florestaLonga(x + a * FUNDO_DA_MATA, z + b * FUNDO_DA_MATA, semente) === 1);
  for (let i = 0; i < PARTES_DA_MATA.length; i++) {
    const parte = PARTES_DA_MATA[(vez + i) % PARTES_DA_MATA.length], dela = (x: number, z: number): boolean => mataEm(x, z, semente) === parte;
    const l = maisPerto('mata', semente, de, vistos, (x, z) => noFundo(x, z) && dela(x, z) && LADOS.every(([a, b]) => dela(x + a * MESMA_MATA, z + b * MESMA_MATA)));
    if (l) return { ...l, parte, raio: MESMA_MATA };
  }
  return null;
}

/** A próxima terra nua, da vez da `vez`; a outra só entra se não há dessa por perto. */
function daTerra(semente: number, de: PontoXZ, vistos: readonly PontoXZ[], vez: number): LugarDoBioma | null {
  for (let i = 0; i < PARTES_DA_TERRA.length; i++) {
    const l = maisPerto('terra', semente, de, vistos, undefined, PARTES_DA_TERRA[(vez + i) % PARTES_DA_TERRA.length]);
    if (l) return l;
  }
  return null;
}

/**
 * O próximo lugar do bioma a experimentar: o mais perto de `de` que fica a `OUTRO_LUGAR` u ou
 * mais dela e dos `vistos`; `null` se não sobrou nenhum (a montanha repete o mais antigo). `vez`: quantas vezes ela já foi ao
 * bioma, que na montanha, na mata e na terra escolhe a parte e na cachoeira, a coluna ou a de degraus. `semPlano`: as montanhas de que esta thread ainda não tem o plano.
 */
export function candidatoDoBioma(
  bioma: BiomaDoTeleporte, semente: number, de: PontoXZ, vistos: readonly PontoXZ[] = [], vez = 0, semPlano: (m: Macico) => boolean = () => false,
): LugarDoBioma | null {
  if (bioma === 'montanha') return daMontanha(semente, de, vistos, vez, semPlano);
  if (bioma === 'mata') return daMata(semente, de, vistos, vez);
  if (bioma === 'cachoeira') return daCachoeira(semente, de, vistos, vez);
  if (bioma === 'terra') return daTerra(semente, de, vistos, vez);
  if (bioma === 'colina' || bioma === 'ravina') {
    const p = lugarDoRelevo(bioma, semente, de, [de, ...vistos], OUTRO_LUGAR);
    return p && { bioma, x: p.x, z: p.z, mira: { x: p.x + 10 * p.olhar[0], z: p.z + 10 * p.olhar[1] }, raio: bioma === 'ravina' ? 5 : 8 };
  }
  return maisPerto(bioma, semente, de, vistos);
}

/** O ponto do bioma mais perto de `de`, longe dela e dos `vistos`, em que `filtro` vale. */
function maisPerto(
  bioma: Exclude<BiomaDoTeleporte, 'montanha' | 'cachoeira' | 'colina' | 'ravina'>, semente: number, de: PontoXZ, vistos: readonly PontoXZ[], filtro: (x: number, z: number) => boolean = () => true, parte?: ParteDaTerra,
): LugarDoBioma | null {
  const fora = [de, ...vistos];
  // Na beira e na terra o candidato é um ponto só; nos outros, o meio do bioma.
  const beira = bioma === 'rio' || bioma === 'corredeira' || bioma === 'lago' || bioma === 'pantano', um = beira || bioma === 'terra';
  const serve = (x: number, z: number): boolean => filtro(x, z) && ehDoBioma({ bioma, parte }, x, z, semente)
    && (um || LADOS.every(([a, b]) => ehDoBioma({ bioma }, x + a * DENTRO, z + b * DENTRO, semente)));
  const ci = Math.round(de.x / PASSO), ck = Math.round(de.z / PASSO);
  for (let anel = Math.floor(OUTRO_LUGAR / PASSO); anel * PASSO <= ALCANCE; anel++) {
    let melhor: PontoXZ | null = null, dm = Infinity;
    for (let j = -anel; j <= anel; j++) for (let i = -anel; i <= anel; i += Math.abs(j) === anel ? 1 : 2 * anel) {
      const p = { x: (ci + i) * PASSO, z: (ck + j) * PASSO }, d = Math.hypot(p.x - de.x, p.z - de.z);
      if (d < dm && longe(p, fora) && serve(p.x, p.z)) { melhor = p; dm = d; }
    }
    if (melhor) return { ...melhor, bioma, parte, mira: beira ? aguaDaBeira(bioma, melhor.x, melhor.z, semente) ?? undefined : undefined, raio: um ? 12 : 20 };
  }
  return null;
}

/** O pedido de um candidato ao Worker (a procura do pântano e o plano da montanha levam segundos); a resposta é uma `MensagemLugar`. */
export interface PedidoLugar { lugarDe: number; bioma: BiomaDoTeleporte; de: PontoXZ; vistos: readonly PontoXZ[]; vez: number }
export interface MensagemLugar { lugar: LugarDoBioma | null }

/** A resposta ao pedido, no Worker ou, sem ele, em quem pediu. */
export const lugarPedido = ({ lugarDe, bioma, de, vistos, vez }: PedidoLugar): MensagemLugar => ({ lugar: candidatoDoBioma(bioma, lugarDe, de, vistos, vez, (m) => !temCaminhos(lugarDe, m)) });
