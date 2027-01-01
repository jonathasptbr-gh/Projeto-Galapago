import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import terrenosJson from '../../dados/terrenos.json';
import { campoAguaDaJanela, mundoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { criarChao } from '../src/sistemas/chao';
import type { Avisos, Janela, Jogo, Quadro } from '../src/sistemas/tipos';
import { PROF_NADO, VAU_RASO, fundoDoFio } from '../src/sim/agua';
import type { FormaCaida } from '../src/sim/caidas';
import { type ColisorMundo, colisoresDe } from '../src/sim/contato';
import { gerarJanela } from '../src/sim/mapa/janela';
import { entregarLajes, lajeSob, type Laje } from '../src/sim/mapa/lajes_montanha';
import { aguaComBordaEm, aguaFixaEm } from '../src/sim/mapa/relevo';

const PX = 32;
/** A janela do começo da semente, sem planta nem pedra. */
function janelaDe(semente: number): Janela {
  const mapa = gerarJanela(...origemDoSelo(semente), semente);
  return { origem: { x: mapa.origem[0], y: mapa.origem[1] }, mapa, agua: campoAguaDaJanela(mapa, aguaJson), mundo: mundoDaJanela(mapa, terrenosJson as never, { arvores: [] } as never) } as unknown as Janela;
}
function montar(semente = 42) {
  const avisos: Avisos['lajes'][] = [];
  const j = {
    janela: janelaDe(semente), mudancas: { edicoes: [] as { x: number; z: number; raio: number; altura: number }[] }, avisar: { lajes: (a: Avisos['lajes']) => void avisos.push(a) },
    cena: { formas: [] as FormaCaida[], colisores: [] as ColisorMundo[], doLago: [] as FormaCaida[], caidas(): FormaCaida[] { return this.formas; }, pontes(): FormaCaida[] { return [...this.formas, ...this.doLago]; }, colisoresCorpo(): ColisorMundo[] { return this.colisores; } },
    criatura: { corpo: { pos: { x: 0, y: 0 } }, noTronco: false, subiu(): boolean { return this.noTronco; }, passaPorBaixo: false, sobTronco(): boolean { return this.passaPorBaixo; }, nado: () => PROF_NADO, sobre: false, correndo(): boolean { return this.sobre; }, correSobreAgua(): boolean { return this.sobre; } },
  };
  const { agua, origem } = j.janela;
  // Um poço de 9 células com 2 u de água, no meio da janela.
  const fundo = agua.indice({ x: 40, y: 40 }), x = origem.x + 40.5, z = origem.y + 40.5;
  for (let a = 39; a <= 41; a++) for (let b = 39; b <= 41; b++) agua.agua[agua.indice({ x: a, y: b })] = 2;
  return { j, avisos, chao: criarChao(j as unknown as Jogo), x, z, fundo };
}
const quadro = (tempo: number): Quadro => ({ real: 0, dt: 0, tempo, calendario: 0, agora: 0 });
/** O tronco deitado de través em (x, z), com o topo a 0,3 m da água. */
const tronco = (x: number, z: number, y: number): FormaCaida => ({ tipo: 'recente', x0: x - 3, y0: y, z0: z, x1: x + 3, y1: y, z1: z, raio: 0.3, altura: 0.6 });

describe.each([42, 7])('o chão da janela (semente %i)', (semente) => {
  it('na água funda ela boia pelo porte; no tronco por cima, pisa em seco', () => {
    const { j, chao, x, z, fundo } = montar(semente), { agua } = j.janela;
    expect(chao.celulaDaAgua(x, z)).toBe(fundo);
    expect(chao.fundura(x, z)).toBe(agua.agua[fundo]);
    expect(chao.lamina(x, z)).toBe(agua.chao[fundo] + agua.agua[fundo]);
    expect(chao.doCorpo(x, z, 0.2)).toBeCloseTo(chao.lamina(x, z) - 0.2, 6);
    expect(chao.apoioAlto(x, z)).toBeNull();
    j.cena.formas = [tronco(x, z, chao.lamina(x, z))];
    const topo = chao.ponte(x, z)!;
    expect(topo).toBeGreaterThan(chao.lamina(x, z));
    expect(chao.fundura(x, z)).toBe(0);
    expect(chao.funduraSentida(x, z)).toBe(0);
    expect(chao.doCorpo(x, z, 0.2)).toBe(topo);
    expect(chao.doCorpoSemApoio(x, z, 0.2)).toBeCloseTo(chao.lamina(x, z) - 0.2, 6);
  });

  it('o visível nunca fica abaixo do leito, e no seco o corpo pisa nele', () => {
    const { j, chao } = montar(semente), { origem } = j.janela;
    let secos = 0;
    for (let a = 0.3; a < 80; a += 3.7) for (let b = 0.3; b < 80; b += 3.7) {
      const x = origem.x + a, z = origem.y + b, leito = chao.leito(x, z);
      expect(chao.visivel(x, z)).toBeGreaterThanOrEqual(leito);
      expect(chao.comLaje(x, z)).toBeGreaterThanOrEqual(chao.visivel(x, z));
      if (chao.visivel(x, z) > leito || chao.lamina(x, z) > -Infinity) continue;
      secos++;
      expect(chao.doCorpo(x, z, PROF_NADO)).toBe(leito);
    }
    expect(secos).toBeGreaterThan(20);
  });
});

describe('o raio da câmera', () => {
  it('lê o leito e a água fixa da janela, e fora dela nada tapa', () => {
    const { j, chao } = montar(), { origem } = j.janela;
    let comAgua = 0;
    for (let a = 0; a <= 80; a += 4) for (let b = 0; b <= 80; b += 4) {
      const x = origem.x + a, z = origem.y + b, nivel = chao.raio.nivel(x, z);
      expect(chao.dentro(x, z)).toBe(true);
      expect(chao.raio.chao(x, z)).toBe(chao.leito(x, z));
      expect(Math.max(chao.leito(x, z), nivel ?? -Infinity)).toBe(chao.visivel(x, z));
      if (nivel === null) continue;
      comAgua++;
      expect(chao.raio.teto(x, z)).toBeGreaterThanOrEqual(nivel);
    }
    expect(comAgua).toBeGreaterThan(0);
    for (const [a, b] of [[-0.1, 40], [80.1, 40], [40, -0.1], [40, 80.1]]) {
      const x = origem.x + a, z = origem.y + b;
      expect(chao.dentro(x, z)).toBe(false);
      expect(Math.max(chao.raio.chao(x, z), chao.raio.teto(x, z))).toBeLessThan(-1e5);
    }
  });
});

describe('o que sustenta o corpo', () => {
  it('a laje da montanha é chão para ele, e só o visível a ignora', () => {
    const { j, chao } = montar(), { origem } = j.janela, x = origem.x + 20, z = origem.y + 20, topo = chao.visivel(x, z) + 0.4;
    const tirar = entregarLajes(Math.floor(x / 16), Math.floor(z / 16), [{ x, z, raio: 2, livre: 1.4, borda: [x - 1, z - 1, x - 1, z + 1, x + 1, z + 1, x + 1, z - 1], a: 0, b: 0, c: topo, fundo: [1, 1, 1, 1], tom: 0, musgo: 0 }]);
    expect(chao.comLaje(x, z)).toBe(topo);
    expect(chao.doCorpo(x, z, PROF_NADO)).toBe(topo);
    expect(chao.doCorpoSemApoio(x, z, PROF_NADO)).toBeLessThan(topo);
    tirar();
    expect(chao.comLaje(x, z)).toBe(chao.visivel(x, z));
  });

  it('o tronco do lago sustenta quem subiu nele, até sair; quem o cruza nadando segue na água', () => {
    const { j, chao, x, z } = montar(), nada = chao.doCorpo(x, z, 0.2), funda = chao.fundura(x, z);
    j.cena.doLago = [{ ...tronco(x, z, chao.lamina(x, z)), naAgua: true }];
    j.criatura.corpo.pos = chao.px(x, z);
    chao.passo(quadro(1));
    expect([chao.apoioAlto(x, z), chao.doCorpo(x, z, 0.2), chao.fundura(x, z)]).toEqual([null, nada, funda]);
    j.criatura.noTronco = true;
    chao.passo(quadro(2));
    expect(chao.doCorpo(x, z, 0.2)).toBeGreaterThan(chao.lamina(x, z));
    expect(chao.fundura(x, z)).toBe(0);
    // O traço acabou ali: ela continua em cima.
    j.criatura.noTronco = false;
    chao.passo(quadro(3));
    expect(chao.fundura(x, z)).toBe(0);
    j.criatura.corpo.pos = chao.px(x, z + 0.9);
    chao.passo(quadro(4));
    expect(chao.fundura(x, z)).toBe(funda);
  });

  it('quem passa por baixo do tronco caído só está em cima dele se subiu', () => {
    const { j, chao, x, z } = montar(), t = tronco(x, z, chao.lamina(x, z));
    Object.assign(j.cena, { caidas: () => [t], pontes: () => [t] });
    j.criatura.corpo.pos = chao.px(x, z);
    const emCima = (k: number): boolean => { chao.passo(quadro(k)); return chao.apoioAlto(x, z) !== null; };
    expect(emCima(1)).toBe(true);
    j.criatura.passaPorBaixo = true;
    expect(emCima(2)).toBe(false);
    j.criatura.noTronco = true;
    expect(emCima(3)).toBe(true);
  });

  it('em cima da pedra da travessia ela pisa em seco; entre duas, na água', () => {
    const { j, chao, x, z } = montar(), topo = chao.lamina(x, z) + 0.2;
    const passos = [{ x, z, topo }, { x: x + 1.2, z, topo }], pedra = (p: { x: number; z: number }): ColisorMundo => ({ tipo: 'pedra', ax: p.x, az: p.z, bx: p.x, bz: p.z, raio: 0.4, altura: 1, passo: true });
    j.cena.colisores = [{ tipo: 'travessia', ax: x - 2, az: z, bx: x + 3, bz: z, raio: 0.4, altura: 0, passos }, ...passos.map(pedra)];
    chao.contato();
    expect([chao.apoioAlto(x, z), chao.ponte(x, z), chao.fundura(x, z), chao.funduraSentida(x, z), chao.doCorpo(x, z, 0.2)]).toEqual([topo, null, 0, 0, topo]);
    expect(chao.fundura(x + 0.6, z)).toBeGreaterThan(1);
    // Sem uma das pedras não há travessia.
    j.cena.colisores = j.cena.colisores.slice(0, 2);
    chao.contato();
    expect(chao.apoioAlto(x, z)).toBeNull();
  });

  it('o fio d\'água mais estreito que a célula se sente e segura o corpo; onde a cratera soltou o chão, vale a grade', () => {
    let fios = 0;
    for (const semente of [42, 7, 1234]) {
      const { j, chao } = montar(semente), { origem } = j.janela;
      for (let a = 1; a < 79 && fios < 40; a += 0.5) for (let b = 1; b < 79 && fios < 40; b += 0.5) {
        const x = origem.x + a, z = origem.y + b, crua = chao.fundura(x, z), leito = chao.leito(x, z);
        if (crua > 0.01 || (aguaFixaEm(x, z, semente)?.nivel ?? -Infinity) - leito <= VAU_RASO) continue;
        const fio = fundoDoFio(aguaComBordaEm(x, z, semente), leito);
        if (fio <= crua) continue;
        fios++;
        expect(chao.funduraSentida(x, z)).toBe(fio);
        expect(chao.doCorpoSemApoio(x, z, 0)).toBe(chao.visivel(x, z));
        j.mudancas.edicoes = [{ x, z, raio: 3, altura: -2 }];
        expect(chao.funduraSentida(x, z)).toBe(crua);
        j.mudancas.edicoes = [];
      }
    }
    expect(fios).toBeGreaterThan(0);
  });
});

describe('o corpo no chão', () => {
  it('px e metros vão e voltam, também depois de a janela trocar', () => {
    const { j, chao } = montar();
    const { origem } = j.janela;
    expect(chao.local(chao.px(origem.x + 3.25, origem.y + 9.5))).toEqual({ x: origem.x + 3.25, y: origem.y + 9.5 });
    j.janela = { ...j.janela, origem: { x: origem.x + 16, y: origem.y } };
    expect(chao.cena({ x: 32, y: 64 })).toEqual({ x: origem.x + 17, z: origem.y + 2 });
  });

  it('a água do corpo é a lâmina onde ela pesa; correndo sobre a água, não há nado', () => {
    const { j, chao, x, z } = montar();
    chao.passo(quadro(0));
    const { agua } = j.janela.mundo;
    expect(agua!.lamina(chao.px(x, z))).toBe(chao.lamina(x, z));
    expect(agua!.profNado()).toBe(PROF_NADO);
    j.criatura.sobre = true;
    expect(agua!.profNado()).toBe(0);
    // Correndo, a do rio leva em qualquer fundura; fora dele, a poça do rastro (até 0,17) não.
    const poca = j.janela.agua, meio = poca.indice({ x: 40, y: 40 });
    for (const [f, rio, leva] of [[0.17, false, false], [0.25, false, true], [0.12, true, true]] as const) {
      if (rio) poca.rio({ x: 40, y: 40 }, f);
      else poca.agua[meio] = f;
      expect(agua!.lamina(chao.px(x, z)) !== null, `${f} ${rio}`).toBe(leva);
      expect(chao.lamina(x, z, true) > -Infinity, `${f} ${rio}`).toBe(leva);
      // Quem só quer saber onde está a água a vê sempre.
      expect(chao.lamina(x, z)).toBeGreaterThan(-Infinity);
    }
    // A película da poça não leva o peso dela.
    const grade = j.janela.agua;
    grade.agua[grade.indice({ x: 40, y: 40 })] = 0.05;
    expect(agua!.lamina(chao.px(x, z))).toBeNull();
  });

  it('a janela nova recebe as mesmas pedras no lugar delas, no quadro em que chega', () => {
    const { j, chao, x, z } = montar(), de = j.janela, em = (px: { x: number; y: number }): number => colisoresDe(j.janela.mundo).perto(px, px, PX / 4).length;
    j.cena.colisores = [{ tipo: 'pedra', ax: x, az: z, bx: x, bz: z, raio: 0.5, altura: 1 }];
    chao.passo(quadro(5));
    expect(em(chao.px(x, z))).toBe(1);
    j.janela = { ...de, mundo: mundoDaJanela(de.mapa, terrenosJson as never, { arvores: [] } as never) };
    chao.passo(quadro(5.1));
    expect(em(chao.px(x, z))).toBe(1);
    j.janela = { ...j.janela, origem: { x: de.origem.x + 16, y: de.origem.y } };
    chao.passo(quadro(5.2));
    expect(chao.px(x, z).x).toBe((40.5 - 16) * PX);
    expect(em(chao.px(x, z))).toBe(1);
  });

  it('o tronco sobre a água vira ponte para o corpo ao entrar na cena, e a água que mudou é relida a cada segundo', () => {
    const { j, chao, x, z, fundo } = montar();
    const eixo = tronco(x, z, chao.lamina(x, z));
    j.cena.formas = [eixo];
    j.cena.colisores = [{ tipo: 'tronco', ax: eixo.x0, az: eixo.z0, bx: eixo.x1, bz: eixo.z1, raio: 0.3, altura: 0.6 }];
    const p = chao.px(x, z), ehPonte = (): boolean[] => colisoresDe(j.janela.mundo).perto(p, p, PX / 4).map((c) => !!c.ponte);
    chao.passo(quadro(10));
    expect(ehPonte()).toEqual([true]);
    // A água seca e o leito sobe até o tronco: não há mais o que atravessar.
    j.cena.formas = [];
    j.janela.agua.agua[fundo] = 0;
    chao.passo(quadro(10.9));
    expect(ehPonte()).toEqual([true]);
    chao.passo(quadro(11));
    expect(ehPonte()).toEqual([false]);
  });

  it('o chunk de lajes que entra avisa uma vez, com o lugar; as de antes do começo, não', () => {
    const { j, avisos, chao } = montar(), { origem } = j.janela;
    const laje = { x: origem.x + 8, z: origem.y + 8, raio: 1, barra: false } as unknown as Laje;
    const tirar = [entregarLajes(1000, 1000, [laje])];
    expect(chao.lajes.sob).toBe(lajeSob);
    chao.passo(quadro(0));
    expect(avisos).toEqual([]);
    tirar.push(entregarLajes(1001, 1000, [{ ...laje, x: laje.x + 1 }]));
    chao.passo(quadro(0.1));
    chao.passo(quadro(0.2));
    expect(avisos).toEqual([{ onde: [{ x: laje.x + 1, z: laje.z, raio: 1 }] }]);
    for (const t of tirar) t();
    // Mais trocas do que se guarda: releia tudo.
    chao.passo(quadro(0.3));
    for (let k = 0; k < 600; k++) entregarLajes(1000, 1000, [laje])();
    avisos.length = 0;
    chao.passo(quadro(0.4));
    expect(avisos).toEqual([{ onde: null }]);
  });
});
