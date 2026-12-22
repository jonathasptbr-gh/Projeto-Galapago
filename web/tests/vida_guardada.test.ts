import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import { criarSobrevivencia } from '../src/sobrevivencia';
import { haVidaGuardada, lerVidaGuardada, ligarSalvarVida } from '../src/salvar_vida_view';
import { Corpo, type Defs } from '../src/sim/corpo';
import { lerSaveDaSemente } from '../src/sim/mapa/save';
import { CHAVE_SOBREVIVENCIA } from '../src/sim/necessidades';
import { CHAVE_VIDA, lerVida, serializarVida } from '../src/sim/salvar_vida';
import { armazenamentoFalso, elementoFalso, type ElementoFalso } from './apoio/navegador';

/**
 * A vida guardada através da opção SOBREVIVÊNCIA, da morte e do painel da lua:
 * a sobrevivência e a gravação de verdade, com o DOM e o aparelho de mentira.
 */

/** Uma vida como a gravou a versão 0.1.374, antes do campo `lua`. */
const VIDA_ANTIGA = '{"versao":1,"sobrevivencia":{"necessidades":{"fome":0.2,"sede":0.9987994559585579,"sono":0.4,"vida":1,"venenoS":0,"queimaduraS":0,"apagada":false},"ciclo":{"idadeDias":7,"luas":1,"dia":{},"semana":{},"adulto":{},"pesos":{},"escolhas":[],"mudancas":[],"lembrar":[],"viuDia":true,"viuNoite":false,"relatorioAberto":false,"opcoes":[]},"afinidade":0.5,"recusas":{},"dormindo":false,"molhado":0},"relogioS":810691.5133678654,"posicao":{"semente":42,"origemX":112,"origemZ":-128,"x":167.5,"z":-76.5,"olharX":1,"olharZ":0}}';
const CRATERAS_ANTIGAS = '{"versao":2,"gerador":3,"semente":42,"posicao":[167.5,-76.5],"edits":{},"relevo":[{"x":170.5,"z":-76.5,"raio":3,"altura":-0.8}]}';

let dados: Map<string, string>;
let els: Record<string, ElementoFalso>;
beforeEach(() => {
  dados = armazenamentoFalso();
  els = {};
  const documento = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    getElementById: (id: string) => (els[id] ??= elementoFalso()),
    createElement: () => elementoFalso(), createElementNS: () => elementoFalso(),
  });
  vi.stubGlobal('document', documento);
  vi.stubGlobal('window', new EventTarget());
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** O jogo aberto: a sobrevivência e a gravação ligadas como no `main`. */
function jogo(ligada: boolean, dona = true, luzSolar = 1) {
  dados.set(CHAVE_SOBREVIVENCIA, ligada ? '1' : '0');
  const chamadas: string[] = [];
  let emEspera = false;
  const vida = criarSobrevivencia({
    sPorDia: 1200, antesDoRecomeco: () => { chamadas.push('recomeco'); return dona; }, procurarComida: () => null, comidaMarcada: () => null,
    posicao: () => ({ x: 0, z: 0 }), procurarAbrigo: () => null, irPara: () => false, cancelarRota: () => undefined, emRota: () => false,
    naBeira: () => false, noSeco: () => true, aoDesligar: () => undefined, aoMorrer: () => { chamadas.push('morreu'); },
    aoCancelarRecomeco: () => { chamadas.push('cancelou'); },
    voltarAVidaGuardada: () => { if (emEspera && haVidaGuardada()) { chamadas.push('recarregou'); return true; } return false; },
    ambiente: () => ({ arC: 20, lugarC: 20, chuva: 0, copa: 0, aguaProf: 0, toca: false, luzSolar, mata: 0 }),
  });
  emEspera = !vida.ligada();
  const guardada = emEspera ? null : lerVidaGuardada();
  if (guardada) vida.restaurarVida(guardada.sobrevivencia);
  const { gravar } = ligarSalvarVida({
    sobrevivencia: vida, relogioS: () => 5, posicao: () => null, nomeFase: () => '', restaurada: guardada, urlNova: () => '',
    soLeitura: false, perdeuPosse: () => false, emEspera: () => emEspera,
  });
  const corpo = new Corpo(acoesJson as unknown as Defs);
  const passar = (s: number): void => { for (let t = 0; t < s; t += 0.1) { vida.quadro(0.1, 'parado'); vida.aplicarCorpo(corpo); } };
  return { vida, gravar, passar, chamadas, clicarOpcao: () => els.sobrevivencia.clicar() };
}
const guardadaAgora = () => lerVida(dados.get(CHAVE_VIDA) ?? null).vida;

