// Robô: vidas longas com a sobrevivencia.ts de verdade. Come, bebe, dorme quando a barra pede; procura estado preso, NaN e barra negativa.
import { expect, it } from 'vitest';
import { vida, instante, abertos } from './r2_necessidades_longo_apoio';
let sem = 1; const rnd = () => (sem = (sem * 16807) % 2147483647) / 2147483647;
it('vidas longas', () => {
  const ruins: string[] = [];
  for (const [seed, dia0, robo] of [[1, 9, 'bom'], [2, 40, 'bom'], [3, 90, 'bom'], [4, 9, 'relaxado'], [5, 60, 'relaxado'], [6, 84, 'relaxado']] as const) {
    sem = seed * 7919; Math.random = rnd as never;
    const v = vida({ segundos: instante(dia0, 9) });
    abertos.length = 0; let dormS = 0, rel = 0, relH: string[] = [], maxDorm = 0, noites = 0, luas = 0, diaDorm = 0, mudou = 0, fases = new Set<string>(), aba = false, morte = '';
    let t = 0; const dt = 0.1; let luzAnt = 1;
    for (; t < 386 * 24; t += dt) {
      const e = v.est(); fases.add(e.fase);
      for (const k of ['fome', 'sede', 'sono', 'vida', 'molhado', 'afinidade', 'idadeDias']) if (!Number.isFinite(e[k]) || e[k] < 0 || (k !== 'idadeDias' && e[k] > 1)) { ruins.push(`${seed} ${k}=${e[k]}`); t = 1e9; }
      if (e.morta) { morte = `morreu dia ${e.idadeDias}`; break; }
      if (v.s.pausado()) { if (e.relatorio) { rel++; relH.push(v.tempo.estado().hora.toFixed(0)); } if (e.painelLua) luas++; }
      const luz = v.tempo.estado().luzSolar; if (luz < .3 && luzAnt >= .3) noites++; luzAnt = luz;
      if (e.dormindo) { dormS += dt; maxDorm = Math.max(maxDorm, dormS); if (luz >= .6 && e.sono >= e.vida - .002) diaDorm += dt; } else dormS = 0;
      // robô a cada 2 s
      if (Math.floor(t / 2) !== Math.floor((t + dt) / 2) && !v.s.pausado()) {
        const acorda = robo === 'bom' ? luz >= .3 && e.sono >= .9 * e.vida : false;
        if (e.dormindo && acorda) v.s.toqueNoAnimal();
        else if (!e.dormindo) {
          v.m.agua = false;
          if (e.sede < .5 * e.vida) { v.m.rota = null; v.m.agua = true; }
          else if (e.fome < .5 * e.vida) { v.m.rota = null; if (!v.m.comida.length) for (let i = 0; i < 6; i++) v.m.comida.push({ x: v.m.pos.x + .3 * i / 6, z: v.m.pos.z, especie: 'macieira' }); }
          else if (luz < .3 && e.sono < .8 * e.vida) { v.m.rota = null; if (v.s.comando('animal')) v.s.toqueNoAnimal(); }
          else if (!v.m.rota && v.s.comando()) { v.m.comida.length = 0; const a = rnd() * 6.28; v.s.aoTraco('inicio', null); v.m.rota = { x: v.m.pos.x + 20 * Math.cos(a), z: v.m.pos.z + 20 * Math.sin(a) }; v.m.sprint = rnd() < .2; v.s.aoTraco('fim', v.m.rota); }
        }
      }
      v.passo(dt);
    }
    const e = v.est();
    console.log(`semente ${seed} ${robo} começa dia ${dia0}: ${morte || 'viva'} idade ${e.idadeDias} fases ${[...fases]} | noites ${noites} relatórios ${abertos.length} às ${[...new Set(abertos.map((h) => h.toFixed(0)))]} h luas ${luas} mudanças ${e.mudancas.length} | maior sono seguido ${maxDorm.toFixed(0)} s | dormindo de dia com o sono cheio ${diaDorm.toFixed(0)} s | afin ${e.afinidade} vida ${e.vida}`);
  }
  expect(ruins).toEqual([]);
}, 160000);
