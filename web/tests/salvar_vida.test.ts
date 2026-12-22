import { describe, expect, it, vi } from 'vitest';
import defsJson from '../../dados/necessidades.json';
import calendario from '../../dados/calendario.json';
import { CicloDeVida } from '../src/sim/fases';
import { Necessidades, type DefsNecessidades } from '../src/sim/necessidades';
import { Afinidade, Recusas } from '../src/sim/instinto';
import { Tempo } from '../src/sim/tempo';
import { lerVidaGuardada } from '../src/salvar_vida_view';
import { VERSAO_GERADOR, criarSave, lerSaveDaSemente, serializarSave } from '../src/sim/mapa/save';
import { CHAVE_VIDA, VERSAO_VIDA, lerVida, posicaoNaJanela, resumoDaVida, serializarVida, type VidaSalva } from '../src/sim/salvar_vida';

const DEFS = defsJson as unknown as DefsNecessidades;
const F = DEFS.fases;
const S_DIA = calendario.escala.segundos_reais_por_dia;
const L = F.lua_dias;

/** Uma vida vivida: ferida, com fome, envenenada, com escolhas, pesos, vivência e uma lua já passada. */
function vidaVivida(): { nec: Necessidades; ciclo: CicloDeVida; afinidade: Afinidade; recusas: Recusas } {
  const nec = new Necessidades(DEFS, S_DIA);
  nec.vida = 0.7;
  nec.fome = 0.31;
  nec.sede = 0.52;
  nec.sono = 0.44;
  nec.venenoS = 12.5;
  nec.queimaduraS = 2;
  nec.apagada = true;
  const ciclo = new CicloDeVida(F, S_DIA, () => 0.3);
  ciclo.idadeDias = L + 2.4; // filhote ou bola, depois da 1ª lua
  ciclo.viver('correr', 80);
  ciclo.viver('pular', 9);
  ciclo.pularParaLua(); // uma mudança aplicada
  ciclo.viver('correr', 40);
  ciclo.viver('nadar', 15);
  ciclo.abrir();
  ciclo.escolher(0);
  ciclo.abrir(); // e um relatório aberto na hora de salvar
  const afinidade = new Afinidade(DEFS.afinidade);
  afinidade.valor = 0.83;
  const recusas = new Recusas();
  recusas.passouMal('cogumelo');
  recusas.passouMal('cogumelo');
  recusas.passouMal('baga');
  return { nec, ciclo, afinidade, recusas };
}

function salvar(v: ReturnType<typeof vidaVivida>, relogioS = 123456.5): VidaSalva {
  return {
    versao: VERSAO_VIDA,
    sobrevivencia: {
      necessidades: v.nec.exportar(), ciclo: v.ciclo.exportar(), afinidade: v.afinidade.valor, recusas: v.recusas.estado(),
      dormindo: true, molhado: 0.6,
    },
    relogioS,
    posicao: { semente: 42, origemX: 100, origemZ: -50, x: 130.5, z: -20.25, olharX: 0, olharZ: -1 },
  };
}

/** Grava em texto e lê de volta (o caminho do `localStorage`). */
function idaEVolta(v: VidaSalva): VidaSalva {
  const r = lerVida(serializarVida(v));
  expect(r.motivo).toBeUndefined();
  expect(r.vida).not.toBeNull();
  return r.vida!;
}

