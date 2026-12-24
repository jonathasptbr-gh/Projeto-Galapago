import { describe, expect, it } from 'vitest';
import { DEFS_SOM } from '../src/audio/som_jogo';
import { alturaChaoGrampeada } from '../src/sim/mapa/altura_jogo';
import { crescerDaGramaNaArea, gramaDesenhada, gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { gerarJanela, indicePesoJanela } from '../src/sim/mapa/janela';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { pisoDaMata } from '../src/sim/mapa/mata_zonas';
import { escolherPasso, type TipoPasso } from '../src/sim/som';

const L = DEFS_SOM.passos.limiar;
/** Fios e cartões a até `PERTO` u dela para a grama contar como vista ali. */
const PERTO = 0.4, VISTA = 5;

/**
 * SM2: o passo comparado com a grama que o jogo desenha (as instâncias do lote),
 * ponto a ponto, no outono, quando a serapilheira cobre o mundo inteiro.
 */
function passosNaJanela(ox: number, oz: number, s: number) {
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
  for (let z = cz * 16 + 1.3; z < cz * 16 + 15; z += 1.1) for (let x = cx * 16 + 1.3; x < cx * 16 + 15; x += 1.1) {
    const i = Math.floor(x), k = Math.floor(z);
    if (m.celulas[k - oz][i - ox] === '~') continue;
    let n = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const [fx, fz] of fios.get(`${i + a},${k + b}`) ?? []) if (Math.hypot(fx - x, fz - z) < PERTO) n++;
    const peso = (q: number): number => m.pesos[indicePesoJanela(i - ox, k - oz, q)];
    const chao = {
      profAgua: 0, terra: peso(0), rocha: peso(1), mata: peso(2), campo: peso(3), umidade: 0, neve: 0, lama: 0,
      serapilheira: 1, copa: 0, piso: pisoDaMata(x, z, s), arbusto: false,
    };
    if (n >= VISTA) {
      vista.push(escolherPasso({ ...chao, grama: grama(x, z) }, L));
      peloBioma.push(escolherPasso({ ...chao, grama: false }, L));
    } else if (n === 0) nua.push(grama(x, z));
  }
  return { vista, peloBioma, nua };
}

describe('SM2 — onde se vê grama, o passo é o da grama', () => {
  // Campo, mata e serra com capim: a regra vale em todo lugar, não num ponto.
  const CASOS = [42, 7, 1234, 20261130].flatMap((s) => [[s, 0, 0], [s, 320, -160], [s, 800, 640]]);
  it.each(CASOS)('semente %i, janela %i,%i', (s, x, z) => {
    const { vista, peloBioma } = passosNaJanela(x, z, s);
    expect(vista.length).toBeGreaterThan(60);
    expect(new Set(vista)).toEqual(new Set(['grama']));
    // Só pelo bioma e pela estação, esses mesmos pontos soavam a pedra ou a folha seca.
    expect(peloBioma).not.toContain('grama');
  });

  it.each([42, 1234])('na montanha de pedra, o chão nu não vira grama (semente %i)', (s) => {
    const p = primeiraMontanha(s), canto = (v: number): number => Math.round(v / 16) * 16;
    const { nua } = passosNaJanela(canto(p.x + 150), canto(p.z - 40), s);
    expect(nua.length).toBeGreaterThan(10);
    expect(nua.filter(Boolean).length / nua.length).toBeLessThan(0.1);
  });
});
