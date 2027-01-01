/**
 * A CHAMA DE CADA PLANTA (VF1): o arbusto, o tronco e a copa ardem no corpo deles, e não no chão. Daqui saem as línguas de cada uma: onde
 * nascem, a altura e a força, pelo que resta da camada que arde. A do capim é a do chão (`sim/chama`). Só lê o fogo.
 */
import { type ChaoDaChama, CAMPOS } from './chama';
import { alturaDaArvore, alturaDaPlanta, porteDaChama, restaDaCamada } from './chama_altura';
import { COPA_NO_AR } from './cobertura_copa';
import type { Fogo } from './fogo';
import { ABRIGO_DE_PEDRA, type PlantaChao } from './mapa/mancha_contato';
import type { ArvoreMapa } from './mapa/vegetacao';
import { clamp, sementeDaCelula, smoothstep } from './rng';

/** No lugar da inclinação do chão, diz que o pedaço é a língua de uma planta. */
export const DA_PLANTA = -6;
/** Como a língua lambe: no mato baixo, no tronco e na folhagem. */
export const FEITIO = { arbusto: 0, tronco: 1, copa: 2 } as const;

interface Viva { readonly x: number; readonly z: number; readonly raio: number; readonly alto: number; readonly arvore: boolean; readonly camada: 'capim' | 'arbusto' | 'arvore'; readonly linguas: readonly Lingua[] }
/** O que não muda numa língua: para que lado do eixo fica, em que parte da planta (0 embaixo, 1 no alto), a que distância do eixo (m), o sorteio da altura dela, o que o feitio dela lê e a semente. */
interface Lingua { readonly cx: number; readonly cz: number; readonly parte: number; readonly longe: number; readonly alto: number; readonly outro: number; readonly semente: number }
/** As primeiras línguas da árvore são do tronco. */
const DO_TRONCO = 6;

/** As línguas da planta, sorteadas uma vez; `q` é a vez dela na célula (x, z). */
function linguasDe({ raio, alto, arvore }: Omit<Viva, 'linguas'>, x: number, z: number, q: number): Lingua[] {
  const s = (k: number): number => sementeDaCelula(x + 977 * q, z, 31 + k) / 4294967296, l: Lingua[] = [];
  const por = (k: number, giro: number, parte: number, longe: number, deAlto: number, outro: number, semente: number): void => {
    const a = 2.4 * k + 6.28 * s(giro);
    l.push({ cx: Math.cos(a), cz: Math.sin(a), parte, longe, alto: deAlto, outro, semente });
  };
  if (!arvore) {
    const quantas = Math.round(clamp(3 + 5 * raio, 4, 10));
    for (let k = 0; k < quantas; k++) por(k, 0, 0.05 + 0.3 * s(k * 3 + 1), raio * 0.72 * Math.sqrt((k + 0.4) / quantas), 0.55 + 0.6 * s(k * 3 + 3), 0, s(k * 3 + 4));
    return l;
  }
  const casca = 0.1 + 0.022 * alto, quantas = Math.round(clamp(13 * raio, 14, 30));
  for (let k = 0; k < DO_TRONCO; k++) por(k, 7, k / DO_TRONCO, casca * (1 - (0.4 * k) / DO_TRONCO), 0.55 + 0.55 * s(k + 40), 0, s(k + 50));
  // Em volta da copa, de baixo para cima; `outro`: quanto da árvore já foi quando ela se apaga.
  for (let k = 0; k < quantas; k++) {
    const h = (k + 0.5) / quantas;
    por(k, 8, h, raio * 1.05 * Math.sqrt(Math.max(0.08, 1 - (1.7 * h - 0.7) ** 2)) * (0.55 + 0.45 * s(k + 80)), alto * (0.14 + 0.15 * s(k + 120)) * (1.1 - 0.45 * h), 0.5 + 0.42 * s(k + 160), s(k + 140));
  }
  return l;
}
type Fonte = Pick<Fogo, 'largura' | 'altura' | 'origem' | 'resta' | 'carga' | 'acesas' | 'calor'>;

/** Quanto a árvore arde em cada parte, pelo que já queimou dela (0..1): o fogo sobe o tronco, toma a copa e acaba nos galhos. */
export function partesDaArvore(foi: number): { tronco: number; copa: number } {
  return { tronco: 1 - 0.55 * smoothstep(0.55, 0.95, foi), copa: smoothstep(0.03, 0.13, foi) * (1 - 0.8 * smoothstep(0.5, 0.85, foi)) };
}

