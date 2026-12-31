import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import gestosJson from '../../dados/gestos.json';
import type { Alvo } from '../src/sim/alvos';
import { criarComandos } from '../src/sim/comandos';
import { length, sub, v2 } from '../src/sim/vec';
import { DT, Mesa } from './apoio/mesa';

/** O caminho (dedo), o teclado e o pedido direto (o que um controle novo faria) pedem as mesmas ações, com o mesmo resultado. */

type Jeito = 'dedo' | 'tecla' | 'direto';
const JEITOS: Jeito[] = ['dedo', 'tecla', 'direto'];
const ACOES = ['correr', 'pararDeCorrer', 'abaixar', 'pular', 'atirar', 'interromper'];

/** Quantos quadros o dedo parado leva até o segurar valer. */
const SEGURA = Math.ceil(gestosJson.limiares.segurar_min_ms / 1000 / DT);

/** O que se vê do corpo, quadro a quadro, e as ações pedidas (sem o andar). */
function filmar(m: Mesa, quadros: number, no: (k: number) => void): { filme: unknown[]; acoes: string[] } {
  const filme: unknown[] = [];
  m.pedidos.length = m.eventos.length = 0;
  for (let k = 0; k < quadros; k++) {
    no(k);
    m.quadro();
    const { pos, z, olhar } = m.corpo;
    filme.push([pos.x, pos.y, z, olhar.x, olhar.y, m.corpo.correndo(), m.corpo.emRota(), m.eventos.splice(0).join()]);
  }
  return { filme, acoes: m.pedidos.filter((p) => ACOES.includes(p)) };
}