describe('a vida gravada pela versão anterior', () => {
  it('volta inteira, e o formato gravado hoje segue legível por ela (mesma versão e mesma chave)', () => {
    dados.set(CHAVE_VIDA, VIDA_ANTIGA);
    const antes = JSON.parse(VIDA_ANTIGA);
    const j = jogo(true);
    const v = j.vida.exportarVida()!;
    expect(v.necessidades).toMatchObject(antes.sobrevivencia.necessidades);
    expect(v.ciclo).toMatchObject({ idadeDias: 7, luas: 1, viuDia: true });
    expect(lerVida(VIDA_ANTIGA).vida).toStrictEqual(antes);
    j.gravar();
    const depois = JSON.parse(dados.get(CHAVE_VIDA)!);
    expect(depois.versao).toBe(antes.versao);
    expect(Object.keys(depois.sobrevivencia)).toEqual(expect.arrayContaining(Object.keys(antes.sobrevivencia)));
  });

  it('as crateras gravadas por ela continuam lidas', () => {
    expect(lerSaveDaSemente(CRATERAS_ANTIGAS, 42)).toEqual({ relevo: [{ x: 170.5, z: -76.5, raio: 3, altura: -0.8 }], protegido: false });
  });
});

describe('D11: entrar com a SOBREVIVÊNCIA desligada', () => {
  it('a vida guardada fica intacta, jogando, gravando e saindo', () => {
    dados.set(CHAVE_VIDA, VIDA_ANTIGA);
    const j = jogo(false);
    j.passar(5);
    j.gravar();
    vi.advanceTimersByTime(120_000);
    window.dispatchEvent(new Event('pagehide'));
    expect(dados.get(CHAVE_VIDA)).toBe(VIDA_ANTIGA);
  });

  it('ligar a opção recarrega na vida guardada, sem gravar nada por cima antes disso', () => {
    dados.set(CHAVE_VIDA, VIDA_ANTIGA);
    const j = jogo(false);
    j.clicarOpcao();
    expect(j.chamadas).toEqual(['recarregou']);
    expect(dados.get(CHAVE_SOBREVIVENCIA)).toBe('1');
    window.dispatchEvent(new Event('pagehide'));
    j.gravar();
    expect(dados.get(CHAVE_VIDA)).toBe(VIDA_ANTIGA);
    expect(jogo(true).vida.exportarVida()!.ciclo.idadeDias).toBe(7);
  });

  it('sem vida guardada, ligar é na hora', () => {
    const j = jogo(false);
    j.clicarOpcao();
    expect(j.chamadas).toEqual([]);
    expect(j.vida.ligada()).toBe(true);
  });
});

describe('desligar a SOBREVIVÊNCIA na tela de morte', () => {
  it('a tela sai, o recomeço não vem e religar dá uma vida nova que grava', () => {
    dados.set(CHAVE_VIDA, VIDA_ANTIGA);
    const j = jogo(true);
    j.vida.ferir(2, 'predador');
    j.passar(0.3);
    expect(j.vida.morta()).toBe(true);
    expect(els.morte.hidden).toBe(false);
    j.clicarOpcao();
    expect(els.morte.hidden).toBe(true);
    expect(j.chamadas).toEqual(['morreu', 'cancelou']);
    j.passar(30);
    expect(j.chamadas).not.toContain('recomeco');
    expect(j.vida.morta()).toBe(false);
    j.clicarOpcao();
    j.passar(1);
    j.gravar();
    expect(j.vida.morta()).toBe(false);
    expect(guardadaAgora()!.sobrevivencia.necessidades.vida).toBeGreaterThan(0.9);
    expect(guardadaAgora()!.sobrevivencia.ciclo.idadeDias).toBeLessThan(1);
  });
});

