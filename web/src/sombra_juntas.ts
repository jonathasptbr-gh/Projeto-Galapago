import * as THREE from 'three';

/*
 * MALHA SÓ DE SOMBRA DO CHÃO, JUNTA POR BLOCO DE 2×2 CHUNKS (DO1).
 *
 * O chão e a sombra das moitas da beira são uma malha por chunk, sem
 * instância: `sombra_blocos` não as junta. Aqui as dos chunks do bloco viram
 * uma malha só, com cópia dos vértices que o passe lê (posição, e o UV de
 * quem recorta) e o mesmo material de profundidade: os mesmos triângulos, e o
 * mapa guarda a menor profundidade, sem depender da ordem.
 *
 * Só entra inteira e em dia: outra malha, outra geometria ou outra matriz no
 * bloco refaz a junta depois do passe; posição que mudou no lugar (a moita que
 * o fogo levou) é copiada de novo antes do desenho.
 */

/** As malhas que se juntam e os atributos que o passe de sombra lê de cada uma. */
const JUNTAVEIS: Readonly<Record<string, readonly string[]>> = {
  terreno_gerado: ['position'],
  'sombra-moita-beira': ['position', 'uv'],
};
export const juntavel = (malha: THREE.Mesh): boolean => Object.hasOwn(JUNTAVEIS, malha.name);

interface Parte {
  malha: THREE.Mesh;
  geo: THREE.BufferGeometry;
  posicao: THREE.BufferAttribute;
  versao: number;
  /** O primeiro vértice e o trecho do índice dela na junta. */
  vertice: number;
  inicio: number;
  n: number;
}

/** Uma malha com as `partes` copiadas (`null`: não dá para juntar). */
export class Junta {
  /** Quantas partes já foram copiadas; a junta só vai ao passe com todas. */
  private feitas = 0;
  private constructor(readonly malha: THREE.Mesh, private readonly partes: readonly Parte[], readonly bytes: number) {}

  get pronta(): boolean {
    return this.feitas === this.partes.length;
  }

  /** A junta vazia destas malhas (`copiar` traz uma por vez). */
  static de(lista: readonly THREE.Mesh[], chave: string): Junta | null {
    const ref = lista[0], nomes = JUNTAVEIS[ref?.name];
    if (lista.length < 2 || nomes === undefined || Array.isArray(ref.material)) return null;
    let vertices = 0, indices = 0;
    for (const m of lista) {
      const g = m.geometry;
      if (m.name !== ref.name || m.material !== ref.material || m.layers.mask !== ref.layers.mask || !m.matrixWorld.equals(ref.matrixWorld)) return null;
      if (g.index === null || g.groups.length !== 0 || g.drawRange.start !== 0 || g.drawRange.count < g.index.count) return null;
      if (Object.keys(g.morphAttributes).length !== 0) return null;
      for (const nome of nomes) {
        const a = g.attributes[nome] as THREE.BufferAttribute | undefined;
        if (!(a?.array instanceof Float32Array) || !a.isBufferAttribute) return null;
      }
      vertices += g.attributes.position.count;
      indices += g.index.count;
    }
    const geo = new THREE.BufferGeometry(), indice = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    for (const nome of nomes) {
      const tam = ref.geometry.attributes[nome].itemSize;
      geo.setAttribute(nome, new THREE.BufferAttribute(new Float32Array(vertices * tam), tam));
    }
    const partes: Parte[] = [];
    let v = 0, k = 0;
    for (const malha of lista) {
      const g = malha.geometry, posicao = g.attributes.position as THREE.BufferAttribute, n = g.index!.count;
      partes.push({ malha, geo: g, posicao, versao: posicao.version, vertice: v, inicio: k, n });
      v += posicao.count;
      k += n;
    }
    geo.setIndex(new THREE.BufferAttribute(indice, 1));
    const malha = new THREE.Mesh(geo, ref.material);
    malha.name = `sombra-junta:${chave}`;
    malha.layers.mask = ref.layers.mask;
    malha.frustumCulled = false;
    malha.castShadow = false;
    malha.matrixAutoUpdate = false;
    malha.matrix.copy(ref.matrixWorld);
    let bytes = indice.byteLength;
    for (const nome of nomes) bytes += geo.attributes[nome].array.byteLength;
    return new Junta(malha, partes, bytes);
  }

