/**
 * A TERRA NUA (LC5b): onde a grama dá lugar à terra, e de que terra é o lugar. São duas, e o chão é o mesmo: a
 * trilha de bicho da mata (`mata_zonas`) e a clareira de terra do estilo (`grama_estilo`). Quem semeia a grama, quem
 * põe pedra, graveto e folha e quem pergunta o que se pisa leem daqui.
 * Puro: sem `three`, DOM ou `Math.random`; roda no Worker.
 */
import { semFios } from '../grama_estilo';
import { clamp01 } from '../rng';
import { climaEm } from './beira_plantas';
import { GradeMemo } from './grade_memo';
import { MATA_ZONAS, SEM_FIO, terraDaTrilha, zonaEm } from './mata_zonas';
import { pesoDaMontanha } from './montanha';
import { ruidoValor, smoothstep } from './ruido';
import { serraPorCima } from './serra';

/** A serra do clima a partir da qual ela não tem clareira de terra (a mesma do estilo), e o peso da montanha em que a terra é a dela. */
export const SERRA_SEM_CLAREIRA = 0.3;
const MONTE_SEM_CLAREIRA = 0.3;

/** A clareira de terra, lembrada a cada tanto (u): a borda do gramado pergunta o mesmo lugar dezenas de vezes. */
const NO_DA_CLAREIRA = 0.25;
const clareiras = new GradeMemo(NO_DA_CLAREIRA, 1, (x, z, semente, saida, o) => {
  const r = semFios(x, z);
  saida[o] = r > 0 && serraPorCima(x, z, semente) <= SERRA_SEM_CLAREIRA && pesoDaMontanha(x, z, semente) < MONTE_SEM_CLAREIRA ? r : 0;
});
/** Quanto (0..1) do ponto é clareira de terra: 1 onde não fica fio nenhum. */
const clareiraNua = (x: number, z: number, semente: number): number => clareiras.entre(0, x, z, semente);

/** Quanto (0..1) do ponto já não tem grama: 0 no gramado, 1 na terra. */
export function terraNua(x: number, z: number, semente: number): number {
  return pertoDaTerra(x, z, semente) ? nuaEm(x, z, semente) : 0;
}
function nuaEm(x: number, z: number, semente: number): number {
  const trilha = MATA_ZONAS.ligada ? smoothstep(SEM_FIO[0], SEM_FIO[1], terraDaTrilha(x, z, semente)) : 0;
  return trilha >= 1 ? 1 : Math.max(trilha, clareiraNua(x, z, semente));
}

/** Quanto a grama encurta rente à terra, e quanto antes dela começa (na terra da trilha e na da clareira). */
const BAIXA = 0.52, TUFO_NA_TERRA = 0.75;
const ANTES_DA_TRILHA: readonly [number, number] = [0.04, 0.3];

/** Quantas vezes a grama fica da altura dela perto da terra pisada: baixa na margem, a de sempre longe dela. */
export function baixaNaMargem(x: number, z: number, semente: number): number {
  if (!pertoDaTerra(x, z, semente)) return 1;
  const terra = MATA_ZONAS.ligada ? terraDaTrilha(x, z, semente) : 0, trilha = smoothstep(ANTES_DA_TRILHA[0], ANTES_DA_TRILHA[1], terra), clareira = clareiraNua(x, z, semente);
  // O tufo que avança pela terra é ralo, e não rasteiro: não some entre as pedras.
  const nua = Math.max(smoothstep(SEM_FIO[0], SEM_FIO[1], terra), clareira);
  return 1 - BAIXA * Math.max(trilha, smoothstep(0, 0.45, clareira)) * (1 - TUFO_NA_TERRA * smoothstep(0.5, 0.9, nua));
}

/** O tamanho (u) das moitinhas de tufo solto na terra, e quanto dela fica sem nenhum. */
const MOITINHA = 0.55, SEM_TUFO = 0.56;
/** Nasce tufo solto na terra, no ponto? Em moitinhas, com trechos limpos entre elas. */
export const tufoNaTerra = (x: number, z: number, semente: number): boolean => ruidoValor(x / MOITINHA, z / MOITINHA, semente + 90053) > SEM_TUFO;

/** O lado (u) da casa em que se guarda se há terra por perto, e até onde (u, entre os meios) ela conta: o alcance da borda do gramado (`grama_borda`). */
const CASA = 0.5;
const ALCANCE = 1.65;
/** As casas em volta, da mais perto à mais longe. */
const VOLTA: readonly (readonly [number, number])[] = Array.from({ length: 49 }, (_, q) => [(q % 7) - 3, Math.floor(q / 7) - 3] as const)
  .filter(([a, b]) => Math.hypot(a, b) * CASA <= ALCANCE).sort((p, q) => Math.hypot(...p) - Math.hypot(...q));

/** As casas já lidas da semente em uso; passando disto, recomeça. */
const CASAS_LIDAS = 60_000;
const lidas = { semente: NaN, zonas: true, tem: new Map<number, boolean>(), perto: new Map<number, boolean>() };
const chaveDaCasa = (i: number, k: number): number => i * 4194304 + k;
/** Há terra no ponto, ou trilha que já encurte a grama? */
const comTerra = (x: number, z: number, semente: number): boolean => (MATA_ZONAS.ligada && terraDaTrilha(x, z, semente) > ANTES_DA_TRILHA[0] / 2) || clareiraNua(x, z, semente) > 0.01;
/** Há terra a um cartão do ponto? Lido uma vez por casa de mundo, só onde se pergunta: longe dela ninguém faz a conta da terra. */
export function pertoDaTerra(x: number, z: number, semente: number): boolean {
  if (lidas.semente !== semente || lidas.zonas !== MATA_ZONAS.ligada || lidas.tem.size > CASAS_LIDAS) { lidas.semente = semente; lidas.zonas = MATA_ZONAS.ligada; lidas.tem.clear(); lidas.perto.clear(); }
  const i = Math.floor(x / CASA), k = Math.floor(z / CASA), c = chaveDaCasa(i, k);
  let v = lidas.perto.get(c);
  if (v !== undefined) return v;
  v = false;
  for (let q = 0; q < VOLTA.length && !v; q++) {
    const a = VOLTA[q][0], b = VOLTA[q][1], d = chaveDaCasa(i + a, k + b);
    let tem = lidas.tem.get(d);
    if (tem === undefined) lidas.tem.set(d, (tem = comTerra((i + a + 0.5) * CASA, (k + b + 0.5) * CASA, semente)));
    v = tem;
  }
  lidas.perto.set(c, v);
  return v;
}

/** De que terra é o lugar: 0 clara e seca do campo, 1 escura e fofa da mata fechada. */
export function terraFofa(x: number, z: number, semente: number): number {
  const mata = smoothstep(0.35, 0.62, climaEm(x, z, semente).mata), q = zonaEm(x, z, semente);
  return clamp01(mata * (0.45 + 0.55 * q.peso * (1 - smoothstep(0.05, 0.5, q.ceu))));
}
