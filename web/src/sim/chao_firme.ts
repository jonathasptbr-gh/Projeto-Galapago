/**
 * A volta de uma vida guardada em outro chão: quando o gerador do mundo muda,
 * o ponto salvo pode ter virado parede, bolsão sem saída ou pé de formação, e
 * ela volta no chão firme mais perto.
 */
import { SUPERFICIE, type Mundo } from './mundo';
import type { Vec2 } from './vec';

/** O que o chão da janela não conta por si (px locais): água, e pé de formação ou rochedo que barra. */
export interface Impedimentos {
  agua(p: Vec2): boolean;
  tapado(p: Vec2): boolean;
}

/** Ela fica de pé ali e tem por onde sair? */
function firme(mundo: Mundo, p: Vec2, o: Impedimentos): boolean {
  const c = mundo.celulaDe(p);
  return mundo.dentro(c) && mundo.andavel(c, SUPERFICIE) && !mundo.falesiaEm(p) && !o.tapado(p) && !mundo.noRecanto(p);
}

/**
 * O próprio `pos`, se ela fica de pé ou nada ali; senão o centro da célula seca
 * e firme mais perto. `null` = a janela inteira não tem nenhuma.
 */
export function chaoFirmePerto(mundo: Mundo, pos: Vec2, o: Impedimentos, largura: number, altura: number): Vec2 | null {
  if (o.agua(pos) ? !o.tapado(pos) : firme(mundo, pos, o)) return pos;
  const centros: { p: Vec2; d: number }[] = [];
  for (let y = 0; y < altura; y++) for (let x = 0; x < largura; x++) {
    const p = mundo.centro({ x, y });
    centros.push({ p, d: Math.hypot(p.x - pos.x, p.y - pos.y) });
  }
  centros.sort((a, b) => a.d - b.d);
  return centros.find(({ p }) => !o.agua(p) && firme(mundo, p, o))?.p ?? null;
}
