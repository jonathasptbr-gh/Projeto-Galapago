import { describe, expect, it } from 'vitest';
import { DEFS_SOM } from '../src/audio/som_jogo';
import { alturaChaoGrampeada } from '../src/sim/mapa/altura_jogo';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { crescerDaGramaNaArea, gramaDesenhada } from '../src/sim/mapa/regra_grama';
import { gerarJanela, indicePesoJanela } from '../src/sim/mapa/janela';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { pisoDaMata } from '../src/sim/mapa/mata_zonas';
import { terraNua } from '../src/sim/mapa/terra_nua';
import { escolherPasso, type TipoPasso } from '../src/sim/som';

const L = DEFS_SOM.passos.limiar;
/** Fios e cartões a até `PERTO` u dela para a grama contar como vista ali; sem nenhum a `NU` u, o chão é nu (menos que isso é vão entre os fios). */
const PERTO = 0.4, VISTA = 5, NU = 1;

/**
 * SM2: o passo comparado com a grama que o jogo desenha (as instâncias do lote),
 * ponto a ponto, no outono, quando a serapilheira cobre o mundo inteiro.
 */
function passosNaJanela(ox: number, oz: number, s: number, vao = 1.1) {
  const m = gerarJanela(ox, oz, s), [cx, cz] = [ox / 16 + 2, oz / 16 + 2];
  const fios = new Map<string, [number, number][]>();
  for (const { lote } of gramaDosChunks([[cx, cz]], s, undefined, m.relevo)) {
    for (const [mm, n] of [[lote.matrizesTufos, lote.tufos], [lote.matrizesCartoes, lote.cartoes]] as const) {
      for (let i = 0; i < n; i++) {
        const x = mm[i * 16 + 12], z = mm[i * 16 + 14], k = `${Math.floor(x)},${Math.floor(z)}`;
        (fios.get(k) ?? fios.set(k, []).get(k)!).push([x, z]);
      }
    }
  }
  const area = crescerDaGramaNaArea(ox, oz, 80, 80, s);
  const grama = gramaDesenhada(m, () => area, (x, z) => alturaChaoGrampeada(m.relevo!, x, z));
  const vista: TipoPasso[] = [], peloBioma: TipoPasso[] = [], nua: boolean[] = [];
  // De meio em meio, o ponto cai na divisa das células, onde o fio passa de uma para a outra.
  const inicio = vao === 0.5 ? 1 : 1.3;
  for (let z = cz * 16 + inicio; z < cz * 16 + 15; z += vao) for (let x = cx * 16 + inicio; x < cx * 16 + 15; x += vao) {
    const i = Math.floor(x), k = Math.floor(z);
    if (m.celulas[k - oz][i - ox] === '~') continue;
    // No miolo da terra da trilha o fio é solto e raro: pisa-se a terra entre eles (LC5b).
    if (terraNua(x, z, s) > 0.9) continue;
    let n = 0, emVolta = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const [fx, fz] of fios.get(`${i + a},${k + b}`) ?? []) {
      const d = Math.hypot(fx - x, fz - z);
      if (d < PERTO) n++;
      if (d < NU) emVolta++;
    }
    const peso = (q: number): number => m.pesos[indicePesoJanela(i - ox, k - oz, q)];
    const chao = {
      profAgua: 0, terra: peso(0), rocha: peso(1), mata: peso(2), campo: peso(3), umidade: 0, neve: 0, lama: 0,
      serapilheira: 1, copa: 0, piso: pisoDaMata(x, z, s), arbusto: false,
    };
    if (n >= VISTA) {
      vista.push(escolherPasso({ ...chao, grama: grama(x, z) }, L));
      peloBioma.push(escolherPasso({ ...chao, grama: false }, L));
    } else if (emVolta === 0) nua.push(grama(x, z));
  }
  return { vista, peloBioma, nua };
}

describe('onde se vê grama, o passo é o da grama', () => {
  // Campo, mata e serra com capim: a regra vale em todo lugar, não num ponto.
  const CASOS = [42, 7, 1234, 20261130].flatMap((s) => [[s, 0, 0], [s, 320, -160], [s, 800, 640]]);
  it.each(CASOS)('semente %i, janela %i,%i', (s, x, z) => {
    const { vista, peloBioma } = passosNaJanela(x, z, s);
    expect(vista.length).toBeGreaterThan(60);
    expect(new Set(vista)).toEqual(new Set(['grama']));
    // Só pelo bioma e pela estação, esses mesmos pontos soavam a pedra ou a folha seca.
    expect(peloBioma).not.toContain('grama');
  });

  it.each([1234, 777])('na borda estreita do capim da montanha, o passo ainda é o da grama (semente %i)', (s) => {
    const p = primeiraMontanha(s), canto = (v: number): number => Math.round(v / 16) * 16;
    const { vista } = passosNaJanela(canto(p.x + 110), canto(p.z - 40), s, 0.5);
    // A janela é fixa, e as trilhas mudam quanto capim cabe nela.
    expect(vista.length).toBeGreaterThan(120);
    expect(new Set(vista)).toEqual(new Set(['grama']));
  }, 90_000);

  it.each([42, 1234])('na montanha de pedra, o chão nu não vira grama (semente %i)', (s) => {
    const p = primeiraMontanha(s), canto = (v: number): number => Math.round(v / 16) * 16;
    const nua = [[150, 40], [-150, 0], [0, 150]].flatMap(([x, z]) => passosNaJanela(canto(p.x + x), canto(p.z + z), s).nua);
    expect(nua.length).toBeGreaterThan(60);
    expect(nua.filter(Boolean).length / nua.length).toBeLessThan(0.03);
  }, 90_000);
});
