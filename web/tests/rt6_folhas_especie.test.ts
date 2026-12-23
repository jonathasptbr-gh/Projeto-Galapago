/**
 * RT6 (R35) — a folha de cada espécie no inverno: a perene fica verde, a
 * semiperene rareia, a caduca fica nua e a faia e o carvalho novos seguram
 * folha seca; copa em pé, caída, sombra, folha no ar e abrigo leem a mesma regra.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import floraJson from '../public/data/flora.json';
import floraF1 from '../public/data/flora_f1.json';
import camera3dJson from '../../dados/camera3d.json';
import folhagemJson from '../../dados/folhagem.json';
import particulasJson from '../../dados/particulas.json';
import {
  ABRIGO_DOS_GALHOS, FOLHAGENS, FOLHA_POR_ESPECIE, coberturaDaFolha, folhaCaida, folhaNaCopa, folhagemDaArvore, folhagemDaMalha, varianteEm,
} from '../src/sim/folhas_especie';
import { desfolhaGradual } from '../src/sim/folhagem';
import { soltaFolha } from '../src/sim/folhas_queda';
import { atualizarFolhagem, criarFolhagem } from '../src/folhagem_view';
import { copaDaCaida, copaDaMalha, criarMateriaisFlora } from '../src/flora_detalhada';
import { nomeDaCopaCaida } from '../src/sim/copa_deitada';
import { ESCALA_ARVORE } from '../src/sim/flora_plano';
import { pesoDaCopa, SoltasNoVento } from '../src/sim/ar_vento';
import { guardarVigiados, vigiadosMudaram } from '../src/sombra_cache';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import { Particulas } from '../src/particulas_view';
import { ESPECIES_F1 } from '../src/sim/mapa/flora_f1';
import { copasDaJanela, copasDeBuffer, copasParaParticulas } from '../src/sim/mapa/estatico_janela';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacaoDaJanela } from '../src/mundo_chunks';
import { compilar } from './apoio/shader';

const INVERNO = 0.85, VERAO = 0.4, OUTONO = 0.62;
const da = (malha: string) => folhagemDaMalha(`Folhas_${malha}`);

afterEach(() => { FOLHA_POR_ESPECIE.ligada = true; });

describe('a tabela das espécies', () => {
  const malhas = [...Object.keys(floraJson.meshes), ...Object.keys(floraF1.meshes)].filter((n) => /^Folhas_[A-Z][a-z]+_\d+$/.test(n));

  it('toda copa do asset tem a linha dela, e cada linha uma malha (ou vale para todas as variantes)', () => {
    const variantes = new Map<string, number>();
    for (const m of malhas) {
      const [, e] = m.split('_');
      variantes.set(e.toLowerCase(), (variantes.get(e.toLowerCase()) ?? 0) + 1);
      expect(da(`${e}_0`).especie, m).toBe(e.toLowerCase());
    }
    for (const [especie, n] of variantes) expect([1, n], especie).toContain(FOLHAGENS.filter((f) => f.especie === especie).length);
    for (const e of ESPECIES_F1) expect(FOLHAGENS.some((f) => f.especie === e), e).toBe(true);
    FOLHAGENS.forEach((f, i) => expect(f.indice).toBe(i));
  });

  it('a perene não tem folha que cai; a que solta tem as duas cores da folha seca', () => {
    for (const f of FOLHAGENS) expect(f.seca.length, f.nome).toBe(f.folha === 'perene' ? 0 : 2);
  });
});

describe('o inverno', () => {
  it('perene cheia, semiperene rala, caduca adulta nua; no verão todas cheias', () => {
    for (const f of FOLHAGENS) {
      expect(folhaNaCopa(f, 1.2, VERAO), f.nome).toBe(1);
      const n = folhaNaCopa(f, 1.2, INVERNO);
      if (f.folha === 'perene') expect(n, f.nome).toBe(1);
      else if (f.folha === 'caduca') expect(n, f.nome).toBe(0);
      else { expect(n, f.nome).toBeGreaterThan(0.3); expect(n, f.nome).toBeLessThan(0.7); }
    }
    expect(new Set(FOLHAGENS.map((f) => f.folha)).size).toBe(3);
  });

  it('a faia e o carvalho novos seguram folha seca, os outros não; todos trocam na primavera', () => {
    for (const f of FOLHAGENS.filter((g) => g.folha === 'caduca')) {
      const nova = folhaNaCopa(f, 0.6, INVERNO);
      if (['Faia', 'Carvalho-roble'].includes(f.nome)) expect(nova).toBeGreaterThan(0.3);
      else expect(nova, f.nome).toBe(0);
      expect(folhaNaCopa(f, 0.6, 0.1)).toBe(1);
    }
  });

  it('o salgueiro perde a folha depois dos outros', () => {
    expect(folhaCaida(da('Salgueiro_0'), OUTONO)).toBeLessThan(folhaCaida(da('Tilia_0'), OUTONO) / 2);
  });

  it('desligado, é a regra de antes: só a conífera guarda a folha', () => {
    FOLHA_POR_ESPECIE.ligada = false;
    for (const f of FOLHAGENS) for (const t of [0.04, VERAO, OUTONO, INVERNO]) {
      expect(folhaCaida(f, t), f.nome).toBe(f.especie === 'conifera' ? 0 : desfolhaGradual(t));
      expect(folhaNaCopa(f, 0.6, t)).toBe(1 - folhaCaida(f, t));
      expect(coberturaDaFolha(f, 0.6, t), 'o abrigo de antes não olhava a folha').toBe(1);
    }
  });
});

describe('o desenho lê a tabela', () => {
  const montar = () => {
    const folhagem = criarFolhagem(folhagemJson);
    const m = criarMateriaisFlora({
      wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.4 } },
      folhagem, oclusao: criarOclusao(camera3dJson), chao: {} as ChaoUniforms,
    });
    const em = (ano: number): void => atualizarFolhagem(folhagem, Math.floor(ano * 4), null, 0, 0, new THREE.Vector3(0, 1, 0), new THREE.Color(1, 1, 1), ano);
    return { m, em };
  };

  it('copa em pé, deitada e sombra de cada espécie com a mesma queda, no mesmo programa', () => {
    const { m, em } = montar();
    em(INVERNO);
    for (const f of FOLHAGENS) {
      const c = m.copas[f.indice];
      for (const mat of [c.t3, c.deitadaT3]) expect(compilar(mat).uniforms.uQuedaT3.value, f.nome).toBe(f.cai);
      // Sem cartões a copa cai inteira ou não cai: a semiperene fica.
      for (const mat of [c.estilo, c.deitadaEstilo]) expect(compilar(mat).uniforms.uQueda.value, f.nome).toBe(f.folha === 'caduca' ? 1 : 0);
      const st3 = compilar(c.sombraT3, THREE.ShaderLib.depth), se = compilar(c.sombraEstilo, THREE.ShaderLib.depth), t3 = compilar(c.t3), estilo = compilar(c.estilo);
      expect(st3.uniforms.uQuedaT3).toBe(t3.uniforms.uQuedaT3);
      expect(se.uniforms.uQueda).toBe(estilo.uniforms.uQueda);
      for (const s of [st3, se]) expect(s.uniforms.uRetem).toBe(t3.uniforms.uRetem);
      if (f.especie !== 'salgueiro') expect(c.t3.customProgramCacheKey()).toBe(m.copas[0].t3.customProgramCacheKey());
    }
  });

  it('a perene segue verde e escurece no inverno; desligado, volta à queda e às cores de todas', () => {
    const { m, em } = montar();
    const u = (malha: string) => compilar(copaDaMalha(m, malha).t3).uniforms as unknown as { uCopaA: { value: THREE.Vector3 }; uMistura: { value: number }; uQuedaT3: { value: number }; uRetem: { value: THREE.Vector2 } };
    em(VERAO);
    const verao = u('Folhas_Carvalho_1').uCopaA.value.clone();
    em(INVERNO);
    const azinheira = u('Folhas_Carvalho_1');
    expect(azinheira.uCopaA.value.y).toBeGreaterThan(azinheira.uCopaA.value.x);
    expect(azinheira.uCopaA.value.length()).toBeLessThan(verao.length());
    FOLHA_POR_ESPECIE.ligada = false;
    em(INVERNO);
    expect(azinheira.uQuedaT3.value).toBe(1);
    expect(azinheira.uCopaA.value.toArray()).toEqual(folhagemJson.estacoes[3].cor_a);
    expect(u('Folhas_Mata_0').uRetem.value.x).toBe(0);
    expect(u('Folhas_Conifera_0').uMistura.value).toBe(0);
  });

  it('a árvore nova é a de escala menor que a da espécie, na sombra e no desenho', () => {
    const { m } = montar();
    for (const f of FOLHAGENS) {
      const c = m.copas[f.indice];
      for (const s of [compilar(c.t3), compilar(c.estilo), compilar(c.sombraT3, THREE.ShaderLib.depth), compilar(c.sombraEstilo, THREE.ShaderLib.depth)]) {
        expect(s.vertexShader).toContain('queda * (1.0 - uRetem.x * (1.0 - smoothstep(0.70, 1.05, length(inst[1].xyz) * uRetem.y)))');
        expect((s.uniforms.uRetem.value as THREE.Vector2).toArray()).toEqual([f.retemNova, 1 / ESCALA_ARVORE[f.especie as keyof typeof ESCALA_ARVORE]]);
      }
    }
  });

  it('na virada nenhuma perene passa pela cor do outono das outras', () => {
    const { m, em } = montar();
    for (let ano = 0; ano < 1; ano += 0.004) {
      em(ano);
      for (const f of FOLHAGENS.filter((e) => e.folha === 'perene')) {
        const c = (compilar(m.copas[f.indice].t3).uniforms.uCopaA.value as THREE.Vector3);
        expect(c.x, `${f.nome} em ${ano.toFixed(3)}`).toBeLessThan(c.y);
      }
    }
  });

  it('a copa caída veste a espécie dela, e a queda de cada uma refaz a sombra guardada', () => {
    const { m, em } = montar();
    for (const f of FOLHAGENS) {
      const malha = `Folhas_${f.especie[0].toUpperCase()}${f.especie.slice(1)}_${f.variante}`;
      expect(copaDaCaida(m, nomeDaCopaCaida('folhosa', malha), true), malha).toBe(m.copas[f.indice].deitadaT3);
      expect(copaDaCaida(m, nomeDaCopaCaida('folhosa', malha), false), malha).toBe(m.copas[f.indice].deitadaEstilo);
    }
    em(VERAO);
    for (const c of m.copas) {
      guardarVigiados();
      expect(vigiadosMudaram()).toBe(false);
      compilar(c.t3).uniforms.uQuedaT3.value = 0.5;
      expect(vigiadosMudaram()).toBe(true);
    }
  });
});

describe('a folha no ar', () => {
  const copa = (f: { indice: number }) => ({ x: 0, z: 0, raio: 3, topo: 6, chao: 0, porte: 1.2, folhagem: f.indice });
  it('sai na quantidade e, no outono, na cor da espécie', () => {
    const cheia = pesoDaCopa(copa(da('Tilia_0')));
    for (const f of FOLHAGENS) {
      expect(pesoDaCopa(copa(f)), f.nome).toBeCloseTo(cheia * f.cai, 6);
      if (!f.cai) continue;
      const s = new SoltasNoVento([[[0, 0, 1]], [[0, 0, 1]], [[0, 0, 1]], []], [[[0, 1, 0]], [[0, 1, 0]], [[0, 1, 0]], [[0, 1, 0]]], 1);
      const calmo = { base: 0.6, bandas: new Float32Array(16), dir: { x: 1, z: 0 }, sopro: new Float32Array(8) };
      s.atualizar({ dt: 1 / 30, foco: { x: 0, y: 0, z: 0 }, vento: calmo as never, intensidade: 0.5, posicaoEstacao: 2.5, copas: [copa(f)] }, () => null, () => 0);
      const igual = (cor: readonly number[], de: readonly number[]): boolean => de.every((v, k) => Math.abs(v - cor[k]) < 1e-6);
      const outono = s.pecaDoRolo(2, 0, 0, 0.3), verao = s.pecaDoRolo(1, 0, 0, 0.3);
      expect(outono.grama).toBe(false);
      expect(f.seca.some((c) => igual(outono.cor, c)), `${f.nome} seca`).toBe(true);
      expect(igual(verao.cor, [0, 0, 1]), `${f.nome} no verão`).toBe(true);
    }
  });
});

describe('a mata de verdade', () => {
  // Só a textura da folha usa canvas; sem contexto 2D ela fica em branco.
  beforeAll(() => { vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) }); });
  afterAll(() => { vi.unstubAllGlobals(); });

  it.each([42, 777, 1234])('semente %i: a copa leva a espécie da malha desenhada, o Worker a mesma, e o abrigo cai com a folha', (semente) => {
    const mapa = gerarJanela(0, 0, semente);
    const veg = gerarVegetacaoDaJanela(mapa);
    const copas = copasParaParticulas(veg);
    veg.arvores.forEach((a, i) => {
      const f = FOLHAGENS[copas[i].folhagem];
      expect(f).toBe(folhagemDaArvore(a));
      expect(f.especie).toBe(a.especieF1 ?? a.especie);
      if (FOLHAGENS.filter((g) => g.especie === f.especie).length === 2) expect(f.variante).toBe(varianteEm(a.x, a.z, 2));
    });
    expect(copasDeBuffer(copasDaJanela(mapa, veg)).map((c) => c.folhagem)).toEqual(copas.map((c) => c.folhagem));
    expect(new Set(copas.map((c) => FOLHAGENS[c.folhagem].folha)).size).toBeGreaterThan(1);

    const p = new Particulas(new THREE.Scene(), particulasJson as never);
    p.definirModo('desligado');
    p.definirCopas(copas);
    const clima = { chuva: 0, neve: 0, vento: 0.5, temperatura: 5 };
    const em = (ano: number): void => p.atualizar(0.1, { diaNoAno: ano * 112, diasPorAno: 112, hora: 0, posicaoEstacao: ano * 4 } as never, clima as never, new THREE.Vector3(), { x: 1, y: 0, forca: 0.4 }, new THREE.Color(1, 1, 1));
    em(VERAO);
    for (const c of copas) expect(p.coberturaEm(c.x, c.z)).toBeCloseTo(1, 5);
    // A mesma pergunta no mesmo ponto: a data e o botão mudam a resposta com a criatura parada.
    const nua = copas.find((c) => FOLHAGENS[c.folhagem].folha === 'caduca' && copas.every((o) => o === c || Math.hypot(o.x - c.x, o.z - c.z) > o.raio))!;
    const parada = (): number => p.coberturaEm(nua.x, nua.z);
    expect(parada()).toBeCloseTo(1, 5);
    em(INVERNO);
    expect(parada()).toBeLessThan(0.99);
    FOLHA_POR_ESPECIE.ligada = false;
    em(INVERNO);
    expect(parada()).toBeCloseTo(1, 5);
    FOLHA_POR_ESPECIE.ligada = true;
    em(INVERNO);
    for (const c of copas) {
      expect(p.coberturaEm(c.x, c.z)).toBeGreaterThanOrEqual(coberturaDaFolha(FOLHAGENS[c.folhagem], c.porte, INVERNO) - 1e-9);
      expect(p.coberturaEm(c.x, c.z)).toBeLessThanOrEqual(1);
    }
    expect(Math.min(...copas.map((c) => p.coberturaEm(c.x, c.z)))).toBeLessThan(0.7);
    for (const c of copas.filter((k) => k.porte > 1.1).slice(0, 12)) {
      const f = FOLHAGENS[c.folhagem];
      expect(p.mataEm(c.x, c.z)).toBeCloseTo(1, 5);
      expect(coberturaDaFolha(f, c.porte, INVERNO)).toBeCloseTo(f.folha === 'perene' ? 1 : f.folha === 'caduca' ? ABRIGO_DOS_GALHOS : 1 - f.cai * (1 - ABRIGO_DOS_GALHOS), 5);
      expect(soltaFolha(c)).toBeCloseTo(f.cai, 5);
    }
  });
});
