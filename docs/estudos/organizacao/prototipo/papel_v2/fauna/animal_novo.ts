// PAPEL: a lagartixa (§4). (1) um bloco em dados/microfauna.json › especies; (2) a regra; (3) a forma e a voz; (4) uma linha em cada índice.
import micro from '@dados/microfauna.json';
import type { Bicho, ContextoMicro, JogadorMicro, MundoMicro } from '@web/sim/microfauna';

/** O código sai do dado: o compilador acusa a peça que faltou. */
export type CodigoMicro = keyof typeof micro.especies;

// --- sim/animais/<codigo>.ts : REGRA (sem three) ---------------------------------------------------------
export interface Instinto {
  /** Assustou-se (ela perto, um abalo): escolhe para onde. */ fugir(b: Bicho, de: { x: number; z: number }, m: MundoMicro): void;
  /** Livre, um quadro. */ viver(b: Bicho, dt: number, ela: JogadorMicro, ctx: ContextoMicro, m: MundoMicro): void;
  /** Pode nascer aqui? */ lugar(x: number, z: number, m: MundoMicro): boolean;
}
export const lagartixa: Instinto = {
  lugar: (x, z, m) => m.prof(x, z) <= 0 && !!m.rocha?.(x, z),
  viver(b, dt) { b.rumo += Math.sin(b.fase * 40) * dt; },
  fugir(b, de) { b.estado = 'fugindo'; b.fugaX = b.x + (b.x - de.x) * 2; b.fugaZ = b.z + (b.z - de.z) * 2; },
};
// --- animais/<codigo>.ts : FORMA E VOZ --------------------------------------------------------------------
export interface Aparencia { forma: { e: [number, number, number]; cor: number; alto: number }; voz: string | null }
export const lagartixaVista: Aparencia = { forma: { e: [0.09, 0.02, 0.03], cor: 0x7a7a5a, alto: 0.02 }, voz: null };

// --- os dois índices: duas camadas, logo duas tabelas (a regra não importa three) ----------------------------
const nada: Instinto = { lugar: () => true, viver() {}, fugir() {} };
const vazio: Aparencia = lagartixaVista;
/** Como ficaria com o bloco dela já em `dados/`. */
type ComLagartixa = CodigoMicro | 'lagartixa';
const DE_HOJE = { insetos: nada, cigarra: nada, rato: nada, passaro: nada, sapo: nada, peixe: nada } satisfies Record<CodigoMicro, Instinto>;
export const INSTINTOS: Record<ComLagartixa, Instinto> = { ...DE_HOJE, lagartixa };
export const APARENCIAS: Record<ComLagartixa, Aparencia> = { insetos: vazio, cigarra: vazio, rato: vazio, passaro: vazio, sapo: vazio, peixe: vazio, lagartixa: lagartixaVista };
// @ts-expect-error TS2741: bloco em `dados/` sem a linha no índice
export const ESQUECIDA: Record<ComLagartixa, Instinto> = DE_HOJE;
