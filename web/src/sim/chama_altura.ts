/**
 * A ALTURA DO QUE QUEIMA (VF1, operador): a chama é baixa no gramado, maior no arbusto, e só a da árvore chega ao máximo. Daqui sai
 * a altura (m) da planta que arde em cada célula, a de verdade naquele lugar: o capim, a moita, o arbusto e a árvore. A camada que
 * acaba deixa a altura cair até a da que ainda arde. Só lê o fogo; `porteDaChama` diz a chama que cada altura dá.
 */
import { COPA_NO_AR } from './cobertura_copa';
import { alturaRelativa } from './flora_plano';
import type { Camada, Fogo } from './fogo';
import { ABRIGO_DE_PEDRA, type PlantaChao } from './mapa/mancha_contato';
import { gramaNoSeco } from './mapa/regra_grama';
import type { ArvoreMapa } from './mapa/vegetacao';
import { clamp, smoothstep } from './rng';

/** O capim do gramado, onde a grama não cresce nem encolhe (m). */
export const GRAMADO_M = 0.35;
/** O arbusto da célula sem planta desenhada: o mato baixo da mata, a urze da serra (m). */
const MATO_M = 0.55;
/** A altura da árvore média de cada espécie (m), como a flora a desenha. */
const ARVORE_M: Readonly<Record<string, number>> = {
  mata: 6, tilia: 4.9, betula: 8.8, arvoreta: 3.2, salgueiro: 4.9, carvalho: 4.8, macieira: 2.7, cerejeira: 2.7, castanheiro: 5.3, pereira: 4.9, conifera: 7.6,
};
/** Quantas vezes o raio a planta tem de altura. */
const POR_RAIO: Readonly<Record<string, number>> = {
  zimbro: 0.8, samambaia: 0.7, sub_bosque: 1.5, amora: 0.9, azevinho: 2.5, framboesa: 2.7, mirtilo: 1.5, rosa_mosqueta: 1.8, moita_beira: 1.4, betula_ana: 2,
};

/** A altura da árvore (m). */
export const alturaDaArvore = (a: ArvoreMapa): number => (ARVORE_M[a.especieF1 ?? a.especie] ?? ARVORE_M.mata) * alturaRelativa(a);
/** A altura do arbusto ou da moita (m). */
export const alturaDaPlanta = (p: Pick<PlantaChao, 'raio' | 'especie'>): number => p.raio * (POR_RAIO[p.especie] ?? 1.5);

/** O tamanho da chama pela altura do que queima: `vezes` × alturaᵉˣᵖ, até o `teto` da árvore; entre que alturas (m) ela encorpa, do capim ao arbusto, e a língua rara, bem acima das outras, aparece, do arbusto à árvore. */
export const PORTE = { vezes: 1.06, exp: 0.7, teto: 1.75, corpo: [0.4, 1.5], rara: [1, 4.5] } as const;
/** O tamanho da chama da planta de `h` m: 0,5 no gramado, 1 no arbusto, 1,75 (o máximo) na árvore adulta. */
export const porteDaChama = (h: number): number => Math.min(PORTE.teto, PORTE.vezes * h ** PORTE.exp);
/** Até onde (m) a língua mais alta sobe: a conta do vértice (`chama_view`), quase no máximo. */
export const topoDaChama = (h: number): number => porteDaChama(h) * (1.45 + 2.3 * smoothstep(...PORTE.rara, h)) * 1.37;

/** O fogo que a altura lê. */
export type FonteDaAltura = Pick<Fogo, 'largura' | 'altura' | 'origem' | 'resta' | 'carga' | 'acesas'>;
const CAPIM = 1, ARBUSTO = 2, ARVORE = 4;
const BIT = { capim: CAPIM, arbusto: ARBUSTO, arvore: ARVORE } as const;
/** O que ainda arde da camada na célula (1 inteira, 0 consumida ou que não pegou). */
export function restaDaCamada(f: Pick<Fogo, 'resta' | 'carga' | 'acesas'>, camada: Camada, i: number): number {
  if (!(f.acesas[i] & BIT[camada])) return 0;
  const carga = f.carga[camada][i];
  return carga > 0 ? f.resta[camada][i] / carga : 0;
}
/** O lado da memória do capim: maior que a janela, para duas células dela nunca dividirem o lugar. */
const LADO_MEMORIA = 128;
/** Células de capim lidas do mundo por passo, 80 por segundo (~60 µs cada): as outras esperam com a altura do gramado. */
const LE_POR_PASSO = 4;

interface Copa { readonly alta: number; readonly raio: number }
/** A copa da célula que arde sem árvore na lista. */
const SOLTA: Copa = { alta: ARVORE_M.mata, raio: 1 };

