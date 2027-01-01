/**
 * MA3: os andares de plantas da montanha, por regra contínua da altura do
 * maciço — mata aberta no sopé, bosquetes de árvore baixa e torta na encosta,
 * depois só moita rasteira, urze e capim. Fora da montanha nada muda,
 * a não ser a árvore da serra (LC2): em bosquetes, menor e torta pelo vento.
 */
import { bancadasNaArea } from './bancadas_serra';
import { sobreALaje } from './lajes_montanha';
import { CASTELO, castelosNaArea } from './pedras_serra';
import { arvoreNaSerra, rumoDoVento, serraEm, ventoNaArvore } from './serra';
import { LINHA_ARVORE_MONTANHA, MONTANHA, encostaSemPlanta, pesoDaMontanha, somaDaMontanha } from './montanha';
import { RELEVO_NOVO } from './relevo_opcao';
import type { Inclinacao } from './beira_mata';
import type { PlantaBeira } from './beira_plantas';
import { coberturaDaMontanha, coberturaVazia } from './cobertura_montanha';
import { FOLGA_NO_PE, noPeDaFormacao } from './formacoes_montanha';
import { distAoSegmento } from '../rng';
import { pedraEm } from './montanha_pedra';
import { LONGE_DO_RELEVO, alturaProcedural } from './relevo';
import { hash2, ruidoValor, smoothstep } from './ruido';
import { travessiasNaArea } from './travessias_montanha';

/** Altura (u) em que a mata do pé abre e em que ela já é só bosquete. */
const ABRE: readonly [number, number] = [12, 26];
/** Altura (u) em que o bosquete começa a rarear e em que não há mais árvore. */
const RALEIA: readonly [number, number] = [22, LINHA_ARVORE_MONTANHA];
/** Chance de árvore por célula no miolo do bosquete (a mesma escala da mata, 0,22 na floresta). */
const BOSQUETE = 0.34;
/** Altura (u) em que a árvore começa a encolher e em que tem o menor tamanho, e quanto sobra dele. */
const ENCOLHE: readonly [number, number] = [16, 60];
const MENOR = 0.42;
/** LC2: idem na árvore da serra mais batida de vento. */
const MENOR_NA_SERRA = 0.62;
/** Altura (u) em que a samambaia e a folha larga começam a faltar e em que acabam. */
const FOLHA: readonly [number, number] = [14, 40];
/** Altura (u) em que as moitas passam a ser as da serra (mirtilo e framboesa). */
export const MOITA_DA_SERRA = 34;
/** Altura (u) em que a árvore começa a entortar e em que entorta mais, e a inclinação dela (rad). */
const ENTORTA: readonly [number, number] = [20, 50];
const TORTA: readonly [number, number] = [0.16, 0.5];

const S_BOSQUETE = 59009;
const S_TORTA = 59021;
const S_BEIRA = 59033;

/** A altura (u) que as plantas leem: a do maciço liso, sem a rocha. */
function alturaDaPlanta(x: number, z: number, semente: number): number {
  return somaDaMontanha(x, z, semente);
}

/** A chance de árvore na célula: a do bioma no pé e a dos bosquetes na encosta. Fora da montanha, a do bioma. */
export function chanceDeArvore(doBioma: number, x: number, z: number, semente: number): number {
  const peso = pesoDaMontanha(x, z, semente);
  // O castelo de pedra fica limpo: a árvore no meio dele tiraria a pedra e o abrigo.
  if (serraEm(x, z, semente) > 0.5 && castelosNaArea(x, z, x, z, semente).some((c) => Math.hypot(c.x - x, c.z - z) < CASTELO.ocupa)) return 0;
  if (bancadasNaArea(x - 0.8, z - 0.8, x + 0.8, z + 0.8, semente).some((l) => sobreALaje(l, x, z, 0.6))) return 0;
  doBioma = arvoreNaSerra(doBioma, x, z, semente);
  if (peso <= 0) return doBioma;
  if (noPeDaFormacao(x, z, semente)) return 0;
  const h = alturaDaPlanta(x, z, semente), alto = peso * smoothstep(ABRE[0], ABRE[1], h);
  const miolo = smoothstep(0.52, 0.72, 0.7 * ruidoValor(x / 13, z / 13, S_BOSQUETE + semente) + 0.3 * ruidoValor(x / 4, z / 4, S_BOSQUETE + 1 + semente));
  const some = 1 - smoothstep(RALEIA[0], RALEIA[1], h);
  return (doBioma * (1 - alto) + Math.min(1, doBioma * 12) * BOSQUETE * miolo * alto) * (1 - peso + peso * some);
}

/** O bioma que escolhe a espécie da árvore: na encosta, o da serra. */
export function biomaDaArvore(bioma: string, x: number, z: number, semente: number): string {
  return pesoDaMontanha(x, z, semente) >= 0.5 && alturaDaPlanta(x, z, semente) >= ABRE[1] - 8 * hash2(Math.floor(x), Math.floor(z), S_BOSQUETE + 2) ? 'montanha' : bioma;
}

