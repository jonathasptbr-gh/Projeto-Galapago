// PAPEL: a lagartixa. (1) um bloco em dados/microfauna.json › especies; (2) este arquivo de regra; (3) o de desenho; (4) uma linha em cada índice.
import micro from '@dados/microfauna.json';
import type { ContextoMicro, JogadorMicro, MundoMicro, Bicho } from '@jogo/sim/microfauna';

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
// --- animais/<codigo>.ts : DESENHO E VOZ ------------------------------------------------------------------
export interface Aparencia { forma: { e: [number, number, number]; cor: number; alto: number }; voz: string | null }
export const lagartixaVista: Aparencia = { forma: { e: [0.09, 0.02, 0.03], cor: 0x7a7a5a, alto: 0.02 }, voz: null };

// --- os dois índices: DUAS camadas, logo DUAS tabelas (a regra não importa three) ---------------------------
const nada: Instinto = { lugar: () => true, viver() {}, fugir() {} };
const vazio: Aparencia = lagartixaVista;
type ComLagartixa = CodigoMicro | 'lagartixa';
export const INSTINTOS: Record<ComLagartixa, Instinto> = { insetos: nada, cigarra: nada, rato: nada, passaro: nada, sapo: nada, peixe: nada, lagartixa };
export const APARENCIAS: Record<ComLagartixa, Aparencia> = { insetos: vazio, cigarra: vazio, rato: vazio, passaro: vazio, sapo: vazio, peixe: vazio, lagartixa: lagartixaVista };