  /** Copia a próxima malha. */
  copiar(): void {
    const p = this.partes[this.feitas++], geo = this.malha.geometry;
    for (const nome in geo.attributes) {
      const a = p.geo.attributes[nome];
      (geo.attributes[nome].array as Float32Array).set(a.array as Float32Array, p.vertice * a.itemSize);
    }
    const de = p.geo.index!.array, para = geo.index!.array;
    for (let j = 0; j < p.n; j++) para[p.inicio + j] = de[j] + p.vertice;
    p.versao = p.posicao.version;
  }

  /** A junta é a destas malhas, como estão agora? Traz a posição que mudou no lugar. */
  conferir(vistos: readonly THREE.Mesh[]): boolean {
    if (vistos.length !== this.partes.length) return false;
    const mat = vistos[0].material;
    for (const p of this.partes) {
      const m = p.malha;
      if (!vistos.includes(m) || m.material !== mat || m.geometry !== p.geo || p.geo.attributes.position !== p.posicao) return false;
      if (!m.matrixWorld.equals(this.malha.matrixWorld) || p.geo.drawRange.start !== 0 || p.geo.drawRange.count < p.n) return false;
    }
    for (const p of this.partes) {
      if (p.posicao.version === p.versao) continue;
      const alvo = this.malha.geometry.attributes.position as THREE.BufferAttribute;
      (alvo.array as Float32Array).set(p.posicao.array as Float32Array, p.vertice * 3);
      alvo.needsUpdate = true;
      p.versao = p.posicao.version;
    }
    return true;
  }

  /**
   * O trecho do índice que cobre as malhas que ficaram no passe (`castShadow`):
   * quantas são e quantos triângulos das cortadas vão junto.
   */
  trecho(): { vivos: number; aMais: number; inicio: number; n: number } {
    let vivos = 0, inicio = 0, fim = 0, uteis = 0;
    for (const p of this.partes) {
      if (!p.malha.castShadow) continue;
      if (vivos++ === 0) inicio = p.inicio;
      fim = p.inicio + p.n;
      uteis += p.n;
    }
    return { vivos, aMais: (fim - inicio - uteis) / 3, inicio, n: fim - inicio };
  }

  soltar(): void {
    this.malha.removeFromParent();
    this.malha.geometry.dispose();
  }
}

/** Só uma etapa da GPU liga: bloco e junta que a etapa tira da vista ficam guardados, e a referência seguinte já desenha com eles, sem remontar. */
export const GUARDAR_BLOCOS = { value: false };

interface Registro { vistos: THREE.Mesh[]; passe: number; junta: Junta | null; recusada: THREE.Mesh[] | null; recusadaEm: number }

/** Passes até tentar de novo um conjunto recusado (o material pode estar de passagem). */
const NOVA_TENTATIVA = 120;

/** Contadores (`__GALAPAGO__.blocosSombra.juntas`). */
export interface EstadoJuntas { juntas: number; ligadas: number; trocadas: number; trisAMais: number; refeitas: number; bytes: number; /** No último passe: as que ainda se montam. */ faltam: number }

export interface GerenteJuntas {
  readonly estado: EstadoJuntas;
  comecar(): void;
  candidata(malha: THREE.Mesh, bloco: string): void;
  /** Liga as juntas que valem; as malhas trocadas vão para `desligados`. Devolve se alguma entrou. */
  ativar(desligados: THREE.Object3D[]): boolean;
  /** Depois do passe: apaga, solta as que saíram e monta as que faltam, uma malha copiada por passo, enquanto `cabe()`. */
  terminar(cabe: () => boolean): void;
  descartar(): void;
}