/** Quanto do tamanho da árvore sobra ali (1 fora da montanha). */
export function porteNoAlto(x: number, z: number, semente: number): number {
  const peso = pesoDaMontanha(x, z, semente);
  const daSerra = 1 - (1 - MENOR_NA_SERRA) * ventoNaArvore(x, z, semente);
  return peso > 0 ? daSerra * (1 - (1 - MENOR) * peso * smoothstep(ENCOLHE[0], ENCOLHE[1], alturaDaPlanta(x, z, semente))) : daSerra;
}

/** A árvore do alto torta pelo vento: toda a encosta pende para o mesmo lado, cada uma um tanto; `null` onde é reta. */
export function tortaPeloVento(x: number, z: number, semente: number): Inclinacao | null {
  const peso = pesoDaMontanha(x, z, semente);
  const forca = peso < 0.5 ? ventoNaArvore(x, z, semente) : smoothstep(ENTORTA[0], ENTORTA[1], alturaDaPlanta(x, z, semente));
  if (forca <= 0.05) return null;
  const qx = Math.floor(x * 16), qz = Math.floor(z * 16), rumo = rumoDoVento(semente) + (hash2(qx, qz, S_TORTA + 1) - 0.5) * 1.2;
  return { angulo: forca * (TORTA[0] + (TORTA[1] - TORTA[0]) * hash2(qx, qz, S_TORTA + 2)), dx: Math.cos(rumo), dz: Math.sin(rumo), longe: Infinity };
}

/** Fração das plantas de folha larga, samambaias e paus caídos que fica (1 fora da montanha, 0 no alto). */
export function folhaLargaNoAlto(x: number, z: number, semente: number): number {
  const peso = pesoDaMontanha(x, z, semente);
  return peso > 0 ? 1 - peso * smoothstep(FOLHA[0], FOLHA[1], alturaDaPlanta(x, z, semente)) : 1;
}

/** O bioma que as moitas leem: do meio da montanha para cima, sempre o da serra. */
export function biomaDaMoita(bioma: string, x: number, z: number, semente: number): string {
  return MONTANHA.ligada && bioma !== 'oceano' && pesoDaMontanha(x, z, semente) >= 0.5 && alturaDaPlanta(x, z, semente) >= MOITA_DA_SERRA ? 'montanha' : bioma;
}

/** Altura (u) em que a moita da beira começa a faltar e em que mais falta, e a parte que falta ali. */
const BEIRA_RALA: readonly [number, number] = [34, 80];
const BEIRA_FALTA = 0.8;
/** Tangente da encosta (30°) em que nenhuma moita se firma. */
const INGREME = 0.577;

/**
 * As plantas da beira e as moitas da mata na montanha: a moita não nasce na
 * encosta íngreme, entre as pedras da margem nem no pé de uma formação,
 * e no alto rareia e encolhe como as outras; na travessia não nasce nada. Fora
 * dela, a mesma lista, sem as moitas da parede dos barrancos do RELEVO NOVO.
 */
export function beiraNoAlto(plantas: PlantaBeira[], semente: number): PlantaBeira[] {
  const chao = (x: number, z: number): number => alturaProcedural(x, z, semente);
  if (!MONTANHA.ligada) return RELEVO_NOVO.ligada ? plantas.filter((p) => p.tipo !== 'arbusto' || !encostaSemPlanta(p.x, p.z, semente, chao)) : plantas;
  const c = coberturaVazia(), out: PlantaBeira[] = [];
  for (const p of plantas) {
    // Nada na frente da travessia: ela se lê como passagem.
    if (pesoDaMontanha(p.x, p.z, semente) > 0 && travessiasNaArea(p.x, p.z, p.x, p.z, semente).some((t) => distAoSegmento(p.x, p.z, ...t.margens[0], ...t.margens[1]) < 1.6)) continue;
    const peso = p.tipo === 'arbusto' ? pesoDaMontanha(p.x, p.z, semente) : 0;
    if (peso <= 0) {
      if (p.tipo !== 'arbusto' || !encostaSemPlanta(p.x, p.z, semente, chao)) out.push(p);
      continue;
    }
    if (Math.hypot(chao(p.x + 0.5, p.z) - chao(p.x - 0.5, p.z), chao(p.x, p.z + 0.5) - chao(p.x, p.z - 0.5)) > INGREME || pedraEm(p.x, p.z, semente, LONGE_DO_RELEVO).bloco || noPeDaFormacao(p.x, p.z, semente, FOLGA_NO_PE)) continue;
    const { margem } = coberturaDaMontanha(p.x, p.z, semente, chao, c);
    const fica = (1 - (margem ? margem.zona * margem.pedra : 0)) * (1 - BEIRA_FALTA * peso * smoothstep(BEIRA_RALA[0], BEIRA_RALA[1], alturaDaPlanta(p.x, p.z, semente)));
    if (hash2(Math.floor(p.x * 16), Math.floor(p.z * 16), S_BEIRA) < fica) out.push({ ...p, escala: p.escala * moitaNoAlto(p.x, p.z, semente) });
  }
  return out;
}

/** Quanto do tamanho da moita sobra ali: baixa no alto (1 fora da montanha). */
export function moitaNoAlto(x: number, z: number, semente: number): number {
  const peso = pesoDaMontanha(x, z, semente);
  return peso > 0 ? 1 - 0.45 * peso * smoothstep(MOITA_DA_SERRA, 95, alturaDaPlanta(x, z, semente)) : 1;
}