describe('E5c — salvar a vida', () => {
  it('chave única e versionada', () => {
    expect(CHAVE_VIDA).toBe('galapago-vida-v1');
    expect(VERSAO_VIDA).toBe(1);
  });

  it('ida e volta: vida, fome, sede, sono e estados', () => {
    const v = vidaVivida();
    const lida = idaEVolta(salvar(v));
    const nec = new Necessidades(DEFS, S_DIA);
    nec.importar(lida.sobrevivencia.necessidades);
    expect(nec.exportar()).toEqual(v.nec.exportar());
    expect(nec.morta).toBe(false);
    expect(lida.sobrevivencia.dormindo).toBe(true);
    expect(lida.sobrevivencia.molhado).toBe(0.6);
  });

  it('ida e volta: fase, idade, escolhas, pesos, vivência, mudanças e o relatório aberto', () => {
    const v = vidaVivida();
    const lida = idaEVolta(salvar(v));
    const c = new CicloDeVida(F, S_DIA, () => 0.3);
    c.importar(lida.sobrevivencia.ciclo);
    expect(c.exportar()).toEqual(v.ciclo.exportar());
    expect(c.fase().nome).toBe(v.ciclo.fase().nome);
    expect(c.escolhas.length).toBe(1);
    expect(Object.keys(c.pesos).length).toBe(1);
    expect(c.mudancas.length).toBe(1);
    expect(c.relatorioAberto).toBe(true);
    expect(c.opcoes.length).toBe(3);
    expect(c.receita()).toEqual(v.ciclo.receita());
    for (const t of ['velocidade', 'pulo', 'frio', 'dano'] as const) expect(c.fator(t)).toBe(v.ciclo.fator(t));
  });

  it('ida e volta: afinidade e recusas', () => {
    const v = vidaVivida();
    const lida = idaEVolta(salvar(v));
    expect(lida.sobrevivencia.afinidade).toBe(0.83);
    const r = new Recusas();
    r.importar(lida.sobrevivencia.recusas);
    expect(r.estado()).toEqual({ cogumelo: 2, baga: 1 });
  });

  it('o relógio continua de onde parou', () => {
    const t = new Tempo(calendario as never, { segundos: 9 * 86400 });
    t.avancar(S_DIA * 3.25); // 3 dias e um quarto
    const antes = t.estado();
    const lida = idaEVolta({ ...salvar(vidaVivida()), relogioS: t.segundos });
    const t2 = new Tempo(calendario as never, { segundos: lida.relogioS });
    const depois = t2.estado();
    expect(depois.hora).toBeCloseTo(antes.hora, 9);
    expect(depois.diaDaEstacao).toBe(antes.diaDaEstacao);
    expect(depois.nomeFaseLua).toBe(antes.nomeFaseLua);
    t.avancar(10);
    t2.avancar(10);
    expect(t2.segundos).toBe(t.segundos);
  });

  it('pesos e vivência sobrevivem à troca da lua depois de recarregar', () => {
    // Duas vidas iguais: uma segue, a outra é salva e recarregada; a lua sorteia igual.
    const a = vidaVivida();
    a.ciclo.escolher(1);
    const b = new CicloDeVida(F, S_DIA, () => 0.3);
    b.importar(idaEVolta(salvar(a)).sobrevivencia.ciclo);
    const pesosA = a.ciclo.pesosDaLua(a.ciclo.tema()).pesos;
    const pesosB = b.pesosDaLua(b.tema()).pesos;
    expect(pesosB).toEqual(pesosA);
    expect(Object.keys(pesosB).length).toBeGreaterThan(0);
    const la = a.ciclo.pularParaLua().lua;
    const lb = b.pularParaLua().lua;
    expect(lb.pesos).toEqual(la.pesos);
    expect(lb.mudanca?.chave).toBe(la.mudanca?.chave);
    expect(lb.soVivencia).toBe(false);
    expect(b.mudancas.map((m) => m.chave)).toEqual(a.ciclo.mudancas.map((m) => m.chave));
  });

  it('LR3: subir a versão do gerador larga as crateras antigas e devolve a vida inteira', () => {
    expect(VERSAO_GERADOR).toBe(3);
    const guardado = new Map([
      [CHAVE_VIDA, serializarVida(salvar(vidaVivida()))],
      ['galapago-save-42', serializarSave(criarSave(42, [3, 4], {}, 2, [{ x: 3, z: 4, raio: 2, altura: -0.5 }]))],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => guardado.get(k) ?? null,
      setItem: (k: string, t: string) => { guardado.set(k, t); },
      removeItem: (k: string) => { guardado.delete(k); },
    });
    try {
      const mapa = lerSaveDaSemente(localStorage.getItem('galapago-save-42'), 42);
      expect(mapa.relevo).toEqual([]);
      expect(mapa.aviso?.[0]).toBe('GALAPAGO_SAVE_GERADOR_ANTIGO');
      expect(lerVidaGuardada()).toEqual(salvar(vidaVivida()));
      expect(guardado.has(CHAVE_VIDA)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a morte apaga: a vida zerada não carrega nada da antiga', () => {
    // A morte apaga a chave (`aoMorrer` → `apagarVidaGuardada`); sem texto, vida nova sem motivo.
    expect(lerVida(null)).toEqual({ vida: null });
    expect(lerVida('')).toEqual({ vida: null });
    const v = vidaVivida();
    v.ciclo.zerar();
    expect(v.ciclo.exportar().escolhas).toEqual([]);
    expect(v.ciclo.exportar().idadeDias).toBe(0);
  });

  it('save corrompido ou de outra versão vira vida nova sem erro', () => {
    const bom = salvar(vidaVivida());
    const casos = [
      '{nao é json',
      '[]',
      '42',
      'null',
      JSON.stringify({ ...bom, versao: 0 }),
      JSON.stringify({ ...bom, versao: 2 }),
      JSON.stringify({ ...bom, sobrevivencia: null }),
      JSON.stringify({ ...bom, sobrevivencia: { ...bom.sobrevivencia, necessidades: { ...bom.sobrevivencia.necessidades, vida: 'x' } } }),
      JSON.stringify({ ...bom, relogioS: -1 }),
      JSON.stringify({ ...bom, relogioS: null }),
    ];
    for (const t of casos) {
      const r = lerVida(t);
      expect(r.vida, t).toBeNull();
      expect(r.motivo, t).toMatch(/save/);
    }
  });

  it('campos estranhos dentro de um save válido não quebram a restauração', () => {
    const bom = salvar(vidaVivida());
    const torto = JSON.parse(serializarVida(bom));
    torto.sobrevivencia.ciclo.dia = { correr: 'muito', inventada: 9, nadar: 3 };
    torto.sobrevivencia.ciclo.mudancas = [null, { chave: 1 }];
    torto.sobrevivencia.ciclo.escolhas = 'x';
    torto.sobrevivencia.necessidades.fome = 5; // acima da vida: preso na vida
    torto.sobrevivencia.recusas = { cogumelo: 'x', baga: 2 };
    torto.posicao = { semente: 1 };
    const lida = lerVida(JSON.stringify(torto)).vida!;
    expect(lida).not.toBeNull();
    const c = new CicloDeVida(F, S_DIA);
    c.importar(lida.sobrevivencia.ciclo);
    expect(c.dia).toEqual({ correr: 0, nadar: 3 });
    expect(c.mudancas).toEqual([]);
    expect(c.escolhas).toEqual([]);
    const n = new Necessidades(DEFS, S_DIA);
    n.importar(lida.sobrevivencia.necessidades);
    expect(n.fome).toBe(n.vida);
    expect(lida.sobrevivencia.recusas).toEqual({ baga: 2 });
    expect(lida.posicao).toBeNull();
  });

  it('posição e rumo: só na mesma semente e dentro da janela', () => {
    const p = salvar(vidaVivida()).posicao!;
    expect(posicaoNaJanela(p, 42, [100, -50], 64, 64)).toEqual({ x: 30.5, z: 29.75 });
    expect(posicaoNaJanela(p, 7, [100, -50], 64, 64)).toBeNull();
    expect(posicaoNaJanela(p, 42, [200, -50], 64, 64)).toBeNull();
    expect(posicaoNaJanela(null, 42, [100, -50], 64, 64)).toBeNull();
  });

  it('o resumo do RECARREGAR E CONFERIR', () => {
    const t = resumoDaVida(salvar(vidaVivida()), 'FILHOTE');
    expect(t).toContain('VOLTOU: FILHOTE');
    expect(t).toContain('VIDA 70%');
    expect(t).toContain('ESCOLHAS 1');
    expect(t).toContain('RECUSAS 2');
  });
});
