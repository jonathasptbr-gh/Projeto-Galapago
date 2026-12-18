import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// T1/T1b — TESTES GUIADOS em sessão única: jogo real (SwiftShader), tela de
// celular em retrato. ⚙ › TESTES GUIADOS mostra os lotes pendentes e um
// COMEÇAR; o cartão diz "PASSO n DE N"; o passo cita botões de outra seção de
// ⚙ (SOBREVIVÊNCIA no RT2); REPETIR O LUGAR volta ao ponto; SAIR guarda e
// CONTINUAR retoma; ◂ volta um passo; no fim, UM resultado com todos os lotes
// (a versão em jogo no cabeçalho), copiado e baixado; nada fica pendente.
// Com GALAPAGO_CAPTURAS=<pasta> grava o cartão, as opções e o resumo.
// B53 (revisão, 2026-12-18): o corte do Playwright é POR teste e a sessão
// inteira num teste só já levava ~11,4 min no CI (cresce a cada lote). A
// sessão é dividida: um teste de ponta a ponta (começar, recolher, responder,
// repetir, sair e continuar, ◂, retomar no ÚLTIMO passo pelo andamento
// guardado e o resultado único) e um teste por trecho de `TRECHO` passos, que
// retoma a sessão no primeiro passo do trecho e avança um a um, conferindo a
// chave e o lugar de cada passo. Juntos cobrem do passo 4 ao último, como o
// AVANÇAR até o fim de antes.

/** Os testes dos dados (a mesma ordem do `import.meta.glob` do jogo: por nome). */
const DIR = new URL('../src/data/testes_guiados/', import.meta.url);
const TESTES = readdirSync(DIR).filter((n) => n.endsWith('.json')).sort()
  .map((n) => JSON.parse(readFileSync(new URL(n, DIR), 'utf8')));
/**
 * A sessão como o jogo a monta (`testes_guiados.montarSessao`): primeiro os
 * passos sem lugar, depois um grupo por lugar na ordem em que aparece (o passo
 * sem lugar fica com o do anterior do mesmo teste) e, no fim, os `ultimo`. A
 * chave é `lote@versão/id`.
 * O teste confere cada chave no cartão (`data-passo`): divergir é falha.
 */
const SESSAO = (() => {
  const todos = [];
  for (const t of TESTES) {
    let lugar = '';
    for (const p of t.passos) {
      if (p.lugar) lugar = p.lugar;
      todos.push({ chave: `${t.lote}@${t.versao}/${p.id}`, lugar, ultimo: p.ultimo === true });
    }
  }
  const ordem = [''];
  for (const s of todos) if (!ordem.includes(s.lugar)) ordem.push(s.lugar);
  const agrupados = ordem.flatMap((l) => todos.filter((s) => s.lugar === l));
  // AC21: os passos `ultimo` (recarregam o jogo) ficam para o fim, na ordem dos dados.
  return [...agrupados.filter((s) => !s.ultimo), ...agrupados.filter((s) => s.ultimo)];
})();
/** Passos por teste de trecho (~0,2 min por passo no CI: cada um bem abaixo de 5 min). */
const TRECHO = 8;