describe('o recomeço depois da morte', () => {
  it.each([[true, 1], [false, 0]])('dona do save: %s → recarrega %i vez(es)', (dona, vezes) => {
    const replace = vi.fn();
    vi.stubGlobal('location', { href: 'https://jogo.test/?semente=42&x=16', replace });
    const j = jogo(true, dona);
    j.vida.ferir(2, 'predador');
    j.passar(30);
    expect(j.chamadas).toEqual(['morreu', 'recomeco']);
    expect(replace).toHaveBeenCalledTimes(vezes);
  });
});

describe('o painel da troca de lua', () => {
  it('aberto na hora de sair, volta aberto (e o jogo, em pausa) até o SEGUIR', () => {
    const j = jogo(true);
    els.pularLua.clicar();
    expect(j.vida.pausado()).toBe(true);
    const titulo = els.relatorioTitulo.textContent, regra = els.relatorioRegra.textContent;
    j.gravar();
    els = {};
    const k = jogo(true);
    expect(k.vida.pausado()).toBe(true);
    expect([els.relatorioTitulo.textContent, els.relatorioRegra.textContent]).toEqual([titulo, regra]);
    expect(els.relatorio.hidden).toBe(false);
    (els.relatorioOpcoes.filhos[0] as ElementoFalso).clicar();
    expect(k.vida.pausado()).toBe(false);
    k.gravar();
    expect(guardadaAgora()!.sobrevivencia).not.toHaveProperty('lua');
  });

  it.each([['texto', 'x'], ['sem pesos', { lua: 1, tema: 'forca', nomes: {}, mudanca: null }], ['mudança quebrada', { lua: 1, tema: 'forca', nomes: {}, pesos: {}, mudanca: {} }], ['tema que não existe', { lua: 1, tema: 'nenhum', nomes: {}, pesos: {}, mudanca: null }]])(
    'estragado no save (%s), só ele se perde: a vida volta', (_, lua) => {
      const v = JSON.parse(VIDA_ANTIGA);
      v.sobrevivencia.lua = lua;
      dados.set(CHAVE_VIDA, serializarVida(v));
      const j = jogo(true);
      expect(j.vida.pausado()).toBe(false);
      expect(j.vida.exportarVida()!.ciclo.idadeDias).toBe(7);
    });
});

describe('o golpe em quem está quase sem sono', () => {
  it('a linha de estado avisa que ela vai desmaiar, e por que desmaiou', () => {
    const v = JSON.parse(VIDA_ANTIGA);
    Object.assign(v.sobrevivencia.necessidades, { sono: 0.02, apagada: true });
    dados.set(CHAVE_VIDA, serializarVida(v));
    const j = jogo(true);
    j.vida.ferir(0.2, 'predador');
    expect(els.avisoNec.textContent).toBe('ACORDOU: GOLPE');
    j.passar(2);
    expect(els.avisoNec.textContent).toBe('QUASE SEM SONO: VAI DESMAIAR');
    j.passar(1.3);
    expect(els.avisoNec.textContent).toBe('DESMAIOU: QUASE SEM SONO');
    j.passar(3);
    expect(els.avisoNec.textContent).toBe('APAGADA');
  });
});

describe('morrer dormindo e religar', () => {
  it.each([[0.4, 'pelo toque'], [0, 'apagada']])('a vida nova começa acordada, também à noite (sono %f, %s)', (sono) => {
    const v = JSON.parse(VIDA_ANTIGA);
    v.sobrevivencia.necessidades.sono = sono;
    dados.set(CHAVE_VIDA, serializarVida(v));
    const j = jogo(true, true, 0);
    j.passar(0.2);
    if (!j.vida.dormindo()) j.vida.toqueNoAnimal();
    expect(j.vida.dormindo()).toBe(true);
    j.vida.ferir(2, 'predador');
    j.passar(0.3);
    j.clicarOpcao();
    j.clicarOpcao();
    expect(j.vida.dormindo()).toBe(false);
    j.passar(1);
    expect(j.vida.ligada()).toBe(true);
    expect(j.vida.dormindo()).toBe(false);
    expect(j.vida.obedece()).toBe(true);
  });
});
