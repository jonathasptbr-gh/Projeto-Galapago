import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import superficieJson from '../../dados/superficie.json';
import { criarChao } from '../src/chao_view';
import { criarMaterialRelevo } from '../src/relevo_view';
import { criarFogoView } from '../src/fogo_view';
import { malhaSombraMoitas } from '../src/mancha_contato_view';
import { AMBIENTE_NEUTRO, Fogo, fichaDaCelula, type AmbienteFogo } from '../src/sim/fogo';
import { abrigoDePlantasDePe, fogoDaJanela, juncoDePe, plantaQueimada } from '../src/sim/fogo_janela';
import { moitasDaMataDoRelevo } from '../src/sim/mapa/moitas_mata';
import { ABRIGA, abrigoDePlantasEm, moitasDaBeira, sombraDasMoitas, type PlantaChao } from '../src/sim/mapa/mancha_contato';
import { Glsl, type Textura } from './apoio/glsl';
import { JANELAS_4_SEMENTES, janelaComVegetacao } from './apoio/janelas_flora';
import { compilar } from './apoio/shader';

/** B83 — depois do fogo: a mancha do chão sem a grade, e a moita queimada que não esconde. */

const VERDE: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.3, crescimento: 0 };
const SEMENTES = [42, 7, 1234, 99];
const rodar = (f: Fogo, s: number, amb: AmbienteFogo): void => { for (let t = 0; t < s; t += 0.1) f.passo(0.1, amb); };
const rebrotar = (f: Fogo, dias: number): void => rodar(f, 10, { ...VERDE, crescimento: 1, dias: dias / 100 });

/** Um campo de 13 × 13 que queimou inteiro em volta de (6, 6) e apagou. */
function queimada(semente: number): Fogo {
  const f = new Fogo(13, 13, [semente % 50, 3], semente, fogoJson);
  for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) f.definirCelula({ x, y }, fichaDaCelula('campo', null, false, fogoJson));
  f.acender({ x: 6, y: 6 }, VERDE);
  rodar(f, 300, VERDE);
  return f;
}

/** A textura lida como a GPU lê (filtro linear, borda repetida). */
function linear(t: THREE.DataTexture): Textura {
  const { data, width: L, height: A } = t.image as { data: Uint8Array; width: number; height: number };
  const em = (x: number, y: number, k: number): number =>
    data[(Math.min(A - 1, Math.max(0, y)) * L + Math.min(L - 1, Math.max(0, x))) * 4 + k] / 255;
  return { em: (u, v) => {
    const px = u * L - 0.5, py = v * A - 0.5, x = Math.floor(px), y = Math.floor(py), a = px - x, b = py - y;
    return [0, 1, 2, 3].map((k) => (em(x, y, k) * (1 - a) + em(x + 1, y, k) * a) * (1 - b) + (em(x, y + 1, k) * (1 - a) + em(x + 1, y + 1, k) * a) * b);
  } };
}
/** O que o fragmento do chão recebe no ponto. */
async function mancha(): Promise<(x: number, z: number, ruido?: number) => number[]> {
  const { GLSL_QUEIMA_CHAO, UNIFORMES_QUEIMA_CHAO } = await import('../src/queima_chao');
  const { tQueimaChao, uQueimaChaoCaixa } = UNIFORMES_QUEIMA_CHAO;
  const fn = new Glsl(GLSL_QUEIMA_CHAO).por({ tQueimaChao: linear(tQueimaChao.value), uQueimaChaoCaixa: uQueimaChaoCaixa.value.toArray() }).funcao('queimaDoChao');
  return (x, z, ruido = 0.5) => fn([x, z], ruido) as unknown as number[];
}
const mostrar = (f: Fogo, view = criarFogoView(new THREE.Group())): void => view.atualizar(f, 0, 1, { x: 0, z: 0 }, () => 0);

