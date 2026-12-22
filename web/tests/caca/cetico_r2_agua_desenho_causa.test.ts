import { test } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../../src/mundo_chunks';
import { aplicarEdicoes } from '../../src/sim/mapa/edicao_relevo';
test('causa: chão x bolsão', () => { const [s, ox, oz] = [7, 112, 32], selos = []; for (let z = 24; z <= 56; z += 8) for (let x = 28; x <= 60; x += 8) selos.push({ x: ox + x + .5, z: oz + z + .5, raio: 3, altura: -.8 });
  const m = gerarJanela(ox, oz, s), g = campoAguaDaJanela(m, aguaJson); aplicarEdicoes(m.relevo!, selos); for (const e of selos) aguaSobreSelo(g, m, e); const m2 = gerarJanela(ox + 16, oz, s); aplicarEdicoes(m2.relevo!, selos); const g2 = campoAguaDaJanela(m2, aguaJson);
  let c = 0, b = 0, n = 0; for (let z = 20; z < 60; z++) for (let x = 24; x < 64; x++) { const i = z * 80 + x; if (g.rios.has(i)) continue; c = Math.max(c, Math.abs(g.chao[i] - g2.chao[i - 16])); const d = Math.abs(g.bolsao![i] - g2.bolsao![i - 16]); b = Math.max(b, d); if (d > .01) n++; } console.log('dif máx chão', c, 'bolsão', b, 'células', n); }, 60000);
