/**
 * A FILA DO DESCARTE: o que saiu da cena é solto aos poucos.
 *
 * Quem tira um chunk ou uma janela do mundo só o entrega aqui (`soltar`); o
 * que há para soltar é de quem criou (`passosDescarte`), e quantas etapas cabem
 * no quadro é daqui (`processar`).
 */

import type * as THREE from 'three';

/** Algo da cena que se solta em etapas independentes e idempotentes. */
interface Descartavel {
  passosDescarte(): Array<() => void>;
}

/**
 * Uma janela na fila de descarte: as etapas que faltam e onde elas pararam.
 */
export interface JanelaEmDescarte {
  passos: Array<() => void>;
  /** Índice da PRÓXIMA etapa a executar. */
  proximo: number;
}

/** O que uma passada da fila de descarte fez. */
export interface DescarteFeito {
  /** Janelas que terminaram de ser soltas nesta passada. */
  janelas: number;
  /** Etapas executadas nesta passada. */
  etapas: number;
}

/**
 * DESCARTA FATIADO (2026-11-30): solta as janelas antigas em ETAPAS.
 *
 * Antes a fila era uma janela por vez e `processarDescarte` executava no mínimo
 * uma janela inteira por quadro, mesmo estourando o orçamento — então logo
 * depois de cada shift havia outro engasgo, com terreno, flora, grama e mar
 * (GPU e textura) caindo todos no mesmo quadro.
 *
 * Executa etapas enquanto houver fila e o orçamento permitir; se o orçamento já
 * estourou, executa UMA etapa e para: progresso garantido, mas pequeno. Com
 * orçamento 0 cada chamada solta exatamente uma etapa — é o caso do teste.
 * `agora` é injetável para o teste medir o orçamento sem relógio real.
 */
export function executarDescarte(
  fila: JanelaEmDescarte[],
  orcamentoMs: number,
  agora: () => number = () => performance.now()
): DescarteFeito {
  const t0 = agora();
  let janelas = 0;
  let etapas = 0;
  while (fila.length) {
    if (etapas > 0 && agora() - t0 >= orcamentoMs) break;
    const janela = fila[0];
    if (janela.proximo >= janela.passos.length) {
      // Janela sem etapas (ou já terminada): sai da fila sem gastar orçamento.
      fila.shift();
      janelas++;
      continue;
    }
    const passo = janela.passos[janela.proximo];
    janela.proximo++;
    etapas++;
    passo();
    if (janela.proximo >= janela.passos.length) {
      fila.shift();
      janelas++;
    }
  }
  return { janelas, etapas };
}

export interface FilaDescarte {
  /** Entrega o que já saiu da cena; as etapas são pedidas agora e rodam depois. */
  soltar(x: Descartavel): void;
  /** Roda etapas até o orçamento (ms), pelo menos uma. Devolve quantos itens terminou. */
  processar(orcamentoMs: number): number;
}

export function criarFilaDescarte(): FilaDescarte {
  const fila: JanelaEmDescarte[] = [];
  return {
    soltar(x): void {
      fila.push({ passos: x.passosDescarte(), proximo: 0 });
    },
    processar(orcamentoMs): number {
      if (!fila.length) return 0;
      const t0 = performance.now();
      const { janelas, etapas } = executarDescarte(fila, orcamentoMs);
      const ms = performance.now() - t0;
      // O descarte é o único trabalho que fica para os quadros seguintes à
      // troca; se um dia pesar, este log mostra (fora do quadro da troca).
      if (ms > 10) {
        console.log('GALAPAGO_DESCARTE', { janelas, etapas, restantes: fila.length, ms: Number(ms.toFixed(1)) });
      }
      return janelas;
    },
  };
}

/** Solta agora a geometria, as texturas e os materiais de um ramo inteiro. */
export function descartarObjetos(raiz: THREE.Object3D): void {
  raiz.traverse((o) => {
    const malha = o as THREE.Mesh;
    if (!malha.isMesh) return;
    // B20: a `InstancedMesh` (mata simples) solta `instanceMatrix` e
    // `instanceColor` só no `dispose` dela; sem isto sobravam para o GC.
    if ((malha as THREE.InstancedMesh).isInstancedMesh) (malha as THREE.InstancedMesh).dispose();
    malha.geometry?.dispose();
    const materiais = Array.isArray(malha.material) ? malha.material : [malha.material];
    for (const mat of materiais) {
      if (!mat) continue;
      // Texturas próprias de material (o carpete da grama tem a dele) não
      // morrem com `material.dispose`; sem isto cada shift deixaria uma na GPU.
      const comMapas = mat as unknown as Record<string, THREE.Texture | null | undefined>;
      for (const chave of ['map', 'alphaMap', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap']) {
        const tex = comMapas[chave];
        if (tex && typeof tex.dispose === 'function') tex.dispose();
      }
      mat.dispose();
    }
  });
}
