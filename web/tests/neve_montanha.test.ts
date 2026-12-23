import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import { alturaChaoGrampeada, campoDoJogo } from '../src/sim/mapa/altura_jogo';
import { cfgSuperficieDaJanela, friezaDaJanela } from '../src/sim/mapa/estatico_janela';
import { gerarJanela } from '../src/sim/mapa/janela';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { LINHA_DA_NEVE, NEVE_CHEIA, NEVE_DE, friezaDaArea, friezaEm, linhaDaNeve, nevePerene } from '../src/sim/mapa/neve_montanha';
import { deltaDaMontanha, temperaturaMedia, temperaturaSobre } from '../src/sim/mapa/temperatura';
import { inclinacaoEm } from '../src/sim/niveis';
import { Superficie } from '../src/sim/superficie';
import { direcaoDoLuminar } from '../src/sim/tempo';
import { superficieNaVolta } from '../src/sim/superficie_volta';
import calendarioJson from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';

const SEMENTES = [42, 7, 2024, 99];
const VERAO = 1, INVERNO = 3;
const LADO = 80;
const LIMPO = { temperatura: 22, neve: 0, chuva: 0 } as never;

/** A janela centrada em `(x, z)`, com a superfície dela. */
function janela(x: number, z: number, s: number) {
  const ox = Math.round((x - LADO / 2) / 16) * 16, oz = Math.round((z - LADO / 2) / 16) * 16;
  const mapa = gerarJanela(ox, oz, s);
  return { mapa, sup: new Superficie(cfgSuperficieDaJanela(mapa), { largura: mapa.largura, altura: mapa.altura, celulas: mapa.celulas, frieza: friezaDaJanela(mapa) }) };
}

