/**
 * A CHAMA DE CADA PLANTA (VF1): o arbusto, o tronco e a copa ardem no corpo deles, e não no chão. Daqui saem as línguas de cada uma: onde
 * nascem, a altura e a força, pelo que resta da camada que arde. A do capim é a do chão (`sim/chama`). Só lê o fogo.
 */
import { type ChaoDaChama, CAMPOS } from './chama';
import { alturaDaArvore, alturaDaPlanta, restaDaCamada } from './chama_altura';
import { COPA_NO_AR } from './cobertura_copa';
import type { Fogo } from './fogo';
import { ABRIGO_DE_PEDRA, type PlantaChao } from './mapa/mancha_contato';
import type { ArvoreMapa } from './mapa/vegetacao';
import { clamp, sementeDaCelula, smoothstep } from './rng';

/** No lugar da inclinação do chão, diz que o pedaço é a língua de uma planta. */
export const DA_PLANTA = -6;
/** Como a língua lambe: no mato baixo, no tronco e na folhagem. */
export const FEITIO = { arbusto: 0, tronco: 1, copa: 2 } as const;

interface Viva { readonly x: number; readonly z: number; readonly raio: number; readonly alto: number; readonly arvore: boolean; readonly camada: 'capim' | 'arbusto' | 'arvore' }
type Fonte = Pick<Fogo, 'largura' | 'altura' | 'origem' | 'resta' | 'carga' | 'acesas' | 'calor'>;

