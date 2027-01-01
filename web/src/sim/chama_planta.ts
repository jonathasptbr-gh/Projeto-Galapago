/**
 * A CHAMA DE CADA PLANTA (VF1): o arbusto, o tronco e a copa ardem no corpo deles, e não no chão. Daqui sai o corpo de cada uma: onde está,
 * quanto arde embaixo e na folha e até onde, pelo que resta da camada que queima. A do capim é a do chão (`sim/chama`). Só lê o fogo.
 */
import type { ChaoDaChama } from './chama';
import { alturaDaArvore, alturaDaPlanta, passaDaChama, restaDaCamada } from './chama_altura';
import { COPA_NO_AR } from './cobertura_copa';
import type { Fogo } from './fogo';
import { ABRIGO_DE_PEDRA, type PlantaChao } from './mapa/mancha_contato';
import type { ArvoreMapa } from './mapa/vegetacao';
import { clamp, smoothstep } from './rng';

interface Viva { readonly x: number; readonly z: number; readonly raio: number; readonly alto: number; readonly arvore: boolean; readonly camada: 'capim' | 'arbusto' | 'arvore' }
type Fonte = Pick<Fogo, 'largura' | 'altura' | 'origem' | 'resta' | 'carga' | 'acesas' | 'calor'>;

/**
 * Quanto a árvore arde em cada parte, pelo que já queimou dela (0..1), e até que parte da altura o fogo subiu no tronco. A folha é fina: pega
 * depressa e acaba com a copa. A madeira segue forte, do pé aos galhos, até quase o fim.
 */
export function partesDaArvore(foi: number): { madeira: number; folha: number; sobe: number } {
  return {
    madeira: 1 - smoothstep(0.93, 1, foi),
    folha: smoothstep(0.03, 0.13, foi) * (1 - smoothstep(0.35, 0.7, foi)),
    sobe: 1.1 * smoothstep(-0.1, 0.55, foi) * (1 - 0.6 * smoothstep(0.85, 1, foi)),
  };
}
/** Quanto o arbusto arde, pelo que resta dele: mingua, mas se vê até o último instante, pois fere enquanto arde. */
export const forcaDoArbusto = (resta: number): number => (0.45 + 0.55 * smoothstep(0, 0.4, resta)) * smoothstep(0, 0.02, resta);

/** O corpo de uma planta que arde: o pé, a altura, quanto ela arde embaixo (até `sobe` m do chão) e quanto na folha. */
export interface CorpoEmChamas { readonly x: number; readonly y: number; readonly z: number; readonly raio: number; readonly alto: number; readonly arvore: boolean; readonly baixo: number; readonly sobe: number; readonly copa: number }

export class PlantasEmChamas {
  private porCelula = new Map<number, Viva[]>();
  private de: readonly unknown[] = [];

  lugar(f: Pick<Fonte, 'largura' | 'altura' | 'origem'>, arvores: readonly ArvoreMapa[], plantas: readonly PlantaChao[]): void {
    const de = [f.origem[0], f.origem[1], arvores, plantas];
    if (de.every((v, k) => v === this.de[k])) return;
    this.de = de;
    this.porCelula = new Map();
    const por = (v: Viva): void => {
      const x = Math.floor(v.x) - f.origem[0], z = Math.floor(v.z) - f.origem[1];
      if (x < 1 || z < 1 || x > f.largura - 2 || z > f.altura - 2) return;
      const i = z * f.largura + x, l = this.porCelula.get(i);
      if (l) l.push(v);
      else this.porCelula.set(i, [v]);
    };
    for (const p of plantas) if (p.especie !== ABRIGO_DE_PEDRA) por({ x: p.x, z: p.z, raio: p.raio, alto: alturaDaPlanta(p), arvore: false, camada: p.especie === 'moita_beira' ? 'capim' : 'arbusto' });
    for (const a of arvores) por({ x: a.x, z: a.z, raio: clamp(0.72 * a.raio * COPA_NO_AR * (a.largura ?? 1), 0.8, 2.6), alto: alturaDaArvore(a), arvore: true, camada: 'arvore' });
  }

  /** As plantas que ardem agora. */
  corpos(f: Fonte, chao: ChaoDaChama): CorpoEmChamas[] {
    const para: CorpoEmChamas[] = [], [ox, oz] = f.origem;
    for (const [i, l] of this.porCelula) {
      const calor = f.calor[i];
      if (!(calor > 0)) continue;
      for (const v of l) {
        const r = restaDaCamada(f, v.camada, i);
        if (r <= 0) continue;
        const { x, z, raio, alto, arvore } = v, y = chao.em(x - ox, z - oz), pegou = smoothstep(0.1, 0.5, calor);
        if (!arvore) {
          const baixo = pegou * forcaDoArbusto(r);
          para.push({ x, y, z, raio, alto, arvore, baixo, sobe: (alto + passaDaChama('arbusto', alto)) * (0.35 + 0.65 * baixo), copa: 0 });
          continue;
        }
        const { madeira, folha, sobe } = partesDaArvore(1 - r);
        para.push({ x, y, z, raio, alto, arvore, baixo: pegou * madeira, sobe: 1 + alto * sobe, copa: pegou * folha });
      }
    }
    return para;
  }

  /** Quanto de luz e de fumaça a planta de cada célula soma, em `para`, e a base que o arbusto acende no chão, em `sob`; a árvore arde no corpo dela, sem base. */
  brilho(f: Fonte, para: Float32Array, sob: Float32Array): void {
    para.fill(0);
    sob.fill(0);
    for (const [i, l] of this.porCelula) if (f.calor[i] > 0) for (const v of l) {
      const r = restaDaCamada(f, v.camada, i);
      if (r > 0) para[i] += f.calor[i] * (v.arvore ? 5 * partesDaArvore(1 - r).folha + 0.6 : 1.4 * v.raio) * smoothstep(0, 0.3, r);
      if (v.camada === 'arbusto') sob[i] = Math.max(sob[i], smoothstep(0.1, 0.5, f.calor[i]) * smoothstep(0, 0.35, r) * clamp(0.45 + 0.55 * v.raio, 0.5, 1));
    }
  }
}
