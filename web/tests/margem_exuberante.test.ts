import { describe, expect, it } from 'vitest';
import { aguaComBordaEm, baseJogo, margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { margemDaGramaNaArea } from '../src/sim/mapa/margem_grama';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { campoGramaAlta, tomDosMontes } from '../src/sim/mapa/grama_alta';
import { ALTURA_MAX_INSTANCIA } from '../src/grama_view';

/**
 * CB2 — beira exuberante (operador, 2026-12-13, depois de um print no
 * aparelho): a grama fica gradualmente MAIOR conforme se aproxima do rio (o
 * tapete baixo da CB leu como grama rasa); a mancha de lama ganha uma
 * descida do lado do campo com a grama baixa; nada nasce na água.
 */
const S = 42;
const TRECHOS: Array<[number, number]> = [[131, 190], [141, 203]];

function chunksEm(x: number, z: number): Array<[number, number]> {
  const cx = Math.floor(x / TAMANHO_CHUNK), cz = Math.floor(z / TAMANHO_CHUNK);
  const out: Array<[number, number]> = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) out.push([cx + dx, cz + dz]);
  return out;
}

describe('beira exuberante: grama alta e descidas de lama', () => {
  for (const [px, pz] of TRECHOS) {
    it(`em ${px},${pz}: a grama cresce do campo até a beira, baixa em rampa no último palmo, e nada nasce na água`, () => {
      // Altura média (coluna y da matriz) dos fios e cartões por faixa de distância.
      const soma = { rente: 0, alta: 0, meio: 0, longe: 0 }, n = { rente: 0, alta: 0, meio: 0, longe: 0 };
      let naAgua = 0, maisAlta = 0;
      const monte = campoGramaAlta(S);
      for (const { lote } of gramaDosChunks(chunksEm(px, pz), S)) {
        for (const [m, total] of [[lote.matrizesTufos, lote.tufos], [lote.matrizesCartoes, lote.cartoes]] as const) {
          for (let i = 0; i < total; i++) {
            const o = i * 16;
            const d = -aguaComBordaEm(m[o + 12], m[o + 14], S).borda;
            if (d < 0) naAgua++;
            const h = Math.hypot(m[o + 4], m[o + 5], m[o + 6]);
            maisAlta = Math.max(maisAlta, h);
            const faixa = d < 0.25 ? 'rente' : d > 1 && d < 1.75 ? 'alta' : d > 2 && d < 2.75 ? 'meio' : d > 3.5 ? 'longe' : null;
            // O campo comum: os montes e tufos de grama alta (R27, B87) têm teste próprio.
            if (!faixa || (faixa === 'longe' && monte(m[o + 12], m[o + 14]) > 1)) continue;
            soma[faixa] += h;
            n[faixa]++;
          }
        }
      }
      const rente = soma.rente / n.rente, alta = soma.alta / n.alta, meio = soma.meio / n.meio, longe = soma.longe / n.longe;
      expect(naAgua).toBe(0);
      // Cresce até ~1 u da água e dali baixa em rampa até perto da altura do campo, e não a um tapete ralo (recusado pelo operador).
      expect(alta).toBeGreaterThan(1.6 * longe);
      expect(meio).toBeGreaterThan(1.1 * longe);
      expect(alta).toBeGreaterThan(meio);
      expect(rente).toBeLessThan(0.75 * alta);
      expect(rente).toBeGreaterThan(longe);
      // A caixa do balde de desenho cobre a instância mais alta.
      expect(maisAlta).toBeLessThan(ALTURA_MAX_INSTANCIA);
    });
  }

  /** As alturas dos fios dos chunks em que o ponto passa em `conta`, da menor à maior. */
  const alturas = (chunks: Array<[number, number]>, semente: number, conta: (x: number, z: number) => boolean): number[] => {
    const h: number[] = [];
    for (const { lote } of gramaDosChunks(chunks, semente)) {
      const m = lote.matrizesTufos;
      for (let o = 0; o < lote.tufos * 16; o += 16) if (conta(m[o + 12], m[o + 14])) h.push(Math.hypot(m[o + 4], m[o + 5], m[o + 6]));
    }
    return h.sort((p, q) => p - q);
  };
  const em = (h: number[], p: number): number => h[Math.floor((h.length - 1) * p)];

  it.each([42, 7, 2024])('semente %i: na borda da lama e da água a grama baixa em rampa, sem parede de capim', (semente) => {
    const borda: number[] = [], dentro: number[] = [];
    for (const r of descreverBacia(0, 0, semente, baseJogo).rios.slice(0, 3)) {
      const i = Math.round((r.pontos.length / 2 - 1) * 0.5), x = r.pontos[i * 2], z = r.pontos[i * 2 + 1];
      const cx = Math.floor(x / TAMANHO_CHUNK), cz = Math.floor(z / TAMANHO_CHUNK), m = margemDaGramaNaArea(cx * 16 - 1, cz * 16 - 1, 18, 18, semente);
      if (!m) continue;
      for (const { lote } of gramaDosChunks([[cx, cz]], semente)) {
        const t = lote.matrizesTufos;
        for (let o = 0; o < lote.tufos * 16; o += 16) {
          // Sem o trilho do bebedouro nem a entrada do cascalho: ali a grama é baixa por outra regra.
          const px = t[o + 12], pz = t[o + 14], k = m.perto(px, pz), lista = k < 0.65 ? borda : k > 0.95 && m.crescer(px, pz) > 1.6 ? dentro : null;
          if (lista && m.gastar(px, pz) === 0) lista.push(Math.hypot(t[o + 4], t[o + 5], t[o + 6]));
        }
      }
    }
    borda.sort((a, b) => a - b); dentro.sort((a, b) => a - b);
    expect(Math.min(borda.length, dentro.length)).toBeGreaterThan(30);
    // Sem a rampa o último fio é tão alto quanto o de dentro (0,9 a 1); baixo demais, a borda vira tapete ralo.
    expect(em(borda, 0.5) / em(dentro, 0.5)).toBeLessThan(0.55);
    expect(em(borda, 0.5) / em(dentro, 0.5)).toBeGreaterThan(0.35);
    expect(em(borda, 0.95) / em(dentro, 0.5)).toBeLessThan(0.8);
  });

  it.each([7, 99])('semente %i: no gramado a grama também baixa rente à água, sem virar tapete', (semente) => {
    const borda: number[] = [], dentro: number[] = [], vistos = new Set<string>();
    for (const r of descreverBacia(0, 0, semente, baseJogo).rios.slice(0, 4)) for (const f of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const i = Math.round((r.pontos.length / 2 - 1) * f), cx = Math.floor(r.pontos[i * 2] / TAMANHO_CHUNK), cz = Math.floor(r.pontos[i * 2 + 1] / TAMANHO_CHUNK);
      if (vistos.has(`${cx},${cz}`)) continue;
      vistos.add(`${cx},${cz}`);
      for (const { lote } of gramaDosChunks([[cx, cz]], semente)) {
        const t = lote.matrizesTufos;
        for (let o = 0; o < lote.tufos * 16; o += 16) {
          const x = t[o + 12], z = t[o + 14], d = -aguaComBordaEm(x, z, semente).borda, lista = d < 0.2 ? borda : d > 1 && d < 1.5 ? dentro : null;
          if (!lista) continue;
          const v = margemVivaDoRelevo(x, z, semente);
          if (v.gramado > 0.5 && v.laje < 0.15 && v.cascalho < 0.2) lista.push(Math.hypot(t[o + 4], t[o + 5], t[o + 6]));
        }
      }
    }
    borda.sort((a, b) => a - b); dentro.sort((a, b) => a - b);
    expect(Math.min(borda.length, dentro.length)).toBeGreaterThan(30);
    // Medido: 0,42; sem a rampa 0,93, e baixa demais 0,33.
    expect(em(borda, 0.5) / em(dentro, 0.5)).toBeLessThan(0.65);
    expect(em(borda, 0.5) / em(dentro, 0.5)).toBeGreaterThan(0.37);
  });

  it('o monte de grama alta tem o porte do capim da beira, em várias sementes', () => {
    // A faixa alta da beira: fora da rampa da borda.
    const margem = margemDaGramaNaArea(TRECHOS[0][0] - 32, TRECHOS[0][1] - 32, 64, 64, S)!;
    const beira = alturas(chunksEm(...TRECHOS[0]), S, (x, z) => {
      const d = -aguaComBordaEm(x, z, S).borda;
      return d > 0.8 && d < 1.5 && margem.perto(x, z) > 0.95;
    });
    expect(beira.length).toBeGreaterThan(200);
    for (const semente of [42, 7, 1234, 99, 2024]) {
      const tom = tomDosMontes(semente);
      const monte = alturas([[4, 8], [5, 8], [6, 8], [4, 9], [5, 9], [6, 9]], semente, (x, z) => tom(x, z) > 0.8);
      expect(monte.length, `semente ${semente}`).toBeGreaterThan(30);
      expect(em(monte, 0.5) / em(beira, 0.5), `semente ${semente}`).toBeGreaterThan(0.85);
      expect(em(monte, 0.5) / em(beira, 0.5), `semente ${semente}`).toBeLessThan(1.18);
      expect(em(monte, 1), `semente ${semente}`).toBeLessThan(1.1 * em(beira, 1));
    }
  });

  it.each([42, 7])('semente %i: na descida da mancha de lama a grama é baixa; ao lado, alta', (semente) => {
    // Procedural (N6 mudou os rios de 131,190): a regra procurada em janelas
    // de 40 × 28 u em volta de pontos de rio de várias bacias e sementes.
    let descidas = 0, janelas = 0;
    for (const [gx, gz] of [[0, 0], [1, 0], [0, 1], [-1, 0]]) {
      for (const r of descreverBacia(gx, gz, semente, baseJogo).rios) {
        const n = r.pontos.length / 2 - 1;
        for (const f of [0.3, 0.6]) {
          const i = Math.round(n * f);
          const d = descidaNaJanela(r.pontos[i * 2], r.pontos[i * 2 + 1], semente);
          if (!d.alta) continue;
          janelas++;
          descidas += d.descida;
          expect(d.descida).toBeLessThanOrEqual(d.alta / 5);
          expect(d.comLama, `${semente} ${r.pontos[i * 2].toFixed(0)},${r.pontos[i * 2 + 1].toFixed(0)} ${d.descida}`).toBe(d.descida);
        }
      }
    }
    expect(janelas).toBeGreaterThan(5);
    // Medido em 131,190 antes da N6: ~60 pontos de descida (0,5 u) na lama,
    // contra ~1000 de grama alta na mesma faixa de distância.
    expect(descidas).toBeGreaterThan(semente === 42 ? 9 : 4);
  });

  /** L11: banco de cascalho ou laje num canto da célula de 1 u da grade da grama. */
  function chaoMineral(x: number, z: number, S: number): boolean {
    const x0 = Math.floor(x), z0 = Math.floor(z);
    for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const v = margemVivaDoRelevo(x0 + dx, z0 + dz, S);
      if (v.cascalho > 0.3 || v.laje > 0.15) return true;
    }
    return false;
  }

  function descidaNaJanela(px: number, pz: number, S: number): { descida: number; comLama: number; alta: number } {
    const m = margemDaGramaNaArea(px - 20, pz - 14, 40, 28, S);
    if (!m) return { descida: 0, comLama: 0, alta: 0 };
    let descida = 0, comLama = 0, alta = 0;
    for (let z = pz - 13; z < pz + 13; z += 0.5) {
      for (let x = px - 19; x < px + 19; x += 0.5) {
        const d = -aguaComBordaEm(x, z, S).borda;
        if (d < 0.6 || d > 2.5) continue;
        const k = m.crescer(x, z);
        if (k > 1.6) alta++;
        if (k >= 0.9) continue;
        // L11: a grama baixa da entrada do banco de cascalho (B22) e das
        // fendas da laje (B26) não é descida de lama.
        if (chaoMineral(x, z, S)) continue;
        descida++;
        // A descida só nasce onde há lama com causa na beira, logo abaixo.
        let lama = 0;
        // N6: a lama da grama é lida numa grade de 1 u; a busca cobre o
        // disco em volta (nos 8 raios de antes uma mancha estreita escapava).
        const R = d + 1;
        for (let oz = -R; oz <= R && lama <= 0.4; oz += 0.5) for (let ox = -R; ox <= R; ox += 0.5) {
          if (Math.hypot(ox, oz) > R) continue;
          const qx = x + ox, qz = z + oz;
          if (aguaComBordaEm(qx, qz, S).borda > -0.6) lama = Math.max(lama, margemVivaDoRelevo(qx, qz, S).lama);
        }
        if (lama > 0.4) comLama++;
      }
    }
    return { descida, comLama, alta };
  }

  it('longe da água a grama não muda (fator 1)', () => {
    const m = margemDaGramaNaArea(111, 176, 40, 28, S)!;
    let fora = 0;
    for (let z = 176; z < 204; z += 1) {
      for (let x = 111; x < 151; x += 1) {
        if (-aguaComBordaEm(x, z, S).borda > 4.5 && m.crescer(x, z) !== 1) fora++;
      }
    }
    expect(fora).toBe(0);
  });
});
