/**
 * CB5 — ACERTOS DA ÁGUA (⚙ TESTES DA VERSÃO, desligado): a lâmina da grade no
 * pântano, na foz e no giro da câmera, e os anéis de chuva sem pingo no ar.
 */
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import climaJson from '../../dados/clima.json';
import { MARGEM_REGIAO_POCAS, criarPocas, geometriaPocas, regiaoDaCamera } from '../src/agua_relevo_view';
import { aguaSobreSelo, campoAguaDaJanela } from '../src/mundo_chunks';
import { OTIM } from '../src/otim';
import { densidadeAneisChuva, densidadeAneisComPingo, fluxoVisual } from '../src/sim/agua_fluidez';
import { pantanoPerto } from '../src/sim/agua_esteira';
import { bocasDaChave, chaveBocas } from '../src/sim/mapa/bocas_janela';
import { SELO_RELEVO, aplicarEdicoes } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { chuva } from './apoio/agua';

const SEMENTES = [42, 7, 5];
afterEach(() => { OTIM.aguaAcertos = false; });

function janelaDe(x: number, z: number, s: number) {
  const mapa = gerarJanela(Math.floor((x - 40) / 16) * 16, Math.floor((z - 40) / 16) * 16, s);
  return { mapa, g: campoAguaDaJanela(mapa, aguaJson) };
}
/** Os vértices molhados e cobertos da lâmina: ponto, turbidez e fluxo. */
function molhados(geo: THREE.BufferGeometry) {
  const p = geo.getAttribute('position'), t = geo.getAttribute('turvoAgua'), m = geo.getAttribute('margemAgua'), c = geo.getAttribute('color'), f = geo.getAttribute('fluxoAgua');
  const out: { x: number; z: number; turvo: number; v: number }[] = [];
  for (let i = 0; i < p.count; i++) if (m.getX(i) >= 0.1 && c.getW(i) >= 0.9) out.push({ x: p.getX(i), z: p.getZ(i), turvo: t.getX(i), v: f.getZ(i) });
  return out;
}
const bocasEm = (s: number) => (x: number, z: number) => bocasDaChave(chaveBocas(x), chaveBocas(z), s);

describe('a água do pântano fica turva na lâmina da grade', () => {
  it.each(SEMENTES)('semente %i: na cratera e na faixa alagada; desligado, é a de sempre', (s) => {
    const [px, pz] = pantanoPerto((x, z) => aguaFixaEm(x, z, s), 0, 0)!;
    const { mapa, g } = janelaDe(px, pz, s);
    const selo = { x: px, z: pz, ...SELO_RELEVO.cratera };
    aplicarEdicoes(mapa.relevo!, [selo]);
    aguaSobreSelo(g, mapa, selo);
    chuva(g, 0, 20);
    const naCratera = () => molhados(geometriaPocas(g, mapa)).filter((v) => Math.hypot(v.x - px, v.z - pz) < 2);
    expect(naCratera().length).toBeGreaterThan(10);
    expect(Math.max(...naCratera().map((v) => v.turvo))).toBeLessThan(0.5);
    OTIM.aguaAcertos = true;
    expect(Math.min(...naCratera().map((v) => v.turvo))).toBeGreaterThan(0.75);
    // Na cheia, a terra alagada tem a turbidez da água fixa ao lado, sem emenda.
    g.encharque = 1;
    g.cheia = 1;
    chuva(g, 1, 20);
    const vs = molhados(geometriaPocas(g, mapa));
    let conferidos = 0;
    for (const v of vs) {
      const fixa = [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].map(([dx, dz]) => aguaFixaEm(v.x + dx, v.z + dz, s)).find((a) => a);
      if (aguaFixaEm(v.x, v.z, s) || (fixa?.turvo ?? 0) < 0.8) continue;
      conferidos++;
      expect(Math.abs(v.turvo - fixa!.turvo!)).toBeLessThan(0.1);
    }
    expect(conferidos).toBeGreaterThan(3);
  }, 60000);
});

