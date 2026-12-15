import { describe, expect, it } from 'vitest';
import fogoJson from '../src/data/fogo.json';
import { GerenciadorJanela } from '../src/sim/mapa/gerenciador';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { fogoDaJanela } from '../src/sim/fogo_janela';
import type { Fogo } from '../src/sim/fogo';

/**
 * L7 (`OTIM.fogoRapido`): o fogo da janela pelo caminho barato é o de antes,
 * valor a valor (cargas, combustível, umidade de base), com e sem selos.
 */
function arrays(f: Fogo): Array<[string, ArrayLike<number>]> {
  return [
    ['carga.capim', f.carga.capim], ['carga.arbusto', f.carga.arbusto], ['carga.arvore', f.carga.arvore],
    ['resta.capim', f.resta.capim], ['resta.arbusto', f.resta.arbusto], ['resta.arvore', f.resta.arvore],
    ['umidadeBase', f.umidadeBase], ['calor', f.calor], ['aquecimento', f.aquecimento],
    ['queimado', f.queimado], ['acesas', f.acesas], ['foco', f.foco],
  ];
}

describe('fogo da janela rápido = o de antes', () => {
  it.each([
    [42, 0, 0],
    [42, 96, -48],
    [7, -160, 32],
  ])('semente %i, janela (%i, %i)', (semente, ox, oz) => {
    const mapa = new GerenciadorJanela(ox, oz, semente).mapa;
    const veg = gerarVegetacao(mapa, semente, { perfilFlora: 'f1', semTufos: true });
    const selos = [
      { x: mapa.origem[0] + 30, z: mapa.origem[1] + 41, raio: 3, altura: -1.2 },
      { x: mapa.origem[0] + 55, z: mapa.origem[1] + 20, raio: 2.5, altura: 0.8 },
    ];
    for (const edicoes of [[], selos]) {
      const antes = fogoDaJanela(mapa, veg, edicoes, fogoJson, false);
      const agora = fogoDaJanela(mapa, veg, edicoes, fogoJson, true);
      expect(veg.arvores.length).toBeGreaterThan(0);
      const a = arrays(antes);
      const b = arrays(agora);
      for (let k = 0; k < a.length; k++) expect(Array.from(b[k][1]), a[k][0]).toEqual(Array.from(a[k][1]));
      expect(agora.versao).toBe(antes.versao);
    }
  });
});