describe('a mesma ação, do dedo, da tecla e do pedido direto', () => {
  /** O bote sai no mesmo quadro nos três: dois toques, Espaço ou `pular`. */
  const bote = (m: Mesa, j: Jeito, quando: number) => filmar(m, quando + 150, (k) => {
    if (j === 'dedo') {
      if (k === quando - 12 || k === quando - 4) m.descer();
      if (k === quando - 9 || k === quando) m.soltar();
    } else if (k === quando) {
      if (j === 'tecla') m.teclado.pressionar('Space'); else m.comandos.pular();
    }
  });
  it.each([12, 13, 20, 31])('bote parada, no quadro %i', (quando) => {
    const [dedo, tecla, direto] = JEITOS.map((j) => bote(new Mesa(), j, quando));
    expect(dedo.acoes).toEqual(['pular']);
    expect(tecla).toEqual(dedo);
    expect(direto).toEqual(dedo);
    expect(JSON.stringify(dedo.filme)).toContain('bote:on');
  });
  it.each([[12, 60], [25, 200], [40, -150]])('bote no meio do caminho, no quadro %i: ela volta à rota (%i para o lado)', (quando, dy) => {
    const [dedo, tecla, direto] = JEITOS.map((j) => {
      const m = new Mesa();
      m.tracoComum(300, dy);
      return bote(m, j, quando);
    });
    expect(dedo.acoes).toEqual(['pular']);
    expect(tecla).toEqual(dedo);
    expect(direto).toEqual(dedo);
    expect(JSON.stringify(dedo.filme)).toContain('bote:pouso');
  });

  /** A corrida liga e desliga no mesmo quadro, com ela andando pelas teclas. */
  it.each([24, 30, 47])('correr e parar de correr, do quadro %i em diante', (liga) => {
    const filmes = JEITOS.map((j) => {
      const m = new Mesa();
      m.teclado.pressionar('KeyD');
      m.quadro(5);
      return filmar(m, liga + 90, (k) => {
        if (j === 'dedo') {
          if (k === liga + 1 - SEGURA) m.descer();
          if (k === liga + 40) m.soltar();
        } else if (j === 'tecla') {
          if (k === liga) m.teclado.pressionar('ShiftLeft');
          if (k === liga + 40) m.teclado.soltar('ShiftLeft');
        } else {
          if (k === liga) m.comandos.correr();
          if (k === liga + 40) m.comandos.pararDeCorrer();
        }
      });
    });
    expect(filmes[0].acoes).toEqual(['correr', 'pararDeCorrer']);
    expect(filmes[1]).toEqual(filmes[0]);
    expect(filmes[2]).toEqual(filmes[0]);
    expect(JSON.stringify(filmes[0].filme)).toMatch(/sprint:on.*sprint:off/);
  });

  /** O teclado não atira nem cava: comparam-se o dedo e o pedido direto. */
  it('o tiro no meio do caminho', () => {
    let quando = -1;
    const [dedo, direto] = [true, false].map((comDedo) => {
      const m = new Mesa({ comFogo: true });
      m.tracoComum(700);
      const fim = m.corpo.destinoDoTraco()!;
      return filmar(m, 200, (k) => {
        if (comDedo && quando < 0 && m.pedidos.includes('atirar')) quando = k - 1;
        if (comDedo && k === 3) m.descer(v2(20, 20));
        if (comDedo && k === 6) m.soltar();
        if (!comDedo && k === quando) m.comandos.atirar(fim);
      });
    });
    expect(dedo.acoes).toEqual(['atirar']);
    expect(direto).toEqual(dedo);
    expect(JSON.stringify(dedo.filme)).toContain('tiro:disparo');
  });
  it('a cratera, parada', () => {
    const [dedo, direto] = [true, false].map((comDedo) => {
      const m = new Mesa();
      return filmar(m, 200, (k) => {
        if (comDedo && k === 5) m.descer();
        if (comDedo && k === 60) m.soltar();
        if (!comDedo && k === 4 + SEGURA) m.comandos.abaixar();
        if (!comDedo && k === 60) m.comandos.pararDeCorrer();
      });
    });
    expect(dedo.acoes).toEqual(['abaixar', 'pararDeCorrer']);
    expect(direto).toEqual(dedo);
    expect(JSON.stringify(dedo.filme)).toContain('cratera:pedido');
  });

  it('o caminho e a direção direta andam e correm na mesma velocidade', () => {
    const velocidade = (dedo: boolean, corre: boolean): number => {
      const m = new Mesa();
      if (dedo) m.tracoComum(700); else m.teclado.pressionar('KeyD');
      m.rodar(0.5);
      if (corre) m.comandos.correr();
      m.rodar(0.5);
      const de = m.corpo.pos;
      m.quadro();
      return length(sub(m.corpo.pos, de)) / DT;
    };
    for (const corre of [false, true]) expect(velocidade(true, corre)).toBeCloseTo(velocidade(false, corre), 3);
    expect(velocidade(true, true)).toBeGreaterThan(1.5 * velocidade(true, false));
  });
});