/**
 * ENSAIO (operador): a folha é fogo de palha, a madeira é lenha. A folhagem acende depressa, arde baixo e acaba quando a folha some
 * (`fogo_view`); o tronco e os galhos demoram a tomar corpo, ardem mais forte e mais alto, e duram até quase o fim. `ate`: que parte da árvore.
 */
export function materiaisDaArvore(foi: number): { folha: number; madeira: number; ate: number } {
  const fim = 1 - smoothstep(0.86, 1, foi);
  return { folha: smoothstep(0.03, 0.12, foi) * (1 - smoothstep(0.34, 0.62, foi)), madeira: (0.55 + 0.45 * smoothstep(0.12, 0.4, foi)) * (0.35 + 0.65 * fim), ate: (0.1 + 0.4 * smoothstep(-0.02, 0.08, foi) + 0.6 * smoothstep(0.12, 0.42, foi)) * (0.3 + 0.7 * fim) };
}

/** ENSAIO: o corpo de uma planta que arde, para o fogo com volume: o pé, a altura, e quanto ela arde embaixo (até `sobe` m) e na copa. */
export interface CorpoEmChamas { readonly x: number; readonly y: number; readonly z: number; readonly raio: number; readonly alto: number; readonly arvore: boolean; readonly baixo: number; readonly sobe: number; readonly copa: number }

export class PlantasEmChamas {
  corpos(f: Fonte, chao: ChaoDaChama): CorpoEmChamas[] {
    const para: CorpoEmChamas[] = [], [ox, oz] = f.origem;
    for (const [i, l] of this.porCelula) {
      const calor = f.calor[i];
      if (!(calor > 0)) continue;
      for (const v of l) {
        const r = restaDaCamada(f, v.camada, i);
        if (r <= 0) continue;
        const y = chao.canto(Math.round(v.x - ox), Math.round(v.z - oz));
        if (!v.arvore) {
          const forca = smoothstep(0.1, 0.5, calor) * smoothstep(0, 0.4, r);
          para.push({ x: v.x, y, z: v.z, raio: v.raio, alto: v.alto, arvore: false, baixo: forca, sobe: (0.5 * v.alto + 1.5 * porteDaChama(v.alto)) * (0.35 + 0.65 * forca), copa: 0 });
          continue;
        }
        const foi = 1 - r, { folha, madeira, ate } = materiaisDaArvore(foi), quente = smoothstep(0.1, 0.5, calor) * smoothstep(0, 0.07, r);
        para.push({ x: v.x, y, z: v.z, raio: v.raio, alto: v.alto, arvore: true, baixo: quente * madeira, sobe: 0.6 + v.alto * ate, copa: folha * quente });
      }
    }
    return para;
  }

  private porCelula = new Map<number, Viva[]>();
  private de: readonly unknown[] = [];

  lugar(f: Pick<Fonte, 'largura' | 'altura' | 'origem'>, arvores: readonly ArvoreMapa[], plantas: readonly PlantaChao[]): void {
    const de = [f.origem[0], f.origem[1], arvores, plantas];
    if (de.every((v, k) => v === this.de[k])) return;
    this.de = de;
    this.porCelula = new Map();
    const por = (v: Omit<Viva, 'linguas'>): void => {
      const wx = Math.floor(v.x), wz = Math.floor(v.z), x = wx - f.origem[0], z = wz - f.origem[1];
      if (x < 1 || z < 1 || x > f.largura - 2 || z > f.altura - 2) return;
      const i = z * f.largura + x, l = this.porCelula.get(i) ?? [];
      // As línguas se sorteiam quando a planta pega fogo, e não na troca de janela.
      let linguas: Lingua[] | null = null;
      const q = l.length;
      l.push({ ...v, get linguas() { return (linguas ??= linguasDe(v, wx, wz, q)); } });
      this.porCelula.set(i, l);
    };
    for (const p of plantas) if (p.especie !== ABRIGO_DE_PEDRA) por({ x: p.x, z: p.z, raio: p.raio, alto: alturaDaPlanta(p), arvore: false, camada: p.especie === 'moita_beira' ? 'capim' : 'arbusto' });
    for (const a of arvores) por({ x: a.x, z: a.z, raio: clamp(0.72 * a.raio * COPA_NO_AR * (a.largura ?? 1), 0.8, 2.6), alto: alturaDaArvore(a), arvore: true, camada: 'arvore' });
  }

