import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COM_DEGRAUS, degrausDaQueda } from '../src/sim/mapa/blocos_queda';
import { travessiasDaMontanha } from '../src/sim/mapa/travessias_montanha';
import { plantasDaBeira } from '../src/sim/mapa/beira_plantas';
import { type Cachoeira, naAguaBrava } from '../src/sim/mapa/cachoeiras';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { laminaDoCampo } from '../src/sim/mapa/margem_chunk';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { pedraEm } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, aguaFixaEm, alturaProcedural, baseJogo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { malhaDaQueda, tracoDaQueda } from '../src/sim/mapa/traco_queda';
import { naQueda, pontoDaQueda, quedasDaMontanha } from './apoio/quedas';

/** R48: a cachoeira a prumo é regra do mundo; medida em várias sementes, nunca num ponto. */
const SEMENTES = [1, 2, 7, 42, 99, 1234];
const antes = MONTANHA.ligada;
beforeAll(() => { MONTANHA.ligada = true; });
afterAll(() => { MONTANHA.ligada = antes; });

describe.each(SEMENTES)('R48: a cachoeira a prumo (semente %i)', (s) => {
  const nivel = (x: number, z: number): number | null => aguaFixaEm(x, z, s)?.nivel ?? null;

  it('a água larga a borda de uma vez, inteira num segmento, e o rio só desce', () => {
    const quedas = quedasDaMontanha(s);
    expect(quedas.length).toBeGreaterThan(20);
    for (const q of quedas) {
      expect(q.alto).toBeGreaterThan(0.65);
      const r = q.rio, k = r.niveis.findIndex((n, i) => n === q.topo && Math.abs(r.queda[i] - q.alto) < 1e-4);
      expect(k, 'a queda inteira num segmento').toBeGreaterThan(-1);
      for (let i = 1; i < r.niveis.length; i++) expect(r.niveis[i]).toBeLessThanOrEqual(r.niveis[i - 1]);
    }
    // Rente à borda, dos dois lados dela: o nível de cima e o do poço, sem meio do caminho.
    let aPrumo = 0;
    for (const q of quedas) {
      const cima = nivel(...pontoDaQueda(q, -0.12, 0)), baixo = nivel(...pontoDaQueda(q, 0.12, 0));
      if (cima !== null && baixo !== null && cima - baixo > 0.9 * q.alto) aPrumo++;
    }
    expect(aPrumo / quedas.length).toBeGreaterThan(0.9);
  });

  it('quase todo degrau de mais de 0,8 u é queda, o da nascente também', () => {
    let segmentos = 0, emRampa = 0;
    for (const r of new Set(quedasDaMontanha(s, 300).map((q) => q.rio))) for (let i = 0; i < r.queda.length - 1; i++) {
      segmentos++;
      if (r.queda[i] > 0.65 || r.niveis[i] - r.niveis[i + 1] <= 0.8) continue;
      emRampa++;
      expect(i, 'junto da nascente').toBeGreaterThan(3);
    }
    expect(emRampa / segmentos).toBeLessThan(0.01);
  });

  it('a queda de mais de 2 u cai num poço em que se nada, e dele se sai a pé', () => {
    let fundos = 0, medidas = 0;
    for (const q of quedasDaMontanha(s).filter((c, i) => c.alto > 2 && i % 2 === 0)) {
      let fundo = 0;
      for (let ao = 0.9; ao < 2.6; ao += 0.2) {
        const [x, z] = pontoDaQueda(q, ao, 0), n = nivel(x, z);
        if (n !== null) fundo = Math.max(fundo, n - alturaProcedural(x, z, s));
      }
      medidas++;
      if (fundo > 0.45) fundos++;
    }
    expect(fundos / medidas).toBeGreaterThan(0.85);
  });

  it('a média tem de 2 a 4 degraus, um de cada lado, que saem da parede e ficam entre a borda e o poço; a pequena cai inteira', () => {
    for (const q of quedasDaMontanha(s)) {
      const d = degrausDaQueda(q, s);
      if (q.alto < COM_DEGRAUS) { expect(d).toHaveLength(0); continue; }
      expect(d.length).toBeGreaterThan(1);
      expect(d.length).toBeLessThan(5);
      d.forEach((e, i) => {
        expect(e.desce).toBeGreaterThan(i ? d[i - 1].desce : 0.8);
        expect(e.desce).toBeLessThan(q.alto - 0.5);
        if (i) expect(Math.sign(e.lado0 + e.lado1)).toBe(-Math.sign(d[i - 1].lado0 + d[i - 1].lado1));
        // Preso à rocha: do fundo à frente dele há pedra, sem vão.
        const meio = (e.lado0 + e.lado1) / 2;
        for (let ao = 0.4; ao < e.frente - 0.3; ao += 0.3) expect(pedraEm(...pontoDaQueda(q, ao, meio), s, LONGE_DO_RELEVO).alto, `degrau ${i} a ${ao}`).toBeGreaterThan(q.topo - e.desce - 1);
      });
    }
  });

  it('os fios só descem, da borda ao poço, por fora da pedra, e a malha é enxuta', () => {
    let feitas = 0, piorQueda = 0, fios = 0, noPoco = 0;
    const quedas = quedasDaMontanha(s).filter((_, i) => i < 6 || i % 6 === 0);
    for (const q of quedas) {
      const t = tracoDaQueda(q, s);
      if (!t) continue;
      feitas++;
      expect(t.fios).toHaveLength(q.alto >= COM_DEGRAUS ? 3 : 1);
      for (const f of t.fios) {
        f.pontos.forEach((p, i) => {
          if (i) expect(p.y).toBeLessThanOrEqual(f.pontos[i - 1].y + 1e-9);
          if (p.pedra === 0 && p.y > t.baixo + 0.3) expect(p.y).toBeGreaterThan(pedraEm(p.x, p.z, s, LONGE_DO_RELEVO).alto - 0.05);
        });
        fios++;
        if (f.pontos[f.pontos.length - 1].y < t.baixo + 0.05) noPoco++;
      }
      const m = malhaDaQueda(t, s);
      expect(m.pos.every(Number.isFinite)).toBe(true);
      piorQueda = Math.max(piorQueda, m.indices.length / 3);
    }
    expect(feitas).toBe(quedas.length);
    // Um ou outro acaba na pedra solta do pé.
    expect(noPoco / fios).toBeGreaterThan(0.85);
    // As do ensaio tinham 24 mil.
    expect(piorQueda).toBeLessThan(1600);
  });

  it('nenhuma ponte nem pedra de travessia fica na queda', () => {
    const pedras = travessiasDaMontanha(s).flatMap((t) => t.pedras);
    expect(pedras.length).toBeGreaterThan(5);
    for (const q of quedasDaMontanha(s)) for (const c of pedras) {
      const { ao, lado } = naQueda(q, c.x, c.z);
      expect(Math.abs(lado) < q.meia[0] && ao > -0.5 && ao < 1.5, `travessia em ${c.x}, ${c.z}`).toBe(false);
    }
  });

  it('a lâmina se parte na borda: nenhum triângulo dela liga a água de cima à do poço', () => {
    const vistos = new Set<string>();
    let cortados = 0;
    const todas = quedasDaMontanha(s, 260), poucas = (q: Cachoeira): boolean => todas.some((o) => o !== q && Math.hypot(o.linha[0][0] - q.linha[0][0], o.linha[0][1] - q.linha[0][1]) < 3.5);
    // As mais altas e as que têm outra queda colada, onde o corte de uma podia valer pela outra.
    for (const q of [...todas.slice(0, 4), ...todas.filter(poucas).slice(0, 6)]) {
      const [x, z] = q.linha[0], cx = Math.floor(x / TAMANHO_CHUNK), cz = Math.floor(z / TAMANHO_CHUNK);
      if (vistos.has(`${cx},${cz}`)) continue;
      vistos.add(`${cx},${cz}`);
      const l = laminaDoCampo(gerarChunkRelevo(cx, cz, s))!;
      cortados += l.corte?.fracao.length ?? 0;
      expect(l.pos.length / 3).toBe(l.comNivel.length);
      expect(l.prof.length * 4).toBe(l.fluxo.length);
      const doChunk = todas.filter((o) => Math.floor(o.linha[0][0] / TAMANHO_CHUNK) === cx && Math.floor(o.linha[0][1] / TAMANHO_CHUNK) === cz);
      let ligam = 0;
      for (let i = 0; i < l.indices.length; i += 3) {
        const v = [l.indices[i], l.indices[i + 1], l.indices[i + 2]].filter((k) => l.comNivel[k]);
        const ys = v.map((k) => l.pos[k * 3 + 1]), desce = Math.max(...ys) - Math.min(...ys);
        if (doChunk.some((o) => { const { ao, lado } = naQueda(o, l.pos[v[0] * 3], l.pos[v[0] * 3 + 2]); return Math.abs(ao) < 1.5 && Math.abs(lado) < o.meia[0] + 1 && desce > o.alto / 2; })) ligam++;
      }
      expect(ligam, `queda em ${q.linha[0]}`).toBe(0);
    }
    expect(cortados).toBeGreaterThan(10);
  });
});

describe('R48: a água brava', () => {
  it.each([4, 42, 1])('semente %i: nenhuma planta boia nem nasce na borda da queda e onde a água bate', (s) => {
    MONTANHA.ligada = true;
    let perto = 0;
    for (const q of quedasDaMontanha(s, 220).slice(0, 20)) {
      const [x, z] = q.linha[0];
      for (const p of plantasDaBeira(x - 8, z - 8, x + 8, z + 8, s, baseJogo)) {
        if (!p.naAgua) continue;
        perto++;
        expect(naAguaBrava(p.x, p.z, s), `${p.tipo} em ${p.x}, ${p.z}`).toBe(false);
        const { ao, lado } = naQueda(q, p.x, p.z);
        expect(ao > -2 && ao < 1.5 && Math.abs(lado) < q.meia[0], `${p.tipo} na borda de ${x}, ${z}`).toBe(false);
      }
    }
    expect(perto).toBeGreaterThan(0);
  });
});