/** Quanto a árvore arde em cada parte, pelo que já queimou dela (0..1): o fogo sobe o tronco, toma a copa e acaba nos galhos. */
export function partesDaArvore(foi: number): { tronco: number; copa: number } {
  return { tronco: 1 - 0.55 * smoothstep(0.55, 0.95, foi), copa: smoothstep(0.03, 0.13, foi) * (1 - 0.8 * smoothstep(0.5, 0.85, foi)) };
}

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
      if (l) l.push(v); else this.porCelula.set(i, [v]);
    };
    for (const p of plantas) if (p.especie !== ABRIGO_DE_PEDRA) por({ x: p.x, z: p.z, raio: p.raio, alto: alturaDaPlanta(p), arvore: false, camada: p.especie === 'moita_beira' ? 'capim' : 'arbusto' });
    for (const a of arvores) por({ x: a.x, z: a.z, raio: clamp(0.72 * a.raio * COPA_NO_AR * (a.largura ?? 1), 0.8, 2.6), alto: alturaDaArvore(a), arvore: true, camada: 'arvore' });
  }

  /** Quanto de luz e de fumaça a planta de cada célula soma, em `para`, e a base que o arbusto acende no chão, em `sob`; a árvore arde no corpo dela, sem base. */
  brilho(f: Fonte, para: Float32Array, sob: Float32Array): void {
    para.fill(0);
    sob.fill(0);
    for (const [i, l] of this.porCelula) for (const v of l) {
      const r = restaDaCamada(f, v.camada, i);
      if (f.calor[i] > 0 && r > 0) para[i] += f.calor[i] * (v.arvore ? 5 * partesDaArvore(1 - r).copa + 0.6 : 1.4 * v.raio) * smoothstep(0, 0.3, r);
      if (v.camada === 'arbusto' && f.calor[i] > 0) sob[i] = Math.max(sob[i], smoothstep(0.1, 0.5, f.calor[i]) * smoothstep(0, 0.35, r) * clamp(0.45 + 0.55 * v.raio, 0.5, 1));
    }
  }

  /** As línguas das plantas que ardem, depois das `n` que já estão em `para`; devolve quantas ficaram. */
  listar(f: Fonte, chao: ChaoDaChama, base: readonly [number, number, number], aVista: (x: number, y: number, z: number) => boolean, para: Float32Array, n: number): number {
    const cabem = Math.floor(para.length / CAMPOS), [ox, oz] = f.origem;
    const lingua = (x: number, y: number, z: number, largo: number, alto: number, calor: number, feitio: number, semente: number): void => {
      if (n >= cabem || alto < 0.08 || calor < 0.05) return;
      const p = n++ * CAMPOS;
      para[p] = x - base[0]; para[p + 1] = y - base[1]; para[p + 2] = z - base[2];
      para[p + 3] = largo; para[p + 4] = calor; para[p + 5] = feitio; para[p + 6] = DA_PLANTA;
      para[p + 7] = alto; para[p + 8] = 1; para[p + 9] = semente; para[p + 10] = para[p + 11] = 0;
    };
    for (const [i, l] of this.porCelula) {
      const calor = f.calor[i];
      if (!(calor > 0)) continue;
      for (const [q, v] of l.entries()) {
        const r = restaDaCamada(f, v.camada, i);
        if (r <= 0) continue;
        const cx = i % f.largura, cz = Math.floor(i / f.largura), y0 = chao.canto(cx, cz);
        if (!aVista(v.x - base[0], y0 - base[1] + v.alto / 2, v.z - base[2])) continue;
        const s = (k: number): number => sementeDaCelula(ox + cx + 977 * q, oz + cz, 31 + k) / 4294967296;
        if (!v.arvore) {
          const forca = smoothstep(0.1, 0.5, calor) * smoothstep(0, 0.4, r), quantas = Math.round(clamp(3 + 5 * v.raio, 4, 10));
          for (let k = 0; k < quantas; k++) {
            const a = 2.4 * k + 6.28 * s(0), d = v.raio * 0.72 * Math.sqrt((k + 0.4) / quantas) * (0.45 + 0.55 * forca), meio = 1 - 0.5 * (d / v.raio);
            lingua(v.x + d * Math.cos(a), y0 + v.alto * (0.05 + 0.3 * s(k * 3 + 1)) * meio, v.z + d * Math.sin(a), (0.24 + 0.16 * s(k * 3 + 2)) * (0.75 + 0.4 * v.raio), (0.45 + 0.8 * v.alto * meio) * (0.55 + 0.6 * s(k * 3 + 3)) * (0.35 + 0.65 * forca), forca * (0.75 + 0.25 * meio), FEITIO.arbusto, s(k * 3 + 4));
          }
          continue;
        }
        // No fim o fogo se recolhe em vez de se partir: no tronco desce e fica junto; na copa apaga língua a língua, e as que restam se fecham nos galhos.
        const foi = 1 - r, { tronco } = partesDaArvore(foi), quente = smoothstep(0.1, 0.5, calor) * smoothstep(0, 0.07, r), sobe = v.alto * 0.5 * smoothstep(-0.02, 0.08, foi) * (0.03 + 0.97 * tronco ** 3), nua = smoothstep(0.5, 0.8, foi), casca = 0.1 + 0.022 * v.alto;
        for (let k = 0; k < 6; k++) {
          const t = k / 6, a = 2.4 * k + 6.28 * s(7), d = casca * (1 - 0.4 * t);
          lingua(v.x + d * Math.cos(a), y0 + sobe * t, v.z + d * Math.sin(a), 0.17 + 0.16 * (1 - t) * (0.5 + s(k + 60)), (0.55 + 0.55 * s(k + 40)) * (1.5 - 0.5 * tronco) * smoothstep(0, 0.07, r), quente * (0.5 + 0.5 * tronco) * (1 - 0.3 * t), FEITIO.tronco, s(k + 50));
        }
        const quantas = Math.round(clamp(13 * v.raio, 14, 30));
        for (let k = 0; k < quantas; k++) {
          // Em volta da copa, de baixo para cima: a de baixo pega antes.
          const h = (k + 0.5) / quantas, a = 2.4 * k + 6.28 * s(8), d = v.raio * 1.05 * Math.sqrt(Math.max(0.08, 1 - (1.7 * h - 0.7) ** 2)) * (0.55 + 0.45 * s(k + 80)) * (1 - 0.65 * nua), fica = 0.5 + 0.42 * s(k + 160);
          const pega = smoothstep(0.03, 0.13, foi) * smoothstep(h * 0.12, 0.05 + h * 0.15, foi) * (1 - smoothstep(fica, fica + 0.08, foi));
          lingua(v.x + d * Math.cos(a), y0 + v.alto * (0.4 + 0.46 * h * (1 - 0.3 * nua)), v.z + d * Math.sin(a), (0.3 + 0.24 * s(k + 100)) * (0.6 + 0.25 * v.raio), v.alto * (0.14 + 0.15 * s(k + 120)) * (1.1 - 0.45 * h) * (1 - 0.45 * nua) * (0.45 + 0.55 * pega), quente * pega, FEITIO.copa, s(k + 140));
        }
      }
    }
    return n;
  }
}
