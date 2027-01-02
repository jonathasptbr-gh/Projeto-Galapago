/**
 * A troca de janela move a origem das posições locais: todo ponto que o `Corpo`
 * guarda anda junto (`rebasear`), e direção não. Campo novo que não esteja nas
 * tabelas daqui reprova: quem o cria diz se é posição.
 */
import { describe, expect, it } from 'vitest';
import { Corpo } from '../src/sim/corpo';
import type { Vec2 } from '../src/sim/vec';

/** Cria pontos distintos e guarda onde cada um nasceu. */
type Ponto = () => Vec2;

/** Os campos com posição local, e como enchê-los de pontos. */
const POSICAO: Record<string, (c: Corpo, p: Ponto) => void> = {
  pos: (c, p) => { c.pos = p(); },
  _antes: (c, p) => { c._antes = p(); },
  rota: (c, p) => { c.rota = [p(), p()]; },
  traco: (c, p) => { c.traco = [p(), p(), p()]; },
  marcas: (c, p) => { c.marcas = [{ tipo: 'batida', ponto: p(), dir: { x: 1, y: 0 }, chave: 'x' }]; },
  efeitos: (c, p) => {
    c.efeitos = [{ tipo: 'tiro', pos: p(), dir: { x: 1, y: 0 }, elemento: 'fogo', raio: 1, andado: 0, alcance: 10, empurrao: 0, velocidade: 1 }];
  },
  impactos: (c, p) => { c.impactos = [p(), p()]; },
  crateras: (c, p) => { c.crateras = [p(), p()]; },
  _tiroEm: (c, p) => { c._tiroEm = p(); },
  esbarraoEm: (c, p) => { c.esbarraoEm = { de: p(), arvore: p() }; },
  _cargaPonto: (c, p) => { c._cargaPonto = p(); },
  _mira: (c, p) => { c._mira = p(); },
  _fazendo: (c, p) => { (c as unknown as { _fazendo: unknown })._fazendo = { oque: 'comer', alvo: p(), t: 0, dura: 1 }; },
  _tracoCorte: (c, p) => { c._tracoCorte = { n: 1, de: p() }; },
  _tracoFeito: (c, p) => { c._tracoFeito = { n: 1, fim: p() }; },
  _puloDecolagem: (c, p) => { c._puloDecolagem = p(); },
  _puloAte: (c, p) => { c._puloAte = p(); },
  _boteDe: (c, p) => { c._boteDe = p(); },
  _boteAte: (c, p) => { c._boteAte = p(); },
  _ultimaPosValida: (c, p) => { c._ultimaPosValida = p(); },
  _ondeCabe: (c, p) => { c['_ondeCabe'] = p(); },
  _recua: (c, p) => { c['_recua'] = p(); },
  _contornoPos: (c, p) => { c._contornoPos = p(); },
  _saida: (c, p) => { c._saida = [p(), p()]; },
  _saidaBarrada: (c, p) => { c._saidaBarrada = [p()]; },
  _semVolta: (c, p) => { c['_semVolta'] = { de: p(), total: 1 }; },
  desvio: (c, p) => { c.desvio.trilha = [p(), p()]; },
};

/** Vetores sem lugar: a troca não pode mexer neles. */
const DIRECAO = ['olhar', '_dirSuave', '_olharSuave', 'ataqueDir', '_inerciaDir', '_direta', '_empurraoExt', '_costas'] as const;

/** Os outros campos que não são número, texto nem liga/desliga, com o motivo de não andarem. */
const SEM_LUGAR: Record<string, string> = {
  ...Object.fromEntries(['defs', 'rotaCfg', 'terreno', '_combate', '_embalo', '_sprintCfg', '_reacaoCfg', '_contato', '_gestoDoTiro'].map((k) => [k, 'ajuste'])),
  ...Object.fromEntries(['_recargas', '_disparadas', 'eventos'].map((k) => [k, 'por nome'])),
  ...Object.fromEntries(['_arcosRota', '_arcosTraco'].map((k) => [k, 'comprimento ao longo do caminho'])),
  ...Object.fromEntries(['_mc', '_mundoReal'].map((k) => [k, 'a `Mundo` da janela: a nova entra no passo seguinte'])),
  ...Object.fromEntries(['_contatoUltimo', '_tocado', '_adereCache', '_religado'].map((k) => [k, 'colisor da `Mundo` da janela: o quadro o refaz'])),
  ...Object.fromEntries(['_esbarradas', '_deslizeC', '_naPonte', '_ponteSaida']
    .map((k) => [k, 'colisor: a troca põe no lugar uma cópia que andou, e o corpo acha o da janela nova (pedra_alta_no_caminho)'])),
  forca: 'tempos das poses, e o que se sabe de cada colisor: o da janela nova é outro, e ela pergunta de novo',
  _trilho: 'rumo e contas do trilho; os pontos dele são a `rota`',
  _arcosTracoDe: 'de que traço saíram os arcos: a troca o zera, e eles são refeitos',
  _boteRota: 'a própria `rota` de quando o bote saiu',
  golpes: 'metros de mundo, que não andam com a janela',
  _manobra: 'ângulos contados do tronco, que não mudam com a janela',
  rng: 'sorteio',
  peso: 'a velocidade e o freio do animal pesado',
  _voo: 'tempo, altura, giro e caminho que falta do voo',
  _antesY: 'altitude do voo no passo anterior',
  _atraiCortes: 'comprimento ao longo do caminho',
  _atraiEspera: 'comprimento ao longo do caminho',
  _saltoPedra: 'o número da pedra em que o salto cai (PT1)',
};

describe('corpo na troca de janela', () => {
  it('todo campo do corpo está classificado: posição, direção ou sem lugar', () => {
    const guardaAlgo = Object.entries(new Corpo()).filter(([, v]) => v === null || v === undefined || typeof v === 'object' || typeof v === 'function');
    const classificados = [...Object.keys(POSICAO), ...DIRECAO, ...Object.keys(SEM_LUGAR)];
    expect(guardaAlgo.map(([k]) => k).sort()).toEqual(classificados.sort());
  });

  it.each(Object.keys(POSICAO))('%s anda com a janela, uma vez só', (campo) => {
    const nascidos: { ponto: Vec2; x: number; y: number }[] = [];
    const c = new Corpo();
    POSICAO[campo](c, () => {
      const ponto = { x: 1000 + 10 * nascidos.length, y: 500 + 7 * nascidos.length };
      nascidos.push({ ponto, ...ponto });
      return ponto;
    });
    c.rebasear(320, 64);
    expect(nascidos.length).toBeGreaterThan(0);
    for (const n of nascidos) expect(n.ponto).toEqual({ x: n.x - 320, y: n.y - 64 });
  });

  it('direção não anda, nem a que vai junto de um ponto', () => {
    const c = new Corpo();
    for (const k of DIRECAO) c[k] = { x: 0.6, y: 0.8 };
    POSICAO.marcas(c, () => ({ x: 0, y: 0 }));
    POSICAO.efeitos(c, () => ({ x: 0, y: 0 }));
    c.rebasear(320, 64);
    for (const k of DIRECAO) expect([k, c[k]]).toEqual([k, { x: 0.6, y: 0.8 }]);
    expect([c.marcas[0].dir, c.efeitos[0].dir]).toEqual([{ x: 1, y: 0 }, { x: 1, y: 0 }]);
  });
});
