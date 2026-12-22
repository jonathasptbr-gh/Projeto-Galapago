import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { alturaChao, baseNaPegada } from '../src/sim/mapa/altura_jogo';
import { origemDoSelo } from '../src/mundo_chunks';
import { janelaDeTeste, montarCenaNode } from './apoio/cena_node';

afterEach(() => vi.restoreAllMocks());

describe('flora — fallback real da cena em Node, sem WebGL', () => {
  it('falha do fetch monta a mata simples no boot e na janela seguinte, sem tentar o asset de novo', async () => {
    // Só a rede e o modelo externo são substituídos: loader da flora, decisão de
    // fallback, construirMata, terreno, grama e montagem/aplicação da janela são reais.
    const semente = 42;
    const origem = origemDoSelo(semente);
    const { cena, espioes, soltar } = await montarCenaNode(janelaDeTeste(...origem, semente));
    const { fetch: fetchFlora, semRede: erro, aviso, lobo } = espioes;
    try {
      // O asset congelado é pedido uma vez só (a F1 e a reserva leem a mesma promessa).
      const pedidos = fetchFlora.mock.calls.length;
      expect(fetchFlora.mock.calls.filter((c) => /data\/flora\.json$/.test(String(c[0])))).toHaveLength(1);
      expect(aviso).toHaveBeenCalledWith(expect.stringContaining('mata simples'), erro);
      expect(lobo).toHaveBeenCalledTimes(1);

      const conferirMata = () => {
        expect(cena.flora).toBeNull();
        expect(cena.conteudoAtual?.pronto).toBe(true);
        expect(cena.conteudoAtual?.flora).toBeNull();
        expect(cena.grupoConteudo.getObjectByName('flora_detalhada')).toBeUndefined();
        const mata = cena.grupoConteudo.getObjectByName('mata_gerada');
        expect(mata).toBeDefined();
        expect(mata!.parent).toBe(cena.conteudoAtual!.grupo);
        // Exatamente troncos + copas: sem as pedras/troncos do mapa fixo.
        expect(mata!.children).toHaveLength(2);
        const [troncos, copas] = mata!.children as THREE.InstancedMesh[];
        expect(troncos.isInstancedMesh).toBe(true);
        expect(copas.isInstancedMesh).toBe(true);
        expect(troncos.geometry).toBeInstanceOf(THREE.CylinderGeometry);
        expect(copas.geometry).toBeInstanceOf(THREE.IcosahedronGeometry);
        expect(troncos.count).toBe(cena.vegetacao.arvores.length);
        expect(troncos.count).toBeGreaterThan(0);
        expect(copas.count).toBeGreaterThan(troncos.count);
        const arvore = cena.vegetacao.arvores[0];
        const matriz = new THREE.Matrix4();
        troncos.getMatrixAt(0, matriz);
        const pos = new THREE.Vector3().setFromMatrixPosition(matriz);
        expect(pos.x).toBeCloseTo(arvore.x, 3);
        // T2: a base do tronco é o menor chão da pegada no relevo contínuo.
        const mapaAtual = cena.conteudoAtual!.mapa;
        const chao = (x: number, z: number): number => alturaChao(mapaAtual.relevo, x, z, mapaAtual.semente);
        expect(pos.y).toBeCloseTo(baseNaPegada(chao, arvore.x, arvore.z, 0.25), 5);
        expect(pos.y).toBeLessThanOrEqual(chao(arvore.x, arvore.z));
        expect(pos.z).toBeCloseTo(arvore.z, 3);
        return mata;
      };
      const mataInicial = conferirMata();
      const proximo = janelaDeTeste(origem[0] + 16, origem[1], semente);
      cena.atualizar(proximo.mapa, proximo.mundo, proximo.vegetacao);
      expect(conferirMata()).not.toBe(mataInicial);
      expect(cena.origem).toEqual(proximo.mapa.origem);
      expect(cena.vegetacao).toBe(proximo.vegetacao);
      expect(fetchFlora).toHaveBeenCalledTimes(pedidos);
      expect(lobo).toHaveBeenCalledTimes(1);
      expect(cena.processarDescarte(Infinity)).toBe(1);
    } finally {
      soltar();
    }
  });
});
