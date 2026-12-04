/**
 * Boneco de teste: um alvo reativo mínimo (parado, só desliza quando leva um
 * golpe). Substitui o adversário provisório, removido em 2026-12-04, nos
 * testes do corpo — a mira, a batida, o golpe final e o tiro continuam com
 * alvo vivo.
 */
import { SUPERFICIE, type Mundo } from '../src/sim/mundo';
import { add, distance, length, mul, normalized, sub, type Vec2 } from '../src/sim/vec';

export class Boneco {
  pos: Vec2 = { x: 0, y: 0 };
  raio = 15;
  forcaEmpurrao = 260;
  private empurrao: Vec2 = { x: 0, y: 0 };

  alvoVisivel(): boolean {
    return true;
  }

  empurrar(dir: Vec2, forcaPx: number): void {
    const d = length(dir) < 0.001 ? { x: 1, y: 0 } : dir;
    this.empurrao = add(this.empurrao, mul(normalized(d), Math.max(forcaPx, 0)));
  }

  passo(dt: number, mundo: Mundo): void {
    if (length(this.empurrao) <= 0.01) return;
    const dir = normalized(this.empurrao);
    const quanto = Math.min(this.forcaEmpurrao * dt, length(this.empurrao));
    const novo = mundo.limitarSegmento(this.pos, add(this.pos, mul(dir, quanto)), SUPERFICIE);
    const andado = distance(novo, this.pos);
    this.pos = novo;
    this.empurrao = sub(this.empurrao, mul(dir, andado));
    if (andado < 0.01) this.empurrao = { x: 0, y: 0 };
  }
}
