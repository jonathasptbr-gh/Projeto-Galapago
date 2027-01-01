/** O chão da margem e o fundo são um terreno só: a cor de fora segue água adentro e vira o fundo aos poucos (operador). */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import { materialAguaRasa } from '../src/agua_relevo_view';
import { criarChao } from '../src/chao_view';
import { criarMaterialRelevo, LAMA_BEIRA_GLSL } from '../src/relevo_view';
import { comBiomasRelevo } from '../src/terreno_relevo_view';
import { Glsl, grade, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

const g = new Glsl(LAMA_BEIRA_GLSL), RUIDOS = [0, 0.3, 0.5, 0.7, 1];
const fundo = g.funcao<number>('leitoNoFundo'), entra = g.funcao<number>('relevoLamaEntra');
const mat = new THREE.MeshLambertMaterial();
criarChao(mat, superficieJson);
comBiomasRelevo(mat);
const chao = compilar(mat).fragmentShader, casca = compilar(criarMaterialRelevo({} as never, superficieJson)).fragmentShader;
const agua = compilar(materialAguaRasa()).fragmentShader;

describe('o chão da margem segue no fundo', () => {
  it('na linha da água é o chão de fora, a 1,2 u é só fundo, e no meio nada salta', () => {
    for (const [largo, fino] of grade(RUIDOS, RUIDOS)) {
      expect(fundo(0, largo, fino)).toBeLessThan(0.001);
      expect(fundo(1.2, largo, fino)).toBe(1);
      // No meio do riacho de ~1,4 u de largura o fundo já aparece.
      expect(fundo(0.7, 0.5, 0.5)).toBeGreaterThan(0.9);
      for (let d = 0; d < 1.5; d += 0.05) {
        const passo = fundo(d + 0.05, largo, fino) - fundo(d, largo, fino);
        expect(passo).toBeGreaterThanOrEqual(0);
        expect(passo, `a ${d.toFixed(2)} u`).toBeLessThan(0.2);
      }
    }
  });

  it('a casca de lama acaba onde o chão embaixo ainda é o da margem', () => {
    for (const mancha of RUIDOS) {
      expect(entra(1, mancha)).toBe(1);
      for (let d = 0; d < 1; d += 0.02) if (entra(1 + d / 2, mancha) > 0) expect(fundo(d, 0.5, 0.5), `a ${d.toFixed(2)} u`).toBeLessThan(0.08);
    }
  });

  it('o chão mistura as duas cores por essa passagem, e a terra se calcula até o fim dela', () => {
    expect(chao).toContain('noFundo = leitoNoFundo(dAguaBruta + bvMedio, rb1, rb2);');
    expect(chao).toContain('corBioma = mix(corBioma, corLeito, noFundo);');
    expect(chao).toMatch(/float terraAqui = 1\.0 - noFundo\b/);
  });

  it('onde a casca de lama aparece, a areia embaixo já cedeu; sem lama, a praia fica inteira', () => {
    const cede = g.funcao<number>('areiaCede'), lama = g.funcao<number>('lamaBordaBeira');
    expect(chao).toContain('(1.0 - areiaCede(distTerra, hAgua, vMargemAgua.y, sp.g, mancha, lamaBorda))');
    let vistos = 0;
    for (const [d, causa, mancha, borda] of grade([0, 0.3, 0.8], [0, 0.1, 0.3, 0.45, 0.6, 1], RUIDOS, [-0.4, 0, 0.4])) {
      if (causa === 0) expect(cede(d, 0, causa, 0, mancha, borda)).toBe(0);
      const ha = lama(d, 0, causa, mancha, borda);
      if (ha < 0.3) continue;
      vistos++;
      expect(cede(d, 0, causa, 0, mancha, borda) / g.funcao<number>('lamaFaixa')(d, 0, mancha, borda)).toBeGreaterThan(0.8);
    }
    expect(vistos).toBeGreaterThan(50);
    // A lama da chuva cobre também a praia sem causa. Rente à água, onde a casca para, não há areia clara ao lado dela.
    for (const umidade of [0.45, 0.6, 0.9]) expect(cede(0, 0, 0, umidade, 0.5, 0), `umidade ${umidade}`).toBe(1);
  });

  it('com o chão só úmido, longe da água ou com pouca causa de lama, a praia continua clara', () => {
    const cede = g.funcao<number>('areiaCede');
    for (const umidade of [0, 0.1, 0.25]) expect(cede(0, 0, 0, umidade, 0.5, 0), `umidade ${umidade}`).toBe(0);
    for (const d of [0.5, 1, 2]) expect(cede(d, 0, 0, 0.9, 0.5, 0), `a ${d} u`).toBe(0);
    for (const causa of [0.1, 0.2, 0.3]) expect(cede(0, 0, causa, 0, 0.5, 0), `causa ${causa}`).toBe(0);
  });

  it('sob a grama que se desfaz na lama o grão do chão fura o verde aos poucos, e longe da lama ele fica inteiro', () => {
    const comGrao = new Glsl(`uniform sampler2D tDetalhe; ${LAMA_BEIRA_GLSL} float alvo(float d, float altura, float causa) { return lamaNua(tDetalhe, vec2(0.0), d, altura, causa, 0.5, 0.0); }`);
    const alvo = comGrao.funcao<number>('alvo');
    const nua = (grao: number, d: number, causa: number, altura = 0): number => { comGrao.por({ tDetalhe: { em: () => [grao, grao, grao, 1] } }); return alvo(d, altura, causa); };
    expect(nua(0.5, 0, 0.9)).toBe(1);
    // Sem causa de lama, no alto e longe da água: verde.
    for (const grao of [0, 0.5, 1]) expect([nua(grao, 0, 0.1), nua(grao, 0, 0.9, 0.4), nua(grao, 2.2, 0.9)]).toEqual([0, 0, 0]);
    let fura = 0;
    for (let d = 0; d < 2; d += 0.05) {
      expect(nua(0.5, d + 0.05, 0.9), `a ${d.toFixed(2)} u`).toBeLessThanOrEqual(nua(0.5, d, 0.9));
      if (nua(0.8, d, 0.9) - nua(0.2, d, 0.9) > 0.5) fura++;
    }
    // Numa faixa de mais de um palmo o torrão é terra e o vão dele é verde.
    expect(fura).toBeGreaterThan(5);
    expect(chao).toContain('pisoVerde *= (1.0 - brejo) * (1.0 - lamaNua(');
  });

  it('rente à água toda lama tem a cor da beira, sem o verde do piso', () => {
    const rente = new Glsl(`float alvo(float relevoDistBeira) { ${trecho(casca, 'float relevoRente =', '\n')} return relevoRente; }`).funcao<number>('alvo');
    for (const d of [-0.4, -0.1, 0]) expect(rente(d)).toBe(1);
    for (const d of [0.5, 1, 2]) expect(rente(d)).toBe(0);
    expect(casca).toContain('mix(uRelevoCorLama, relevoCorBeira, max(relevoRente,');
    expect(casca).toContain('* (1.0 - relevoRente) * (1.0 - relevoNua)');
  });

  it('a lâmina quase não espelha o céu rente à margem; na poça e na turva, espelha como antes', () => {
    const conta = trecho(agua, 'ceuNaMargem = mix(', ';');
    const espelha = new Glsl(`float ceuNaMargem; float alvo(float dMargem, float aguaDeSempre) { ${conta}; return ceuNaMargem; }`).funcao<number>('alvo');
    expect(espelha(0, 0)).toBeLessThan(0.1);
    expect(espelha(0.5, 0)).toBe(1);
    for (const d of [0, 0.2, 0.5]) expect(espelha(d, 1)).toBe(1);
    // A água de longe, sem a linha da margem, não lê a distância dela.
    const antes = agua.slice(0, agua.indexOf('ceuNaMargem = mix('));
    expect(antes.slice(antes.lastIndexOf('#if')).match(/^#.*/gm)).toEqual(['#ifdef AGUA_PLANA', '#else']);
    // O animal refletido não some rente à margem: só o céu.
    expect(agua).toContain('fresnelRef * aguaEspelha.x * mix(ceuNaMargem, 1.0, animal.a) *');
  });
});
