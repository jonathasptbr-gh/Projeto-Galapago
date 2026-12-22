import { expect, test } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../../src/mundo_chunks';
import { geometriaPocas } from '../../src/agua_relevo_view';
import { aplicarEdicoes } from '../../src/sim/mapa/edicao_relevo';
import { aguaFixaEm } from '../../src/sim/mapa/relevo';
import { chuva } from '../apoio/agua';
/** Cratera/aterro no pântano: a água solta perde a turbidez; na cheia, a faixa alagada também. */
test('a água do pântano continua turva depois de um tiro e na cheia', () => {
  let achou: [number, number, number] | null = null;
  for (const s of [42, 7, 1, 3]) { for (let x = -400; x <= 400 && !achou; x += 6) for (let z = -400; z <= 400; z += 6) { const a = aguaFixaEm(x, z, s); if (a && (a.turvo ?? 0) > .9 && [[3, 0], [-3, 0], [0, 3], [0, -3]].every(([d, e]) => aguaFixaEm(x + d, z + e, s))) { achou = [x, z, s]; break; } } if (achou) break; }
  const [px, pz, s] = achou!;
  const ox = Math.floor((px - 40) / 16) * 16, oz = Math.floor((pz - 40) / 16) * 16;
  const mapa = gerarJanela(ox, oz, s), g = campoAguaDaJanela(mapa, aguaJson);
  const ler = () => { const geo = geometriaPocas(g, mapa), p = geo.getAttribute('position'), t = geo.getAttribute('turvoAgua'), m = geo.getAttribute('margemAgua'), c = geo.getAttribute('color'); let n = 0, claras = 0, soma = 0; for (let i = 0; i < p.count; i++) { if (Math.hypot(p.getX(i) - px, p.getZ(i) - pz) > 3 || m.getX(i) < .1 || c.getW(i) < .9) continue; n++; soma += t.getX(i); if (t.getX(i) < .1) claras++; } return { vertices: n, claras, turvoMedio: n ? soma / n : NaN }; };
  console.log('pântano', achou, 'turvo da lâmina fixa', aguaFixaEm(px, pz, s)!.turvo);
  const selo = { x: px, z: pz, raio: 3, altura: -.8 };
  aplicarEdicoes(mapa.relevo!, [selo]); aguaSobreSelo(g, mapa, selo); chuva(g, 0, 60);
  const r = ler();
  console.log('60 s depois da cratera, a até 3 u do centro:', r, 'ESPERADO turvo ~1');
  expect(r.turvoMedio).toBeGreaterThan(.5);
}, 100000);
