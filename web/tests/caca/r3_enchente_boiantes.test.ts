import { expect, test } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../../src/mundo_chunks';
import { aplicarEdicoes, fundoDeCratera, SELO_RELEVO, trechoSolto } from '../../src/sim/mapa/edicao_relevo';
import { plantasDaBeiraDoRelevo } from '../../src/sim/mapa/relevo';
import { geometriaPocas } from "../../src/agua_relevo_view";
import { pesoAguaEditavel } from "../../src/sim/mapa/edicao_relevo";
import { raster } from "./r2agua_raster";
import { alturaChao } from "../../src/sim/mapa/altura_jogo";
import { chuva } from '../apoio/agua';
/** O que boia (nenúfar, agrião, folhas) depois de uma cratera no rio: quanto a planta desenhada fica acima da água que sobrou. */
test('o que boia acompanha a água do trecho solto', () => {
  const tudo: { t: string; dif: number; txt: string }[] = []; let n = 0;
  for (const [s, ox, oz] of [[42, 112, -128], [42, 32, -48], [7, 112, 32], [1, 112, 32], [7, -80, -224], [3, -384, -112]] as const) {
    const boia = plantasDaBeiraDoRelevo(ox + 10, oz + 10, ox + 70, oz + 70, s).filter((p) => ['nenufar', 'agriao', 'folhas'].includes(p.tipo));
    const usados: [number, number][] = [];
    for (const p of boia) {
      if (usados.length >= 10) break;
      if (usados.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < 10)) continue;
      const selo = { x: +(p.x + 2.6).toFixed(2), z: +(p.z).toFixed(2), ...SELO_RELEVO.cratera };
      usados.push([p.x, p.z]);
      const mapa = gerarJanela(ox, oz, s), g = campoAguaDaJanela(mapa, aguaJson);
      aplicarEdicoes(mapa.relevo!, [selo]); aguaSobreSelo(g, mapa, selo); chuva(g, 0, 60);
      const R = raster(geometriaPocas(g, mapa), ox, oz, 320, .25);
      for (const q of boia) {
        if (!trechoSolto([selo], q.x, q.z) || fundoDeCratera([selo], q.x, q.z)) continue;
        const i = Math.floor(q.z - oz) * 80 + Math.floor(q.x - ox), a = g.agua[i]; if (g.rios.has(i)) continue;
        const k = Math.floor((q.z - oz) * 4) * 320 + Math.floor((q.x - ox) * 4), lam = R.m[k] > 0 ? R.y[k] : null, chao = alturaChao(mapa.relevo, q.x, q.z, s), peso = pesoAguaEditavel([selo], q.x, q.z);
        if (peso < .99) continue; n++; const sup = Math.max(chao, lam ?? -9);
        tudo.push({ t: q.tipo, dif: q.nivel - sup, txt: `s${s} ${q.tipo} ${q.x.toFixed(1)},${q.z.toFixed(1)} planta ${q.nivel.toFixed(2)} ${lam === null ? "SEM ÁGUA DESENHADA, chão" : "lâmina"} ${sup.toFixed(2)} (célula fixa antes: ${mapa.celulas[Math.floor(q.z - oz)][Math.floor(q.x - ox)] === "~"}) cratera ${selo.x},${selo.z}` });
      }
    }
  }
  tudo.sort((a, b) => b.dif - a.dif);
  console.log('plantas que boiam no trecho solto', n, '| >5 cm acima', tudo.filter((t) => t.dif > .05).length, '| >15 cm', tudo.filter((t) => t.dif > .15).length, '\n' + tudo.slice(0, 14).map((t) => t.dif.toFixed(2) + ' ' + t.txt).join('\n'));
  expect(tudo[0].dif).toBeLessThan(.1);
}, 160000);