  /** Quanto de luz e de fumaça a planta de cada célula soma, em `para`, e a base que o arbusto acende no chão, em `sob`; a árvore arde no corpo dela, sem base. */
  brilho(f: Fonte, para: Float32Array, sob: Float32Array): void {
    para.fill(0);
    sob.fill(0);
    for (const [i, l] of this.porCelula) if (f.calor[i] > 0) for (const v of l) {
      const r = restaDaCamada(f, v.camada, i);
      if (r > 0) para[i] += f.calor[i] * (v.arvore ? 5 * partesDaArvore(1 - r).copa + 0.6 : 1.4 * v.raio) * smoothstep(0, 0.3, r);
      if (v.camada === 'arbusto') sob[i] = Math.max(sob[i], smoothstep(0.1, 0.5, f.calor[i]) * smoothstep(0, 0.35, r) * clamp(0.45 + 0.55 * v.raio, 0.5, 1));
    }
  }

  /** As línguas das plantas que ardem, depois das `n` que já estão em `para`; devolve quantas ficaram. */
  listar(f: Fonte, chao: ChaoDaChama, base: readonly [number, number, number], aVista: (x: number, y: number, z: number) => boolean, para: Float32Array, n: number): number {
    const cabem = Math.floor(para.length / CAMPOS), [ox, oz] = f.origem;
    const lingua = (x: number, y: number, z: number, alto: number, calor: number, feitio: number, semente: number): void => {
      if (n >= cabem || alto < 0.08 || calor < 0.05) return;
      const p = n++ * CAMPOS;
      para[p] = x - base[0]; para[p + 1] = y - base[1]; para[p + 2] = z - base[2];
      para[p + 3] = 0; para[p + 4] = calor; para[p + 5] = feitio; para[p + 6] = DA_PLANTA;
      para[p + 7] = alto; para[p + 8] = 1; para[p + 9] = semente; para[p + 10] = para[p + 11] = 0;
    };
    for (const [i, l] of this.porCelula) {
      const calor = f.calor[i];
      if (!(calor > 0)) continue;
      for (const v of l) {
        const r = restaDaCamada(f, v.camada, i);
        if (r <= 0) continue;
        const cx = i % f.largura, cz = Math.floor(i / f.largura), ux = v.x - ox - cx, uz = v.z - oz - cz;
        // O chão no pé dela, e não no canto da célula: na encosta a chama nasceria enterrada.
        const y0 = (chao.canto(cx, cz) * (1 - ux) + chao.canto(cx + 1, cz) * ux) * (1 - uz) + (chao.canto(cx, cz + 1) * (1 - ux) + chao.canto(cx + 1, cz + 1) * ux) * uz;
        if (!aVista(v.x - base[0], y0 - base[1] + v.alto / 2, v.z - base[2])) continue;
        if (!v.arvore) {
          const forca = smoothstep(0.1, 0.5, calor) * smoothstep(0, 0.4, r), junta = 0.45 + 0.55 * forca;
          for (const g of v.linguas) {
            const d = g.longe * junta, meio = 1 - 0.5 * (d / v.raio);
            lingua(v.x + d * g.cx, y0 + v.alto * g.parte * meio, v.z + d * g.cz, (0.45 + 0.8 * v.alto * meio) * g.alto * (0.35 + 0.65 * forca), forca * (0.75 + 0.25 * meio), FEITIO.arbusto, g.semente);
          }
          continue;
        }
        // No fim o fogo se recolhe em vez de se partir: no tronco desce e fica junto; na copa apaga língua a língua, e as que restam se fecham nos galhos.
        const foi = 1 - r, { tronco } = partesDaArvore(foi), fim = smoothstep(0, 0.07, r), quente = smoothstep(0.1, 0.5, calor) * fim, sobe = v.alto * 0.5 * smoothstep(-0.02, 0.08, foi) * (0.03 + 0.97 * tronco ** 3), nua = smoothstep(0.5, 0.8, foi), toma = smoothstep(0.03, 0.13, foi);
        for (let k = 0; k < v.linguas.length; k++) {
          const g = v.linguas[k], h = g.parte;
          if (k < DO_TRONCO) {
            lingua(v.x + g.longe * g.cx, y0 + sobe * h, v.z + g.longe * g.cz, g.alto * (1.5 - 0.5 * tronco) * fim, quente * (0.5 + 0.5 * tronco) * (1 - 0.3 * h), FEITIO.tronco, g.semente);
            continue;
          }
          if (toma <= 0) break;
          // A de baixo pega antes.
          const d = g.longe * (1 - 0.65 * nua), pega = toma * smoothstep(h * 0.12, 0.05 + h * 0.15, foi) * (1 - smoothstep(g.outro, g.outro + 0.08, foi));
          lingua(v.x + d * g.cx, y0 + v.alto * (0.4 + 0.46 * h * (1 - 0.3 * nua)), v.z + d * g.cz, g.alto * (1 - 0.45 * nua) * (0.45 + 0.55 * pega), quente * pega, FEITIO.copa, g.semente);
        }
      }
    }
    return n;
  }
}
