/**
 * O FUNDO DE CADA LAGO (água cristalina): um por lago, escolhido pelo que há em volta dele. O banhado dá lodo; a
 * mata, folhas; o campo, plantas; a serra, pedra. Junto da foz a areia do rio entra em qualquer um.
 *
 * O voto é de quem está a `LONGE` da beira, em toda a volta: rente à água tudo é margem, e o lago inteiro teria o
 * mesmo vizinho. O pântano não vota: é lodo. O lago do alto da montanha, que não é bacia, é pedra.
 */
import type { AguaFixa, Bacia, MargemViva } from './hidrografia';
import { pesosHabitat } from './habitat';
import { chaveDoMundo, somaDaMontanha } from './montanha';
import { baciasDoRelevo, beiraDoAltoDoRelevo, bocasDoRelevo, lagoDoRelevo, margemVivaDoRelevo } from './relevo';
import { smoothstep } from './ruido';
import { TAU } from '../vec';

export type FundoDoLago = 'lodo' | 'folhas' | 'plantas' | 'pedra';
/** O que pode haver num ponto: o fundo do lago dele ou a areia do rio. */
export type Fundo = FundoDoLago | 'areia';
export const FUNDOS = ['lodo', 'folhas', 'plantas', 'pedra', 'areia'] as const satisfies readonly Fundo[];

/** Rumos da volta que votam, e a que distância (u) da beira. */
const RUMOS_DO_VOTO = 24;
const LONGE = 4;
/** Fração da volta em banhado a partir da qual o lago inteiro é de lodo: quase todo lago tem um setor de banhado, e com menos todos seriam iguais. */
export const LODO_DE = 0.7;
/** Até onde (u) da boca a areia do rio toma o fundo, e onde ela acaba. */
const AREIA_DA_FOZ: readonly [number, number] = [1.5, 4.5];
/** O fundo do lago entra um pouco no rio (u rio acima), e só onde a corrente não o lava. */
const ENTRA_NO_RIO = 5;
/** Até onde (u) da beira do lago a corrente ainda não lava o fundo dele. */
const SAIDA = 1.5;
/** De quanto a quanto (u) além da beira a lagoa já não é o lago: a do banhado é de lodo, qualquer que seja o lago. */
const LAGOA_SOLTA: readonly [number, number] = [0.3, 1.3];
/** A curva da margem de dentro em que o rio faz praia. */
const PRAIA: readonly [number, number] = [0.3, 0.75];
/** A corrente que não deixa a areia da praia parar. */
const PRAIA_LAVA: readonly [number, number] = [0.45, 0.85];
/** De quanto a quanto a água do alto está parada para ser lago. */
const ALTO_PARADO: readonly [number, number] = [0.3, 0.6];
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

/** O fundo já escolhido de cada lago, pelo mundo e pela bacia: a memória das bacias solta uma e a refaz noutra cópia. */
const doLago = new Map<string, FundoDoLago>();
const LAGOS_MAX = 4000;
const chaveDoLago = (b: Pick<Bacia, 'gx' | 'gz'>, semente: number): string => `${chaveDoMundo(semente)}:${b.gx}:${b.gz}`;
function guardarFundo(chave: string, f: FundoDoLago): FundoDoLago {
  if (doLago.size >= LAGOS_MAX) doLago.clear();
  doLago.set(chave, f);
  return f;
}

/** O fundo do lago `b`. */
export function fundoDoLago(b: Bacia, semente: number): FundoDoLago {
  if (b.pantano) return 'lodo';
  const chave = chaveDoLago(b, semente), ja = doLago.get(chave);
  if (ja) return ja;
  const v = votosDaVolta(b, semente);
  return guardarFundo(chave, v.lodo >= LODO_DE ? 'lodo' : v.pedra >= Math.max(v.folhas, v.plantas) ? 'pedra' : v.folhas >= v.plantas ? 'folhas' : 'plantas');
}

/** O fundo de um lago, para levar de uma thread a outra. */
export interface FundoPronto { gx: number; gz: number; fundo: FundoDoLago }
/**
 * O fundo dos lagos que `fundosEm` pode pedir no retângulo. O Worker os manda com a janela: o voto lê a rocha em volta, e no pé da
 * montanha a thread principal o pagaria no quadro em que a chuva molha a beira do lago: 17 a 28 ms no Node com as pedras recebidas, e segundos sem elas.
 */
