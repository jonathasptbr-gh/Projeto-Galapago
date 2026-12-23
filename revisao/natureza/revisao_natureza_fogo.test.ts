// Fogo + aterro/cratera na árvore queimada; fogo + troca de janela + rebrota (a copa não salta e volta à original); ave em copa queimada.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { criarFogoView } from '../src/fogo_view';
import { AMBIENTE_NEUTRO, type AmbienteFogo } from '../src/sim/fogo';
import { fogoDaJanela, aplicarSeloAoFogo } from '../src/sim/fogo_janela';
import { gerarVegetacaoDaJanela } from '../src/mundo_chunks';
import { crateras, fundoDeCratera, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela } from '../src/sim/mapa/janela';

const SECO: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.9, crescimento: 0 };
const JAN = [[42, 112, -128], [7, 48, 48], [1234, -64, 32], [5, 0, 0]] as const;
function cena(s: number, x: number, z: number) {
  const mapa = gerarJanela(x, z, s), veg = gerarVegetacaoDaJanela(mapa), f = fogoDaJanela(mapa, veg, [], fogoJson as never);
  const seca = veg.arvores.filter((a) => a.x > x + 34 && a.x < x + 62 && a.z > z + 20 && a.z < z + 60 && f.carga.arvore[f.indice({ x: Math.floor(a.x) - x, y: Math.floor(a.z) - z })] > 0
    && !veg.arvores.some((b) => b !== a && Math.floor(b.x) === Math.floor(a.x) && Math.floor(b.z) === Math.floor(a.z)));
  const raiz = new THREE.Group(), m = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 2, 2).translate(0, 4, 0), new THREE.MeshBasicMaterial(), seca.length);
  m.name = 'flora:copa'; m.userData = { tipo: 'copa' };
  seca.forEach((a, i) => { m.setMatrixAt(i, new THREE.Matrix4().setPosition(a.x, 0, a.z)); m.setColorAt(i, new THREE.Color(1, 1, 1)); });
  raiz.add(m);
  const view = criarFogoView(raiz);
  const esc = (i: number): number => m.instanceMatrix.array[i * 16 + 5];
  return { mapa, veg, f, seca, m, view, esc };
}
it.each(JAN)('semente %i (%i, %i): aterro e beira de cratera junto da árvore queimada', (s, x, z) => {
  const out: string[] = []; let voltou = 0, casos = 0;
  for (const tipo of ['aterro', 'cratera'] as const) for (const d of tipo === 'aterro' ? [1, 2, 2.3, 2.8] : [2.3, 2.45, 2.6]) {
    const { f, seca, view, esc } = cena(s, x, z);
    let n = 0, verdes = 0, ficam = 0;
    for (let i = 0; i < seca.length && n < 12; i += 5) {
      const a = seca[i], c = { x: Math.floor(a.x) - x, y: Math.floor(a.z) - z };
      if (!f.acender(c, SECO)) continue;
      for (let t = 0; t < 60; t += 0.1) f.passo(0.1, SECO);
      view.atualizar(f, 1, 0.5, { x: a.x, z: a.z }, () => 0);
      if (esc(i) > 0.05) continue;
      n++;
      const selo: EdicaoRelevo = { x: a.x + d, z: a.z, raio: 3, altura: tipo === 'aterro' ? 0.8 : -0.8 };
      if (fundoDeCratera(crateras([selo]), a.x, a.z)) continue; // a árvore sai
      ficam++;
      aplicarSeloAoFogo(f, selo, [selo]);
      view.atualizar(f, 2, 0.5, { x: a.x, z: a.z }, () => 0);
      if (esc(i) > 0.9) verdes++;
    }
    out.push(`${tipo} a ${d} m: ${ficam} árvores queimadas de pé, ${verdes} voltam com a copa inteira`);
    voltou += verdes; casos += ficam;
  }
  console.log(s, out.join('\n   '));
  expect(voltou, `de ${casos}`).toBe(0);
});
it.each(JAN)('semente %i (%i, %i): a troca de janela no fogo e na rebrota não muda a copa', (s, x, z) => {
  const { f: f0, seca, view, esc } = cena(s, x, z);
  const orig = seca.map((_, i) => esc(i));
  let f = f0, lado = 0, pior = 0, trocas = 0, menor = 1;
  const janela = [0, 16].map((d) => { const m = gerarJanela(x + d, z, s); return { m, v: gerarVegetacaoDaJanela(m) }; });
  for (const i of [3, 20, 40]) if (seca[i]) f.acender({ x: Math.floor(seca[i].x) - x, y: Math.floor(seca[i].z) - z }, SECO);
  let ant = orig;
  const amb = (k: number): AmbienteFogo => (k < 400 ? SECO : { ...SECO, crescimento: 1, dias: 0.02 });
  for (let k = 0; k < 2600; k++) {
    if (k % 37 === 36) { lado = 1 - lado; const n = fogoDaJanela(janela[lado].m, janela[lado].v, [], fogoJson as never); n.copiarSobreposicaoDe(f, lado ? 16 : -16, 0); f = n; trocas++; view.atualizar(f, k, 0.5, { x, z }, () => 0); const ag = seca.map((_, i) => esc(i)); ag.forEach((v, i) => { pior = Math.max(pior, Math.abs(v - ant[i])); }); }
    f.passo(0.1, amb(k));
    view.atualizar(f, k, 0.5, { x, z }, () => 0);
    ant = seca.map((_, i) => esc(i)); menor = Math.min(menor, ...ant);
  }
  const dif = ant.filter((v, i) => Math.abs(v - orig[i]) > 1e-6).length;
  console.log(`semente ${s}: ${trocas} trocas, menor copa ${menor.toFixed(2)}, pior degrau na troca ${pior.toFixed(3)}, árvores diferentes da original no fim ${dif}, células ainda ativas ${f.nAtivos}`);
  expect(menor).toBeLessThan(0.05); expect(pior).toBeLessThan(0.08); expect(dif).toBe(0);
});