/** O jogo aberto e parado, com os ajudantes da sessão (o mesmo começo de todos os testes). */
async function abrirJogo(page, context, andamento = null) {
  test.setTimeout(900_000);
  // O andamento guardado ANTES do jogo abrir (a lista lê a sessão ao nascer).
  if (andamento) await context.addInitScript((v) => localStorage.setItem('galapago-guiados-sessao', v), JSON.stringify(andamento));
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  page.on('crash', () => errors.push('A página do jogo encerrou inesperadamente'));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  const capturas = process.env.GALAPAGO_CAPTURAS;
  const capturar = async (nome) => {
    if (capturas) await page.screenshot({ path: `${capturas}/${nome}.png` });
  };
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).toHaveClass(/off/);
  await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    g.corpo._autoEspera = 1e9;
    g.corpo.autonomia = 'parado';
  });
  const janelaParada = () => page.evaluate(() => {
    const r = JSON.parse(window.__GALAPAGO__.registro());
    return r.debug.pendente == null && (r.debug.pref == null || r.debug.pref.fase === 'pronto');
  });
  await expect.poll(janelaParada, { timeout: 180_000 }).toBe(true);
  const versaoJogo = (await page.locator('#versaoInfo').textContent()).replace('VERSÃO ', '').trim();

  const cartao = page.locator('#guiadoCartao');
  const progresso = page.locator('#guiadoProgresso');
  const abrirGuiados = async () => {
    await page.getByRole('button', { name: 'Opções', exact: true }).click();
    await page.locator('#configPanel summary', { hasText: 'TESTES GUIADOS' }).click();
  };
  const responder = async (opcao, texto) => {
    await page.locator('#guiadoResponder').click();
    const folha = page.locator('#guiadoFolha');
    await expect(folha).toBeVisible();
    await folha.locator(`.guiadoOpcao[data-opcao="${opcao}"]`).click();
    await expect(folha.locator(`.guiadoOpcao[data-opcao="${opcao}"]`)).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#guiadoCampo').fill(texto);
    return folha;
  };
  return { errors, capturar, versaoJogo, cartao, progresso, abrirGuiados, responder, janelaParada };
}

// Os passos do 4 ao último, em trechos: cada teste retoma a sessão no começo
// do trecho e avança passo a passo (o lugar que manda andar para no começo).
// Os trechos se SOBREPÕEM em 1 passo (o último de um é o primeiro do seguinte):
// toda fronteira é atravessada por AVANÇAR, como na sessão real (o lugar "o
// mais perto até X m" parte de onde o passo anterior deixou), e só o 1º passo
// de cada trecho sai do ponto de nascer.
for (let a = 3, b = 0; b < SESSAO.length; a += TRECHO - 1) {
  b = Math.min(SESSAO.length, a + TRECHO);
  test(`testes guiados: passos ${a + 1} a ${b} de ${SESSAO.length}`, async ({ page, context }) => {
    const { errors, cartao, progresso, abrirGuiados } = await abrirJogo(page, context, { atual: SESSAO[a].chave, respostas: {} });
    const total = SESSAO.length;
    await abrirGuiados();
    await expect(page.locator('#guiadosComecar')).toHaveText(`CONTINUAR · PASSO ${a + 1} DE ${total}`);
    await page.locator('#guiadosComecar').click();
    for (let n = a; n < b; n++) {
      await test.step(`passo ${n + 1}: ${SESSAO[n].chave}`, async () => {
        await expect(progresso).toHaveText(new RegExp(`^PASSO ${n + 1} DE ${total} · `));
        await expect(cartao).toHaveAttribute('data-passo', SESSAO[n].chave);
        if (SESSAO[n].lugar) await expect(cartao).toHaveAttribute('data-lugar', SESSAO[n].lugar);
        // Lugares cujo botão manda andar (nado, ponte, corrida): o teste para no começo.
        if (['nado-rio', 'nado-lago', 'ponte', 'arvore'].includes(await cartao.getAttribute('data-lugar'))) {
          await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.corpo.rota.length), { timeout: 10_000 }).toBe(0);
        }
        if (n + 1 < b) await page.locator('#guiadoAvancar').click();
      });
    }
    if (b === total) await expect(page.locator('#guiadoAvancar')).toHaveText('FIM');
    expect(errors).toEqual([]);
  });
}