describe('o que cada pedido recusa', () => {
  it('correr parada não a abaixa, e abaixar andando não corre', () => {
    const m = new Mesa();
    expect(m.comandos.correr()).toBe('recusado: parada');
    m.quadro();
    expect(m.eventos).toEqual([]);
    expect(m.comandos.abaixar()).toBe('ok: cratera');
    m.quadro();
    expect(m.eventos).toEqual(['cratera:pedido']);
    m.tracoComum(300);
    expect(m.comandos.abaixar()).toBe('recusado: andando');
    expect(m.corpo.correndo()).toBe(false);
    expect(m.comandos.correr()).toBe('ok: sprint');
  });
  it('no embalo do fim do caminho, nem corre nem cava', () => {
    const m = new Mesa();
    m.tracoComum(200);
    for (let k = 0; k < 600 && !m.corpo.emInercia(); k++) m.quadro();
    expect(m.corpo.emInercia()).toBe(true);
    m.eventos.length = 0;
    expect([m.comandos.correr(), m.comandos.abaixar()]).toEqual(['recusado: parada', 'recusado: andando']);
    m.quadro();
    expect(m.eventos).not.toContain('cratera:pedido');
  });
  it('sem a habilidade FOGO, atirar não carrega, venha de onde vier', () => {
    const [sem, com] = [false, true].map((comFogo) => { const m = new Mesa({ comFogo }); return [m.comandos.atirar(v2(500, 640)), m.corpo.carregando()]; });
    expect([sem, com]).toEqual([['recusado: sem fogo', false], ['ok: carregando', true]]);
  });
  it('atordoada, dirigir não a põe a andar, e diz que não', () => {
    const m = new Mesa();
    m.corpo.atordoadoT = 1;
    expect([m.comandos.dirigir(v2(1, 0), 'passo'), m.corpo.dirigindo()]).toEqual([false, false]);
    m.corpo.atordoadoT = 0;
    expect([m.comandos.dirigir(v2(1, 0), 'passo'), m.corpo.dirigindo()]).toEqual([true, true]);
  });
  it('antes de o corpo nascer, todo pedido é recusado e nada quebra', () => {
    const c = criarComandos(() => null);
    expect(c.corpo()).toBeNull();
    expect(c.dirigir(v2(1, 0), 'trote')).toBe(false);
    for (const r of [c.seguir([v2(1, 1)]), c.tracar([v2(0, 0), v2(9, 9)], true), c.correr(), c.pararDeCorrer(), c.abaixar(), c.pular(), c.atirar(v2(1, 1))]) expect(r).toBe('recusado: sem corpo');
    c.concluirTraco([v2(0, 0), v2(9, 9)], true);
    c.desfazerCaminho();
    c.interromper();
  });
  it('o traço que se conclui vale com dois pontos; com um só, não vira caminho', () => {
    for (const [pontos, vale] of [[[v2(200, 640)], false], [[v2(200, 640), v2(500, 640)], true]] as const) {
      const m = new Mesa();
      m.comandos.concluirTraco([...pontos], true);
      expect([m.corpo.emRota(), m.corpo.dedoNoTraco]).toEqual([vale, false]);
    }
  });
  it('os alvos de agora chegam ao corpo em todo pedido que os usa', () => {
    const { corpo, mundo } = new Mesa(), vistos: unknown[] = [];
    for (const nome of ['comandar', 'tracar', 'finalizarRota'] as const) {
      const real = (corpo[nome] as (...a: unknown[]) => unknown).bind(corpo);
      (corpo as unknown as Record<string, unknown>)[nome] = (...a: unknown[]) => { vistos.push([nome, a.at(-1)]); return real(...a); };
    }
    let alvos: Alvo[] = [];
    const c = criarComandos(() => ({ corpo, mundo, alvos, comFogo: true })), p = [v2(200, 640), v2(500, 640)];
    alvos = [];
    c.pular();
    c.tracar(p, true);
    c.concluirTraco([...p, v2(600, 640)], false);
    expect(vistos.map((v) => (v as unknown[])[0])).toEqual(['comandar', 'tracar', 'tracar', 'finalizarRota']);
    for (const v of vistos) expect((v as unknown[])[1]).toBe(alvos);
  });
  it('o pedido vale no mundo de agora, não no de quando os comandos nasceram', () => {
    const a = new Mesa(), b = new Mesa();
    let quem = a;
    const c = criarComandos(() => ({ corpo: quem.corpo, mundo: quem.mundo, alvos: [], comFogo: false }));
    quem = b;
    c.pular();
    expect([a.corpo.noAr(), b.corpo.noAr()]).toEqual([false, true]);
  });
});

it('só `sim/comandos` manda no corpo: dedo, tecla, ensaio e controle novo pedem por ele', () => {
  const raiz = new URL('../src/', import.meta.url), manda = /(?<!\bcomandos)\??\.(?:comandar|dirigir|tracar|finalizarRota|cancelarRota|cancelarSegurar|_cmd\w+|_iniciarPulo|_atirar|_\w+Carga)\(|\.(?:dedoNoTraco|_sprint)\s*=[^=]/;
  const quem = (readdirSync(raiz, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts') && manda.test(readFileSync(new URL(f, raiz), 'utf8')));
  expect(quem.map((f) => f.replaceAll('\\', '/')).sort()).toEqual(['sim/comandos.ts', 'sim/corpo.ts']);
});
