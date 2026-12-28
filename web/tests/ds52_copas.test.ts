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
import { sorteio } from '../src/sim/rng';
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
    // O quadro do jogo: o resto (10), a tela e a sombra na fração em que ela se refaz.
    expect(pesa[0].pct).toBeCloseTo((100 * 3.5) / 13.5, 0);
    expect(copas.every((o) => o.visible && o.castShadow)).toBe(true);
    expect(passeVolta).toBe(true);
  });

  it('um peso a mais num lado não aparece no outro', () => {
    const base = medir({ tela: 3, sombra: 4, grama: 0 }, 0.5).pesa[0];
    expect(medir({ tela: 5, sombra: 4, grama: 0 }, 0.5).pesa[0]).toMatchObject({ tela_ms: 5, sombra_ms: base.sombra_ms });
    expect(medir({ tela: 3, sombra: 8, grama: 0 }, 0.5).pesa[0]).toMatchObject({ tela_ms: base.tela_ms, sombra_ms: 4 });
  });

  it('a grama que aparece sem a folha desconta do peso dela na tela', () => {
    expect(medir({ tela: 3, sombra: 4, grama: 1 }, 0.5).pesa[0]).toMatchObject({ tela_ms: 2, sombra_ms: 2 });
  });

  it('sem uma das partes, só a outra conta; e sem saber a fração, o redesenho inteiro', () => {
    expect(medir({ tela: 3, sombra: 0, grama: 0 }, 0.5).pesa[0]).toMatchObject({ ms: 3, tela_ms: 3, sombra_ms: 0 });
    expect(medir({ tela: 0, sombra: 4, grama: 0 }, 0.5).pesa[0]).toMatchObject({ ms: 2, tela_ms: 0, sombra_ms: 2 });
    expect(medir({ tela: 3, sombra: 4, grama: 0 }, null).pesa[0]).toMatchObject({ ms: 7, tela_ms: 3, sombra_ms: 4 });
    expect(medir({ tela: 3, sombra: 4, grama: 0 }, 0).pesa[0]).toMatchObject({ ms: 3, tela_ms: 3, sombra_ms: 0 });
    // Só os ms arredondam, no fim: duas partes pequenas não somem.
    const e = (id: string, dif_ms: number): EtapaMedida => ({ id, rotulo: id, dif_ms, pct: dif_ms, faixa_ms: [0.01, 9] });
    expect(oQuePesa([e('copas-tela', 0.04), e('sombra-copas', 0.08)], 0.5)[0]).toMatchObject({ ms: 0.1, tela_ms: 0, sombra_ms: 0 });
  });

  it('em qualquer mistura de pesos, relógio e etapa que falta, os ms e a porcentagem são os do quadro do jogo, com as copas sempre na lista', () => {
    const rng = sorteio(52), um = (max: number): number => rng() * max;
    const vistos = { depois: 0, semSombra: 0, ruidosa: 0, refletidas: 0 };
    for (let k = 0; k < 2000; k++) {
      // O quadro do teste refaz a sombra e o reflexo inteiros (aqui, um que nenhuma etapa tira); o do jogo, a sombra na fração `f` e o reflexo numa de cada 4.
      const p = { tela: um(8), copas: um(6), resto: um(6), grama: um(8), plantas: um(6), troncos: um(4), final: um(3), base: 4 + um(10) };
      const f = k % 5 ? rng() : null, reflexo = k % 7 === 0 ? 1 + um(4) : 0, falta = k % 6 === 1, ruidosa = k % 6 === 2;
      const sombra = p.copas + p.resto, fora = p.base + p.tela + p.grama + p.plantas + p.troncos + p.final, teste = fora + sombra + reflexo, jogo = fora + sombra * (f ?? 1) + reflexo / 4;
      // Cada etapa se compara com a referência dela, e o relógio da GPU anda de uma etapa para outra.
      const relogio: Record<string, number> = {};
      const e = (id: string, dif: number): EtapaMedida => { const r = (relogio[id] = k % 3 ? 1 + rng() : 1); return { id, rotulo: id, dif_ms: dif * r, pct: Math.round((1000 * dif) / teste) / 10, faixa_ms: [dif * r * 0.9, dif * r * 1.1] }; };
      const etapas = [e('copas-tela', p.tela), e('sombra-copas', p.copas), e('grama', p.grama), e('plantas', p.plantas), e('troncos', p.troncos), e('passe-final', p.final)];
      if (!falta) etapas.splice(k % 5, 0, { ...e('sombra', sombra), ...(ruidosa ? { dif_ms: sombra * 2, pct: (200 * sombra) / teste, faixa_ms: [-1, 40] as [number, number] } : {}) });
      const pesa = oQuePesa(etapas, f), vezes = f ?? 1;
      const certo: Record<string, number> = { sombra: sombra * vezes, copas: p.tela + p.copas * vezes, grama: p.grama, plantas: p.plantas, troncos: p.troncos, 'passe-final': p.final };
      const ms: Record<string, number> = Object.fromEntries(Object.keys(certo).map((id) => [id, certo[id] * (relogio[id] ?? 1)]));
      ms.copas = p.tela * relogio['copas-tela'] + p.copas * vezes * relogio['sombra-copas'];
      // Sem saber a sombra inteira, ou com o reflexo no quadro, a porcentagem só pode ficar abaixo, nunca além.
      const minimo = f !== null && (falta || ruidosa) || reflexo > 0;
      for (const x of pesa) {
        const pct = (100 * certo[x.id]) / jogo;
        expect(Math.abs(x.ms - ms[x.id]), `${k} ${x.id}`).toBeLessThan(0.06);
        expect(x.pct - pct, `${k} ${x.id} %`).toBeLessThan(0.4);
        if (!minimo) expect(pct - x.pct, `${k} ${x.id} %`).toBeLessThan(0.4);
        // E nunca pior que a do quadro do teste.
        else expect(x.pct - (100 * certo[x.id]) / teste, `${k} ${x.id} %`).toBeGreaterThan(-0.4);
      }
      expect(pesa.filter((x) => x.id === 'copas')).toHaveLength(1);
      expect(pesa.some((x) => x.id === 'sombra') && (falta || ruidosa)).toBe(false);
      expect(pesa.length).toBeLessThanOrEqual(5);
      expect(pesa.map((x) => x.pct)).toEqual(pesa.map((x) => x.pct).sort((x, y) => y - x));
      if (pesa.length === 5) { vistos.depois++; expect(pesa[4].id).toBe('copas'); }
      if (falta) vistos.semSombra++;
      if (ruidosa) vistos.ruidosa++;
      if (reflexo) vistos.refletidas++;
    }
    for (const n of Object.values(vistos)) expect(n).toBeGreaterThan(50);
  });

  it('a parte medida que não custa é 0; a que não se mediu ou não se concluiu, sem número', () => {
    const e = (id: string, dif_ms: number, faixa_ms: [number, number]): EtapaMedida => ({ id, rotulo: id, dif_ms, pct: 5 * dif_ms, faixa_ms });
    const sombra = e('sombra-copas', 4, [3, 5]);
    // A grama que aparece custa mais que a folha.
    expect(oQuePesa([e('copas-tela', -1.2, [-1.6, -0.9]), sombra], 0.5)[0]).toMatchObject({ ms: 2, tela_ms: 0, sombra_ms: 2 });
    expect(oQuePesa([e('copas-tela', 0.02, [-0.2, 0.3]), sombra], 0.5)[0]).toMatchObject({ tela_ms: 0 });
    expect(oQuePesa([e('copas-tela', 2, [-3, 7]), sombra], 0.5)[0]).toMatchObject({ ms: 2, tela_ms: null });
    expect(oQuePesa([sombra], 0.5)[0]).toMatchObject({ tela_ms: null });
    expect(oQuePesa([e('copas-tela', -1, [-2, -0.5]), e('sombra-copas', 0, [0, 0])], 0.5)).toEqual([expect.objectContaining({ id: 'copas', ms: 0, pct: 0, tela_ms: 0, sombra_ms: 0 })]);
    expect(oQuePesa([e('grama', 2, [1, 3])], 0.5).map((x) => x.id)).toEqual(['grama']);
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