// O teste de ponta a ponta vem DEPOIS dos trechos: o CI divide o arquivo em 2
// shards pela ordem (`--fully-parallel --shard n/2`), e o mais longo fica com
// os trechos do fim, não com os do começo (shards de ~4 trechos cada lado).
test('testes guiados: a sessão de ponta a ponta — sair e continuar, retomar no último passo, um resultado só', async ({ page, context }) => {
  const { errors, capturar, versaoJogo, cartao, progresso, abrirGuiados, responder, janelaParada } = await abrirJogo(page, context);
  let total = 0;
  /** O lote do passo 3 (o primeiro do primeiro lugar da sessão: a ordem dos arquivos; hoje o AC15, ao pé da árvore). */
  let lote2 = '';
  let lote3 = '';

  await test.step('⚙ › TESTES GUIADOS: um COMEÇAR para todos os lotes; sem teste avulso', async () => {
    await abrirGuiados();
    await expect(page.locator('#guiadosSessaoInfo')).toContainText(/\d+ LOTES · \d+ PASSOS: /);
    await expect(page.locator('#guiadosLista .guiadoItem')).toHaveCount(1);
    const comecar = page.locator('#guiadosComecar');
    const rotulo = await comecar.textContent();
    expect(rotulo).toMatch(/^COMEÇAR \(\d+ PASSOS\)$/);
    total = Number(/\((\d+)/.exec(rotulo)[1]);
    expect(total).toBeGreaterThanOrEqual(8);
    await comecar.click();
    await expect(page.locator('#configPanel')).not.toHaveClass(/\bon\b/);
    await expect(cartao).toBeVisible();
    // Primeiro os passos que ficam onde ela está (RT2: a barra), com o botão de outra seção de ⚙.
    await expect(progresso).toHaveText(`PASSO 1 DE ${total} · RT2`);
    await expect(cartao.locator('.guiadoBotaoVersao[data-alvo="sobrevivencia"]')).toHaveText(/^SOBREVIVÊNCIA: /);
    await capturar('t1b_cartao');
  });

  await test.step('o cartão recolhe e volta', async () => {
    await page.locator('#guiadoDobrar').click();
    await expect(cartao).toHaveClass(/recolhido/);
    await expect(cartao.locator('.guiadoTexto')).toHaveCount(0);
    await expect(page.locator('#guiadoResponder')).toBeVisible();
    await page.locator('#guiadoDobrar').click();
    await expect(cartao.locator('.guiadoTexto')).toBeVisible();
  });

  await test.step('RESPONDER no passo 1, AVANÇAR até o rio com pedra', async () => {
    const folha = await responder(2, 'sombra forte demais');
    await capturar('t1b_opcoes');
    await page.locator('#guiadoSalvar').click();
    await expect(folha).toBeHidden();
    await expect(progresso).toHaveText(new RegExp(`^PASSO 2 DE ${total} · `));
    lote2 = (await progresso.textContent()).split(' · ')[1].replace(' ✓', '');
    await page.locator('#guiadoAvancar').click();
    await expect(progresso).toHaveText(new RegExp(`^PASSO 3 DE ${total} · `));
    lote3 = (await progresso.textContent()).split(' · ')[1].replace(' ✓', '');
    expect(lote3).toMatch(/^[A-Z]+\d+[a-z]?$/);
    // O passo 3 já é de um lugar: o cartão diz qual (o botão do TELEPORTE que levou até ele).
    await expect(cartao).toHaveAttribute('data-lugar', /^[a-z-]+$/);
    await expect(cartao.locator('.guiadoLugar')).not.toBeEmpty();
  });

  await test.step('REPETIR O LUGAR volta ao ponto do passo', async () => {
    await expect.poll(janelaParada, { timeout: 180_000 }).toBe(true);
    const antes = await page.evaluate(() => ({ ...window.__GALAPAGO__.corpo.pos }));
    await page.evaluate(() => { window.__GALAPAGO__.corpo.pos.x += 12; });
    await page.locator('#guiadoRepetir').click();
    const depois = await page.evaluate(() => ({ ...window.__GALAPAGO__.corpo.pos }));
    expect(Math.hypot(depois.x - antes.x, depois.y - antes.y)).toBeLessThan(0.5);
  });

  await test.step('SAIR guarda onde parou; CONTINUAR retoma no mesmo passo', async () => {
    await page.locator('#guiadoSair').click();
    await expect(cartao).toBeHidden();
    await abrirGuiados();
    await expect(page.locator('#guiadosComecar')).toHaveText(`CONTINUAR · PASSO 3 DE ${total}`);
    await page.locator('#guiadosComecar').click();
    await expect(progresso).toHaveText(`PASSO 3 DE ${total} · ${lote3}`);
    // ◂ volta um passo (para refazer dentro da sessão).
    await page.locator('#guiadoAnterior').click();
    await expect(progresso).toHaveText(`PASSO 2 DE ${total} · ${lote2}`);
    await page.locator('#guiadoAvancar').click();
    await expect(progresso).toHaveText(`PASSO 3 DE ${total} · ${lote3}`);
    const folha = await responder(2, 'espuma clara demais na beira');
    await page.locator('#guiadoSalvar').click();
    await expect(folha).toBeHidden();
    await expect(progresso).toHaveText(new RegExp(`^PASSO 4 DE ${total} · `));
  });

  await test.step('o andamento guardado retoma no ÚLTIMO passo (os do meio: testes de trecho abaixo)', async () => {
    expect(total).toBe(SESSAO.length);
    await page.locator('#guiadoSair').click();
    await expect(cartao).toBeHidden();
    await page.evaluate((ultimo) => {
      const a = JSON.parse(localStorage.getItem('galapago-guiados-sessao'));
      a.atual = ultimo;
      localStorage.setItem('galapago-guiados-sessao', JSON.stringify(a));
    }, SESSAO[total - 1].chave);
    await abrirGuiados();
    // A lista foi desenhada no SAIR (passo 4); o CONTINUAR lê o andamento na hora.
    await expect(page.locator('#guiadosComecar')).toHaveText(/^CONTINUAR · PASSO \d+ DE /);
    await page.locator('#guiadosComecar').click();
    await expect(progresso).toHaveText(new RegExp(`^PASSO ${total} DE ${total} · `));
    await expect(cartao).toHaveAttribute('data-passo', SESSAO[total - 1].chave);
    await expect(page.locator('#guiadoAvancar')).toHaveText('FIM');
    await page.locator('#guiadoAvancar').click();
  });

  await test.step('FIM: UM resultado com todos os lotes, a versão em jogo no cabeçalho; copia e baixa', async () => {
    const resumo = page.locator('#guiadoResumo');
    await expect(resumo).toBeVisible();
    await expect(cartao).toBeHidden();
    const texto = await page.locator('#guiadoTextoResultado').textContent();
    expect(texto.split('\n')[0]).toMatch(new RegExp(`^TESTES GUIADOS — versão do jogo ${versaoJogo.replace(/\./g, '\\.')} · `));
    expect(texto).toMatch(/^\d+ lotes · \d+ passos · 2 respondidos$/m);
    expect(texto).toMatch(/^\[RT2\] .* \(lote publicado na 0\.\d+\.\d+\)$/m);
    expect(texto).toMatch(new RegExp(`^\\[${lote3}\\] .* \\(lote publicado na 0\\.\\d+\\.\\d+\\)$`, 'm'));
    expect(texto).toContain('✎ sombra forte demais');
    expect(texto).toContain('✎ espuma clara demais na beira');
    // Um bloco por lote da sessão.
    expect((texto.match(/^\[/gm) ?? []).length).toBeGreaterThanOrEqual(2);
    await capturar('t1b_resumo');
    await page.locator('#guiadoCopiar').click();
    await expect(page.locator('#guiadoCopiar')).toHaveText('COPIADO ✓');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(texto);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#guiadoBaixar').click()]);
    expect(download.suggestedFilename()).toMatch(/^galapago-testes-guiados-0\.\d+\.[0-9a-z]+-\d{4}-\d\d-\d\d\.md$/);
    await page.locator('#guiadoFechar').click();
    await expect(resumo).toBeHidden();
  });

  await test.step('o resultado saiu: nada pendente, nada guardado', async () => {
    await abrirGuiados();
    await expect(page.locator('#guiadosLista')).toContainText('NENHUM TESTE PENDENTE NESTA VERSÃO.');
    await expect(page.locator('#guiadosComecar')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('galapago-guiados-sessao'))).toBeNull();
  });

  expect(errors).toEqual([]);
});
