import { test } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../../src/mundo_chunks';
import { aplicarEdicoes } from '../../src/sim/mapa/edicao_relevo';
import { chuva } from '../apoio/agua';
test('cratera na cheia x no seco: nível', () => {
  const s = 42, ox = 112, oz = -128, selo = { x: 138.1, z: -90.5, raio: 3, altura: -.8 };
  for (const cheia of [0, 1]) for (const antes of [true, false]) {
    if (!cheia && !antes) continue;
    const mapa = gerarJanela(ox, oz, s), g = campoAguaDaJanela(mapa, aguaJson);
    if (cheia && !antes) { /* cratera feita no seco, cheia depois */ aplicarEdicoes(mapa.relevo!, [selo]); aguaSobreSelo(g, mapa, selo); chuva(g, 0, 20); }
    if (cheia) { g.encharque = 1; g.cheia = 1; chuva(g, 1, 20); }
    if (antes) { aplicarEdicoes(mapa.relevo!, [selo]); aguaSobreSelo(g, mapa, selo); }
    chuva(g, cheia, 40);
    console.log('cheia', cheia, antes ? 'cratera agora' : 'cratera de antes', 'alimentadores', [...g.alimentadores].map((i) => `${i % 80 + ox},${Math.floor(i / 80) + oz}=${(g.chao[i] + g.agua[i]).toFixed(2)}`).join(' '));
    for (let z = -100; z < -78; z++) console.log(z, Array.from({ length: 16 }, (_, k) => { const i = (z - oz) * 80 + 130 + k - ox; const a = g.agua[i]; return a > .02 ? (g.chao[i] + a).toFixed(2) + (g.rios.has(i) ? (g.alimentadores.has(i) ? 'A' : 'f') : ' ') : '  .  '; }).join(' '));
  }
}, 100000);
