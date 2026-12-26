import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// TESTE DA ÁGUA, DO CHÃO E DAS COPAS: um toque no botão faz a rodada inteira, volta ao jogo como estava e mostra a leitura.
// O desenho vira nada: a prova é o caminho e as etapas, não o tempo.
test('TESTE DA ÁGUA: um toque no botão mede as etapas nos três lugares e volta com a leitura', async ({ page }) => {
  test.setTimeout(600_000);
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.stack ?? e.message));
  await semDesenho(page);
  await page.setViewportSize({ width: 240, height: 420 });
  await page.addInitScript(() => { window.__ls0 = { ...localStorage }; });
  const esperarJogo = async () => {
    await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 300_000 });
    await expect(page.locator('#loading')).toHaveClass(/off/);
  };
  await page.goto('/?semente=42&debug=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('galapago-limite-quadros', '30'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await esperarJogo();
  const limite = page.locator('#limiteQuadros');
  await expect(limite).toHaveText('LIMITE DE QUADROS: 30');
  const botao = page.locator('#grupoMedicao #testeAgua');
  await expect(botao).toHaveText('TESTE DA ÁGUA, DO CHÃO E DAS COPAS (≈5 MIN)');
  await botao.evaluate((b) => b.click());
  await page.waitForURL(/ensaio=1/, { timeout: 120_000 });
  await esperarJogo();
  await expect(page.locator('#mapaTestesAndamento')).toContainText('TESTE DA ÁGUA');
  const ensaio = await page.evaluate(() => {
    const m = window.__GALAPAGO__.mapaTestes();
    return { ls: window.__ls0, versao: m.versao, etapas: m.cfg.versoes.agua.gpu.map((g) => [g.estacao, g.etapas]) };
  });
  expect(ensaio.versao).toBe('agua');
  await expect(limite).toHaveText('LIMITE DE QUADROS: 60');
  await page.waitForURL((u) => !u.searchParams.has('ensaio'), { timeout: 500_000 });
  await esperarJogo();
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestesResultado?.(), null, { timeout: 120_000 });
  const { r, ls } = await page.evaluate(() => ({ r: window.__GALAPAGO__.mapaTestesResultado().mapa_testes, ls: window.__ls0 }));
  // Nada gravado no ensaio.
  expect(ls).toEqual(ensaio.ls);
  await expect(limite).toHaveText('LIMITE DE QUADROS: 30');
  expect([r.estado, r.roteiro, r.medidas]).toEqual(['fim', 'agua', []]);
  // O limite de 30 do jogador não vale no teste.
  expect(r.configuracao.limite_quadros).toBe(60);
  expect(r.gpu.map((g) => [g.estacao, g.aviso, g.erros, g.etapas_quebradas])).toEqual(ensaio.etapas.map(([id]) => [id, null, [], undefined]));
  // Cada etapa saiu, inteira ou na lista das que não couberam (a máquina do CI é lenta).
  for (const [i, [, etapas]] of ensaio.etapas.entries()) {
    const feitas = r.gpu[i].resultado.etapas;
    expect([...feitas.map((e) => e.id), ...(r.gpu[i].nao_medidas ?? [])]).toEqual(etapas);
    expect(feitas.length).toBeGreaterThan(0);
    for (const e of feitas) expect(e.quadros).toBe(32);
    expect(Object.keys(r.gpu[i].carga_ms)).toEqual(['inicio', 'fim']);
  }
  const tela = page.locator('#mapaTestesTela');
  await expect(tela).toContainText('TESTE DA ÁGUA, DO CHÃO E DAS COPAS');
  await expect(tela.getByText(/^RESPOSTA: /)).toHaveCount(2);
  await expect(tela).not.toContainText('LIMITE DE QUADROS');
  await expect(tela.locator('#mapaTestesCopiar')).toHaveText('COPIAR RESULTADO');

  await test.step('cancelar no meio das etapas da água: volta ao jogo com o que mediu', async () => {
    await page.evaluate(() => { document.getElementById('mapaTestesTela')?.remove(); document.getElementById('testeAgua').click(); });
    await page.waitForURL(/ensaio=1/, { timeout: 120_000 });
    await esperarJogo();
    const lsDoEnsaio = await page.evaluate(() => {
      const olhar = () => {
        if (window.__GALAPAGO__.mapaTestes().ctx.testeGpu.teste.itemAtual?.etapa?.id === 'agua-enxuta') document.getElementById('mapaTestesCancelar').click();
        else requestAnimationFrame(olhar);
      };
      olhar();
      return window.__ls0;
    });
    await page.waitForURL((u) => !u.searchParams.has('ensaio'), { timeout: 300_000 });
    await esperarJogo();
    const c = await page.evaluate(() => ({ r: window.__GALAPAGO__.mapaTestesResultado().mapa_testes, ls: window.__ls0 }));
    // Nada gravado neste ensaio (o dono do save muda a cada jogo aberto, então a foto é a dele).
    expect(c.ls).toEqual(lsDoEnsaio);
    await expect(limite).toHaveText('LIMITE DE QUADROS: 30');
    expect([c.r.estado, c.r.motivo, c.r.gpu.map((g) => [g.estacao, g.estado])]).toEqual(['interrompido', 'cancelado', [['lago', 'interrompido']]]);
    await expect(tela).toContainText('sem resposta: o lago, que decide, não foi medido');
  });
  expect(erros).toEqual([]);
});
