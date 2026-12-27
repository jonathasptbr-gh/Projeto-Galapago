// VIDA-6/7 por caminho próprio: entre os casos com barreira entre ele e ela (outras sementes/lugares), o maior passo num quadro e se ele trocou MESMO de lado
// (menor caminho a pé, grade 0,25 u, > 4 u ou nenhum). CF6 = golpe em velocidade constante e que só passa por chão livre; CF7 = a água entre os dois também barra.
import { expect, it } from 'vitest';
import perigoJson from '../../../dados/perigo.json';
import terrenosJson from '../../../dados/terrenos.json';
import { campoAguaDaJanela, mundoDaJanela } from '../../src/mundo_chunks';
import { PROF_NADO } from '../../src/sim/agua';
import { Cacadores, type DefsCacadores, type Especie } from '../../src/sim/cacadores';
import { inicioDoMundo } from '../../src/sim/mapa/inicio';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { lugarDaMontanha } from '../../src/sim/mapa/lugares_montanha';
import { Rng } from '../../src/sim/rng';
const MODO = process.env.MODO ?? 'reta', N = Number(process.env.N ?? 10);
const DEFS = perigoJson.cacadores as unknown as DefsCacadores, G = globalThis as any;
const SEM = (process.env.SEM ?? '3,17,77,555,2024').split(',').map(Number), DT = 1 / 60;
function q(ox: number, oz: number, s: number): any {
  const mapa = gerarJanela(ox, oz, s), m = mundoDaJanela(mapa, terrenosJson as never, { arvores: [], pois: [] } as never), ag = campoAguaDaJanela(mapa);
  const px = (a: number, b: number) => ({ x: (a - ox) * 32, y: (b - oz) * 32 });
  const prof = (x: number, z: number) => { const c = { x: Math.floor(x - ox), y: Math.floor(z - oz) }; return ag.dentro(c) ? ag.agua[ag.indice(c)] : 0; };
  const parede = (a: number, b: number) => m.falesiaEm(px(a, b)); // como o main (sem a exceção da prova)
  return { livre: (a: number, b: number) => m.andavel({ x: Math.floor(a - ox), y: Math.floor(b - oz) }, 'superficie') && prof(a, b) < PROF_NADO && !parede(a, b), parede, prof, altura: (a: number, b: number) => m.alturaEm(px(a, b)), encosta: (a: number, b: number) => m.fatorInclinacao(px(a, b)), queimando: () => false, chamasAFerem: () => false, mata: () => 1, agua: (x: number, z: number) => prof(x, z) > .05 };
}
/** menor caminho a pé entre a e b (∞ se > 12) */
function aPe(livre: (x: number, z: number) => boolean, x0: number, z0: number, x1: number, z1: number): number {
  const P = .25, vis = new Map<string, number>([['0,0', 0]]); let f: [number, number][] = [[0, 0]]; const tx = (x1 - x0) / P, tz = (z1 - z0) / P;
  for (let n = 0; n <= 48; n++) { const g: [number, number][] = []; for (const [i, k] of f) { if (Math.hypot(i - tx, k - tz) <= 1.5) return n * P; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + a, K = k + b, c = `${I},${K}`; if (vis.has(c) || !livre(x0 + I * P, z0 + K * P)) continue; vis.set(c, 1); g.push([I, K]); } } f = g; }
  return Infinity;
}
it('6 e 7', () => {
  const T: Record<string, any> = {}; const ex: string[] = [];
  for (const cf of ['nada', 'CF6', 'CF7', 'CF6+7']) for (const e of ['carnivoro', 'herbivoro']) T[`${cf} ${e}`] = { casos: 0, p06: 0, p1: 0, p2: 0, maiorPasso: 0, trocouDeLado: 0, daguaFeriu: 0, daguaFeriuSoAtravessada: 0 };
  const pares: any = { carnivoro: 0, herbivoro: 0 };
  for (const s of SEM) {
    const [ix, iz] = inicioDoMundo(s), rng = new Rng(s + 1000), L: number[][] = [[ix, iz], [ix + 200, iz + 60], [ix - 200, iz - 90]];
    const pe = (lugarDaMontanha as any)(s, 'pe'); if (pe) L.push([pe.x, pe.z]);
    for (const [cx, cz] of L) {
      const ox = Math.round((cx - 40) / 16) * 16, oz = Math.round((cz - 40) / 16) * 16, Q = q(ox, oz, s);
      for (const esp of ['carnivoro', 'herbivoro'] as Especie[]) { let achados = 0; for (let k = 0; k < 2500 && achados < N; k++) {
        const lx = ox + rng.range(12, 68), lz = oz + rng.range(12, 68); if (!Q.livre(lx, lz) || (esp === 'carnivoro' && Q.prof(lx, lz) > .3)) continue;
        if (esp === 'herbivoro' && ![0, 1, 2, 3, 4, 5, 6, 7].some((i) => Q.agua(lx + Math.cos(i * .785) * 3, lz + Math.sin(i * .785) * 3))) continue;
        const a = rng.range(0, 6.283), d = rng.range(3, 8), jx = lx + Math.cos(a) * d, jz = lz + Math.sin(a) * d; if (!Q.livre(jx, jz) || Q.prof(jx, jz) > .02) continue;
        pares[esp]++;
        const lim = esp === 'carnivoro' ? .3 : PROF_NADO - 1e-6, dele = (x: number, z: number) => Q.livre(x, z) && Q.prof(x, z) <= lim;
        const paredeEntre = (x0: number, z0: number, x1: number, z1: number) => { const D = Math.hypot(x1 - x0, z1 - z0); for (let u = 0; u < D; u += .1) if (Q.parede(x0 + (x1 - x0) * u / D, z0 + (z1 - z0) * u / D)) return true; return false; };
        const temAgua = (x0: number, z0: number, x1: number, z1: number) => { const D = Math.hypot(x1 - x0, z1 - z0); let r = 0; for (let u = 0; u < D; u += .05) if (Q.prof(x0 + (x1 - x0) * u / D, z0 + (z1 - z0) * u / D) > lim) r += .05; return r; };
        if (MODO === 'reta' ? temAgua(lx, lz, jx, jz) < .3 && !paredeEntre(lx, lz, jx, jz) : false) continue; achados++;
        for (const cf of ['nada', 'CF6', 'CF7', 'CF6+7']) { G.__CF6 = cf.includes('CF6'); G.__CF7 = cf.includes('7'); const t0 = T[`${cf} ${esp}`]; t0.casos++;
          const cs = new Cacadores(DEFS, (perigoJson as any).predador, 77 + k); cs.prox.carnivoro = cs.prox.herbivoro = 1e9;
          const jog = (t: number): any => { const w = .8 * Math.sin(t * 2); let x = jx - Math.sin(a) * w, z = jz + Math.cos(a) * w; if (!Q.livre(x, z)) { x = jx; z = jz; } return { x, z, noAr: false, escondido: false, dieta: 'onivora', comida: null, profAgua: Q.prof(x, z), naPonte: false, porte: .75, vida: 1, corridaMax: 5 }; };
          cs.trazer(esp, { ...jog(0), x: lx - 7 }, { ...Q, livre: () => true }, 7); const c = cs.bichos[esp]!; Object.assign(c, { x: lx, z: lz, lugar: { x: lx, z: lz }, wx: lx, wz: lz, cria: false, fome: .8 });
          let maior = 0, lado = false, fer = false, ferNoLado = false;
          for (let t = 0; t < 20; t += DT) { const x0 = c.x, z0 = c.z, g = c.golpeT > 0; const j = jog(t), r = cs.passo(DT, 1, j, Q); const p = Math.hypot(c.x - x0, c.z - z0); if (g && p > maior) maior = p;
            if (g && p > .6 && !lado && (temAgua(x0, z0, c.x, c.z) > .1 || paredeEntre(x0, z0, c.x, c.z))) { lado = true; if (cf === 'nada' && ex.length < 9) ex.push(`${esp} ${c.golpeTipo} semente ${s}: (${x0.toFixed(1)}, ${z0.toFixed(1)}) → (${c.x.toFixed(1)}, ${c.z.toFixed(1)}), ${p.toFixed(1)} u num quadro; ${temAgua(x0, z0, c.x, c.z).toFixed(1)} u de água${paredeEntre(x0, z0, c.x, c.z) ? ' + parede' : ''}; chão ${Q.altura(x0, z0).toFixed(1)} → ${Q.altura(c.x, c.z).toFixed(1)}`); }
            if (r.dano > 0 && temAgua(x0, z0, j.x, j.z) > .3) { fer = true; if (!lado) ferNoLado = true; } }
          if (maior > .6) t0.p06++; if (maior > 1) t0.p1++; if (maior > 2) t0.p2++; t0.maiorPasso = Math.max(t0.maiorPasso, +maior.toFixed(2)); if (lado) t0.trocouDeLado++; if (fer) t0.daguaFeriu++; if (ferNoLado) t0.daguaFeriuSoAtravessada++;
        }
      } }
    }
  }
  expect(1).toBe(1); console.log('pares', JSON.stringify(pares)); for (const k in T) console.log(k, JSON.stringify(T[k])); console.log(ex.join('\n'));
}, 280_000);
