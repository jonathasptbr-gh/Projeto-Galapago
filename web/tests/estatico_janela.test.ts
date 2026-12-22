import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import { SELO_RELEVO, aplicarEdicoes, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { copasDeBuffer, estaticoDaJanela } from '../src/sim/mapa/estatico_janela';
import { prepararJanela } from '../src/sim/mapa/preparo';
import {
  alturaDoPonto,
  copasParaParticulas,
  campoAguaDaJanela,
  gerarVegetacaoDaJanela,
  origemDoSelo,
  superficieDaJanela,
} from '../src/mundo_chunks';

/**
 * M-L6 (RV-M, 2026-12-14): o estático da fase `dados` (banhado e água fixa)
 * calculado no Worker dá a MESMA água e a MESMA superfície da conta feita na
 * thread principal, campo a campo — inclusive depois de atravessar o Worker
 * (cópia estruturada) e com um selo no campo. Selo que chega DEPOIS do
 * preparo invalida o estático da água, e a conta é refeita.
 */

class Hash {
  h = 0x811c9dc5 >>> 0;
  private readonly f = new Float64Array(1);
  private readonly b = new Uint8Array(this.f.buffer);
  num(v: number): void {
    this.f[0] = v;
    for (let i = 0; i < 8; i++) this.h = Math.imul(this.h ^ this.b[i], 0x01000193) >>> 0;
  }
  val(v: unknown): void {
    if (v === null || v === undefined) return this.num(v === null ? -7 : -8);
    if (typeof v === 'number') return this.num(v);
    if (typeof v === 'boolean') return this.num(v ? -1 : -2);
    if (typeof v === 'string') { this.num(v.length); for (let i = 0; i < v.length; i++) this.num(v.charCodeAt(i)); return; }
    if (typeof v === 'function') return;
    if (ArrayBuffer.isView(v)) { const a = v as unknown as ArrayLike<number>; this.num(a.length); for (let i = 0; i < a.length; i++) this.num(a[i]); return; }
    if (Array.isArray(v)) { this.num(v.length); for (const x of v) this.val(x); return; }
    if (v instanceof Map) { this.num(v.size); for (const [k, x] of v) { this.val(k); this.val(x); } return; }
    if (v instanceof Set) { this.num(v.size); for (const x of v) this.val(x); return; }
    for (const k of Object.keys(v as object).sort()) { this.val(k); this.val((v as Record<string, unknown>)[k]); }
  }
}
const hash = (v: unknown): string => {
  const h = new Hash();
  h.val(v);
  return h.h.toString(16);
};

function janela(semente: number, dx: number, edicoes: EdicaoRelevo[] = []) {
  const [ox, oz] = origemDoSelo(semente);
  const mapa = gerarJanela(ox + dx, oz, semente);
  if (edicoes.length) aplicarEdicoes(mapa.relevo!, edicoes);
  return mapa;
}

describe('M-L6 — estático da janela (banhado e água fixa) fora da thread principal', () => {
  it.each([42, 7, 1234])('semente %i: água e superfície iguais, também depois da cópia do Worker', (semente) => {
    for (const dx of [0, 16]) {
      const mapa = janela(semente, dx);
      const vegetacao = gerarVegetacaoDaJanela(mapa);
      const estatico = structuredClone(estaticoDaJanela(janela(semente, dx)));
      expect(estatico.agua.rioIdx.length).toBeGreaterThan(0);
      expect(hash(campoAguaDaJanela(mapa, aguaJson, estatico))).toBe(hash(campoAguaDaJanela(mapa, aguaJson)));
      expect(hash(superficieDaJanela(mapa, vegetacao, estatico))).toBe(hash(superficieDaJanela(mapa, vegetacao)));
    }
  });

  it('com selos no pedido (o preparo do Worker) é a mesma água; selo depois do pedido refaz a conta', () => {
    const [ox, oz] = origemDoSelo(42);
    const selo = (x: number, z: number): EdicaoRelevo => ({ x: ox + x, z: oz + z, ...SELO_RELEVO.cratera });
    const antes = [selo(30.5, 40.5)];
    const dados = prepararJanela(ox, oz, 42, [[ox / 16 + 1, oz / 16 + 2]], antes, undefined, { estatico: true });
    expect(dados.estatico?.agua.selos).toBe(1);
    const mapa = janela(42, 0, antes);
    expect(hash(campoAguaDaJanela(mapa, aguaJson, dados.estatico))).toBe(hash(campoAguaDaJanela(mapa, aguaJson)));
    // Um selo novo no campo (o jogo aplica antes da fase `dados`): o chão mudou.
    const depois = [...antes, selo(50.5, 44.5)];
    aplicarEdicoes(mapa.relevo!, depois);
    const refeita = campoAguaDaJanela(mapa, aguaJson, dados.estatico);
    expect(hash(refeita)).toBe(hash(campoAguaDaJanela(mapa, aguaJson)));
    expect(hash(refeita)).not.toBe(hash(campoAguaDaJanela(janela(42, 0, antes), aguaJson)));
  });

  it('M-L8: as copas das partículas do Worker são as da thread principal (com selo no pedido)', () => {
    for (const semente of [42, 7, 1234]) {
      const [ox, oz] = origemDoSelo(semente);
      const selo: EdicaoRelevo = { x: ox + 40.5, z: oz + 40.5, ...SELO_RELEVO.cratera };
      const dados = prepararJanela(ox + 16, oz, semente, [[ox / 16 + 5, oz / 16]], [selo], undefined, { estatico: true });
      const copas = structuredClone(dados.estatico!.copas!);
      expect(dados.estatico!.selos).toBe(1);
      const mapa = janela(semente, 16, [selo]);
      const lista = copasParaParticulas(dados.vegetacao, (x, z) => alturaDoPonto(mapa, x, z));
      expect(lista.length).toBeGreaterThan(10);
      expect(copasDeBuffer(copas)).toEqual(lista);
    }
  });

  it('o tempo total do preparo é a soma das partes (o relevo, a flora e o estático entram)', () => {
    const [ox, oz] = origemDoSelo(42);
    const { ms } = prepararJanela(ox, oz, 42, [[ox / 16 + 1, oz / 16 + 2]], [], undefined, { estatico: true });
    const partes = ms.mapaMs + ms.vegetacaoMs + ms.gramaMs + ms.relevoMs! + ms.floraMs! + ms.estaticoMs!;
    // Cada parte é arredondada a 0,1 ms.
    expect(Math.abs(ms.totalMs - partes)).toBeLessThan(0.5);
  });

  it('sem o pedido do estático, o preparo não o calcula', () => {
    const [ox, oz] = origemDoSelo(42);
    expect(prepararJanela(ox, oz, 42, [[ox / 16, oz / 16]]).estatico).toBeUndefined();
  });
});
