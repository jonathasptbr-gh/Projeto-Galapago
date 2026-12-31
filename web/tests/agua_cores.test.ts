import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { atualizarLuzDaAgua, configurarEstiloAgua, geometriaPocas, GLSL_CORES_DA_AGUA, luzAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { ESTILO_PADRAO, type CoresDaAgua } from '../src/estilo';
import { campoAguaDaJanela } from '../src/mundo_chunks';
import { fundosEm, tintaNaTerra } from '../src/sim/mapa/fundo_lago';
import { fundoVivoDoChunk } from '../src/sim/mapa/fundo_vivo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { CANAIS_VIVA, CANAL_DO_FUNDO, laminaDoCampo, margemETetoDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { aguaComBordaEm, aguaFixaEm } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaDaLamina } from '../src/terreno_relevo_view';
import { Glsl } from './apoio/glsl';
import { compilar } from './apoio/shader';

/** A cor da água de cada fundo: só no lago dele, até a linha d'água, na cheia também; o rio é claro, e a poça, a dela. */

const L = 16, A = ESTILO_PADRAO.agua;
const linear = (h: string): number[] => new THREE.Color(h).toArray();
const colunas = (c: CoresDaAgua): number[][] => [linear(c.rasa), linear(c.funda), c.absorcao];
const luzDoDia = (semLua = 0): void => atualizarLuzDaAgua(0, new THREE.Color(1, 1, 1), new THREE.Color(), new THREE.PerspectiveCamera(), undefined, undefined, undefined, semLua);
afterEach(() => configurarEstiloAgua(A));

/** O lago de folhas de (-312, -689), semente 42, e o de lodo de (384, 130). */
const FOLHAS = [-312, -689] as const, LODO = [384, 130] as const;
const chunk = ([x, z]: readonly [number, number]) => gerarChunkRelevo(Math.floor(x / L), Math.floor(z / L), 42);

describe('a cor da água', () => {
  it('sem tinta é a clara; toda de lodo ou de folhas, a deles; no meio, a mistura', () => {
    configurarEstiloAgua(A);
    const u = luzAgua, g = new Glsl(GLSL_CORES_DA_AGUA).por({
      uAguaRasa: u.uAguaRasa.value.toArray(), uAguaFunda: u.uAguaFunda.value.toArray(), uAguaAbsorcao: u.uAguaAbsorcao.value.toArray(),
      uAguaLodo: u.uAguaLodo.value.elements, uAguaFolhas: u.uAguaFolhas.value.elements,
    }), cores = g.funcao<number[][]>('aguaCores');
    const confere = (tinta: number[], quer: number[][]): void => cores(tinta).forEach((c, i) => c.forEach((n, e) => expect(n).toBeCloseTo(quer[i][e], 5)));
    confere([0, 0], colunas(A));
    confere([1, 0], colunas(A.lodo));
    confere([0, 1], colunas(A.folhas));
    confere([0.25, 0.5], colunas(A).map((c, i) => c.map((n, e) => 0.25 * n + 0.25 * colunas(A.lodo)[i][e] + 0.5 * colunas(A.folhas)[i][e])));
  });

  it('de noite escurecem todas juntas, e a absorção fica', () => {
    configurarEstiloAgua(A);
    luzDoDia();
    const todas = (): number[][] => [[...luzAgua.uAguaRasa.value.toArray(), ...luzAgua.uAguaFunda.value.toArray(), ...luzAgua.uAguaAbsorcao.value.toArray()], ...[luzAgua.uAguaLodo, luzAgua.uAguaFolhas, luzAgua.uAguaPoca].map((m) => [...m.value.elements])];
    const dia = todas();
    luzDoDia(1);
    const noite = todas(), perde = noite[0][0] / dia[0][0];
    expect(perde).toBeLessThan(0.6);
    for (const [k, m] of noite.entries()) m.forEach((n, i) => expect(n).toBeCloseTo(dia[k][i] * (i < 6 ? perde : 1), 6));
    luzDoDia();
    expect(todas()).toEqual(dia);
  });

  it('a lâmina e o fundo vivo usam a mesma conta, e só a da grade conhece a cor da poça', () => {
    const fixa = compilar(materialAguaRasa()).fragmentShader;
    expect(fixa).toContain(GLSL_CORES_DA_AGUA);
    const [antes, depois] = fixa.split('aguaAqui = aguaCores(vTintaAgua.xy);');
    expect(antes).toContain('#ifdef BEIRA_POCA\nuniform mat3 uAguaPoca;');
    expect(depois.split('#endif')[0]).toContain('#ifdef BEIRA_POCA\n    aguaAqui = aguaAqui * (1.0 - vTintaAgua.z) + uAguaPoca * vTintaAgua.z;');
  });
});

describe('onde cada cor vale', () => {
  it.each([['folhas', FOLHAS, 1], ['lodo', LODO, 0]] as const)('no lago de %s a lâmina traz a cor inteira até a linha d’água', (_, lugar, canal) => {
    const c = chunk(lugar), m = margemETetoDoCampo(c)!, viva = vivaDoCampo(c, m.margem, m.conta)!, geo = geometriaDaLamina(laminaDoCampo(c)!, m.margem, viva, m.teto);
    const pos = geo.getAttribute('position'), tinta = geo.getAttribute('tintaAgua');
    let molhados = 0, secos = 0, naLinha = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), { agua, borda } = aguaComBordaEm(x, z, 42), t = canal ? tinta.getY(i) : tinta.getX(i);
      if (agua) {
        molhados++;
        const f = fundosEm(x, z, agua, 42);
        expect(t).toBeCloseTo(canal ? f.folhas : f.lodo, 1);
        if (borda < 0.3 && f.areia === 0 && t > 0.9) naLinha++;
      } else if (t > 0.5) secos++;
    }
    // O vértice seco do anel também a tem: sem isso a cor clara entrava em cunhas pela beira.
    expect([molhados > 200, naLinha > 0, secos > 0]).toEqual([true, true, true]);
  });

  it('o anel seco leva a média dos vizinhos molhados, e os dois lados da divisa do chunk concordam', () => {
    let aneis = 0, naDivisa = 0;
    const [x0, z0] = FOLHAS.map((v) => Math.floor(v / L)), lidos = new Map<string, number[]>();
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const c = gerarChunkRelevo(x0 + dx, z0 + dz, 42), m = margemETetoDoCampo(c), viva = m && vivaDoCampo(c, m.margem, m.conta), r = c.campo.resolucao, lado = c.campo.largura * r + 1;
      if (!viva) continue;
      for (let i = 0; i < viva.length / CANAIS_VIVA; i++) {
        const x = c.cx * L + (i % lado) / r, z = c.cz * L + Math.floor(i / lado) / r, f = [...viva.subarray(i * CANAIS_VIVA + CANAL_DO_FUNDO, (i + 1) * CANAIS_VIVA)], chave = `${x},${z}`;
        if (f.some((n) => n > 0) && !aguaFixaEm(x, z, 42)) aneis++;
        const outro = lidos.get(chave);
        // A margem de um chunk pode não contar o vértice da quina do outro: só vale o que os dois contaram.
        if (outro && f.some((n) => n > 0) && outro.some((n) => n > 0)) { naDivisa++; f.forEach((n, e) => expect(n, chave).toBeCloseTo(outro[e], 5)); }
        lidos.set(chave, f);
      }
    }
    expect([aneis > 50, naDivisa > 20]).toEqual([true, true]);
  });

  it('a peça do fundo leva a tinta da água do lugar dela', () => {
    for (const [lugar, canal] of [[FOLHAS, 1], [LODO, 0], [[936, -559], 2]] as const) {
      const f = fundoVivoDoChunk(Math.floor(lugar[0] / L), Math.floor(lugar[1] / L), 42)!;
      const media = [0, 1].map((e) => f.tinta.reduce((s, n, i) => s + (i % 4 === e ? n : 0), 0) / (f.tinta.length / 4) / 255);
      expect([f.tinta.length / 4, f.tinta.some((n, i) => i % 4 > 1 && n > 0)]).toEqual([f.fundo.length / 3, false]);
      [0, 1].forEach((e) => (e === canal ? expect(media[e]).toBeGreaterThan(0.8) : expect(media[e]).toBeLessThan(0.2)));
    }
  });

  it('sobre a terra alagada a cor do lago se perde com a distância, e longe não há nenhuma', () => {
    const pontos = Array.from({ length: 120 }, (_, k) => tintaNaTerra(FOLHAS[0], FOLHAS[1] + 0.5 * k, 42)[1]);
    expect(pontos[0]).toBe(1);
    expect(pontos.at(-1)).toBe(0);
    for (let k = 1; k < pontos.length; k++) expect(Math.abs(pontos[k] - pontos[k - 1])).toBeLessThan(0.3);
  });
});

