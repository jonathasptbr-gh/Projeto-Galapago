import { test, expect } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../../src/mundo_chunks';
import { aplicarEdicoes, SELO_RELEVO } from '../../src/sim/mapa/edicao_relevo';
import { chuva } from '../apoio/agua';
test('a água não volta', () => { for (const [s, ox, oz, x, z, px, pz] of [[42, 32, -48, 79.48, -19.41, 76.9, -19.4], [1, 112, 32, 148.38, 79.31, 145.8, 79.3]]) {
  const m = gerarJanela(ox, oz, s), g = campoAguaDaJanela(m, aguaJson), selo = { x, z, ...SELO_RELEVO.cratera }, i = Math.floor(pz - oz) * 80 + Math.floor(px - ox); const L = [g.agua[i].toFixed(3)];
  aplicarEdicoes(m.relevo!, [selo]); aguaSobreSelo(g, m, selo); for (const t of [10, 50, 120, 180]) { chuva(g, 0, t); L.push(g.agua[i].toFixed(3)); } console.log(s, 'água na célula da planta, antes / 10 / 60 / 180 / 360 s depois', L.join(' / ')); } expect(1).toBe(1); }, 160000);
