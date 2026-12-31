/**
 * O FUNDO DE CADA LAGO (água cristalina): um por lago, escolhido pelo que há em volta dele. O banhado dá lodo; a
 * mata, folhas; o campo, plantas; a serra, pedra. Junto da foz a areia do rio entra em qualquer um.
 *
 * O voto é de quem está a `LONGE` da beira, em toda a volta: rente à água tudo é margem, e o lago inteiro teria o
 * mesmo vizinho. O pântano não vota: é lodo.
 */
import type { AguaFixa, Bacia } from './hidrografia';
import { pesosHabitat } from './habitat';
import { bocasDoRelevo, lagoDoRelevo } from './relevo';
import { smoothstep } from './ruido';
import { TAU } from '../vec';

export type FundoDoLago = 'lodo' | 'folhas' | 'plantas' | 'pedra';

/** Rumos da volta que votam, e a que distância (u) da beira. */
const RUMOS_DO_VOTO = 24;
const LONGE = 4;
/** Fração da volta em banhado a partir da qual o lago inteiro é de lodo: quase todo lago tem um setor de banhado, e com menos todos seriam iguais. */
export const LODO_DE = 0.7;
/** Até onde (u) da boca a areia do rio toma o fundo, e onde ela acaba. */
const AREIA_DA_FOZ: readonly [number, number] = [1.5, 4.5];
/** O fundo do lago entra um pouco no rio (u rio acima), e só onde a corrente não o lava. */
const ENTRA_NO_RIO = 5;
/** De quanto a quanto (u) além da beira a lagoa já não é o lago: a do banhado é de lodo, qualquer que seja o lago. */
const LAGOA_SOLTA: readonly [number, number] = [0.3, 1.3];
const LAVA: readonly [number, number] = [0.15, 0.5];

/** É o mesmo lago? A memória das bacias é curta: a de um lago pode sair e voltar noutra cópia no meio de uma conta. */
export const mesmoLago = (a: Bacia | undefined, b: Bacia): boolean => !!a && a.gx === b.gx && a.gz === b.gz;

/** Quanto da volta do lago `b` pede cada fundo, entre os rumos que votam (soma 1). */
export function votosDaVolta(b: Bacia, semente: number): Record<FundoDoLago, number> {
  const votos: Record<FundoDoLago, number> = { lodo: 0, folhas: 0, plantas: 0, pedra: 0 };
  let n = 0;
  for (let i = 0; i < RUMOS_DO_VOTO; i++) {
    const a = (i / RUMOS_DO_VOTO) * TAU, dx = Math.cos(a), dz = Math.sin(a);
    let r = b.raioLago * 0.5;
    for (let c = 0; r < b.raioLago * 2 + LONGE; r += Math.max(0.5, c + LONGE)) {
      const lago = lagoDoRelevo(b.lagoX + dx * r, b.lagoZ + dz * r, semente);
      if (!lago || !mesmoLago(lago.bacia, b) || lago.contorno <= -LONGE) break;
      c = lago.contorno;
    }
    // A margem não vota: ela é da água, não do lugar.
    const [, serra, mata, campo, banhado] = pesosHabitat(Math.floor(b.lagoX + dx * r), Math.floor(b.lagoZ + dz * r), undefined, undefined, undefined, undefined, semente);
    const soma = serra + mata + campo + banhado;
    if (soma <= 0) continue;
    n++;
    votos.lodo += banhado / soma;
    votos.folhas += mata / soma;
    votos.plantas += campo / soma;
    votos.pedra += serra / soma;
  }
  for (const f of Object.keys(votos) as FundoDoLago[]) votos[f] /= n || 1;
  return votos;
}

const FUNDOS = new WeakMap<Bacia, FundoDoLago>();

/** O fundo do lago `b`. */
export function fundoDoLago(b: Bacia, semente: number): FundoDoLago {
  let f = FUNDOS.get(b);
  if (!f) {
    const v = b.pantano ? null : votosDaVolta(b, semente);
    f = !v || v.lodo >= LODO_DE ? 'lodo' : v.pedra >= Math.max(v.folhas, v.plantas) ? 'pedra' : v.folhas >= v.plantas ? 'folhas' : 'plantas';
    FUNDOS.set(b, f);
  }
  return f;
}

/** Quanto (0..1) o fundo é de lodo no ponto, que tem a água `agua`. */
export function lodoEm(x: number, z: number, agua: Pick<AguaFixa, 'tipo' | 'corrente'>, semente: number): number {
  const lago = lagoDoRelevo(x, z, semente);
  if (!lago) return 0;
  const doLago = fundoDoLago(lago.bacia, semente) === 'lodo' ? 1 : 0;
  let peso = agua.tipo === 'lago'
    ? Math.max(doLago, smoothstep(LAGOA_SOLTA[0], LAGOA_SOLTA[1], -lago.contorno))
    : doLago * (1 - smoothstep(0, ENTRA_NO_RIO, -lago.contorno)) * (1 - smoothstep(LAVA[0], LAVA[1], agua.corrente ?? 1));
  if (peso > 0) for (const b of bocasDoRelevo(x, z, x, z, semente)) {
    peso *= smoothstep(AREIA_DA_FOZ[0], AREIA_DA_FOZ[1], Math.hypot(x - b.x, z - b.z));
  }
  return peso;
}
