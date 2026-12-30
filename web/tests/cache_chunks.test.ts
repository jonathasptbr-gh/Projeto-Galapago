import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import { Mesh } from 'three';
import { RETENCAO_CHUNKS } from '../src/cache_chunks';
import { origemDoSelo, type CenaJanela } from '../src/mundo_chunks';
import { conferirMatrizes, congelarFixo } from '../src/matrizes_fixas';
import { janelaDeTeste, montarCenaNode, type CenaNode } from './apoio/cena_node';

const SEMENTE = 42;

afterEach(() => vi.restoreAllMocks());

/** DS27: o que o desenho faz com as matrizes da cena inteira, e quantas ficaram erradas. */
function descerMatrizes(cena: CenaJanela): number {
  let raiz: THREE.Object3D = cena.grupoConteudo;
  while (raiz.parent) raiz = raiz.parent;
  // Como o `main` faz com a cena: solta, ela forçaria a descida inteira.
  if (raiz.matrixAutoUpdate) congelarFixo(raiz);
  raiz.updateMatrixWorld();
  return conferirMatrizes(raiz);
}

function terrenoDoChunk(cena: CenaJanela, cx: number, cz: number): Float32Array {
  const grupo = cena.grupoConteudo.getObjectByName(`chunk:${cx},${cz}`);
  const malha = grupo?.getObjectByName('terreno_gerado') as THREE.Mesh | undefined;
  if (!malha) throw new Error(`sem terreno no chunk ${cx},${cz}`);
  return malha.geometry.getAttribute('position').array as Float32Array;
}

/** Na janela do selo, a coluna 4 é a beira leste; estas linhas dela são comparadas. */
const COLUNA_BEIRA = 4;
const LINHAS_BEIRA = [0, 2, 4];

/**
 * A cena do boot na janela do selo, montada uma vez para os dois casos (B9:
 * cada montagem custa ~8 s). O terreno da beira é copiado logo ao montar,
 * antes de qualquer troca de janela; o caso da troca usa a cena depois.
 */
let boot: Promise<CenaNode & { naBeira: number[][] }> | null = null;
function cenaDoBoot() {
  boot ??= (async () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const node = await montarCenaNode(janelaDeTeste(ox, oz, SEMENTE));
    const naBeira = LINHAS_BEIRA.map((l) => Array.from(terrenoDoChunk(node.cena, ox / 16 + COLUNA_BEIRA, oz / 16 + l)));
    return { ...node, naBeira };
  })();
  return boot;
}
afterAll(async () => {
  (await boot)?.soltar();
});

describe('cache de chunks da cena (etapa 2, 2026-12-03)', () => {
  // L16: montar a cena do boot (~8 s) e trocar de janela num caso só passava
  // de 10 s; a montagem e o que ela já prova ficam neste caso.
  it('o boot guarda os 25 chunks da janela e não falta nenhum', async () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const { cena } = await cenaDoBoot();
    expect(cena.chunksGuardados).toBe(25);
    expect(cena.chunksFaltando(ox, oz)).toEqual([]);
    // DS27: o chunk montado tem as matrizes certas e, parado, a descida não entra nele.
    expect(descerMatrizes(cena)).toBe(0);
    const espia = cena.grupoConteudo.getObjectByName('chunks')!.children.map((c) => vi.spyOn(c.children[0], 'updateMatrixWorld'));
    // Os blocos de sombra também: a malha que entra neles ganha a matriz e depois não é visitada.
    const blocos = cena.grupoConteudo.getObjectByName('sombra_blocos')!, malha = new Mesh();
    blocos.add(malha);
    expect(descerMatrizes(cena)).toBe(0);
    malha.matrixAutoUpdate = false;
    blocos.remove(malha);
    malha.position.set(5, 0, 0);
    malha.updateMatrix();
    blocos.add(malha);
    expect(descerMatrizes(cena)).toBe(0);
    expect(malha.matrixWorld.elements[12] - blocos.matrixWorld.elements[12]).toBe(5);
    espia.push(vi.spyOn(malha, 'updateMatrixWorld'));
    expect(descerMatrizes(cena)).toBe(0);
    for (const e of espia) expect(e).not.toHaveBeenCalled();
    blocos.remove(malha);
  });

  it('a troca reaproveita os 20 chunks que continuam e monta só os 5 novos', async () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const { cena } = await cenaDoBoot();
    {
      const faltando = cena.chunksFaltando(ox + 16, oz);
      expect(faltando).toHaveLength(5);
      expect(faltando.every(([cx]) => cx === ox / 16 + 5)).toBe(true);

      const antes = cena.conteudoAtual!.chunks.filter((c) => c.cx > ox / 16);
      const prox = janelaDeTeste(ox + 16, oz, SEMENTE);
      cena.atualizar(prox.mapa, prox.mundo, prox.vegetacao);
      expect(descerMatrizes(cena)).toBe(0);
      const depois = cena.conteudoAtual!.chunks;
      // Os mesmos objetos (nada remontado) para os 20 que continuam.
      for (const c of antes) expect(depois).toContain(c);
      expect(cena.conteudoAtual!.medicao.chunksNovos).toBe(5);
      // Só os chunks da janela estão na cena; a coluna que saiu fica guardada.
      const naCena = cena.grupoConteudo.getObjectByName('chunks')!.children;
      expect(naCena).toHaveLength(25);
      expect(cena.chunksGuardados).toBe(30);

      // Andando mais 1 + RETENCAO chunks, a primeira coluna sai do cache.
      for (let k = 2; k <= 2 + RETENCAO_CHUNKS; k++) {
        const j = janelaDeTeste(ox + 16 * k, oz, SEMENTE);
        cena.atualizar(j.mapa, j.mundo, j.vegetacao);
        expect(descerMatrizes(cena)).toBe(0);
      }
      expect(cena.chunksFaltando(ox, oz)).toHaveLength(5 + 5 * (RETENCAO_CHUNKS + 1) - 5 * RETENCAO_CHUNKS);
      expect(cena.chunksGuardados).toBe(25 + 5 * RETENCAO_CHUNKS);
      // O salto: nenhum chunk em comum.
      const longe = janelaDeTeste(ox + 480, oz, SEMENTE);
      cena.atualizar(longe.mapa, longe.mundo, longe.vegetacao);
      expect(cena.conteudoAtual!.medicao.chunksNovos).toBe(25);
      expect(descerMatrizes(cena)).toBe(0);
      cena.processarDescarte(Infinity);
    }
  });

  it('o chunk que nasce na BEIRA da janela tem o mesmo terreno de quando nasce no miolo', async () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    // Na janela em (ox, oz) o chunk da coluna 4 está na beira leste; na janela
    // em (ox + 32, oz) ele está no miolo (coluna 2).
    const { naBeira } = await cenaDoBoot();
    const cx = ox / 16 + COLUNA_BEIRA;
    const linhas = LINHAS_BEIRA.map((l) => oz / 16 + l);
    vi.restoreAllMocks();
    const b = await montarCenaNode(janelaDeTeste(ox + 32, oz, SEMENTE));
    try {
      const noMiolo = linhas.map((cz) => Array.from(terrenoDoChunk(b.cena, cx, cz)));
      expect(noMiolo).toEqual(naBeira);
    } finally {
      b.soltar();
    }
  });
});