describe('na cheia o rio que entra no lago continua correndo', () => {
  it.each([42, 5, 2024])('semente %i: a pluma da foz na lâmina da cheia é a da lâmina fixa', (s) => {
    // Um ponto de lago onde a pluma corre.
    let foz: [number, number] | null = null;
    for (let r = 0; r <= 480 && !foz; r += 8) for (let k = 0; k < 32 && !foz; k++) {
      const x = Math.round(Math.cos(k * Math.PI / 16) * r), z = Math.round(Math.sin(k * Math.PI / 16) * r), a = aguaFixaEm(x, z, s);
      if (a?.tipo === 'lago' && fluxoVisual(a, x, z, bocasEm(s)(x, z))[2] > 0.3) foz = [x, z];
    }
    const { mapa, g } = janelaDe(foz![0], foz![1], s);
    g.encharque = 1;
    g.cheia = 1;
    chuva(g, 1, 20);
    const parados = (): [number, number] => {
      let pluma = 0, sem = 0;
      for (const v of molhados(geometriaPocas(g, mapa, g.agua, undefined, bocasEm(s)))) {
        const a = aguaFixaEm(v.x, v.z, s);
        if (a?.tipo !== 'lago' || fluxoVisual(a, v.x, v.z, bocasEm(s)(v.x, v.z))[2] <= 0.15) continue;
        pluma++;
        if (v.v < 0.05) sem++;
      }
      return [pluma, sem];
    };
    const [n, antes] = parados();
    expect(n).toBeGreaterThan(20);
    expect(antes).toBeGreaterThan(n * 0.5);
    OTIM.aguaAcertos = true;
    expect(parados()[1]).toBe(0);
  }, 60000);
});

describe('o recorte da câmera na cheia', () => {
  const camera = (yaw: number, meia: [number, number], pitch: number): THREE.OrthographicCamera => {
    const c = new THREE.OrthographicCamera(-meia[0], meia[0], meia[1], -meia[1], 0.1, 200);
    c.position.set(40 + 60 * Math.sin(yaw) * Math.cos(pitch), 60 * Math.sin(pitch), 40 + 60 * Math.cos(yaw) * Math.cos(pitch));
    c.lookAt(40, 0, 40);
    return c;
  };
  it('um giro inteiro cabe no recorte e não o muda (retrato, deitado, três inclinações)', () => {
    for (const meia of [[4, 8], [8, 4], [3, 9]] as [number, number][]) for (const pitch of [0.6, 0.9, 1.3]) {
      const base = regiaoDaCamera(camera(0, meia, pitch), 0, [0, 0], 80, 80, true);
      for (let k = 0; k < 24; k++) {
        const c = camera(k * Math.PI / 12, meia, pitch), agora = regiaoDaCamera(c, 0, [0, 0], 80, 80);
        // O arredondamento de 4 células pode pôr `agora` até uma célula de folga além do giro.
        expect(agora.x0 + MARGEM_REGIAO_POCAS).toBeGreaterThanOrEqual(base.x0);
        expect(agora.x1 - MARGEM_REGIAO_POCAS).toBeLessThanOrEqual(base.x1);
        expect(agora.z0 + MARGEM_REGIAO_POCAS).toBeGreaterThanOrEqual(base.z0);
        expect(agora.z1 - MARGEM_REGIAO_POCAS).toBeLessThanOrEqual(base.z1);
        expect(regiaoDaCamera(c, 0, [0, 0], 80, 80, true)).toEqual(base);
      }
    }
  });
});

describe('os anéis de chuva na água', () => {
  it('ligado, só com pingo no ar, e sem salto quando a chuva entra', () => {
    for (const [nome, e] of Object.entries(climaJson.estados as Record<string, { precipitacao: number }>)) {
      expect([nome, densidadeAneisComPingo(e.precipitacao) > 0]).toEqual([nome, ['chuva', 'tempestade'].includes(nome)]);
      if (e.precipitacao > 0.3) expect(densidadeAneisComPingo(e.precipitacao)).toBe(densidadeAneisChuva(e.precipitacao));
    }
    let antes = 0;
    for (let c = 0; c <= 1; c += 0.01) {
      expect(Math.abs(densidadeAneisComPingo(c) - antes)).toBeLessThan(0.05);
      antes = densidadeAneisComPingo(c);
    }
  });
});

it('trocar o botão refaz a lâmina na hora', () => {
  const [px, pz] = pantanoPerto((x, z) => aguaFixaEm(x, z, 42), 0, 0)!;
  const { mapa, g } = janelaDe(px, pz, 42), cena = new THREE.Group(), pocas = criarPocas(cena, { orcamentoMs: 1e9 });
  const selo = { x: px, z: pz, ...SELO_RELEVO.cratera };
  aplicarEdicoes(mapa.relevo!, [selo]);
  aguaSobreSelo(g, mapa, selo);
  const turvo = (): number => Math.max(...molhados((cena.children[0] as THREE.Mesh).geometry).filter((v) => Math.hypot(v.x - px, v.z - pz) < 2).map((v) => v.turvo));
  pocas.atualizar(g, mapa, 0);
  expect(turvo()).toBeLessThan(0.5);
  OTIM.aguaAcertos = true;
  pocas.atualizar(g, mapa, 0);
  expect(turvo()).toBeGreaterThan(0.75);
  pocas.dispose();
});
