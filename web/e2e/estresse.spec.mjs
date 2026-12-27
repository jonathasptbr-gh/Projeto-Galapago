import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// MAPA DE ESTRESSE: o roteiro curto (a mata e o lago na cheia: a rodada fria, o aquecimento e duas rodadas quentes,
// ida e volta) roda até o fim no mundo de ensaio e volta ao save intacto. Só durante a vazão se desenha de verdade. O que se prova aqui é o
// roteiro, a cena igual nas duas rodadas e a tela; o SwiftShader não diz nada do FPS.
test('MAPA DE ESTRESSE: a rodada fria, o aquecimento e duas rodadas quentes em ordens opostas, a mesma cena em todas, o resultado com margem e a volta ao save', async ({ page }) => {
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.stack ?? e.message));
  page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
  await semDesenho(page);
  await page.setViewportSize({ width: 180, height: 320 });
  await page.addInitScript(() => {
    window.__ls0 = JSON.stringify(Object.entries(localStorage).sort());
    // Na vazão o jogo desenha de verdade (sem desenho ela para com erro), e a janela de cada visita fica anotada.
    window.__olharVazao = () => {
      const m = window.__GALAPAGO__.mapaTestes(), { vazao } = m.ctx, P = WebGL2RenderingContext.prototype;
      const comecar = vazao.comecar.bind(vazao), nada = Object.fromEntries(Object.keys(window.__glReal).map((f) => [f, P[f]]));
      vazao.comecar = (plano, aoFim) => {
        sessionStorage.setItem('janelas', JSON.stringify([...JSON.parse(sessionStorage.getItem('janelas') ?? '[]'), m.ctx.janela()]));
        // Na medida que espera firmar a hora da cena fica presa: adiantada 1 h, o jogo normal a deixa, e a medida a traz de volta.
        if (plano.firme && !sessionStorage.getItem('presa')) {
          const { cena } = m.roteiro[m.i].estacao, t = window.__GALAPAGO__.tempo, e = t.estado(), hora = () => Number(t.estado().hora.toFixed(2));
          t.pularPara({ estacao: e.estacao, diaDaEstacao: e.diaDaEstacao, hora: cena.hora + 1 });
          m.ctx.manter(cena, false);
          const solta = hora();
          m.ctx.manter(cena, true);
          sessionStorage.setItem('presa', JSON.stringify([cena.hora, solta, hora()]));
        }
        Object.assign(P, window.__glReal);
        comecar(plano, (erro) => {
          Object.assign(P, nada);
          aoFim(erro);
        });
      };
    };
  });
  const abriu = async () => {
    await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 300_000 });
    await expect(page.locator('#loading')).toHaveClass(/off/);
  };

  await page.goto('/?semente=42&debug=1', { waitUntil: 'domcontentloaded' });
  await abriu();
  await page.evaluate(() => Object.assign(window.__GALAPAGO__.corpo, { _autoEspera: 1e9, autonomia: 'parado' }));
  await expect(page.locator('#grupoMedicao #mapaEstresse')).toHaveText('MAPA DE ESTRESSE (≈15 MIN)');

  await page.evaluate(() => { sessionStorage.removeItem('janelas'); sessionStorage.removeItem('presa'); window.__GALAPAGO__.irAoMapaTestes('estresseCurto'); });
  await page.waitForURL(/ensaio=1/, { timeout: 120_000 });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  const chegada = await page.evaluate(() => { window.__olharVazao(); return window.__ls0; });
  await page.waitForURL((u) => !u.searchParams.has('ensaio'), { timeout: 900_000 });
  await abriu();
  const { ls, janelas, presa, r } = await page.evaluate(() => ({
    ls: window.__ls0, janelas: JSON.parse(sessionStorage.getItem('janelas')), presa: JSON.parse(sessionStorage.getItem('presa')), r: window.__GALAPAGO__.mapaTestesResultado().mapa_testes,
  }));
  // O aquecimento é a primeira medida que espera firmar: na mata, às 10 h.
  expect(presa).toEqual([10, 11, 10]);
  // Nada se gravou no ensaio.
  expect(ls).toBe(chegada);

  expect([r.estado, r.roteiro]).toEqual(['fim', 'estresseCurto']);
  // Parada, só na rodada fria. Sem esperar a tela: a fria, o aquecimento na mata e as quentes, ida e volta.
  expect(r.medidas.map((m) => [m.estacao, m.rodada ?? null])).toEqual([['e-copas', null], ['e-agua', null]]);
  const ordem = [['e-copas', 'fria'], ['e-agua', 'fria'], ['e-copas', 'aquecer'], ['e-copas', 0], ['e-agua', 0], ['e-agua', 1], ['e-copas', 1]];
  expect(r.fps_real.lugares.map((l) => [l.estacao, l.papel ?? l.rodada])).toEqual(ordem);
  for (const l of r.fps_real.lugares) {
    // A cena é a pedida (a cheia no lago) e todo quadro foi desenhado e contado.
    expect(l.aviso, `${l.estacao} ${l.papel ?? l.rodada}`).toBeNull();
    expect(l.sem_desenho).toBe(0);
    expect(l.real.fps).toBeGreaterThan(0);
    // O possível é da rodada fria; as medidas que esperam firmar dizem se firmaram.
    if (l.papel === 'fria') expect(l.comparado.possivel).toBeGreaterThan(0);
    else expect([l.comparado, l.firmou]).toEqual([null, true]);
  }
  for (const m of r.medidas) expect(m.aviso, `${m.estacao} ${m.rodada}`).toBeNull();
  // A mesma estação, vinda de lugares diferentes, cai na mesma janela e desenha a mesma cena.
  expect(janelas).toHaveLength(7);
  for (const k of [2, 3, 6]) expect(janelas[k], `mata ${k}`).toEqual(janelas[0]);
  for (const k of [4, 5]) expect(janelas[k], `lago ${k}`).toEqual(janelas[1]);
  expect(janelas[0]).not.toEqual(janelas[1]);
  const custo = (id, rodada) => r.fps_real.lugares.find((l) => l.estacao === id && l.rodada === rodada).custo;
  for (const id of ['e-copas', 'e-agua']) {
    expect(Math.abs(custo(id, 0).chamadas - custo(id, 1).chamadas), id).toBeLessThanOrEqual(6);
    expect(Math.abs(custo(id, 0).triangulos / custo(id, 1).triangulos - 1), id).toBeLessThan(0.03);
  }

  // O resumo: as duas estações, as duas rodadas e a margem.
  const e = r.estresse;
  expect(e.rodadas).toEqual([0, 1]);
  expect(e.estacoes.map((x) => x.estacao).sort()).toEqual(['e-agua', 'e-copas']);
  for (const x of e.estacoes) {
    expect(x.rodadas).toHaveLength(2);
    expect(x.faixa[0]).toBeLessThanOrEqual(x.fps);
    expect(x.faixa[1]).toBeGreaterThanOrEqual(x.fps);
  }
  expect(e.rodada_pct[0]).toBe(0);
  expect(r.estacoes.map((x) => x.id)).toContain('e-tudo');

  // A tela abre na volta, em português, e o BAIXAR leva tudo.
  const tela = page.locator('#mapaTestesTela');
  await expect(tela).toContainText('MAPA DE ESTRESSE');
  await expect(tela).toContainText('GRAMA E COPAS: MATA FECHADA');
  await expect(tela).toContainText('FPS com o celular quente');
  await expect(tela).toContainText('frio, antes de esquentar');
  await expect(tela).toContainText('antes de medir, esquentou por');
  await expect(tela).toContainText('QUANTO CONFIAR');
  await expect(tela).toContainText('cada rodada em relação à primeira');
  const [arquivo] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('mapaTestesBaixar').click())]);
  expect(arquivo.suggestedFilename()).toMatch(/^galapago-mapa-estresse-/);
  expect(JSON.parse(readFileSync(await arquivo.path(), 'utf8')).mapa_testes.estresse).toEqual(e);
  expect(erros).toEqual([]);
});
