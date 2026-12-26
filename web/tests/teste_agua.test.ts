/** DS46 — o TESTE DA ÁGUA, DO CHÃO E DAS COPAS: os programas menores, a chave deles e a leitura do resultado. */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { aguaEnxuta, chaveDaAgua, comLastro } from '../src/agua_enxuta';
import { luzAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { leituraDoTesteDaAgua, type GpuDoLugar } from '../src/leitura_teste_agua';
import type { ResultadoMapa } from '../src/mapa_testes_view';
import { aplicarOclusao, criarOclusao } from '../src/oclusao_view';
import { PERFIS } from '../src/qualidade';
import { linhasDoResultado } from '../src/resultado_mapa_testes';
import type { EtapaMedida } from '../src/sim/mapa_testes';
import { etapasDoJogo, etapasQuebradas, semFuro, type ContextoTesteGpu } from '../src/teste_gpu_jogo';
import { compilar, contar } from './apoio/shader';

const guardados = Object.fromEntries(['uAguaObstN', 'uAguaEpicentrosN', 'uAguaChuva'].map((n) => [n, (luzAgua as unknown as Record<string, { value: number }>)[n].value]));
afterEach(() => {
  for (const [n, v] of Object.entries(guardados)) (luzAgua as unknown as Record<string, { value: number }>)[n].value = v;
  luzAgua.uAguaBrilhoLua.value.setRGB(0, 0, 0);
});

const etapasDe = (cena: THREE.Scene) => etapasDoJogo({
  pipeline: { dpr: 1 }, cena, perfil: () => PERFIS.alta, sol: () => null, lobo: () => null, camera: () => new THREE.OrthographicCamera(),
} as unknown as ContextoTesteGpu);
const malha = (cena: THREE.Scene, nome: string, mat: THREE.Material): void => {
  const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  m.name = nome;
  cena.add(m);
};

describe('a água enxuta e o lastro', () => {
  it.each([['rio e lago', true], ['poça', false]])('%s: só sai o que está zerado, e o lastro passa do tamanho da inteira', (_, fixa) => {
    luzAgua.uAguaObstN.value = luzAgua.uAguaEpicentrosN.value = luzAgua.uAguaChuva.value = 0;
    const inteira = compilar(materialAguaRasa(undefined, { fixa })).fragmentShader, enxuta = aguaEnxuta(inteira, luzAgua);
    for (const c of ['const float uAguaChuva = 0.0;', 'const vec3 uAguaBrilhoLua = vec3(0.0);', 'const ivec2 vPedrasAgua = ivec2(0);']) expect(enxuta).toContain(c);
    luzAgua.uAguaBrilhoLua.value.setRGB(0.1, 0.1, 0.2);
    luzAgua.uAguaChuva.value = 0.5;
    const noite = aguaEnxuta(inteira, luzAgua);
    for (const u of ['uniform vec3 uAguaBrilhoLua;', 'uniform float uAguaChuva;']) expect(noite).toContain(u);
    const lastro = comLastro(enxuta);
    expect(contar(lastro, 'gLastro = fract(')).toBeGreaterThanOrEqual(480);
    for (const [a, b] of ['{}', '()']) expect(contar(lastro, a) - contar(lastro, b)).toBe(contar(inteira, a) - contar(inteira, b));
    expect(() => aguaEnxuta(inteira.replace('uniform float uAguaOlho;', ''), luzAgua)).toThrow('uAguaOlho');
  });

  it('na etapa o contato zera e cada lugar tem a sua chave; o desfazer devolve tudo', () => {
    const cena = new THREE.Scene(), rio = materialAguaRasa(undefined, { fixa: true }), poca = materialAguaRasa();
    malha(cena, 'lago_rio', rio);
    malha(cena, 'pocas_relevo', poca);
    luzAgua.uAguaObstN.value = 3;
    luzAgua.uAguaEpicentrosN.value = 2;
    const antes = [rio, poca].map((m) => [m.customProgramCacheKey(), compilar(m).fragmentShader]);
    const chaves = new Set<string>([antes[0][0]]);
    for (const id of ['agua-enxuta', 'agua-lastro']) {
      const e = etapasDe(cena).find((x) => x.id === id)!, volta = e.aplicar();
      expect([luzAgua.uAguaObstN.value, luzAgua.uAguaEpicentrosN.value]).toEqual([0, 0]);
      // O estilo do quadro refaz os números; a etapa os zera de novo.
      luzAgua.uAguaObstN.value = 3;
      e.porQuadro!();
      expect(luzAgua.uAguaObstN.value).toBe(0);
      chaves.add(rio.customProgramCacheKey());
      luzAgua.uAguaBrilhoLua.value.setRGB(0.1, 0.1, 0.1);
      chaves.add(rio.customProgramCacheKey());
      luzAgua.uAguaBrilhoLua.value.setRGB(0, 0, 0);
      for (const m of [rio, poca]) expect(compilar(m).fragmentShader.includes('uLastro')).toBe(id === 'agua-lastro');
      volta();
      expect([luzAgua.uAguaObstN.value, luzAgua.uAguaEpicentrosN.value]).toEqual([3, 2]);
      expect([rio, poca].map((m) => [m.customProgramCacheKey(), compilar(m).fragmentShader])).toEqual(antes);
    }
    // A de sempre, e a enxuta e o lastro com e sem luar.
    expect(chaves.size).toBe(5);
    expect(chaveDaAgua(luzAgua)).not.toBe(chaveDaAgua({ ...luzAgua, uAguaRefracao: { value: 1 - luzAgua.uAguaRefracao.value } }));
  });

  it('sem água nem copa com pré-passe, as etapas não existem', () => {
    const ids = etapasDe(new THREE.Scene()).map((e) => e.id);
    for (const id of ['agua-enxuta', 'agua-lastro', 'copa-sem-furo']) expect(ids).not.toContain(id);
  });
});

it('a copa sem furo perde a conta inteira e só ela', () => {
  const mat = new THREE.MeshLambertMaterial();
  aplicarOclusao(mat, criarOclusao(), 'folha');
  const f = compilar(mat).fragmentShader, sem = semFuro(f), main = sem.slice(sem.indexOf('void main'));
  expect(main).not.toContain('oclusao');
  expect(contar(f, 'discard') - contar(sem, 'discard')).toBe(2);
  for (const [a, b] of ['{}', '()']) expect(contar(sem, a)).toBe(contar(sem, b));
  expect(() => semFuro(sem)).toThrow('furo');
});

it('o programa que o aparelho recusou diz de que etapa é', () => {
  const p = (cacheKey: string, runnable?: boolean) => ({ name: 'MeshLambertMaterial', cacheKey, diagnostics: runnable === undefined ? undefined : { runnable } });
  const info = { programs: [p('a|teste:agua-enxuta|000|1-1-1,x', true), p('a|teste:agua-lastro|000|1-1-1,x', false), p('b|teste:agua-lastro|000|1-1-1,x', false), p('outro', false), p('c')] };
  expect(etapasQuebradas({ info } as never)).toEqual(['agua-lastro']);
});

describe('a leitura', () => {
  const e = (id: string, dif_ms: number, folga = 1): EtapaMedida => ({ id, rotulo: `rótulo ${id}`, dif_ms, pct: dif_ms * 2, faixa_ms: [dif_ms - folga, dif_ms + folga] });
  const agua = (estacao: string, contato: number, enxuta: number, lastro: number, mais: Partial<GpuDoLugar> = {}, folga = 1): GpuDoLugar =>
    ({ estacao, aviso: null, estado: 'fim', erros: [], relogio: [1, 1], relogio_cheio: true, resultado: { etapas: [e('agua', 30), e('agua-contato', contato, folga), e('agua-enxuta', enxuta, folga), e('agua-lastro', lastro, folga)] }, ...mais });
  const mata = (furo: number, folga = 1): GpuDoLugar => ({ estacao: 'mata', aviso: null, estado: 'fim', relogio: [1, 1], resultado: { etapas: [e('copa-sem-furo', furo, folga), e('copas', 20)] } });
  const ler = (...g: GpuDoLugar[]) => leituraDoTesteDaAgua(g, (id) => id.toUpperCase());
  const resposta = (...g: GpuDoLugar[]) => ler(...g).slice(0, 2).map((s) => s.linhas[0]);

  it('rende com 5 ms ou mais e as faixas separadas; menos de 3 não rende; no meio, repetir', () => {
    const [a, c] = ler(agua('lago', 2, 12, 2), agua('vagalumes', 2, 14, 3), mata(12));
    expect(a.linhas[0]).toBe('RESPOSTA: enxugar a água rende neste celular, no lago; os vagalumes confirmam');
    // A diferença, com a faixa mais larga que as duas permitem: 11 − 3 e 13 − 1.
    expect(a.linhas[1]).toContain('poupa 10,0 ms (de 8,0 a 12,0), 20% do quadro, além do contato');
    expect(c.linhas).toEqual(['RESPOSTA: fazer a conta só perto do furo rende neste celular, uns 8 ms', 'MATA: a copa sem furo poupa 12,0 ms (de 11,0 a 13,0), 24% do quadro']);
    expect(resposta(agua('lago', 2, 3, 2), agua('vagalumes', 2, 3, 2), mata(1))).toEqual(['RESPOSTA: enxugar a água não rende neste celular; os vagalumes confirmam', 'RESPOSTA: fazer a conta só perto do furo não rende neste celular']);
    for (const x of [3, 4.9]) for (const r of resposta(agua('lago', 0, x, 0), agua('vagalumes', 0, x, 0), mata(x))) expect(r).toContain('Repetir');
    // Grande, mas com as faixas se cruzando; e pequena, com faixa que chega aos 5.
    for (const x of [9, 1]) for (const r of resposta(agua('lago', 0, x, 0, {}, 5), agua('vagalumes', 0, x, 0), mata(x, 10))) expect(r).toContain('Repetir');
  });

  it('o lago decide: os vagalumes só confirmam ou derrubam', () => {
    expect(resposta(agua('lago', 0, 9, 0), agua('vagalumes', 0, 4, 0))[0]).toContain('não confirmam nem negam');
    expect(resposta(agua('lago', 0, 9, 0))[0]).toContain('não confirmam nem negam');
    expect(resposta(agua('lago', 0, 9, 0), agua('vagalumes', 0, 0, 0))[0]).toContain('discordam');
    expect(resposta(agua('vagalumes', 0, 9, 0))[0]).toContain('não foi medido');
  });

  it('com o relógio baixo os ms são maiores: só rende o que passa da régua no pleno', () => {
    expect(resposta(agua('lago', 0, 7, 0, { relogio: [1, 0.6], relogio_cheio: false }))[0]).toContain('Repetir');
    expect(resposta(agua('lago', 0, 7, 0, { relogio: [null, 0.8] }))[0]).toContain('rende neste celular');
  });

  it('o lastro só sugere a causa', () => {
    const causa = (lastro: number, folga?: number) => ler(agua('lago', 2, 14, lastro, {}, folga))[0].linhas[2];
    expect(causa(3)).toContain('combina com o tamanho');
    expect(causa(13)).toContain('não é o tamanho');
    expect(causa(8)).toContain('só parte da causa');
    expect(causa(-3)).toContain('pesa por si');
    expect(causa(6)).toContain('não deixou clara');
    expect(causa(8, 4)).toContain('não deixou clara');
  });

  it('medida que não vale não vira resposta: cena errada, sem tempo, programa recusado ou não pronto, parada no meio', () => {
    const casos: [Partial<GpuDoLugar>, string][] = [
      [{ aviso: 'ela ficou a 5 m do lugar' }, 'cena errada em LAGO'],
      [{ nao_medidas: ['agua-enxuta'], resultado: { etapas: [e('agua-contato', 2)] } }, 'não deu tempo em LAGO: a água enxuta'],
      [{ etapas_quebradas: ['agua-enxuta'] }, 'recusou o programa em LAGO, medida descartada: a água enxuta'],
      [{ erros: ['rótulo agua-enxuta: programa não ficou pronto em 20000 ms (medido assim mesmo)'] }, 'programa não ficou pronto'],
      [{ estado: 'interrompido', motivo: 'cancelado', resultado: { etapas: [e('agua-contato', 2), e('agua-enxuta', 12)] } }, 'parado no meio em LAGO: cancelado'],
    ];
    for (const [mais, aviso] of casos) {
      const s = ler(agua('lago', 2, 12, 2, mais));
      expect(s[0].linhas[0], aviso).toContain('não foi medido');
      expect(s.find((x) => x.titulo === 'AVISOS')!.linhas.join('\n')).toContain(aviso);
    }
    // O lastro recusado não derruba a resposta da enxuta.
    expect(ler(agua('lago', 2, 12, 2, { etapas_quebradas: ['agua-lastro'] }))[0].linhas.join()).toMatch(/rende neste celular.*sem pista da causa/s);
    expect(ler()).toHaveLength(3);
  });

  it('a tela do resultado usa a leitura, com o nome de cada lugar', () => {
    const r = { roteiro: 'agua', estado: 'fim', gpu: [agua('lago', 2, 12, 2)], estacoes: [{ id: 'lago', rotulo: 'LAGO COM VITÓRIA-RÉGIA' }], do_pior_ao_melhor: [], mais_caras: [], calor: null, corrida: null } as unknown as ResultadoMapa;
    const tudo = linhasDoResultado(r).flatMap((s) => [s.titulo, ...s.linhas]).join('\n');
    expect(tudo).toContain('LAGO COM VITÓRIA-RÉGIA: a água inteira, 30,0 ms (de 29,0 a 31,0), 60% do quadro');
    expect(tudo).not.toContain('DO PIOR AO MELHOR');
  });
});
