import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * O quadro inteiro, com o que cada linha recebe da anterior: trocar duas de lugar muda o jogo, e quase nenhuma troca aparece
 * na tela. `=` é a fase que fecha ali e `+` a etapa.
 */
const ORDEM = `
chao.passo criatura.passo =corpo
streaming.trocar =janela streaming.descartar =descarte streaming.refazer =refeitos streaming.preparar =preparo
streaming.refazerDeNovo =refeitos streaming.descartarDeNovo =descarte
criatura.fatos vento.bote(fatos) flora.batida(fatos) frutos.passo(batida,soprou) interacao.passo(fatos) golpes.passo(fatos) troncos.passo pedras.passo camuflagem.passo(fatos) +vida_eventos
fauna.micro(fatos) +vida_micro fauna.cenario +vida_cenario =vida
relevo.cratera(fatos) fogo.impactos(fatos) corte.bote(fatos) corte.passo copas.cortadas(caiu) =acoes
agua.corrida agua.passo +agua_passo agua.pocas +agua_pocas =agua
fogo.passo fogo.copas copas.queimadas(comCopa) =fogo
caminho.passo =caminho criatura.vista =lobo
camera.passo(dela) interacao.icone flora.clareira(dela) silhueta.passo(dela) tela.sombra =camera
tempo.passo clima.passo(hora) ceu.passo(hora) flora.folhagem(hora) =ceu
superficie.passo(hora) =superficie
flora.grama(hora) caminho.marcas(dela) vento.passo elemento.sinal noAr.passo(hora,ar,gotas) =vento
flora.passagem montanha.pedras(dela) flora.folhasDoChao terraSolta.passo(dela,ar) pegadas.passo(dela) cascos.passo(dela) =pegadas
clima.particulas(hora) noAr.desenho chama.passo =particulas
ceu.nuvens agua.luz +agua_luz agua.fluidez(fatos) +agua_fluidez =luz_agua
tela.estilo som.passo(fatos) =estilo
`.trim().split(/\s+/);

/** As chamadas do quadro, lidas da lista: a linha de um sistema migrado (`fogo.passo`) e a do central (`r.fogo.passo`) têm o mesmo nome. */
const lista = readFileSync(new URL('../src/sistemas/lista.ts', import.meta.url), 'utf8');
function quadroDaLista(): string[] {
  const corpo = lista.split('function quadro(q: Quadro): void {\n')[1].split('\n  }\n')[0].replace(/\/\/.*/g, '');
  return [...corpo.matchAll(/([\w.]+)\(([^()]*)\)/g)].map(([, nome, args]) => {
    if (nome === 'fase') return `=${args.replace('F.', '')}`;
    if (nome === 'etapa') return `+${args.replace('E.', '')}`;
    const recebe = args.split(', ').filter((a) => a && a !== 'q');
    return nome.replace(/^r\./, '') + (recebe.length ? `(${recebe.join()})` : '');
  });
}

it('todo sistema que nasce ouve os avisos', () => {
  const nascem = [...lista.matchAll(/const (\w+) = criar\w+\(jogo\);/g)].map(([, nome]) => nome);
  expect(nascem).toContain('camera');
  expect(/const sistemas: readonly Sistema\[\] = \[(.*)\];/.exec(lista)![1].split(', ')).toEqual(nascem);
});

describe('a ordem do quadro', () => {
  it('é a que o jogo tem hoje, linha a linha', () => expect(quadroDaLista()).toEqual(ORDEM));

  const vem = (antes: string, depois: string): void => {
    const o = quadroDaLista().map((l) => l.replace(/\(.*/, ''));
    expect(o.indexOf(antes), antes).toBeGreaterThanOrEqual(0);
    expect(o.lastIndexOf(depois), depois).toBeGreaterThan(o.lastIndexOf(antes));
  };
  it('o corpo anda antes de a janela trocar, e o que ele fez nasce na janela nova', () => {
    vem('criatura.passo', 'streaming.trocar');
    vem('streaming.trocar', 'criatura.fatos');
  });
  it('as segundas voltas da montagem e do descarte vêm depois de todas as primeiras', () => {
    vem('streaming.preparar', 'streaming.refazerDeNovo');
    vem('streaming.refazerDeNovo', 'streaming.descartarDeNovo');
  });
  it('a batida encerra o traço antes de o quadro refazer a rota', () => vem('flora.batida', 'caminho.passo'));
  it('a cratera e o fogo assustam os bichos só no quadro seguinte', () => {
    for (const depois of ['relevo.cratera', 'fogo.impactos']) vem('fauna.cenario', depois);
  });
  it('o fogo lê a água deste quadro, e o clima e o vento do anterior', () => {
    vem('agua.passo', 'fogo.passo');
    vem('fogo.passo', 'clima.passo');
    vem('fogo.passo', 'vento.passo');
  });
});