describe('a mancha queimada não mostra a grade', () => {
  it.each(SEMENTES)('cobre o miolo sem furo e some aos poucos na borda, onde o ruído a recorta (semente %i)', async (s) => {
    const f = queimada(s);
    mostrar(f);
    const em = await mancha(), [ox, oz] = f.origem;
    const cinza = (x: number, z: number): boolean => f.estado({ x: Math.floor(x), y: Math.floor(z) }) === 'cinza';
    let miolo = 0, borda = 0, recortados = 0, antes = 0;
    for (let z = 1; z < 12; z += 0.25) {
      for (let x = 1; x < 12; x += 0.05) {
        const a = em(ox + x, oz + z)[3];
        // Nenhum degrau: em 5 cm a cobertura anda pouco.
        if (x > 1) expect(Math.abs(a - antes)).toBeLessThan(0.3);
        antes = a;
        const volta = [-0.5, 0.5].flatMap((d) => [-0.5, 0.5].map((e) => cinza(x + d, z + e)));
        if (volta.every(Boolean)) {
          miolo++;
          for (const r of [0.2, 0.5, 0.8]) expect(em(ox + x, oz + z, r)[3]).toBeGreaterThan(0.98);
        } else if (!volta.some(Boolean)) expect(em(ox + x, oz + z, 0.8)[3]).toBe(0);
        else {
          borda++;
          if (em(ox + x, oz + z, 0.8)[3] - em(ox + x, oz + z, 0.2)[3] > 0.3) recortados++;
        }
        // A cor não escurece na borda (o filtro não puxa o preto do vizinho).
        if (a > 0.5) expect(em(ox + x, oz + z)[0]).toBeCloseTo(0.3, 1);
      }
    }
    expect(miolo).toBeGreaterThan(200);
    expect(recortados / borda).toBeGreaterThan(0.25);
  });

  it('a mancha é pintada no material do chão, sem malha por cima; sem marca, nada é lido', async () => {
    const cena = new THREE.Group(), f = queimada(42), view = criarFogoView(cena);
    mostrar(f, view);
    const visiveis: string[] = [];
    cena.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) visiveis.push(o.name); });
    expect(visiveis).toEqual([]);
    const { UNIFORMES_QUEIMA_CHAO } = await import('../src/queima_chao');
    const mat = new THREE.MeshLambertMaterial();
    criarChao(mat, superficieJson);
    const sh = compilar(mat);
    expect(sh.uniforms.tQueimaChao).toBe(UNIFORMES_QUEIMA_CHAO.tQueimaChao);
    expect(sh.uniforms.uQueimaChaoCaixa).toBe(UNIFORMES_QUEIMA_CHAO.uQueimaChaoCaixa);
    expect(sh.fragmentShader).toMatch(/if \(uQueimaChaoCaixa\.z > 0\.0\) \{[^}]*chaoQueimado\(cor, vChaoXZ, queimaDx, queimaDy,/);
    expect(sh.fragmentShader).toContain('totalEmissiveRadiance += brasaChao;');
    expect(UNIFORMES_QUEIMA_CHAO.uQueimaChaoCaixa.value.z).toBeGreaterThan(0);
    rebrotar(f, 60);
    mostrar(f, view);
    expect(f.nAtivos).toBe(0);
    expect(UNIFORMES_QUEIMA_CHAO.uQueimaChaoCaixa.value.z).toBe(0);
  });

  it('a mancha pinta o chão e, com chuva, a lama por cima dele; só a brasa acende', async () => {
    const { GLSL_QUEIMA_CHAO, UNIFORMES_QUEIMA_CHAO } = await import('../src/queima_chao');
    const glsl = new Glsl(GLSL_QUEIMA_CHAO);
    const com = glsl.funcao('comQueima'), brasa = glsl.funcao('brasaDaQueima');
    const f = queimada(42), meio = [f.origem[0] + 6.5, f.origem[1] + 6.5] as const;
    mostrar(f);
    let em = await mancha();
    const cinza = em(...meio), verde = [0.1, 0.3, 0.05];
    const pintado = com(verde, cinza, 0.5, 0.5) as unknown as number[];
    // Do verde do chão sobra só o que os 10% deixam passar.
    expect(pintado[1] - pintado[0]).toBeLessThan(0.04);
    expect(com(verde, [0, 0, 0, 0], 0.5, 0.5)).toEqual(verde.map(Math.fround));
    expect(Math.max(...(brasa(cinza) as unknown as number[]))).toBe(0);
    const g = new Fogo(13, 13, f.origem as [number, number], 42, fogoJson);
    g.definirCelula({ x: 6, y: 6 }, fichaDaCelula('floresta', null, true, fogoJson));
    g.acender({ x: 6, y: 6 }, VERDE);
    for (let t = 0; t < 12; t += 0.1) g.passo(0.1, VERDE);
    mostrar(g);
    em = await mancha();
    expect((brasa(em(...meio)) as unknown as number[])[0]).toBeGreaterThan(0.2);
    const mat = new THREE.MeshLambertMaterial(), { uniforms } = criarChao(mat, superficieJson);
    expect(compilar(mat).fragmentShader).toContain('cor = chaoQueimado(cor, vChaoXZ, queimaDx, queimaDy, manchaQueima, grao, 1.0, brasaChao);');
    const casca = compilar(criarMaterialRelevo(uniforms, superficieJson));
    expect(casca.uniforms.tQueimaChao).toBe(UNIFORMES_QUEIMA_CHAO.tQueimaChao);
    expect(casca.fragmentShader).toMatch(/if \(uQueimaChaoCaixa\.z > 0\.0\) \{[^}]*relevoCorLama = chaoQueimado\(relevoCorLama, vRelevoXZ,[^;]*, 0\.6, relevoBrasa\);/);
  });

  it('o capim todo queimado desce mais que o toco que sobra dele', async () => {
    const { GLSL_QUEIMA } = await import('../src/queima_grama');
    const afunda = new Glsl(GLSL_QUEIMA).funcao('afundaNaQueima');
    expect(afunda(0.06)).toBeGreaterThan(0.06);
    expect(afunda(1)).toBe(0);
  });

  it('queimada fria não sobe à GPU, e a janela que anda leva a mancha no lugar', async () => {
    const { UNIFORMES_QUEIMA_CHAO } = await import('../src/queima_chao');
    const f = queimada(7), view = criarFogoView(new THREE.Group());
    mostrar(f, view);
    const v = UNIFORMES_QUEIMA_CHAO.tQueimaChao.value.version;
    for (let k = 0; k < 20; k++) { f.versao++; mostrar(f, view); }
    expect(UNIFORMES_QUEIMA_CHAO.tQueimaChao.value.version).toBe(v);
    const pontos = Array.from({ length: 200 }, (_, k) => [f.origem[0] + 4 + (k % 20) / 4, f.origem[1] + 4 + Math.floor(k / 20) / 2]);
    const la = await mancha(), antes = pontos.map(([x, z]) => la(x, z)[3]);
    const g = new Fogo(13, 13, [f.origem[0] + 3, f.origem[1] - 2], 7, fogoJson);
    for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) g.definirCelula({ x, y }, fichaDaCelula('campo', null, false, fogoJson));
    g.copiarSobreposicaoDe(f, 3, -2);
    mostrar(g, view);
    const ca = await mancha();
    pontos.forEach(([x, z], k) => expect(ca(x, z)[3]).toBeCloseTo(antes[k], 4));
  });
});