export class AlturaDoQueQueima {
  /** A moita, que arde com o capim, e o arbusto de cada célula (m). */
  private moita = new Float32Array(0);
  private arbusto = new Float32Array(0);
  private arvores = new Map<number, Copa>();
  private de: readonly unknown[] = [];
  /** O capim já lido, no lugar do mundo: a troca de janela não o perde. */
  private readonly capim = new Float32Array(LADO_MEMORIA ** 2);
  private readonly dono = new Float64Array(LADO_MEMORIA ** 2).fill(NaN);
  private semente = NaN;
  private grama: (x: number, z: number) => number = () => 1;
  private podeLer = 0;

  /** As plantas da janela de agora; refaz só quando uma das listas é outra. */
  lugar(f: Pick<FonteDaAltura, 'largura' | 'altura' | 'origem'>, semente: number, arvores: readonly ArvoreMapa[], plantas: readonly PlantaChao[]): void {
    if (semente !== this.semente) {
      this.semente = semente;
      this.grama = gramaNoSeco(semente);
      this.dono.fill(NaN);
    }
    const de = [f.origem[0], f.origem[1], arvores, plantas];
    if (de.every((v, k) => v === this.de[k])) return;
    this.de = de;
    const { largura: L, altura: A, origem: [ox, oz] } = f;
    this.moita = new Float32Array(L * A);
    this.arbusto = new Float32Array(L * A);
    this.arvores = new Map();
    for (const p of plantas) {
      if (p.especie === ABRIGO_DE_PEDRA) continue;
      const para = p.especie === 'moita_beira' ? this.moita : this.arbusto, h = alturaDaPlanta(p), x = p.x - ox, z = p.z - oz, r = p.raio;
      // As células que o pé e a folhagem ocupam.
      for (let b = Math.max(0, Math.floor(z - r)); b <= Math.min(A - 1, Math.floor(z + r)); b++) for (let a = Math.max(0, Math.floor(x - r)); a <= Math.min(L - 1, Math.floor(x + r)); a++) {
        const longe = Math.hypot(clamp(x, a, a + 1) - x, clamp(z, b, b + 1) - z);
        if (longe < 0.7 * r) para[b * L + a] = Math.max(para[b * L + a], h);
      }
    }
    for (const a of arvores) {
      const x = Math.floor(a.x) - ox, z = Math.floor(a.z) - oz;
      if (x >= 0 && z >= 0 && x < L && z < A) this.arvores.set(z * L + x, { alta: alturaDaArvore(a), raio: clamp(0.7 * a.raio * COPA_NO_AR * (a.largura ?? 1), 0.8, 2.6) });
    }
  }

  private capimEm(x: number, z: number): number {
    const k = (((z % LADO_MEMORIA) + LADO_MEMORIA) % LADO_MEMORIA) * LADO_MEMORIA + (((x % LADO_MEMORIA) + LADO_MEMORIA) % LADO_MEMORIA), dono = x * 2 ** 24 + z;
    if (this.dono[k] !== dono) {
      if (this.podeLer <= 0) return GRAMADO_M;
      this.podeLer--;
      this.dono[k] = dono;
      this.capim[k] = GRAMADO_M * this.grama(x + 0.5, z + 0.5);
    }
    return this.capim[k];
  }

  /** A altura do que arde em cada uma das células `acesas`, em `para`. */
  medir(f: FonteDaAltura, acesas: readonly number[], para: Float32Array): void {
    const { largura: L, altura: A, origem: [ox, oz], carga, acesas: camadas } = f;
    this.podeLer = LE_POR_PASSO;
    const copas: number[] = [];
    for (const i of acesas) {
      let h = 0;
      if (camadas[i] & CAPIM) h = Math.max(this.capimEm(ox + (i % L), oz + Math.floor(i / L)), this.moita[i] ?? 0) * (0.5 + 0.5 * smoothstep(0, 0.6, restaDaCamada(f, 'capim', i)));
      if (camadas[i] & ARBUSTO) h = Math.max(h, Math.max(this.arbusto[i] ?? 0, carga.arbusto[i] > 0.3 ? MATO_M : 0) * smoothstep(0, 0.5, restaDaCamada(f, 'arbusto', i)));
      para[i] = h;
      if (camadas[i] & ARVORE) copas.push(i);
    }
    // A árvore arde inteira: o que queima debaixo da copa sobe com ela, mais baixo para a beira.
    for (const i of copas) {
      const { alta: inteira, raio } = this.arvores.get(i) ?? SOLTA, alta = inteira * smoothstep(0, 0.5, restaDaCamada(f, 'arvore', i)), x = i % L, z = Math.floor(i / L), R = Math.floor(raio);
      for (let b = Math.max(0, z - R); b <= Math.min(A - 1, z + R); b++) for (let a = Math.max(0, x - R); a <= Math.min(L - 1, x + R); a++) {
        const j = b * L + a, d = Math.hypot(a - x, b - z) / raio;
        if (d < 1 && camadas[j]) para[j] = Math.max(para[j], alta * (1 - 0.65 * d * d));
      }
    }
  }
}