export const fundosNaArea = (x0: number, z0: number, x1: number, z1: number, semente: number): FundoPronto[] =>
  baciasDoRelevo(x0, z0, x1, z1, semente)
    .filter((b) => !b.pantano && Math.hypot(Math.max(x0 - b.lagoX, 0, b.lagoX - x1), Math.max(z0 - b.lagoZ, 0, b.lagoZ - z1)) < 2 * b.raioLago + ENTRA_NO_RIO)
    .map((b) => ({ gx: b.gx, gz: b.gz, fundo: fundoDoLago(b, semente) }));
/** Guarda os fundos que outra thread já escolheu. */
export function receberFundos(semente: number, fundos: readonly FundoPronto[]): void {
  for (const f of fundos) guardarFundo(chaveDoLago(f, semente), f.fundo);
}

/** Quanto (0..1) de cada fundo há no ponto, que tem a água `agua` e a margem `viva`. A soma não passa de 1; tudo 0, o leito comum do rio. */
export function fundosEm(x: number, z: number, agua: Pick<AguaFixa, 'tipo' | 'corrente'>, semente: number, viva?: Pick<MargemViva, 'curva' | 'cascalho'>): Record<Fundo, number> {
  const out: Record<Fundo, number> = { lodo: 0, folhas: 0, plantas: 0, pedra: 0, areia: 0 };
  const lago = lagoDoRelevo(x, z, semente), fora = lago ? -lago.contorno : Infinity, noRio = agua.tipo === 'rio';
  // Longe do lago o fundo dele não pesa: nem se pergunta qual é.
  if (lago && fora < (noRio ? ENTRA_NO_RIO : LAGOA_SOLTA[1])) {
    const doLago = fundoDoLago(lago.bacia, semente);
    if (noRio) {
      // Logo na saída do lago a corrente ainda não lava o fundo: sem isso ele acabava num corte.
      const lava = smoothstep(LAVA[0], LAVA[1], agua.corrente ?? 1) * smoothstep(0, SAIDA, fora);
      out[doLago] = (1 - smoothstep(0, ENTRA_NO_RIO, fora)) * (1 - lava);
    } else {
      const solta = smoothstep(LAGOA_SOLTA[0], LAGOA_SOLTA[1], fora);
      out[doLago] = 1 - solta;
      out.lodo += solta;
    }
  } else if (lago && !noRio) out.lodo = 1;
  // O lago do alto é um rio que para e se alarga: não é bacia, e o fundo dele é o da serra.
  if (fora > 0 && somaDaMontanha(x, z, semente) > 0) {
    // Encostado num lago, o fundo é o dele: a beira do alto acaba de uma vez ali, e a pedra sairia num corte.
    const alto = smoothstep(ALTO_PARADO[0], ALTO_PARADO[1], beiraDoAltoDoRelevo(x, z, 1, semente).parada) * smoothstep(SAIDA, 2 * SAIDA, fora);
    for (const f of FUNDOS) out[f] = f === 'pedra' ? Math.max(out.pedra, alto) : out[f] * (1 - alto);
  }
  // A areia: a foz, e no rio a praia da curva de dentro e o banco de cascalho.
  let resta = 1;
  for (const b of bocasDoRelevo(x, z, x, z, semente)) resta *= smoothstep(AREIA_DA_FOZ[0], AREIA_DA_FOZ[1], Math.hypot(x - b.x, z - b.z));
  if (noRio) {
    const v = viva ?? margemVivaDoRelevo(x, z, semente);
    // Só na água mansa da beira: no meio do canal a margem de dentro vira a de fora, e a areia acabava num corte.
    resta *= 1 - Math.max(smoothstep(PRAIA[0], PRAIA[1], v.curva), v.cascalho) * (1 - smoothstep(PRAIA_LAVA[0], PRAIA_LAVA[1], agua.corrente ?? 1));
  }
  for (const f of FUNDOS) out[f] *= resta;
  out.areia = 1 - resta;
  return out;
}