describe('a moita queimada não esconde', () => {
  // Uma janela por caso: as quatro juntas encostam no limite de tempo num runner lento.
  let provadas = 0, janelas = 0;
  it.each(JANELAS_4_SEMENTES)('a moita da mata some, deixa de esconder e de fazer sombra, e a rebrota a devolve (semente %i, em %i, %i)', (s, x, z) => {
    const { mapa, veg } = janelaComVegetacao(s, x, z);
    const cartoes = moitasDaMataDoRelevo(x, z, x + 80, z + 80, s);
    const moitas = moitasDaBeira(cartoes);
    for (const m of moitas.filter((p) => p.x > x + 6 && p.x < x + 74 && p.z > z + 6 && p.z < z + 74).slice(0, 4)) {
      const f = fogoDaJanela(mapa, veg, [], fogoJson);
      if (!f.acender({ x: Math.floor(m.x) - x, y: Math.floor(m.z) - z }, VERDE)) continue;
      const cena = new THREE.Group(), view = criarFogoView(cena);
      const sombra = malhaSombraMoitas(sombraDasMoitas(cartoes.filter((p) => p.x === m.x && p.z === m.z), () => 0))!;
      cena.add(sombra);
      const pos = sombra.geometry.getAttribute('position') as THREE.BufferAttribute, inteira = [...pos.array], versao = pos.version;
      rodar(f, 300, VERDE);
      const v = (): void => view.atualizar(f, 0, 1, { x: m.x, z: m.z }, () => 0);
      v();
      expect(f.capimQueimado((Math.floor(m.z) - z) * 80 + Math.floor(m.x) - x)).toBe(1);
      // Algum cartão da sombra tem de sair do lugar.
      expect([...pos.array]).not.toEqual(inteira);
      expect(plantaQueimada(f, m)).toBe(true);
      // A planta segue na lista da janela (`abrigoDePlantasEm` a daria como abrigo).
      expect(abrigoDePlantasEm(moitas, m.x, m.z)).toBe(1);
      expect(abrigoDePlantasDePe([m], f, m.x, m.z)).toBe(0);
      // Cada cartão da sombra some com o capim do pé dele, como o cartão desenhado; o do meio da mancha, sempre.
      let sumiram = 0;
      for (let o = 0; o < inteira.length; o += 12) {
        const meio = (k: number): number => (inteira[o + k] + inteira[o + 3 + k] + inteira[o + 6 + k] + inteira[o + 9 + k]) / 4;
        const some = f.capimQueimadoEm(meio(0), meio(2)) > 0.5, q = [...pos.array.slice(o, o + 12)];
        if (some) for (let k = 3; k < 12; k++) expect(q[k]).toBe(q[k % 3]);
        else expect(q).toEqual(inteira.slice(o, o + 12));
        if (some) sumiram++;
      }
      expect(sumiram).toBeGreaterThan(inteira.length / 12 / 3);
      expect(pos.version).toBe(versao + 1);
      // Parada, os cartões não são relidos.
      const conta = vi.spyOn(f, 'capimQueimadoEm');
      v();
      expect(conta).not.toHaveBeenCalled();
      conta.mockRestore();
      expect(pos.version).toBe(versao + 1);
      rebrotar(f, 3);
      v();
      expect(abrigoDePlantasDePe([m], f, m.x, m.z)).toBe(1);
      expect([...pos.array]).toEqual(inteira);
      provadas++;
    }
    expect(++janelas).toBeLessThanOrEqual(JANELAS_4_SEMENTES.length);
  });

  it('a prova acima pegou moitas bastantes nas quatro janelas', () => {
    expect(janelas).toBe(JANELAS_4_SEMENTES.length);
    expect(provadas).toBeGreaterThan(6);
  });

  it.each(SEMENTES)('o arbusto, o sub-bosque e a samambaia vão com o arbusto da célula; a vizinha de pé segue escondendo (semente %i)', (s) => {
    for (const especie of Object.keys(ABRIGA).filter((e) => ABRIGA[e] && e !== 'moita_beira')) {
      const f = new Fogo(13, 13, [s % 50, 3], s, fogoJson), [ox, oz] = f.origem;
      for (const x of [2, 10]) f.definirCelula({ x, y: 6 }, fichaDaCelula('floresta', null, true, fogoJson));
      const planta = (x: number): PlantaChao => ({ x: ox + x + 0.4, z: oz + 6.6, raio: 0.7, especie });
      const plantas = [planta(2), planta(10)];
      const esconde = (p: PlantaChao): boolean => abrigoDePlantasDePe(plantas, f, p.x, p.z) >= 0.5;
      expect(plantas.map(esconde)).toEqual([true, true]);
      f.acender({ x: 2, y: 6 }, VERDE);
      rodar(f, 100, VERDE);
      expect(plantas.map(esconde), especie).toEqual([false, true]);
      // O capim volta antes; o arbusto, só depois.
      rebrotar(f, 2);
      expect(plantas.map(esconde), especie).toEqual([false, true]);
      rebrotar(f, 8);
      expect(plantas.map(esconde), especie).toEqual([true, true]);
    }
  });

  it.each(SEMENTES)('o junco queimado não esconde, o de fora da queima sim, e volta com o capim (semente %i)', (s) => {
    const f = queimada(s), pe = { x: f.origem[0] + 6.5, z: f.origem[1] + 6.5 }, longe = { x: f.origem[0] - 3, z: pe.z };
    expect([juncoDePe(pe, f), juncoDePe(longe, f), juncoDePe(pe, null), juncoDePe(null, f)]).toEqual([null, longe, pe, null]);
    rebrotar(f, 3);
    expect(juncoDePe(pe, f)).toBe(pe);
  });

  it('a consulta única de esconder-se do jogo passa pelo fogo', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    const corpo = main.slice(main.indexOf('function abrigoParaEsconder('));
    expect(corpo.slice(0, corpo.indexOf('\n}'))).toMatch(/jogo\.fogo\.abrigo\([^\n]*, x, z\)[^}]*mundoMicro\.junco\(x, z, 1\.2\)/);
    // O junco queimado sai da busca de todos (ela, o peixe e o sapo), e o vizinho de pé ainda vale.
    expect(main).toMatch(/junco: [^\n]*juncoMaisPerto\([^\n]*jogo\.fogo\.juncoDePe\(p\)/);
    // Nem a planta queimada conta como lugar de abrigo.
    expect(main).toMatch(/const abrigosDePe = [^\n]*jogo\.fogo\.dePe\(p\)/);
  });

  it.each(SEMENTES)('a conta do capim no ponto é a que o desenho lê da textura (semente %i)', async (s) => {
    const { UNIFORMES_QUEIMA } = await import('../src/queima_grama');
    const f = new Fogo(13, 13, [s % 50, 3], s, fogoJson);
    for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) f.definirCelula({ x, y }, fichaDaCelula('campo', null, false, fogoJson));
    f.acender({ x: 6, y: 6 }, VERDE);
    rodar(f, 40, VERDE);
    mostrar(f);
    const { data } = UNIFORMES_QUEIMA.tQueima.value.image as { data: Uint8Array };
    const em = (x: number, z: number): number => data[(Math.min(12, Math.max(0, z)) * 13 + Math.min(12, Math.max(0, x))) * 4] / 255;
    for (let k = 0; k < 400; k++) {
      const x = (k * 0.618 * 13) % 13, z = (k * 0.414 * 13) % 13;
      const px = x - 0.5, pz = z - 0.5, i = Math.floor(px), j = Math.floor(pz), a = px - i, b = pz - j;
      const lido = (em(i, j) * (1 - a) + em(i + 1, j) * a) * (1 - b) + (em(i, j + 1) * (1 - a) + em(i + 1, j + 1) * a) * b;
      expect(f.capimQueimadoEm(f.origem[0] + x, f.origem[1] + z)).toBeCloseTo(lido, 2);
    }
    expect(f.capimQueimadoEm(f.origem[0] - 1, f.origem[1] + 6)).toBe(0);
  });
});