describe('a neve no cume', () => {
  it('a linha desce no inverno, sobe no verão e anda sem salto', () => {
    expect(linhaDaNeve(INVERNO)).toBeLessThan(linhaDaNeve(0) - 20);
    expect(linhaDaNeve(VERAO)).toBe(Math.max(...LINHA_DA_NEVE));
    for (let p = 0; p < 4; p += 0.01) expect(Math.abs(linhaDaNeve(p + 0.01) - linhaDaNeve(p))).toBeLessThan(0.5);
    expect(nevePerene(linhaDaNeve(VERAO) + 20, linhaDaNeve(VERAO))).toBe(NEVE_CHEIA);
  });

  it.each(SEMENTES)('semente %i: no verão o cume é branco, a meia encosta não; no inverno desce; a parede quase não tem', (s) => {
    const m = primeiraMontanha(s), R = 72, campo = campoDoJogo(Math.floor(m.x) - R, Math.floor(m.z) - R, 2 * R, 2 * R, s);
    const chao = (x: number, z: number): number => alturaChaoGrampeada(campo, x, z);
    const faixas = new Map<string, number[]>();
    let parede = 0, naParede = 0;
    for (let z = m.z - R + 3; z < m.z + R - 3; z += 1.7) for (let x = m.x - R + 3; x < m.x + R - 3; x += 1.7) {
      const y = chao(x, z), f = friezaEm(x, z, s, chao), g = inclinacaoEm(campo, x, z);
      const v = nevePerene(f, linhaDaNeve(VERAO)) > 0.3 ? 1 : 0, i = nevePerene(f, linhaDaNeve(INVERNO)) > 0.3 ? 1 : 0;
      if (g > 60) { parede++; naParede += i; continue; }
      if (g > 34) continue;
      const nome = y > 104 ? 'cume' : y > 84 && y < 96 ? 'meio' : y > 62 && y < 72 ? 'baixo' : '';
      const l = faixas.get(nome) ?? [0, 0, 0];
      faixas.set(nome, [l[0] + 1, l[1] + v, l[2] + i]);
    }
    const parte = (nome: string, k: number): number => faixas.get(nome)![k] / faixas.get(nome)![0];
    process.stdout.write(`NEVE ${s}: ${['cume', 'meio', 'baixo'].map((n) => `${n} n=${faixas.get(n)?.[0]} verão ${parte(n, 1).toFixed(2)} inverno ${parte(n, 2).toFixed(2)}`).join('; ')}; parede ${(naParede / parede).toFixed(3)}\n`);
    expect(parte('cume', 1)).toBeGreaterThan(0.9);
    expect(parte('meio', 1)).toBeGreaterThan(0.15);
    expect(parte('meio', 1)).toBeLessThan(0.85);
    expect(parte('baixo', 1)).toBeLessThan(0.1);
    expect(parte('baixo', 2)).toBeGreaterThan(0.6);
    expect(naParede / parede).toBeLessThan(0.08);
  });

  it('na meia encosta a face sem sol ao meio-dia tem mais neve que a do sol', () => {
    const sol = direcaoDoLuminar(180, 45), conta = { sombra: [0, 0], sol: [0, 0] };
    expect(sol.z).toBeGreaterThan(0);
    for (const s of SEMENTES) {
      const m = primeiraMontanha(s), R = 72, campo = campoDoJogo(Math.floor(m.x) - R, Math.floor(m.z) - R, 2 * R, 2 * R, s);
      const chao = (x: number, z: number): number => alturaChaoGrampeada(campo, x, z);
      for (let z = m.z - R + 3; z < m.z + R - 3; z += 2.3) for (let x = m.x - R + 3; x < m.x + R - 3; x += 2.3) {
        const y = chao(x, z), gz = (chao(x, z + 2) - chao(x, z - 2)) / 4;
        if (y < 78 || y > 96 || Math.abs(gz) < 0.25 || inclinacaoEm(campo, x, z) > 34) continue;
        const l = gz > 0 ? conta.sombra : conta.sol;
        l[0]++;
        if (nevePerene(friezaEm(x, z, s, chao), linhaDaNeve(VERAO)) > 0.3) l[1]++;
      }
    }
    expect(conta.sombra[1] / conta.sombra[0]).toBeGreaterThan(1.3 * (conta.sol[1] / conta.sol[0]));
  });

  it('a sombra de rochas amontoadas não se soma, e no baixo da montanha nunca há neve perene', () => {
    const m = primeiraMontanha(42), x0 = Math.floor(m.x) - 10, z0 = Math.floor(m.z) - 10, r = { x: m.x, z: m.z, raio: 2 };
    const area = (altura: number, rochas: Array<typeof r>) => friezaDaArea(x0, z0, 20, 20, 2, 42, () => altura, () => rochas);
    expect(area(70, [r, r, r])).toEqual(area(70, [r]));
    expect(area(NEVE_DE - 1, [r])).toBeUndefined();
    for (const f of area(NEVE_DE + 3, [r])!) expect(nevePerene(f, Math.min(...LINHA_DA_NEVE))).toBe(0);
  });

  it('a superfície já nasce nevada, não derrete no verão, e a pegada e a trilha ficam', () => {
    const m = primeiraMontanha(42), { sup } = janela(m.x, m.z, 42);
    sup.passo(60, LIMPO, VERAO);
    const antes = sup.neveEm(m.x, m.z);
    expect(antes).toBeGreaterThan(0.6);
    sup.passo(20 * 24 * 3600, LIMPO, VERAO);
    expect(sup.neveEm(m.x, m.z)).toBeCloseTo(antes, 5);
    for (let i = 0; i < 4; i++) sup.pisar(m.x, m.z);
    const pisada = sup.neveEm(m.x, m.z);
    expect(pisada).toBeLessThan(antes - 0.3);
    sup.passo(3600, LIMPO, VERAO);
    expect(sup.neveEm(m.x, m.z)).toBeLessThan(antes - 0.2);
    expect(sup.amostrar(m.x, m.z).pegada).toBeGreaterThan(0.9);
    sup.passo(24 * 3600, LIMPO, VERAO);
    expect(sup.neveEm(m.x, m.z)).toBeCloseTo(antes, 2);
  });

  it('a janela seguinte herda a trilha e a faixa nova já vem nevada; na volta ao jogo a neve está lá', () => {
    const m = primeiraMontanha(42), a = janela(m.x - 24, m.z, 42).sup, b = janela(m.x + 8, m.z, 42).sup;
    a.passo(60, LIMPO, VERAO);
    for (let i = 0; i < 4; i++) a.pisar(m.x, m.z);
    b.copiarSobreposicaoDe(a);
    expect(b.neveEm(m.x, m.z)).toBe(a.neveEm(m.x, m.z));
    let nova = 0;
    const inteira = janela(m.x + 8, m.z, 42).sup;
    inteira.passo(60, LIMPO, VERAO);
    for (let z = m.z - 20; z < m.z + 20; z++) for (let x = m.x + 18; x < m.x + 40; x++) {
      if (inteira.neveEm(x, z) > 0.3) nova++;
      expect(b.neveEm(x, z)).toBeCloseTo(inteira.neveEm(x, z), 5);
    }
    expect(nova).toBeGreaterThan(50);
    superficieNaVolta(inteira, 200 * 24 * 3600, calendarioJson as never, climaJson as never);
    expect(inteira.neveEm(m.x, m.z)).toBeGreaterThan(0.6);
  });

  it('longe do alto não há conta nem neve, e o estático do Worker leva a frieza', () => {
    expect(friezaDaJanela(gerarJanela(0, 0, 42))).toBeUndefined();
    const m = primeiraMontanha(42), { mapa } = janela(m.x, m.z, 42), dados = { largura: mapa.largura, altura: mapa.altura, celulas: mapa.celulas };
    const pronto = Superficie.estaticoDe(cfgSuperficieDaJanela(mapa), { ...dados, frieza: friezaDaJanela(mapa) }, 0);
    expect(pronto.frieza!.length).toBe((mapa.largura * superficieJson.resolucao) ** 2);
    const s = new Superficie(cfgSuperficieDaJanela(mapa), dados, pronto);
    s.passo(1, LIMPO, VERAO);
    expect(s.neveEm(m.x, m.z)).toBeGreaterThan(0.6);
  });

  it('no alto ela sente mais frio; fora da montanha nada muda', () => {
    const m = primeiraMontanha(42);
    expect(temperaturaSobre(m.x, m.z, 42, 115)).toBeLessThan(temperaturaMedia(m.x, m.z, 42) - 20);
    expect(deltaDaMontanha(12)).toBe(-0);
    expect(deltaDaMontanha(500)).toBe(-30);
    expect(temperaturaSobre(0, 0, 42, 20)).toBe(temperaturaMedia(0, 0, 42));
  });
});