/** O gerente das juntas; as malhas moram em `grupo` (o dos blocos, visível só no passe). */
export function criarJuntas(grupo: THREE.Group, vale: (vivos: number, trisAMais: number) => boolean): GerenteJuntas {
  const porChave = new Map<string, Registro>();
  const ligadas: THREE.Mesh[] = [];
  const estado: EstadoJuntas = { juntas: 0, ligadas: 0, trocadas: 0, trisAMais: 0, refeitas: 0, bytes: 0, faltam: 0 };
  let passe = 0;
  const largar = (r: Registro): void => {
    if (!r.junta) return;
    r.junta.soltar();
    estado.juntas--;
    estado.bytes -= r.junta.bytes;
    r.junta = null;
  };
  const mesmas = (a: readonly THREE.Mesh[], b: readonly THREE.Mesh[]): boolean => a.length === b.length && a.every((m) => b.includes(m));
  return {
    estado,
    comecar(): void {
      passe++;
    },
    candidata(malha: THREE.Mesh, bloco: string): void {
      const chave = `${bloco}|${malha.name}`;
      let r = porChave.get(chave);
      if (!r) porChave.set(chave, (r = { vistos: [], passe: -1, junta: null, recusada: null, recusadaEm: 0 }));
      if (r.passe !== passe) {
        r.passe = passe;
        r.vistos.length = 0;
      }
      r.vistos.push(malha);
    },
    ativar(desligados: THREE.Object3D[]): boolean {
      estado.ligadas = estado.trocadas = estado.trisAMais = 0;
      for (const r of porChave.values()) {
        if (r.passe !== passe || !r.junta?.pronta) continue;
        const { malha } = r.junta, ref = r.vistos[0];
        // O chunk que esmaece leva outra profundidade: vão as de sempre e a junta espera.
        if (!r.vistos.every((m) => m.customDepthMaterial === ref.customDepthMaterial)) continue;
        if (!r.junta.conferir(r.vistos)) {
          largar(r);
          continue;
        }
        const t = r.junta.trecho();
        if (!vale(t.vivos, t.aMais)) continue;
        malha.material = ref.material;
        malha.customDepthMaterial = ref.customDepthMaterial;
        malha.geometry.setDrawRange(t.inicio, t.n);
        for (const m of r.vistos) {
          if (!m.castShadow) continue;
          m.castShadow = false;
          desligados.push(m);
        }
        malha.castShadow = true;
        ligadas.push(malha);
        estado.ligadas++;
        estado.trocadas += t.vivos;
        estado.trisAMais += t.aMais;
      }
      return ligadas.length > 0;
    },
    terminar(cabe: () => boolean): void {
      for (const m of ligadas) m.castShadow = false;
      ligadas.length = estado.faltam = 0;
      for (const [chave, r] of porChave) {
        if (r.passe !== passe) {
          if (GUARDAR_BLOCOS.value) continue;
          largar(r);
          porChave.delete(chave);
          continue;
        }
        if (r.junta?.pronta) continue;
        if (r.recusada && passe - r.recusadaEm < NOVA_TENTATIVA && mesmas(r.recusada, r.vistos)) continue;
        // Meio montada e o conjunto mudou: recomeça.
        if (r.junta && !r.junta.conferir(r.vistos)) largar(r);
        estado.faltam++;
        if (!cabe()) continue;
        if (!r.junta) {
          r.junta = Junta.de(r.vistos, chave);
          r.recusada = r.junta ? null : r.vistos.slice();
          r.recusadaEm = passe;
          if (!r.junta) {
            estado.faltam--;
            continue;
          }
          estado.juntas++;
          estado.bytes += r.junta.bytes;
        }
        do r.junta.copiar(); while (!r.junta.pronta && cabe());
        if (!r.junta.pronta) continue;
        grupo.add(r.junta.malha);
        r.junta.malha.updateMatrixWorld(true);
        estado.refeitas++;
        estado.faltam--;
      }
    },
    descartar(): void {
      for (const r of porChave.values()) largar(r);
      porChave.clear();
    },
  };
}
