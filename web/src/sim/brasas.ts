/**
 * AS BRASAS — LÓGICA PURA: o que o mato seco solta quando a chama dele cresce (`fogo.ts`). Cada uma voa com o vento do lugar em que
 * está, por um tempo que é sorte da célula, e cai: quem a guarda decide se ali acende. Lugares em metros de mundo.
 */
import { type Peso, sobraDoVento } from './peso_vento';
import type { Vec2 } from './vec';

export interface Brasa {
  x: number;
  z: number;
  /** Há quanto tempo voa e quanto voa ao todo (s). */
  idade: number;
  readonly vida: number;
}

export interface DadosDasBrasas {
  vida_min_s: number;
  vida_max_s: number;
  limiar_vento: number;
  leva_ms: number;
  /** Quantas voam ao mesmo tempo: com o ar cheio, a nova não nasce. */
  teto: number;
}

export class Brasas {
  private lista: Brasa[] = [];
  private readonly peso: Peso;

  constructor(private readonly D: Readonly<DadosDasBrasas>) {
    this.peso = { limiar: D.limiar_vento, leva_ms: D.leva_ms };
  }

  get voando(): readonly Readonly<Brasa>[] {
    return this.lista;
  }

  /** `sorte` (0..1) diz quanto tempo ela voa. */
  soltar(x: number, z: number, sorte: number): void {
    const { vida_min_s, vida_max_s, teto } = this.D;
    if (this.lista.length < teto) this.lista.push({ x, z, idade: 0, vida: vida_min_s + (vida_max_s - vida_min_s) * sorte });
  }

  /** Anda com o vento e devolve as que caíram agora. */
  passo(dt: number, vento: (x: number, z: number) => Vec2): readonly Readonly<Brasa>[] {
    if (!this.lista.length) return this.lista;
    const cairam: Brasa[] = [], ficam: Brasa[] = [];
    for (const b of this.lista) {
      const v = vento(b.x, b.z), forca = Math.hypot(v.x, v.y), anda = forca > 0 ? (sobraDoVento(forca, this.peso) * this.peso.leva_ms * dt) / forca : 0;
      b.x += v.x * anda;
      b.z += v.y * anda;
      b.idade += dt;
      (b.idade >= b.vida ? cairam : ficam).push(b);
    }
    this.lista = ficam;
    return cairam;
  }

  /** As da janela anterior, na troca. */
  receber(outras: Brasas): void {
    this.lista = outras.lista.map((b) => ({ ...b }));
  }
}