describe('a água da grade', () => {
  const [ox, oz] = FOLHAS.map((v) => (Math.floor(v / L) - 2) * L), mapa = gerarJanela(ox, oz, 42);
  /** A tinta (lodo, folhas, poça) dos vértices molhados, com a distância à margem do rio ou do lago. */
  const molhados = (agua: ReturnType<typeof campoAguaDaJanela>) => {
    const g = geometriaPocas(agua, mapa), pos = g.getAttribute('position'), t = g.getAttribute('tintaAgua'), prof = g.getAttribute('profAgua');
    return Array.from({ length: pos.count }, (_, i) => ({ x: pos.getX(i), z: pos.getZ(i), lodo: t.getX(i), folhas: t.getY(i), poca: t.getZ(i), prof: prof.getX(i) }))
      .filter((v) => v.prof > 0.01).map((v) => ({ ...v, borda: aguaComBordaEm(v.x, v.z, 42).borda }));
  };

  it('a poça da chuva, longe do lago, tem a cor dela', () => {
    const agua = campoAguaDaJanela(mapa, aguaJson);
    let i = 0;
    for (; agua.rios.has(i) || aguaComBordaEm(ox + (i % agua.largura), oz + Math.floor(i / agua.largura), 42).borda > -6; i++);
    agua.agua[i] = 0.2;
    const vs = molhados(agua).filter((v) => v.borda < -3);
    expect(vs.length).toBeGreaterThan(3);
    for (const v of vs) expect([v.lodo, v.folhas, v.poca]).toEqual([0, 0, 1]);
  });

  it('a cheia tem a cor do lago de onde transborda, sem nada da poça', () => {
    const agua = campoAguaDaJanela(mapa, aguaJson);
    agua.aplicarCheia(0.11);
    for (let k = 0; k < 120; k++) agua.passo(1 / 30);
    const perto = molhados(agua).filter((v) => Math.hypot(v.x - FOLHAS[0], v.z - FOLHAS[1]) < 24), naTerra = perto.filter((v) => v.borda < -0.2 && v.borda > -0.9);
    expect(naTerra.length).toBeGreaterThan(20);
    expect(perto.filter((v) => v.borda > 0).every((v) => v.poca === 0)).toBe(true);
    // A maior parte da faixa alagada é do lago; o resto é a foz, de água clara.
    expect(naTerra.filter((v) => v.folhas > 0.8 && v.poca < 0.05).length).toBeGreaterThan(0.5 * naTerra.length);
  });
});
