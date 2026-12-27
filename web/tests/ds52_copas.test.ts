/**
 * DS52 — o medidor das copas: um peso posto na tela e outro na sombra saem cada um no seu lugar, com o da sombra
 * na fração em que o jogo a refaz. O caminho é o do aparelho (`TesteGpuJogo`, as etapas de verdade e `oQuePesa`),
 * com um relógio de mentira que anda o que cada desenho custa.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import cfgJson from '../../dados/mapa_testes.json';
import { espelho } from '../src/agua_espelho';
import { opcoesDaGpu } from '../src/mapa_testes_view';
import { PERFIS } from '../src/qualidade';
import { oQuePesa, type EtapaMedida, type Peso } from '../src/sim/mapa_testes';
import { GUARDAR_BLOCOS } from '../src/sombra_juntas';
import { TesteGpuJogo, type ContextoTesteGpu } from '../src/teste_gpu_jogo';

const ETAPAS = cfgJson.versoes.limites.limites.gpu.etapas;

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** O que cada desenho custa (ms): a folha na tela e no mapa de sombra, a grama que ela cobre e o resto. */
interface Custo { tela: number; sombra: number; grama: number }

function medir({ tela, sombra, grama }: Custo, refeita: number | null, ids: readonly string[] = ['copas-tela', 'sombra-copas']): { pesa: Peso[]; copas: THREE.Mesh[]; passeVolta: boolean } {
  let agora = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => agora);
  const ouvinte = { addEventListener: () => {}, innerWidth: 360, innerHeight: 640, visibilityState: 'visible' };
  vi.stubGlobal('window', ouvinte);
  vi.stubGlobal('document', { ...ouvinte, getElementById: () => null });
  const cena = new THREE.Scene(), malha = (name: string, visivel = true): THREE.Mesh => {
    const m = new THREE.Mesh();
    m.name = name;
    m.castShadow = true;
    m.visible = visivel;
    cena.add(m);
    return m;
  };
  const copas = [malha('flora:Folhas_Mata_0'), malha('flora:Folhas_Salgueiro_0')], apagada = malha('flora:Folhas_Mata_1', false);
  malha('flora:Troncos_Mata_0');
  const camera = new THREE.OrthographicCamera();
  const naTela = (): THREE.Mesh[] => [...copas, apagada].filter((o) => o.visible);
  const render = (): void => { agora += sombra * naTela().filter((o) => o.castShadow).length / 2; };
  const shadowMap = { autoUpdate: true, needsUpdate: false, render };
  const renderer = { domElement: ouvinte, shadowMap, info: { programs: [] }, getContext: () => ({ readPixels: () => {} }) };
  const pipeline = {
    renderer, dpr: 1, uniforms: { uBrumaForca: { value: 0 } },
    // Como no three: a lista da tela se fecha antes do passe de sombra e se desenha depois dele.
    render: () => {
      const lista = naTela();
      shadowMap.render();
      agora += 10 + (tela * lista.length) / 2 + (lista.length ? 0 : grama);
    },
  };
  const teste = new TesteGpuJogo({
    pipeline, cena, camera: () => camera, perfil: () => PERFIS.alta, sol: () => null, lobo: () => null,
    prepararQuadro: () => {}, invalidarSombra: () => {}, estavel: () => true, aoTerminar: () => {}, dadosRegistro: () => ({}),
  } as unknown as ContextoTesteGpu);
  const { cada, comoGirando } = espelho, guardar = GUARDAR_BLOCOS.value;
  try {
    teste.iniciar({ ...opcoesDaGpu({ teto_s: 20 }), cargas: 0 }, ids);
    for (let k = 0; k < 2000 && teste.ativo; k++) teste.quadro(agora);
    expect(teste.teste.estado).toBe('fim');
  } finally {
    Object.assign(espelho, { cada, comoGirando });
    GUARDAR_BLOCOS.value = guardar;
  }
  expect(apagada.visible).toBe(false);
  return { pesa: oQuePesa(teste.teste.resultado!.etapas as EtapaMedida[], refeita), copas, passeVolta: shadowMap.render === render };
}

describe('DS52 — o peso das copas', () => {
  it('o peso posto na tela sai na tela, o posto na sombra sai na sombra, descontado; e a cena volta', () => {
    const { pesa, copas, passeVolta } = medir({ tela: 3, sombra: 4, grama: 0 }, 0.125);
    expect(pesa).toEqual([expect.objectContaining({ id: 'copas', tela_ms: 3, sombra_ms: 0.5, ms: 3.5, por_redesenho_ms: 4 })]);
    expect(pesa[0].pct).toBeCloseTo((100 * 3.5) / 17, 0);
    expect(copas.every((o) => o.visible && o.castShadow)).toBe(true);
    expect(passeVolta).toBe(true);
  });

  it('um peso a mais num lado não aparece no outro', () => {
    const base = medir({ tela: 3, sombra: 4, grama: 0 }, 0.5).pesa[0];
    expect(medir({ tela: 5, sombra: 4, grama: 0 }, 0.5).pesa[0]).toMatchObject({ tela_ms: 5, sombra_ms: base.sombra_ms });
    expect(medir({ tela: 3, sombra: 8, grama: 0 }, 0.5).pesa[0]).toMatchObject({ tela_ms: base.tela_ms, sombra_ms: 4 });
  });

  it('a grama que aparece sem a folha desconta do peso dela na tela: o número é o mínimo', () => {
    expect(medir({ tela: 3, sombra: 4, grama: 1 }, 0.5).pesa[0]).toMatchObject({ tela_ms: 2, sombra_ms: 2 });
  });

  it('sem uma das partes, só a outra conta; e sem saber a fração, o redesenho inteiro', () => {
    expect(medir({ tela: 3, sombra: 0, grama: 0 }, 0.5).pesa[0]).toMatchObject({ ms: 3, tela_ms: 3, sombra_ms: null });
    expect(medir({ tela: 0, sombra: 4, grama: 0 }, 0.5).pesa[0]).toMatchObject({ ms: 2, tela_ms: null, sombra_ms: 2 });
    expect(medir({ tela: 3, sombra: 4, grama: 0 }, null).pesa[0]).toMatchObject({ ms: 7, tela_ms: 3, sombra_ms: 4 });
    expect(medir({ tela: 3, sombra: 4, grama: 0 }, 0).pesa[0]).toMatchObject({ ms: 3, tela_ms: 3, sombra_ms: 0 });
    // Só os ms arredondam, no fim: duas partes pequenas não somem.
    const e = (id: string, dif_ms: number): EtapaMedida => ({ id, rotulo: id, dif_ms, pct: dif_ms, faixa_ms: [0.01, 9] });
    expect(oQuePesa([e('copas-tela', 0.04), e('sombra-copas', 0.08)], 0.5)[0]).toMatchObject({ ms: 0.1, tela_ms: 0, sombra_ms: 0 });
  });

  it('no roteiro, onde a copa pesa as duas partes vão juntas e antes do resto, e a que mistura as duas não vai', () => {
    const com = Object.entries(ETAPAS).filter(([, e]) => e.some((x) => x.includes('copas')));
    expect(com.map(([id]) => id)).toEqual(['e-sombra', 'e-copas', 'e-fogo', 'e-tudo']);
    for (const [id, e] of com) {
      expect(e, id).not.toContain('copas');
      expect(e.indexOf('sombra-copas') - e.indexOf('copas-tela'), id).toBe(1);
      expect(e.indexOf('copas-tela'), id).toBeLessThan(2);
    }
  });
});
