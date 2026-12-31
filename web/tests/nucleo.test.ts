import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { criarAvisador, criarMarcas, ligar, pronto, type Nascimento } from '../src/nucleo';
import type { DoCentral, Jogo, Sistema } from '../src/sistemas/tipos';

const CALADO: Sistema['mudou'] = { janela: 'não o afeta', salto: 'não o afeta', relevo: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta' };

describe('os avisos', () => {
  it('todos ouvem na ordem de nascer, e o aviso feito dentro de outro espera', () => {
    const ouviu: string[] = [];
    const avisar = criarAvisador(() => [
      { mudou: { ...CALADO, lajes: () => { ouviu.push('a lajes'); avisar.salto({ de: { x: 0, y: 0 }, para: { x: 1, y: 1 } }); }, salto: () => void ouviu.push('a salto') } },
      { mudou: { ...CALADO, lajes: () => void ouviu.push('b lajes'), salto: () => void ouviu.push('b salto') } },
      { mudou: CALADO },
    ]);
    avisar.lajes({ onde: null });
    expect(ouviu).toEqual(['a lajes', 'b lajes', 'a salto', 'b salto']);
  });

  it('a resposta que quebra não cala ninguém, e o primeiro erro sai no fim', () => {
    const ouviu: string[] = [];
    const avisar = criarAvisador(() => [
      { mudou: { ...CALADO, lajes: () => { avisar.salto({ de: { x: 0, y: 0 }, para: { x: 1, y: 1 } }); throw new Error('quebrou'); }, salto: () => { throw new Error('também'); } } },
      { mudou: { ...CALADO, lajes: () => void ouviu.push('lajes'), salto: () => void ouviu.push('salto') } },
    ]);
    expect(() => avisar.lajes({ onde: null })).toThrow('quebrou');
    expect(ouviu).toEqual(['lajes', 'salto']);
    // O erro já saiu: o aviso seguinte não o repete.
    expect(() => avisar.relevo({ selo: { x: 0, z: 0, raio: 1, altura: -1 } as never })).not.toThrow();
  });
});

it('a etapa conta desde a fase ou a etapa anterior', () => {
  let agora = 10;
  const feito: [string, number, number?][] = [];
  const m = criarMarcas({ marca: (f) => void feito.push(['fase', f]), etapa: (e, ms) => void feito.push(['etapa', e, ms]) }, () => agora);
  m.fase(1);
  agora = 13;
  m.etapa(7);
  agora = 20;
  m.etapa(8);
  m.fase(2);
  agora = 21;
  m.etapa(9);
  expect(feito).toEqual([['fase', 1], ['etapa', 7, 3], ['etapa', 8, 7], ['fase', 2], ['etapa', 9, 1]]);
});

it('ler uma parte que ainda não existe diz qual', () => {
  expect(() => pronto(null, 'janela')).toThrow('jogo.janela');
  expect(pronto(0, 'vento')).toBe(0);
});

describe('o jogo ligado', () => {
  function montar() {
    const janela = { origem: { x: 0, y: 0 }, mapa: { largura: 80, altura: 80 } };
    const ouviu: string[] = [], alvos = { agora: ['a'] };
    const central = { janela, get alvos() { return alvos.agora; } } as unknown as Omit<DoCentral, 'avisar'>;
    const sistema: Sistema = {
      mudou: { ...CALADO, janela: ({ antes, agora }) => void ouviu.push(`janela ${antes.x}→${agora.x}`), salto: ({ de, para }) => void ouviu.push(`salto ${de.x}→${para.x}`) },
      rebase: (dx, dz) => void ouviu.push(`rebase ${dx},${dz} em ${janela.origem.x}`),
      preparar: ({ mapa }) => void ouviu.push(`preparar ${(mapa as unknown as { nome: string }).nome}`),
      tela: ({ largura, altura }) => void ouviu.push(`tela ${largura}×${altura}`),
      aquecer: (raiz) => void ouviu.push(`aquecer ${raiz.name}`),
    };
    const calado: Sistema = { mudou: CALADO };
    let recebido: Jogo | null = null;
    const ligado = ligar(central, (jogo) => {
      recebido = jogo;
      return { faces: { chao: { marca: 1 } }, sistemas: [calado, sistema], quadro: () => void ouviu.push('quadro') } as unknown as Nascimento;
    });
    return { ligado, janela, ouviu, alvos, recebido: recebido! as Jogo };
  }

  it('o que os sistemas receberam é o mesmo objeto, com as faces e o valor de agora do central', () => {
    const { ligado, recebido, alvos } = montar();
    expect(recebido).toBe(ligado.jogo);
    expect(recebido.chao).toEqual({ marca: 1 });
    alvos.agora = ['b'];
    expect(recebido.alvos).toEqual(['b']);
  });

  it('na troca, o rebase vem com a janela velha no lugar; o salto para dentro dela avisa na hora', () => {
    const { ligado, janela, ouviu } = montar();
    ligado.apareceu({ x: 5, y: 5 }, { x: 60, y: 5 });
    ligado.rebase(16, 0);
    janela.origem = { x: 16, y: 0 };
    ligado.trocou({ x: 0, y: 0 });
    expect(ouviu).toEqual(['salto 5→60', 'rebase 16,0 em 0', 'janela 0→16']);
  });

  it('a tela, o aquecimento e o quadro chegam a quem os tem', () => {
    const { ligado, ouviu } = montar();
    ligado.tela({ modo: 'natural', largura: 400, altura: 900 } as never);
    ligado.aquecer({ name: 'cena' } as never);
    ligado.quadro({} as never);
    expect(ouviu).toEqual(['tela 400×900', 'aquecer cena', 'quadro']);
  });

  it('cada janela é preparada uma vez: antes da troca ou, às pressas, nela, antes do aviso', () => {
    const { ligado, ouviu } = montar();
    const em = (nome: string): never => ({ mapa: { nome } }) as never, a = em('a');
    ligado.preparar(a);
    ligado.trocou({ x: 0, y: 0 }, a);
    ligado.trocou({ x: 0, y: 0 }, em('b'));
    expect(ouviu).toEqual(['preparar a', 'janela 0→0', 'preparar b', 'janela 0→0']);
  });

  it.each([[-1, 5], [80, 5], [5, -1], [5, 80]])('(%i, %i) já é fora da janela: o salto espera', (x, y) => {
    const { ligado, janela, ouviu } = montar();
    ligado.apareceu({ x: 5, y: 5 }, { x, y });
    expect(ouviu).toEqual([]);
    janela.origem = { x: x - 5, y: y - 5 };
    ligado.trocou({ x: 0, y: 0 });
    expect(ouviu).toHaveLength(2);
  });

  it('o salto para fora espera a janela de lá, e dois seguidos viram um', () => {
    const { ligado, janela, ouviu } = montar();
    ligado.apareceu({ x: 5, y: 5 }, { x: 300, y: 5 });
    ligado.apareceu({ x: 300, y: 5 }, { x: 500, y: 5 });
    janela.origem = { x: 16, y: 0 };
    ligado.trocou({ x: 0, y: 0 });
    janela.origem = { x: 464, y: 0 };
    ligado.trocou({ x: 16, y: 0 });
    expect(ouviu).toEqual(['janela 0→16', 'janela 16→464', 'salto 5→500']);
  });
});

describe('o central', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const corpoDe = (nome: string): string => main.split(`function ${nome}(`)[1].split('\n}\n')[0];

  it('chama cada gancho no lugar dele: ninguém os ouve ainda, e a falta de um não aparece no jogo', () => {
    expect(corpoDe('porEm')).toContain('ligado.apareceu(de, { x, y: z });');
    // Só ela anda com a janela por aqui: o corpo anda no `rebase` da criatura.
    expect(corpoDe('rebasearJanela')).toContain('ligado.rebase(dx, dz);');
    expect(corpoDe('rebasearJanela')).not.toContain('corpo.rebasear');
    expect(corpoDe('partesDoCentral')).toContain('medicao: desempenho,');
    expect(corpoDe('avisarTela')).toContain('ligado.tela(');
    // Antes dos alvos: o tamanho deles sai da escala da câmera.
    expect(corpoDe('resize')).toMatch(/ avisarTela\(\);\n {2}pipeline\.celularDeitado/);
    expect(corpoDe('avisarTela')).toContain("toque: matchMedia('(any-pointer: coarse)').matches");
    expect(corpoDe('definirCopasJunto')).toContain('jogo.avisar.copas({ todas: lista, comCopa: inteiras, peloRelevo: cortou });');
    expect(corpoDe('editarRelevo')).toContain('jogo.avisar.relevo(');
    expect(corpoDe('linhasDoCentral')).toContain('jogo.avisar.queimada({ comCopa: copasAgora });');
    expect(corpoDe('bootJanela')).toContain('ligado.preparar({ mapa: mapaJanela, vegetacao, estatico: feito?.estatico });');
    expect(corpoDe('criarCoordenador')).toContain('ligado.preparar({ mapa, vegetacao, estatico });');
    expect(corpoDe('cicloModo')).toMatch(/ avisarTela\(\);[\s\S]*\n {2}if \(world\) ligado\.aquecer\(scene\);/);
    // O vento já existe quando as copas avisam.
    expect(corpoDe('iniciarSistemas')).toMatch(/ vento = new Vento\([\s\S]* definirCopasJunto\(copas\)/);
    expect(corpoDe('iniciarSistemas')).toMatch(/ avisarTela\(\);\n {2}ligado\.aquecer\(scene\);[\s\S]*definirCompiladorFaltantes\(\(raiz\) => \{\n {4}ligado\.aquecer\(raiz\);/);
  });

  // A barra, a pinça e a roda: `sistema_entrada.test.ts`.
  it('leva ⚙ e o teleporte à câmera', () => {
    expect(corpoDe('toggleCameraAuto')).toContain('jogo.camera.ligarAutomatica(liga);');
    expect(corpoDe('iniciarEnsaio')).toContain('jogo.camera.ligarAutomatica(false);');
    expect(corpoDe('quadroDoSalto')).toContain('jogo.camera.focar(la.x, y, la.y);');
  });

  it('faz a criatura nascer na célula do começo, e a põe onde ela já está enquanto a janela de lá não chega', () => {
    expect(corpoDe('bootJanela')).toMatch(/const celula = celulaInicial\(mapaJanela, mundo, semente\);\n {2}corpo = jogo\.criatura\.nascer\(mundo\.centro\(celula\)\);/);
    expect(corpoDe('quadroDoSalto')).toMatch(/ quadrosDoSalto = 0;\n {2}jogo\.criatura\.chegou\(\);/);
    expect(corpoDe('criarCoordenador')).toContain('corpoAnterior: () => jogo.criatura.antes,');
    expect(corpoDe('togglePuloAuto')).toMatch(/ jogo\.criatura\.ligarPuloAuto\(!corpo\.puloAuto\);\n {2}hud\.setPuloAuto\(corpo\.puloAuto\);/);
  });

  it('leva ao resto do jogo o que é da criatura', () => {
    expect(corpoDe('atualizarFluidez')).toContain('tempo: tempoDoPasso(time, jogo.criatura.sobra()),');
    expect(corpoDe('atualizarFluidez')).toContain('comprimento: jogo.criatura.comprimento() / PX,');
    expect(corpoDe('atualizarFluidez')).toContain('jogo.criatura.osso(peitoLobo, pataMundo);');
    expect(corpoDe('patasDoLobo')).toContain('jogo.criatura.osso(patasLobo[i], pataMundo);');
    expect(corpoDe('rastroDeAgua')).toContain('|| !jogo.criatura.correSobreAgua() ||');
    expect(corpoDe('linhasDoCentral')).toMatch(/ pedras\(\{ dt \}, \{ pousos \}\) \{[\s\S]* patas: pousos \}, chaoDasPedras\);/);
    expect(corpoDe('partesDoCentral')).toContain('montanha: { fatorPasso: () => pedrasSoltas?.sim.fatorPasso() ?? 1 },');
    expect(corpoDe('partesDoCentral')).toContain('fogo: { queimando: queimandoEm, acender: acenderEm },');
    expect(main).toContain('jogo.pegadas.ensaiar(x0, z0, x1, z1, galope)');
    // O ensaio mede a corrida e o pulo, e cada parada começa sem o embalo da anterior.
    expect(corpoDe('iniciarEnsaio')).toContain('jogo.criatura.comandos.pararDeCorrer();');
    expect(corpoDe('iniciarEnsaio')).toMatch(/ jogo\.criatura\.comandos\.seguir\(pts\);\n {6}jogo\.criatura\.comandos\.correr\(\);/);
    expect(corpoDe('iniciarEnsaio')).toContain('pular: () => void jogo.criatura.comandos.pular(),');
  });

  it('decide o gesto antes de medir o ritmo do quadro, e o firma no chão antes de a câmera receber a tela nova', () => {
    expect(corpoDe('quadroDoLoop')).toMatch(/\n {2}jogo\.entrada\.decidir\(now, intervalo\);\n[\s\S]*\n {2}const dt = dtReal \* jogo\.entrada\.ritmo\(\);\n {2}time \+= dt;/);
    expect(corpoDe('telaMudou')).toMatch(/ jogo\.entrada\.girou\(\);\n {2}\}\n {2}if \(mudou\) resize\(\);/);
    expect(corpoDe('porNoPonto')).toMatch(/ jogo\.caminho\.gesto\(\)\?\.cancelar\(\);\n {2}porEm\(x, z\);/);
    expect(corpoDe('iniciarSistemas')).toContain('hud.setSensTraco(jogo.caminho.sensibilidade());');
    expect(main).toContain('onSensTraco: (v: number) => jogo.caminho.mudarSensibilidade(v),');
  });

  it('avisa a troca com a janela nova inteira no lugar, o fogo também', () => {
    const troca = main.split('      trocarJanela: (j) => {\n')[1].split('\n      },\n')[0];
    const [ultimaParte, fogo, aviso] = ['agua = j.agua;', 'trocarFogo(vegetacao', 'ligado.trocou(antes, vegetacao && { mapa: j.mapa, vegetacao, estatico: undefined });'].map((t) => troca.indexOf(t));
    expect(ultimaParte).toBeGreaterThan(0);
    expect(fogo).toBeGreaterThan(ultimaParte);
    expect(aviso).toBeGreaterThan(fogo);
  });
});
