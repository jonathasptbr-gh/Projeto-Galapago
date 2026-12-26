import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// MAPA DE TESTES: o roteiro curto (2 estações, a corrida, 2 etapas do TESTE DE GPU, a
// primeira estação de novo, poucos quadros) roda no mundo de ensaio, volta ao jogo do jogador
// com o save intacto, mostra o resultado e dá o mesmo roteiro duas vezes. O SwiftShader não diz nada de
// tempo: a prova confere o JSON, a volta e a repetição, não números.
test('MAPA DE TESTES: roteiro curto, volta ao save intacto e repetível', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  page.on('crash', () => errors.push('A página do jogo encerrou inesperadamente'));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  await semDesenho(page);
  await page.setViewportSize({ width: 240, height: 420 });
  // Cada carga: o localStorage inteiro no começo, antes de o jogo gravar algo.
  await page.addInitScript(() => {
    const o = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      o[k] = localStorage.getItem(k);
    }
    window.__ls0 = o;
  });

  const esperarJogo = async () => {
    await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 300_000 });
    await expect(page.locator('#loading')).toHaveClass(/off/);
  };
  const lugar = () => page.evaluate(() => {
    const r = JSON.parse(window.__GALAPAGO__.registro());
    return { semente: r.janela.semente, x: r.janela.origem[0] + r.corpo.pos[0] / 32, z: r.janela.origem[1] + r.corpo.pos[1] / 32 };
  });

  // O jogador com uma configuração de teste fora do padrão: a mata em zonas ligada no botão e uma escolha aposentada.
  await page.goto('/?semente=42&debug=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem('galapago-teste-sub-bosque', '1');
    localStorage.setItem('galapago-debug-gpu', '1');
    localStorage.setItem('galapago-caminho-so-destino', '1');
    localStorage.setItem('galapago-fps-na-tela', '1');
    localStorage.setItem('galapago-limite-quadros', '30');
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await esperarJogo();
  // A escolha de um botão que saiu some na abertura.
  expect(await page.evaluate(() => localStorage.getItem('galapago-teste-sub-bosque'))).toBeNull();
  await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    g.corpo._autoEspera = 1e9;
    g.corpo.autonomia = 'parado';
  });
  // O botão mora em MEDIÇÃO E TESTES, com a frase do que faz.
  await expect(page.locator('#grupoMedicao #mapaTestes')).toHaveText('MAPA DE TESTES (≈10 MIN)');
  await expect(page.locator('#grupoMedicao #mapaTestesRapido')).toHaveText('MAPA DE TESTES RÁPIDO (≈2,5 MIN)');
  const antes = await lugar();

  const rodar = async () => {
    await page.evaluate(() => window.__GALAPAGO__.irAoMapaTestes('curto'));
    await page.waitForURL(/ensaio=1/, { timeout: 120_000 });
    await esperarJogo();
    await page.waitForFunction(() => window.__GALAPAGO__?.ensaio === true, null, { timeout: 120_000 });
    const ensaio = await page.evaluate(() => ({ ls: window.__ls0, semente: JSON.parse(window.__GALAPAGO__.registro()).janela.semente }));
    // O roteiro anda sozinho até voltar ao endereço do jogador.
    await page.waitForURL((u) => !u.searchParams.has('ensaio'), { timeout: 800_000 });
    await esperarJogo();
    await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestesResultado?.(), null, { timeout: 120_000 });
    const volta = await page.evaluate(() => ({ ls: window.__ls0, r: window.__GALAPAGO__.mapaTestesResultado() }));
    return { ensaio, volta, depois: await lugar() };
  };

  const a = await rodar();
  // O ensaio é o mundo fixo, não o do jogador.
  expect(a.ensaio.semente).toBe(20261130);
  // Nada gravado no ensaio: o armazenamento na volta é o mesmo da chegada ao ensaio.
  expect(a.volta.ls).toEqual(a.ensaio.ls);
  // O jogo do jogador voltou: a mesma semente e o mesmo lugar.
  expect(a.depois.semente).toBe(antes.semente);
  expect(Math.hypot(a.depois.x - antes.x, a.depois.z - antes.z)).toBeLessThan(0.5);

  const m = a.volta.r.mapa_testes;
  expect(m.estado).toBe('fim');
  expect(m.roteiro).toBe('curto');
  expect(m).toHaveProperty('sha');
  expect(typeof m.versao).toBe('string');
  expect(m.qualidade).toBeTruthy();
  expect(m.dpr).toBeGreaterThan(0);
  // A configuração do ensaio é a fixa do mapa (3×, o resto no padrão), não a do jogador; e vai no JSON.
  expect(m.configuracao.sub_bosque).toBe(3);
  expect(m.configuracao.qualidade).toBe(m.qualidade);
  // O ESPERAR GPU guardado pelo jogador não vale no ensaio; o modo é o padrão.
  expect(m.configuracao.esperar_gpu).toBe(false);
  expect(m.configuracao.calib).toBe(false);
  // O LIMITE DE QUADROS do jogador, sim: o mapa mede no ritmo em que se joga, e o diz.
  expect(m.configuracao.limite_quadros).toBe(30);
  expect(m.configuracao.modo).toBe(m.modo);
  // As escolhas visuais do jogador ficam no padrão no ensaio e vão listadas.
  expect(m.configuracao.escolhas_ignoradas).toMatchObject({ 'galapago-caminho-so-destino': '1', 'galapago-fps-na-tela': '1' });
  expect(m.configuracao.hud).toEqual({ caminho_so_destino: false, fps_na_tela: false });
  expect(m.medidas.map((x) => [x.estacao, x.repete])).toEqual([['mata', false], ['campo', false], ['mata', true]]);
  for (const x of m.medidas) {
    expect(x.quadro.quadros).toBeGreaterThan(0);
    // O potencial é o do lado que demora mais, com a GPU amostrada.
    expect(x.potencial.gpu_ms).toBeGreaterThan(0);
    expect(x.latencia_gpu_ms).toBeGreaterThan(0);
    // A carga fixa foi medida junto (sem desenho o tempo dela não diz nada; a conta se prova em carga_gpu.test).
    for (const k of ['carga_ms', 'relogio', 'relogio_cheio', 'corrigido', 'gpu_em_cargas']) expect(x).toHaveProperty(k);
    // O relógio antes e depois do jogo normal, e os quadros que ele perdeu, com as fases de cada um.
    expect(x.carga_jogo_ms).toHaveLength(2);
    expect(x.carga_cpu_jogo_ms.every((c) => c > 0)).toBe(true);
    expect(x.relogio_jogo).toHaveLength(2);
    expect(x.perdidos.perdidos).toBeLessThanOrEqual(x.quadro.quadros);
    for (const q of x.perdidos.quadros) {
      expect(q.t_ms).toBeGreaterThan(0);
      // As fases somam o trabalho do quadro (sem as menores que 0,1 ms).
      expect(q.fases[q.maior] ?? q.maior_ms).toBeCloseTo(q.maior_ms, 1);
      expect(q).toHaveProperty('faltam_chunks');
    }
    // A fração contada (a conta se prova em potencial.test).
    expect(x.sombra_refeita).toBeGreaterThanOrEqual(0);
    expect(x.sombra_refeita).toBeLessThanOrEqual(1);
    expect(x.potencial.medido_fps).toBeCloseTo(1000 / Math.max(x.potencial.cpu_ms, x.potencial.gpu_ms), -1);
    // E nunca abaixo do que a tela mostrou.
    expect(x.potencial.fps).toBeGreaterThanOrEqual(1000 / x.quadro.media_ms - 0.5);
    for (const k of ['media_ms', 'p50_ms', 'p95_ms', 'p99_ms', 'pior_ms']) expect(x.quadro).toHaveProperty(k);
    expect(x.cena.clima).toBe('limpo');
    // A CPU do desenho: as etapas somam a fase `render` dos mesmos quadros, e o quadro parado volta igual.
    const cpu = x.cpu_desenho;
    expect(cpu).toMatchObject({ voltou_igual: true, erro: null, no_ritmo: { desenhos: 2 }, seguidos: { desenhos: 2 }, vazio_no_ritmo: { desenhos: 2 }, vazio_seguidos: { desenhos: 2 }, chamadas_gl: { quadros: 2 } });
    expect(cpu.jogo.desenhos).toBe(x.quadro.quadros);
    expect(Math.abs(cpu.jogo.render_ms - cpu.jogo.media_ms)).toBeLessThan(0.3 + 0.03 * cpu.jogo.render_ms);
    // No lugar certo e com o custo que se espera dela.
    expect(x.aviso).toBeNull();
  }
  expect(m.do_pior_ao_melhor.map((x) => x.estacao).sort()).toEqual(['campo', 'mata']);
  expect(m.calor).toHaveProperty('queda_pct');
  expect(m.corrida.quadro.quadros).toBeGreaterThan(0);
  expect(m.corrida).toHaveProperty('trabalhos');
  // Cada engasgo sai um a um, com o que se sabe dele, e a vigia do GL sai com a corrida.
  expect(m.corrida.quadros).toHaveLength(Math.min(60, m.corrida.engasgos));
  for (const e of m.corrida.quadros.filter((q) => q.antes)) expect(e).toMatchObject({ fases: expect.any(Object), programas: expect.any(Number), kb: expect.any(Number), gl_ms: expect.any(Number), longas: expect.any(Array), vao: { ms: expect.any(Number), ate: expect.any(String) }, depois_gl_ms: expect.any(Number), desenho: { cena: expect.any(Number) }, coletas: { todas: expect.any(Number), grandes: expect.any(Number) }, antes: { atraso_ms: expect.any(Number), depois_gl_ms: expect.any(Number), msg_worker: expect.any(Number), coletas: expect.any(Object) } });
  expect(m.corrida.coletas).toMatchObject({ todas: expect.any(Number), grandes: expect.any(Number), quadros_com: expect.any(Number) });
  // Os canários no Chrome de verdade: a coleta grande forçada se conta, e as pequenas do roteiro ficam à parte.
  const cdp = await page.context().newCDPSession(page), coletas = () => page.evaluate(() => [window.__GALAPAGO__.desempenho.totalColetas, window.__GALAPAGO__.desempenho.totalGc]);
  const [todas, grandes] = await coletas();
  expect(todas).toBeGreaterThan(grandes);
  // O canário velho pode ter acabado de nascer: até envelhecer, a grande não o leva.
  await expect.poll(async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await coletas())[1];
  }).toBeGreaterThan(grandes);
  // A da GPU é um relance só: vem `null` quando o ruído engole a amostra.
  expect(m.corrida.carga_jogo_ms).toHaveLength(2);
  expect(m.corrida.carga_cpu_jogo_ms.every((c) => c > 0)).toBe(true);
  expect(m.gpu.map((x) => [x.estacao, x.estado])).toEqual([['mata', 'fim']]);
  expect(m.gpu[0].aviso).toBeNull();
  // A carga fixa nas duas pontas do TESTE DE GPU.
  expect(Object.keys(m.gpu[0].carga_ms)).toEqual(['inicio', 'fim']);
  expect(m.gpu[0].relogio).toHaveLength(2);
  expect(m.gpu[0].resultado.etapas.map((e) => e.id).sort()).toEqual(['ceu', 'lobo']);
  // O registro do ensaio vai junto: um botão só copia tudo.
  expect(m.registro.janela.semente).toBe(20261130);
  // A tela abre sozinha na volta, por cima do jogo; o resultado também vai no COPIAR REGISTRO.
  expect(await page.evaluate(() => JSON.parse(window.__GALAPAGO__.registro()).mapa_testes.estado)).toBe('fim');
  await expect(page.locator('#mapaTestesTela')).toContainText('DO PIOR AO MELHOR');
  await expect(page.locator('#mapaTestesTela #mapaTestesCopiar')).toHaveText('COPIAR RESULTADO');
  // BAIXAR RESULTADO entrega em arquivo o mesmo texto do copiar.
  const baixarIgualAoCopiar = async () => {
    await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.__copiado = t; }; });
    await page.locator('#mapaTestesCopiar').click();
    const [arquivo] = await Promise.all([page.waitForEvent('download'), page.locator('#mapaTestesBaixar').click()]);
    expect(arquivo.suggestedFilename()).toMatch(/^galapago-mapa-testes-.+-\d{4}-\d\d-\d\d-\d\dh\d\dm\d\d\.json$/);
    expect(arquivo.suggestedFilename()).toContain(m.versao);
    expect(readFileSync(await arquivo.path(), 'utf8')).toBe(await page.evaluate(() => window.__copiado));
    expect(JSON.parse(await page.evaluate(() => window.__copiado)).mapa_testes.medidas).toEqual(m.medidas);
    await expect(page.locator('#mapaTestesBaixar')).toHaveText('BAIXADO: VEJA EM DOWNLOADS');
  };
  await baixarIgualAoCopiar();
  await page.evaluate(() => document.getElementById('mapaTestesFechar').click());
  await expect(page.locator('#mapaTestesTela')).toHaveCount(0);
  // Reabre em ⚙ › MEDIÇÃO E TESTES.
  await page.evaluate(() => document.getElementById('mapaTestesResultado').click());
  await expect(page.locator('#mapaTestesTela')).toHaveCount(1);
  await baixarIgualAoCopiar();

  await test.step('duas rodadas: as mesmas posições, climas e horas', async () => {
    const b = await rodar();
    const roteiro = (r) => r.mapa_testes.medidas.map((x) => [x.estacao, x.pos, x.cena.clima]);
    expect(roteiro(b.volta.r)).toEqual(roteiro(a.volta.r));
    // O relógio anda enquanto a cena se apronta, e a volta ao mesmo mundo é mais rápida que a primeira ida.
    b.volta.r.mapa_testes.medidas.forEach((x, i) => expect(Math.abs(x.cena.hora - a.volta.r.mapa_testes.medidas[i].cena.hora)).toBeLessThan(0.1));
    expect(b.volta.ls).toEqual(b.ensaio.ls);
    expect(Math.hypot(b.depois.x - antes.x, b.depois.z - antes.z)).toBeLessThan(0.5);
  });
  await test.step('cancelar no meio do TESTE DE GPU, com a aba sem lugar para o registro: volta ao jogo com o que mediu', async () => {
    await page.evaluate(() => { document.getElementById('mapaTestesTela')?.remove(); window.__GALAPAGO__.irAoMapaTestes('curto'); });
    await page.waitForURL(/ensaio=1/, { timeout: 120_000 });
    await esperarJogo();
    await page.evaluate(() => {
      const por = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (this === sessionStorage && v.includes('"registro":{')) throw new Error('cheia (de propósito)');
        por.call(this, k, v);
      };
      const olhar = () => {
        if (window.__GALAPAGO__.mapaTestes().ctx.testeGpu.teste.progresso.feito > 1) document.getElementById('mapaTestesCancelar').click();
        else requestAnimationFrame(olhar);
      };
      olhar();
    });
    await page.waitForURL((u) => !u.searchParams.has('ensaio'), { timeout: 800_000 });
    await esperarJogo();
    const c = (await page.evaluate(() => window.__GALAPAGO__.mapaTestesResultado())).mapa_testes;
    expect([c.estado, c.motivo, c.registro]).toEqual(['interrompido', 'cancelado', null]);
    expect(c.gpu.map((x) => [x.estacao, x.estado])).toEqual([['mata', 'interrompido']]);
    expect(c.medidas.length).toBeGreaterThan(0);
    await expect(page.locator('#mapaTestesTela')).toContainText('interrompido (cancelado)');
  });
  await test.step('cancelar na chegada ao segundo lugar: só a medida do primeiro', async () => {
    await page.evaluate(() => { document.getElementById('mapaTestesTela')?.remove(); window.__GALAPAGO__.irAoMapaTestes('curto'); });
    await page.waitForURL(/ensaio=1/, { timeout: 120_000 });
    await esperarJogo();
    await page.evaluate(() => {
      const olhar = () => {
        if (window.__GALAPAGO__.mapaTestes().passoAtual === 1) document.getElementById('mapaTestesCancelar').click();
        else requestAnimationFrame(olhar);
      };
      olhar();
    });
    await page.waitForURL((u) => !u.searchParams.has('ensaio'), { timeout: 800_000 });
    await esperarJogo();
    const c = (await page.evaluate(() => window.__GALAPAGO__.mapaTestesResultado())).mapa_testes;
    expect(c.medidas.map((x) => x.estacao)).toEqual(['mata']);
  });
  expect(errors.filter((e) => !e.includes('não coube na aba'))).toEqual([]);
});
