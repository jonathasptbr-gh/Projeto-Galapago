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
import { ESPUMA, LENCOL, SOLEIRA, malhaDaQueda, tracoDaQueda } from '../src/sim/mapa/traco_queda';
import { naQueda, pontoDaQueda, quedasDaMontanha } from './apoio/quedas';

/** R48: a cachoeira a prumo é regra do mundo; medida em várias sementes, nunca num ponto. */
const SEMENTES = [1, 2, 7, 42, 99, 1234];
const antes = MONTANHA.ligada;
beforeAll(() => { MONTANHA.ligada = true; });
afterAll(() => { MONTANHA.ligada = antes; });

describe.each(SEMENTES)('a cachoeira a prumo (semente %i)', (s) => {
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

  const PARTES = [0, 1, 2], fundosDe: number[][] = [];
  /** O fundo do poço (u) de cada queda de mais de 2 u, num terço delas. */
  const fundos = (parte: number): number[] => (fundosDe[parte] ??= quedasDaMontanha(s).filter((c, i) => c.alto > 2 && i % 2 === 0).filter((_, i) => i % PARTES.length === parte).map((q) => {
    let fundo = 0;
    for (let ao = 0.9; ao < 2.6; ao += 0.2) {
      const [x, z] = pontoDaQueda(q, ao, 0), n = nivel(x, z);
      if (n !== null) fundo = Math.max(fundo, n - alturaProcedural(x, z, s));
    }
    return fundo;
  }));

  // Ler o fundo é caro: um caso por terço das quedas, e a regra, que soma todas, no último.
  it.each(PARTES)('alguma queda de mais de 2 u tem poço em que se nada, parte %i', (parte) => {
    expect(Math.max(...fundos(parte))).toBeGreaterThan(0.45);
  });

  // O limite maior é só para quando ele roda sozinho e lê todos.
  it('a queda de mais de 2 u cai num poço em que se nada', () => {
    const todos = PARTES.flatMap(fundos);
    expect(todos.filter((f) => f > 0.45).length / todos.length).toBeGreaterThan(0.85);
  }, 60_000);

  it('a média tem de 2 a 4 degraus, um de cada lado, que saem da parede e ficam entre a borda e o poço; a pequena e a coluna caem inteiras', () => {
    for (const q of quedasDaMontanha(s)) {
      const d = degrausDaQueda(q, s);
      if (q.alto < COM_DEGRAUS || q.aperta) { expect(d).toHaveLength(0); continue; }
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
      expect(t.fios).toHaveLength(q.aperta ? 2 : q.alto >= COM_DEGRAUS ? 3 : 1);
      for (const f of t.fios) {
        for (const { pontos } of f.colunas) pontos.forEach((p, i) => {
          expect(pontos).toHaveLength(f.colunas[0].pontos.length);
          if (i) expect(p.y).toBeLessThanOrEqual(pontos[i - 1].y + 1e-9);
          if (i) expect(p.t).toBeGreaterThanOrEqual(pontos[i - 1].t);
        });
        fios += f.colunas.length;
        noPoco += f.colunas.filter(({ pontos }) => pontos[pontos.length - 1].y < t.baixo + 0.05).length;
      }
      const m = malhaDaQueda(t, s);
      expect(m.pos.every(Number.isFinite)).toBe(true);
      piorQueda = Math.max(piorQueda, m.indices.length / 3);
    }
    expect(feitas).toBe(quedas.length);
    // Um ou outro acaba na pedra solta do pé.
    expect(noPoco / fios).toBeGreaterThan(0.85);
    // As do ensaio tinham 24 mil.
    expect(piorQueda).toBeLessThan(3500);
  });

  it('a soleira é pintada depois da folha, que começa por baixo dela, e antes da espuma', () => {
    for (const q of quedasDaMontanha(s).slice(0, 8)) {
      const m = malhaDaQueda(tracoDaQueda(q, s)!, s), tipos = Array.from({ length: m.indices.length / 3 }, (_, i) => m.tipo[m.indices[i * 3] * 3]);
      expect(tipos.indexOf(SOLEIRA)).toBeGreaterThan(tipos.lastIndexOf(LENCOL));
      expect(tipos.lastIndexOf(SOLEIRA)).toBeLessThan(tipos.indexOf(ESPUMA));
    }
  });

  it('a folha contorna a pedra: não passa por dentro dela, larga da quina da laje e bate em cima do degrau', () => {
    const alto = (x: number, z: number): number => pedraEm(x, z, s, LONGE_DO_RELEVO).alto;
    let degraus = 0, bordas = 0, naLaje = 0, quedas = 0, fundas = 0, colunas = 0, noPoco = 0, tiras = 0, semCorpo = 0, salto = 0;
    for (const q of quedasDaMontanha(s)) {
      const t = tracoDaQueda(q, s);
      if (!t) continue;
      const m = malhaDaQueda(t, s), onde = `queda em ${q.linha[0]}`, { x, z, dx, dz } = t.borda;
      let area = 0, dentro = 0, fundo = 0;
      for (let i = 0; i < m.indices.length; i += 3) {
        const v = [0, 1, 2].map((k) => m.indices[i + k]);
        if (m.tipo[v[0] * 3] !== LENCOL) continue;
        const [a, b, c] = v.map((k) => m.pos.subarray(k * 3, k * 3 + 3)), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const parte = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]);
        for (const p of [[0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]) {
          const [px, py, pz] = [0, 1, 2].map((e) => p[0] * a[e] + p[1] * b[e] + p[2] * c[e]);
          if (py < t.baixo + 0.1) continue;
          const entra = alto(px, pz) - py;
          area += parte;
          if (entra > 0.02) dentro += parte;
          fundo = Math.max(fundo, entra);
        }
      }
      // Quase tudo é o começo dela, por baixo da soleira: pesa mais na queda baixa.
      expect(dentro / area, onde).toBeLessThan(0.06);
      // Um canto isolado entre duas linhas ainda pode passar.
      expect(fundo, onde).toBeLessThan(0.45);
      quedas++;
      if (fundo > 0.25) fundas++;
      for (const f of t.fios) {
        colunas += f.colunas.length;
        f.colunas.forEach(({ pontos }, i) => {
          const fim = pontos[pontos.length - 1];
          expect(fim.t, onde).toBeLessThan(7.9);
          if (fim.y < t.baixo + 0.05) noPoco++;
          pontos.forEach((p, j) => {
            // Sobre a pedra ela encosta: empoça um palmo, não sobe a rocha nem corre no ar.
            if (p.pedra === 1 && p.y > t.baixo + 0.3) expect(p.y - Math.max(...[-0.15, -0.1, -0.05, 0, 0.05, 0.1].map((d) => alto(p.x + dx * d, p.z + dz * d))), onde).toBeLessThan(0.35);
            // Junto do rasgo ela se desfia; a tira que sobra entre dois tem corpo.
            if (i && f.rasgo[i - 1][j]) expect(p.beira, onde).toBeLessThan(i + 1 === f.colunas.length || f.rasgo[i][j] ? 0 : 1e-9);
            // De solta a encostada ela passa aos poucos: um salto entre colunas rentes faz dentes na folha.
            const q = i && !f.rasgo[i - 1][j] ? f.colunas[i - 1].pontos[j] : p;
            if (p.beira > 0.02 && q.beira > 0.02 && Math.hypot(p.x - q.x, p.z - q.z) < 0.2) salto = Math.max(salto, Math.abs(p.toca - q.toca), Math.abs(p.ny - q.ny));
          });
        });
        for (let j = 0; j < f.colunas[0].pontos.length; j++) for (let i = 0, de = 0; i < f.colunas.length; i++) {
          if (i < f.colunas.length - 1 && !f.rasgo[i][j]) continue;
          const tira = f.colunas.slice(de, i + 1).map(({ pontos }) => pontos[j]), fim = tira[tira.length - 1];
          if (Math.hypot(tira[0].x - fim.x, tira[0].z - fim.z) > 0.4 && tira.length < f.colunas.length) { tiras++; if (Math.max(...tira.map((p) => p.beira)) < 0.04) semCorpo++; }
          de = i + 1;
        }
      }
      for (const { lado, ao, y } of t.labio) {
        const em = (d: number): number => alto(x + dx * d - dz * lado, z + dz * d + dx * lado);
        bordas++;
        if (em(ao + 0.03) < t.topo - 0.45 && y - em(ao - 0.12) < 0.35) naLaje++;
      }
      if (q.alto >= COM_DEGRAUS && !q.aperta) {
        // Pela largura dos dois fios largos: a água quebra nos degraus, não passa pela frente deles.
        const bate = t.fios.slice(0, 2).flatMap(({ colunas: c }) => c.map(({ pontos }, i) => (pontos.some((p, j) => p.pedra && j && pontos[j - 1].y - p.y < 1.5 * Math.hypot(p.x - pontos[j - 1].x, p.z - pontos[j - 1].z)) ? (c[Math.min(c.length - 1, i + 1)].v - c[Math.max(0, i - 1)].v) / 8 : 0)));
        expect(bate.reduce((d, v) => d + v, 0), onde).toBeGreaterThan(0.6);
      }
      for (const b of t.batidas) if (!b.noPoco) {
        degraus++;
        expect(Math.abs(alto(b.x, b.z) - b.y), onde).toBeLessThan(0.3);
      }
    }
    // O resto larga na quina da laje vizinha, que avança mais.
    expect(naLaje / bordas).toBeGreaterThan(0.6);
    expect(fundas / quedas).toBeLessThan(0.03);
    expect(salto).toBeLessThan(0.55);
    expect(semCorpo / tiras).toBeLessThan(0.03);
    // Desviando da pedra mais alta, quase nenhuma acaba nela.
    expect(noPoco / colunas).toBeGreaterThan(0.98);
    if (quedasDaMontanha(s).some((c) => c.alto >= COM_DEGRAUS && !c.aperta)) expect(degraus).toBeGreaterThan(0);
  }, 60_000);

  it('onde o rio passa apertado a queda é uma coluna: estreita, inteira, entre rochas mais altas que a água, com o meio livre', () => {
    const todas = quedasDaMontanha(s), colunas = todas.filter((q) => q.aperta);
    expect(colunas.length).toBeGreaterThan(4);
    // Continua sendo a exceção: a maioria é a de sempre.
    expect(colunas.length / todas.length).toBeLessThan(0.4);
    for (const q of todas) if (!q.aperta && q.alto > 2) expect(q.meia[0]).toBeGreaterThan(0.85);
    let ladeadas = 0, saltam = 0, longas = 0;
    for (const q of colunas) {
      expect(q.alto).toBeGreaterThanOrEqual(2);
      expect(q.meia[0]).toBeLessThan(1.05);
      const t = tracoDaQueda(q, s)!;
      expect(t.aperta).toBe(true);
      const [fio, veu] = t.fios.map((f) => f.colunas[f.colunas.length >> 1].pontos), { x, z, dx, dz } = t.borda, longe = (p: { x: number; z: number }): number => (p.x - x) * dx + (p.z - z) * dz;
      // Estreita e cheia: quase toda a água da borda num fio que se abre pouco, com o véu por fora.
      expect(t.borda.meia).toBeLessThanOrEqual(q.meia[0]);
      expect(fio[0].meia / t.borda.meia).toBeGreaterThan(0.9);
      const pe = fio[fio.length - 1];
      expect(veu[veu.length - 1].meia).toBeGreaterThan(pe.meia);
      // Ela salta da borda: no pé, a `v` de quem corre, cai longe da pedra (a que bate numa rocha do poço fica antes).
      if (fio.every((p) => p.pedra === 0)) { saltam++; if (longe(pe) > 0.74 + 1.5 * Math.sqrt((2 * (t.topo - t.baixo)) / 9.8)) longas++; }
      for (const b of t.batidas) if (b.noPoco) expect(b.forca).toBeGreaterThan(0.75);
      const m = malhaDaQueda(t, s);
      for (let i = 0; i < m.tipo.length; i += 3) if (m.tipo[i] === SOLEIRA) expect(m.tipo[i + 1]).toBe(1);
      // Uma batida só: a do fio no poço. O véu não faz outra.
      expect(t.batidas.filter((b) => b.noPoco).length).toBeLessThanOrEqual(1);
      const alto = (ao: number, lado: number): number => pedraEm(...pontoDaQueda(q, ao, lado), s, LONGE_DO_RELEVO).alto;
      // As rochas apertam a água, sem a fechar: em cada seção dela sobra passagem.
      for (const ao of [-1.4, -1, -0.6, -0.3]) {
        let livre = 0, molhado = 0;
        for (let d = -1.6; d <= 1.6; d += 0.1) {
          const n = nivel(...pontoDaQueda(q, ao, d));
          if (n === null || n < q.topo - 0.3) continue;
          molhado++;
          if (alto(ao, d) < n) livre++;
        }
        if (molhado) expect(livre / molhado, `passagem em ${q.linha[0]} a ${ao}`).toBeGreaterThan(0.35);
      }
      const lados = [-1, 1].filter((e) => [0.5, 0.8, 1.1, 1.4].some((d) => alto(-0.2, e * (q.meia[0] + d)) > q.topo + 0.1));
      if (lados.length === 2) ladeadas++;
    }
    // A curva e o afluente estreitam ou alargam uma ou outra.
    expect(colunas.map((q) => q.meia[0]).sort((a, b) => a - b)[colunas.length >> 1]).toBeGreaterThan(0.65);
    expect(longas / saltam).toBeGreaterThan(0.8);
    // A trilha e a travessia às vezes tiram uma das rochas.
    expect(ladeadas / colunas.length).toBeGreaterThan(0.7);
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

describe('a água brava', () => {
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
