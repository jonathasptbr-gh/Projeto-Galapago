import { describe, expect, it } from 'vitest';
import type { Planta } from '../src/sim/cenario_vivo';
import { MAX_EDICOES, criarChaoLembrado, type LeituraDoChao } from '../src/sim/chao_lembrado';

/** O chão lembrado: a leitura guardada vale até algo que a alcança mudar, e só o alcançado se relê. */

const planta = (x: number, z: number): Planta => ({ x, z }) as Planta;
const troca = (de: number, para: number) => ({ antes: [de, 0] as [number, number], agora: [para, 0] as [number, number], largura: 80, altura: 80 });
/** Um chão que sobe 1 m a cada `sobe()`, e conta as leituras de altura. */
function mundo(): LeituraDoChao & { lidas: number; sobe(): void } {
  let y = 0;
  return { lidas: 0, sobe: () => { y++; }, altura() { this.lidas++; return y; }, grama: () => 0.7, semPlanta: () => y > 1 };
}

describe('O chão de cada planta', () => {
  it('se lê uma vez, com a grama e se ela saiu, e vale até o relevo mudar ali', () => {
    const chao = criarChaoLembrado(8), m = mundo(), perto = planta(10, 10), longe = planta(40, 10);
    expect(chao.vale(perto)).toBe(false);
    for (let i = 0; i < 3; i++) for (const p of [perto, longe]) chao.daPlanta(p, m);
    expect(m.lidas).toBe(2);
    m.sobe();
    chao.relevoMudou({ x: 12, z: 10, raio: 4 });
    expect([chao.vale(perto), chao.vale(longe)]).toEqual([false, true]);
    expect(chao.daPlanta(perto, m)).toMatchObject({ chao: 1, crescer: 0.7, fora: false });
    expect(chao.daPlanta(longe, m).chao).toBe(0);
    expect(chao.vale(perto)).toBe(true);
  });

  it('dois lugares mudados no mesmo quadro: o segundo não esconde o primeiro', () => {
    const chao = criarChaoLembrado(8), m = mundo(), a = planta(0, 0), b = planta(30, 0), c = planta(60, 0);
    for (const p of [a, b, c]) chao.daPlanta(p, m);
    chao.relevoMudou({ x: 0, z: 0, raio: 2 });
    chao.relevoMudou({ x: 60, z: 0, raio: 2 });
    expect([a, b, c].map((p) => chao.vale(p))).toEqual([false, true, false]);
  });

  it('a troca de janela relê o que ela alcança e o dos lugares dados', () => {
    const chao = criarChaoLembrado(8), m = mundo(), miolo = planta(45, 40), entrou = planta(88, 40), laje = planta(50, 60);
    for (const p of [miolo, entrou, laje]) chao.daPlanta(p, m);
    chao.janelaMudou(troca(0, 16), [{ x: 50, z: 60, raio: 1 }]);
    expect([miolo, entrou, laje].map((p) => chao.vale(p))).toEqual([true, false, false]);
  });

  it('com mudanças demais guardadas, tudo se relê, e a lista nova conta do zero', () => {
    const chao = criarChaoLembrado(8), m = mundo(), p = planta(45, 40);
    chao.daPlanta(p, m);
    for (let i = 0; i < MAX_EDICOES; i++) chao.janelaMudou(troca(0, 0), []);
    expect(chao.vale(p)).toBe(true);
    chao.janelaMudou(troca(0, 0), []);
    expect(chao.vale(p)).toBe(false);
    chao.daPlanta(p, m);
    chao.relevoMudou({ x: 45, z: 40, raio: 1 });
    expect(chao.vale(p)).toBe(false);
  });
});

describe('O chão de cada ser', () => {
  it('se relê quando ele anda a tolerância; a cratera esquece todos, a janela só os alcançados', () => {
    const chao = criarChaoLembrado(8), m = mundo();
    const ler = (id: string, x: number): number => chao.doSer(id, x, 40, m, 0.5);
    ler('a', 45); ler('b', 88); ler('a', 45.4);
    expect(m.lidas).toBe(2);
    ler('a', 45.6);
    expect(m.lidas).toBe(3);
    m.sobe();
    chao.janelaMudou(troca(0, 16), []);
    expect([ler('a', 45.6), ler('b', 88)]).toEqual([0, 1]);
    chao.relevoMudou({ x: 0, z: 0, raio: 1 });
    expect(ler('a', 45.6)).toBe(1);
  });

  it('passando muito do teto da cena, esquece os guardados', () => {
    const chao = criarChaoLembrado(2), m = mundo();
    const lerTudo = (n: number): void => { for (let i = 0; i < n; i++) chao.doSer(`s${i}`, 0, 0, m, 1); };
    lerTudo(8); chao.enxugar(); lerTudo(8);
    expect(m.lidas).toBe(8);
    lerTudo(9); chao.enxugar(); lerTudo(9);
    expect(m.lidas).toBe(18);
  });
});
