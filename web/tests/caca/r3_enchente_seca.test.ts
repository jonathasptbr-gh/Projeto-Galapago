import { test, expect } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../../src/mundo_chunks';
import { aplicarEdicoes, SELO_RELEVO } from '../../src/sim/mapa/edicao_relevo';
import { chuva } from '../apoio/agua';
test('mapa de níveis', () => { for (const [s, ox, oz, x, z] of [[42, 32, -48, 79.48, -19.41], [1, 112, 32, 148.38, 79.31]]) {
  const m = gerarJanela(ox, oz, s), g = campoAguaDaJanela(m, aguaJson), selo = { x, z, ...SELO_RELEVO.cratera };
  const ver = (t: string) => { console.log(s, t); for (let c = Math.floor(z) - 7; c <= z + 7; c++) console.log(String(c).padStart(4), Array.from({ length: 16 }, (_, k) => { const X = Math.floor(x) - 8 + k, i = (c - oz) * 80 + X - ox, a = g.agua[i]; return a > .006 ? (g.chao[i] + a).toFixed(2) + (g.rios.has(i) ? (g.alimentadores.has(i) ? 'A' : 'f') : ' ') : `(${g.chao[i].toFixed(1)})`; }).join(' ')); };
  ver('antes'); aplicarEdicoes(m.relevo!, [selo]); aguaSobreSelo(g, m, selo); chuva(g, 0, 120); ver('120 s depois'); } expect(1).toBe(1); }, 100000);
