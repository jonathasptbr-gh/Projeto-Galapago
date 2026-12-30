import { expect, test } from '@playwright/test';
import { desenhar, pararRelogio } from './sem_desenho.mjs';

// AC6b: SEM o teto de 8 quadros, o mapa de sombra guardado continua igual ao
// redesenho completo depois de cada evento do jogo. A cada conferência, o mapa
// do último quadro (N remendos depois do último redesenho) é copiado; o mesmo
// instante é redesenhado do zero (jogo parado, a luz na pose do mapa guardado:
// o sol que andou dentro da tolerância não entra na conta) e as duas
// profundidades são comparadas texel a texel na região que os dois desenharam.
// Qualquer mudança que a assinatura, a invalidação ou os uniformes vigiados
// deixassem passar aparece aqui como texel diferente.
//
// Na mistura de dois mapas quem muda na cena espera o relógio: a conferência vem
// depois de dois intervalos dele (`ASSENTAR`), nunca no quadro que desenhou, e
// olha também o mapa de antes (`conferirOsDois`).
//
// Duas metades, cada uma com o jogo aberto do zero: no CI elas se repartem entre os jobs.
let pagina, errors, resultados, quadros, conferir, conferirOsDois, passo, relogio;
/** Quadros de 16 ms em dois intervalos da mistura, e um a mais. */
const ASSENTAR = 17;

/** O que muda o mundo na primeira metade; a segunda repete tudo no preparo. */
const ACOES = {
  acender: () => {
    const g = window.__GALAPAGO__;
    const c = g.mundo.celulaDe(g.corpo.pos);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      g.fogo.acender({ x: c.x + dx, y: c.y + dy });
    }
  },
  fogo: (segundos) => {
    const g = window.__GALAPAGO__;
    for (let i = 0; i < segundos * 2; i++) (g.fogo.__passo ?? g.fogo.passo).call(g.fogo, 0.5);
    return g.fogo.focosVivos();
  },
  relevo: (tipo) => window.__GALAPAGO__.editarRelevo(tipo),
  porte: () => window.__GALAPAGO__.world.wolf.root.scale.multiplyScalar(1.25),
  outono: () => window.__GALAPAGO__.tempo.pularPara({ estacao: 2, diaDaEstacao: 20, hora: 10 }),
  velocidade: (v) => window.__GALAPAGO__.tempo.definirVelocidade(v),
};

test.beforeEach(async ({ page }, { title }) => {
  errors = [];
  pagina = page;
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  page.on('crash', () => errors.push('A página do jogo encerrou inesperadamente'));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  await page.setViewportSize({ width: 240, height: 420 });
  await page.clock.install();
  await page.goto(`/?semente=${/semente (\d+)/.exec(title)?.[1] ?? 42}&modo=${title.includes('no ARTÍSTICO') ? 'artistico' : 'natural'}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).toHaveClass(/off/);
  await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    g.corpo._autoEspera = 1e9;
    g.corpo.autonomia = 'parado';
  });
  // Até o relógio parar ninguém olha a imagem: desenhar esses ~300 quadros levava minutos no CI.
  await desenhar(page, false);
  await expect.poll(() => page.evaluate(() => {
    const r = JSON.parse(window.__GALAPAGO__.registro());
    return r.debug.pendente == null && (r.debug.pref == null || r.debug.pref.fase === 'pronto') && !!window.__GALAPAGO__.cenaJanela;
  }), { timeout: 180_000 }).toBe(true);
  await pararRelogio(page);
  // A prova é o mapa de sombra: a tela por software custaria a maior parte do quadro.
  await desenhar(page, 'sombra');
  await page.evaluate(() => {
    window.__GALAPAGO__.invalidarSombra('preparo');
    // DS27: o redesenho de referência lê a mesma lista; ela se confere à parte, contra a cena inteira.
    window.__GALAPAGO__.recorteFlora.percurso.conferir = true;
  });

  quadros = async (n) => {
    for (let i = 0; i < n; i++) await page.clock.runFor(16);
  };
  resultados = [];
  // O mapa do último quadro × o redesenho do mesmo instante na mesma pose.
  // Controle: o lobo escondido só no redesenho de referência (a conferência tem de ver a diferença).
  // `deAntes`: o mapa que ainda pesa na mistura, na pose dele.
  conferir = async (rotulo, controle = false, deAntes = false) => {
    for (let i = 0; i < 3 && await page.evaluate(() => window.__GALAPAGO__.cacheSombra.ultimo === 'redesenho'); i++) await quadros(1);
    const r = await page.evaluate(([rot, ctl, deAntes]) => {
      const g = window.__GALAPAGO__, P = WebGL2RenderingContext.prototype;
      const conf = (window.__confSombra ??= g.conferenciaSombra());
      const sol = g.world.sun;
      const c = g.cacheSombra;
      const info = { rotulo: rot, ultimo: c.ultimo, motivo: c.ultimoMotivo, seguidos: c.seguidos, mundo: c.mundo };
      const e = g.sombraGuardada.estado(deAntes);
      info.contorno = !!e?.contorno;
      info.passo = e?.passo;
      if (!e || c.ultimo === 'inteiro' || c.ultimo === 'pulo') return { ...info, semCache: true };
      const camA = sol.shadow.camera.matrixWorld.toArray();
      const a = conf.copiar(sol, e.mapa);
      const luz = sol.position.clone(), alvo = sol.target.position.clone();
      sol.position.copy(e.luz);
      sol.target.position.copy(e.alvo);
      // DS42: e a caixa no mesmo lugar do mapa: a vista que andou desde o redesenho pediria outro.
      g.sombraGuardada.passo = e.passo;
      const lobo = g.world.wolf.root;
      if (ctl) lobo.visible = false;
      // DS19: a referência leva o chão inteiro (o avesso pedido por escrito é o mesmo desenho, e o corte não mexe nele).
      let chao = null;
      g.scene.traverse((o) => { if (o.name === 'terreno_gerado') chao = o.material; });
      chao.shadowSide = 1;
      // E o retângulo inteiro: o corte pelo contorno não pode mudar o que a vista lê.
      g.otim.contornoSombra = false;
      // DS33: nem a gêmea indexada, que deixa fora a folha caída.
      g.otim.sombraIndexada = false;
      let e2, b, camB;
      try {
        g.invalidarSombra('conferir');
        g.testeGpu.desenharParado();
        e2 = g.sombraGuardada.estado();
        b = conf.copiar(sol);
        camB = sol.shadow.camera.matrixWorld.toArray();
        // O mapa volta à regra do jogo na mesma pose: sem isto o próximo quadro se refaria e esconderia a mudança que ninguém avisou.
        chao.shadowSide = null;
        g.otim.contornoSombra = g.otim.sombraIndexada = true;
        lobo.visible = true;
        g.invalidarSombra('conferir');
        g.testeGpu.desenharParado();
      } finally {
        sol.position.copy(luz);
        sol.target.position.copy(alvo);
        g.sombraGuardada.passo = null;
        lobo.visible = true;
        chao.shadowSide = null;
        g.otim.contornoSombra = g.otim.sombraIndexada = true;
      }
      const regiao = e2 ? [
        Math.max(e.regiao[0], e2.regiao[0]), Math.max(e.regiao[1], e2.regiao[1]),
        Math.min(e.regiao[2], e2.regiao[2]), Math.min(e.regiao[3], e2.regiao[3]),
      ] : [0, 0, 0, 0];
      // A comparação é um desenho num alvo do tamanho da região: sempre de verdade.
      const guardadas = Object.fromEntries(Object.keys(window.__glReal).map((f) => [f, P[f]]));
      Object.assign(P, window.__glReal);
      const cmp = conf.comparar(a, b, regiao, e.contorno, e.depois);
      Object.assign(P, guardadas);
      conf.soltar(a);
      conf.soltar(b);
      return {
        ...info,
        redesenhoB: `${c.ultimo}:${c.ultimoMotivo}`,
        mesmaPose: !!e2 && e2.luz.equals(e.luz) && e2.alvo.equals(e.alvo) && (deAntes || camA.every((v, i) => v === camB[i])),
        regiao,
        ...cmp,
      };
    }, [rotulo, controle, deAntes]);
    resultados.push(r);
    console.log('AC6b', JSON.stringify(r));
    return r;
  };
  passo = async (rotulo, acao, n, arg) => {
    if (acao) await page.evaluate(acao, arg);
    await quadros(n + ASSENTAR);
    // O relevo vem do Worker, no tempo de verdade: sem mapa novo desde a conferência anterior, ele ainda não chegou.
    if (acao === ACOES.relevo) {
      for (let i = 0; i < 100 && await page.evaluate(() => window.__GALAPAGO__.cacheSombra.ultimoMotivo === 'conferir'); i++) await quadros(6);
    }
    // O que ainda muda (o fogo que queima, a faixa que esmaece) espera o relógio: a conferência é com a cena assentada.
    const assentada = () => page.evaluate((n) => {
      const g = window.__GALAPAGO__, c = g.cacheSombra;
      return g.esmaecerSombra.estado.ativas === 0 && (c.ultimo !== 'remendo' || c.ultimoMotivo === 'sol' || c.seguidos >= n);
    }, 2 * ASSENTAR);
    for (let i = 0; i < 40 && !(await assentada()); i++) await quadros(6);
    if (await page.evaluate(() => window.__GALAPAGO__.cacheSombra.ultimoMotivo === 'sol')) await quadros(ASSENTAR);
    return conferir(rotulo);
  };
  // Com o sol andando: o mapa de antes no meio do peso, e depois o novo. A conferência zera a mistura: cada um espera os seus mapas.
  conferirOsDois = async (rotulo) => {
    const pesando = () => page.evaluate(() => { const c = window.__GALAPAGO__.cacheSombra; return c.ultimo === 'remendo' && c.pesoAntes > 0.2 && c.pesoAntes < 0.8; });
    await quadros(ASSENTAR);
    for (let i = 0; i < 60 && !(await pesando()); i++) await quadros(1);
    expect(await pesando(), `${rotulo}: dois mapas em uso`).toBe(true);
    await conferir(`${rotulo}, o mapa de antes`, false, true);
    await quadros(ASSENTAR);
    await conferir(`${rotulo}, o novo`);
  };

  // O relógio do dia parado: o sol não redesenha, os remendos se acumulam e só os
  // eventos mudam o mapa. O fogo para junto: aceso, ele queima a flora sem parar, e a mistura teria sempre uma mudança à
  // espera do próximo mapa. O Worker e o lobo seguem no tempo real do laço.
  relogio = (anda) => page.evaluate((a) => {
    const { tempo: t, fogo: f } = window.__GALAPAGO__;
    t.__avancar ??= t.avancar;
    t.avancar = a ? t.__avancar : () => {};
    f.__passo ??= f.passo;
    f.passo = a ? f.__passo : () => {};
  }, anda);
});

test('sombra guardada sem teto: o mapa é o do redesenho depois de fogo, cratera, aterro, porte e queda das folhas', async () => {
  // Nada acontece: só o sol andando (o redesenho pelo sol a cada poucos quadros) e o lobo respirando.
  await conferirOsDois('sol andando');
  await relogio(false);
  await passo('parado', null, 16);
  // Fogo começando ao lado do lobo, alastrando, queimando a flora e apagando.
  await passo('fogo aceso', ACOES.acender, 12);
  // O fogo anda em passos grandes da simulação (o laço só mostra): alastra e queima a flora.
  await passo('fogo alastrando', ACOES.fogo, 12, 20);
  await passo('fogo apagando', ACOES.fogo, 12, 600);
  // Cratera e aterro ao lado do lobo (chunks refeitos no Worker).
  await passo('cratera', ACOES.relevo, 16, 'cratera');
  await passo('aterro', ACOES.relevo, 16, 'aterro');
  // O corpo cresce (a escala da raiz muda).
  await passo('porte', ACOES.porte, 10);
  // Outono: a queda das folhas (T3, `uQuedaT3`) andando com o relógio rápido.
  await passo('outono', ACOES.outono, 12);
  await relogio(true);
  await passo('queda andando', ACOES.velocidade, 12, 60);
  await relogio(false);
  await passo('queda parada', ACOES.velocidade, 12, 1);
  await provar({ conferidas: 8, remendos: 6 });
});

test('sombra guardada sem teto: o mapa é o do redesenho depois de chuva, neve, caminhada e streaming', async ({ page }) => {
  await relogio(false);
  // O mundo como a primeira metade o deixa: flora queimada, chunks refeitos, lobo maior e folhas caindo.
  // Sem desenhar; o mapa de sombra é refeito inteiro antes da primeira conferência.
  await desenhar(page, false);
  for (const [acao, n, arg] of [[ACOES.acender, 12], [ACOES.fogo, 12, 20], [ACOES.fogo, 12, 600], [ACOES.relevo, 16, 'cratera'], [ACOES.relevo, 16, 'aterro'], [ACOES.porte, 10], [ACOES.outono, 12]]) {
    await page.evaluate(acao, arg);
    await quadros(n);
  }
  await relogio(true);
  await page.evaluate(ACOES.velocidade, 60);
  await quadros(12);
  await relogio(false);
  await page.evaluate(ACOES.velocidade, 1);
  await desenhar(page, 'sombra');
  await page.evaluate(() => window.__GALAPAGO__.invalidarSombra('preparo'));
  await quadros(12);
  // Chuva e neve (clima forçado, como o botão).
  await passo('chuva', () => window.__GALAPAGO__.clima.forcar('chuva'), 10);
  await passo('neve', () => {
    const g = window.__GALAPAGO__;
    g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 11 });
    g.clima.forcar('chuva', -5);
  }, 12);
  await passo('clima auto', () => window.__GALAPAGO__.clima.forcar(null), 12);
  // O lobo anda pela flora (vento de passagem, pêndulo, pegadas, câmera e mapa preso ao mundo) e para.
  await passo('caminhada', () => {
    const g = window.__GALAPAGO__;
    const c = g.mundo.celulaDe(g.corpo.pos);
    const pontos = [];
    for (let k = 0; k <= 8; k++) pontos.push(g.mundo.centro({ x: c.x + k, y: c.y + Math.round(k / 3) }));
    g.corpo.tracar(pontos, g.mundo, true);
    g.corpo.finalizarRota();
  }, 50);
  await passo('caminhada parada', null, 16);
  // DS42: a caixa longe do foco (onde a mata alta a põe): o remendo do lobo e as faixas vão para o mapa guardado ali.
  for (const fora of [[160, -120], [-140, 180]]) {
    await page.evaluate((k) => {
      const g = window.__GALAPAGO__, c = g.mundo.celulaDe(g.corpo.pos), pontos = [];
      g.sombraGuardada.passo = k;
      g.invalidarSombra('preparo');
      for (let i = 0; i <= 6; i++) pontos.push(g.mundo.centro({ x: c.x + i, y: c.y }));
      g.corpo.tracar(pontos, g.mundo, true);
      g.corpo.finalizarRota();
    }, fora);
    const r = await passo(`caixa em ${fora}`, null, 14);
    expect(r.passo).toEqual(fora);
    expect(r.ultimo, 'remendo com a caixa fora do foco').toBe('remendo');
  }
  // Streaming: o lobo salta ~24 células e a janela monta chunks em volta.
  // (Enquanto eles entram e esmaecem o mapa espera o relógio: a conferência é depois do último.)
  await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    const c = g.mundo.celulaDe(g.corpo.pos);
    for (let r = 24; r < 40; r++) {
      for (const [dx, dy] of [[r, 0], [0, r], [-r, 0], [0, -r]]) {
        const p = { x: c.x + dx, y: c.y + dy };
        if (g.mundo.andavel(p, 'superficie')) {
          g.corpo.pos = g.mundo.centro(p);
          return;
        }
      }
    }
  });
  await quadros(30 + ASSENTAR);
  await passo('streaming assentado', null, 20);

  await provar({ conferidas: 5, remendos: 2 });
});

// DS20: a origem da janela anda, o mundo não: a troca não refaz o mapa guardado, e ele segue o do redesenho.
test('sombra guardada na troca de janela: não se refaz, e o mapa é o do redesenho', async ({ page }) => {
  await relogio(false);
  // De perto e ao meio-dia, os chunks que entram e saem caem fora da região guardada: só a troca poderia refazer o mapa.
  await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    g.rig.setHeight(6);
    g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 12 });
  });
  await quadros(30);
  const estado = () => page.evaluate(() => {
    const g = window.__GALAPAGO__, c = g.cacheSombra;
    return { x: g.origem.x, secos: c.secos, motivos: { ...c.motivos } };
  });
  let guardadas = 0;
  for (let n = 0; n < 2; n++) {
    // Ela anda devagar para leste até a janela trocar; a cada quadro, o que o mapa fez.
    let antes = await estado(), agora = antes;
    for (let i = 0; i < 600 && agora.x === antes.x; i++) {
      antes = agora;
      await page.evaluate(() => { window.__GALAPAGO__.corpo.pos.x += 0.2 * 32; });
      await quadros(1);
      agora = await estado();
    }
    expect(agora.x, 'a janela trocou').not.toBe(antes.x);
    if (agora.secos === antes.secos) guardadas++;
    await conferir(`troca ${n + 1}`);
    await passo(`troca ${n + 1}, mais 10 quadros`, null, 10);
    expect(Object.keys((await estado()).motivos)).not.toContain('rebase');
  }
  expect(guardadas, 'trocas em que o mapa não entrou de uma vez').toBe(2);
  await provar({ conferidas: 4, remendos: 2 });
});

// CP1: a CÂMERA PRÓXIMA (perspectiva) no meio da pinça, no fim dela, andando, girando e deitada.
test('sombra guardada na CÂMERA PRÓXIMA: o mapa é o do redesenho', async ({ page }) => {
  await relogio(false);
  const altura = (z) => window.__GALAPAGO__.rig.setHeight(z);
  // Perto, a janela do mapa troca mais cedo; enquanto os chunks novos esmaecem, o mapa se refaz a cada nível do esmaecer.
  const assentar = async () => {
    for (let calmos = 0, i = 0; calmos < 3 && i < 40; i++) {
      await quadros(10);
      calmos = await page.evaluate(() => window.__GALAPAGO__.esmaecerSombra.estado.ativas) === 0 ? calmos + 1 : 0;
    }
  };
  await assentar();
  // DO1: no meio do esmaecer, o mapa só se refaz quando a grade muda de nível, e é sempre o do redesenho.
  await page.evaluate(() => {
    const c = window.__GALAPAGO__.corpo;
    c.pos = { x: c.pos.x + 25 * 32, y: c.pos.y };
  });
  const esmaecendo = () => page.evaluate(() => window.__GALAPAGO__.esmaecerSombra.estado.ativas > 0);
  for (let i = 0; i < 200 && !(await esmaecendo()); i++) await quadros(1);
  // Cada nível espera o relógio, e o mapa guardado nunca fica mais de um intervalo para trás.
  const redesenhos = () => page.evaluate(() => window.__GALAPAGO__.cacheSombra.redesenhos);
  const antes = await redesenhos();
  await quadros(32);
  expect(await esmaecendo()).toBe(true);
  expect((await redesenhos()) - antes, 'mapas em quatro intervalos do esmaecer').toBeGreaterThanOrEqual(3);
  expect((await redesenhos()) - antes, 'mapas em quatro intervalos do esmaecer').toBeLessThanOrEqual(6);
  await assentar();
  await passo('esmaecer acabado', null, 0);
  // No começo da pinça a câmera está a centenas de unidades: a névoa da cena vai junto, senão cobriria tudo.
  await page.evaluate(altura, 17);
  await quadros(10);
  const longe = await page.evaluate(() => ({ camera: window.__GALAPAGO__.rig.distance, nevoa: window.__GALAPAGO__.scene.fog.near }));
  expect(longe.camera).toBeGreaterThan(200);
  expect(longe.nevoa).toBeGreaterThan(longe.camera - 60);
  await passo('meio da pinça', altura, 20, 11);
  await passo('fim da pinça', altura, 20, 6);
  expect(await page.evaluate(() => window.__GALAPAGO__.rig.camera.isPerspectiveCamera)).toBe(true);
  await passo('giro', () => { window.__GALAPAGO__.rig.yaw += 2; }, 16);
  await passo('caminhada', () => {
    const g = window.__GALAPAGO__;
    const c = g.mundo.celulaDe(g.corpo.pos);
    const pontos = [];
    for (let k = 0; k <= 8; k++) pontos.push(g.mundo.centro({ x: c.x + k, y: c.y + Math.round(k / 3) }));
    g.corpo.tracar(pontos, g.mundo, true);
    g.corpo.finalizarRota();
  }, 40);
  await assentar();
  await passo('caminhada parada', null, 16);
  await page.setViewportSize({ width: 420, height: 240 });
  await passo('deitado', null, 16);
  await provar({ conferidas: 5, remendos: 3 });
});

// DS19: com o sol andando o redesenho só leva o que alcança o contorno da vista. Dentro dele, o mapa é o do retângulo inteiro, menos quem está depois da vista no sentido da luz.
for (const [semente, estacao, hora] of [[42, 2, 10], [7, 0, 8.5], [1234, 1, 15.5]]) {
  test(`contorno da sombra na semente ${semente}: o mapa é o do retângulo inteiro`, async ({ page }) => {
    await page.evaluate(([e, h]) => window.__GALAPAGO__.tempo.pularPara({ estacao: e, diaDaEstacao: 14, hora: h }), [estacao, hora]);
    await quadros(20);
    await conferirOsDois('parado');
    await passo('girando', () => { window.__GALAPAGO__.rig.yaw += 0.8; }, 5);
    for (let i = 0; i < 3; i++) await passo(`andando ${i + 1}`, () => {
      const g = window.__GALAPAGO__, c = g.mundo.celulaDe(g.corpo.pos);
      g.corpo.tracar([0, 1, 2, 3, 4].map((k) => g.mundo.centro({ x: c.x + k, y: c.y + (k >> 1) })), g.mundo, true);
      g.corpo.finalizarRota();
    }, 9);
    // A janela troca: chunks novos, blocos refeitos.
    await passo('troca de janela', () => { window.__GALAPAGO__.corpo.pos.x += 25 * 32; }, 30);
    await passo('troca de janela, mais 20 quadros', null, 20);
    const corte = await semCorteNoVertice();
    console.log('DS38 corte no vértice', JSON.stringify(corte));
    expect(corte?.dentro, 'texels lidos que o corte da copa muda').toBe(0);
    expect(corte.todo, 'texels de fora que o corte da copa poupa').toBeGreaterThan(0);
    // Quem está depois da vista sai: o mapa muda ali, e só ali (`diferentes` 0).
    expect(resultados.reduce((s, r) => s + (r.contorno ? r.depoisDaVista : 0), 0), 'texels de quem está depois da vista').toBeGreaterThan(0);
    const comContorno = resultados.filter((r) => r.contorno && r.diferentes === 0);
    expect(comContorno.length, 'conferências com o contorno ligado').toBeGreaterThanOrEqual(6);
    await provar({ conferidas: 6, remendos: 0 });
  });
}

/*
 * A leitura repartida, na tela: grama, folhas e pedras (uma amostra), o resto
 * (5) e os feixes. O mapa de antes é o par de verdade, vazio: peso 0
 * dá a foto do novo, peso 1 a do mundo sem sombra, pixel a pixel, e o meio, o
 * meio. Com o mesmo mapa nos dois lugares o peso não muda nada; deslocado, muda.
 * Com peso, as amostras se somam noutra ordem (`sombra_amostras`), e um canal
 * ou outro pode arredondar para o lado (visto 1 em 403.200): `ARREDONDA`.
 */
const ARREDONDA = 1e-4;
for (const modo of ['NATURAL', 'ARTÍSTICO']) {
  test(`mistura da sombra no ${modo}: grama, material e feixes acham o mapa que pesa`, async ({ page }) => {
    await relogio(false);
    await page.evaluate(() => {
      const g = window.__GALAPAGO__;
      g.clima.forcar('limpo');
      g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 9 });
    });
    await quadros(60);
    // O par: o alvo de antes de um mapa que nasce misturado.
    const par = await page.evaluate(() => { window.__par = window.__GALAPAGO__.world.sun.shadow.map; return window.__GALAPAGO__.cacheSombra.redesenhos; });
    await relogio(true);
    for (let i = 0; i < 60 && await page.evaluate(() => window.__GALAPAGO__.world.sun.shadow.map === window.__par); i++) await quadros(1);
    await relogio(false);
    expect(await page.evaluate(() => window.__GALAPAGO__.cacheSombra.redesenhos)).toBeGreaterThan(par);
    await quadros(20);
    await desenhar(page, true);
    const r = await page.evaluate(async () => {
      const g = window.__GALAPAGO__, M = g.misturaSombra, sol = g.world.sun, rend = g.pipeline.renderer, sh = rend.shadowMap, passe = sh.render, tela = rend.domElement;
      const cheio = sol.shadow.map, vazio = window.__par;
      if (cheio === vazio) throw new Error('o par não nasceu');
      const lona = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const foto = (novo, antes, peso, fora = 0) => {
        sh.render = (...a) => {
          sol.shadow.map = cheio;
          passe.call(sh, ...a);
          const alvo = rend.getRenderTarget();
          rend.setRenderTarget(vazio);
          rend.clear(false, true, false);
          rend.setRenderTarget(alvo);
          sol.shadow.map = novo;
          M.tSombraAntes.value[0] = antes.depthTexture;
          M.uSombraAntes.value[0].makeTranslation(fora, fora, 0);
          M.uPesoAntes.value[0] = peso;
        };
        g.testeGpu.desenharParado();
        lona.canvas.width = tela.width;
        lona.canvas.height = tela.height;
        lona.drawImage(tela, 0, 0);
        return lona.getImageData(0, 0, tela.width, tela.height).data;
      };
      const difere = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n / a.length; };
      const soma = (a) => { let n = 0; for (let i = 0; i < a.length; i++) n += a[i]; return n; };
      try {
        // As primeiras aquecem: até o espelho da água se refazer (parado, 1 desenho em cada `cada.parado`), ele traz o alvo vazio de antes de a tela ligar.
        for (let i = 0; i < g.aguaEspelho.cada.parado; i++) foto(cheio, cheio, 0);
        const sombra = foto(cheio, cheio, 0), luz = foto(vazio, vazio, 0), meio = foto(cheio, vazio, 0.5);
        return {
          temSombra: difere(sombra, luz) > 0.05,
          mesmoMapa: [difere(foto(cheio, cheio, 0.5), sombra), difere(foto(cheio, cheio, 1), sombra)],
          peso0: difere(foto(cheio, vazio, 0), sombra),
          peso1: difere(foto(cheio, vazio, 1), luz),
          trocados: difere(foto(vazio, cheio, 1), sombra),
          meio: (soma(meio) - soma(sombra)) / (soma(luz) - soma(sombra)),
          deslocado: difere(foto(cheio, cheio, 1, 0.05), sombra),
        };
      } finally {
        sh.render = passe;
        sol.shadow.map = cheio;
      }
    });
    console.log('mistura', modo, JSON.stringify(r));
    expect(r).toMatchObject({ temSombra: true, peso0: 0, peso1: 0 });
    expect(Math.max(...r.mesmoMapa, r.trocados), 'o mesmo mapa, no outro lugar').toBeLessThan(ARREDONDA);
    expect(r.deslocado, 'o mapa fora do lugar').toBeGreaterThan(100 * ARREDONDA);
    expect(r.meio).toBeGreaterThan(0.35);
    expect(r.meio).toBeLessThan(0.65);
    expect(errors).toEqual([]);
  });
}

/** DS38: o mesmo redesenho sem o corte dos cartões no vértice da copa. Quantos texels mudam dentro do contorno, e quantos no mapa todo; `null` sem contorno. */
const semCorteNoVertice = () => pagina.evaluate(() => {
  const g = window.__GALAPAGO__, sol = g.world.sun, conf = (window.__confSombra ??= g.conferenciaSombra()), P = WebGL2RenderingContext.prototype;
  const e = g.sombraGuardada.estado();
  if (!e?.contorno) return null;
  const materiais = new Set();
  g.scene.traverse((o) => { if (o.customDepthMaterial?.name === 'sombra-copa-t3') materiais.add(o.customDepthMaterial); });
  const uniformes = [...materiais].map((m) => g.pipeline.renderer.properties.get(m).uniforms?.uContornoSombra).filter(Boolean);
  if (uniformes.length === 0) throw new Error('nenhuma copa com o uniforme do contorno');
  const u = uniformes[0], valor = u.value, luz = sol.position.clone(), alvo = sol.target.position.clone();
  const redesenhar = () => { g.invalidarSombra('conferir'); g.testeGpu.desenharParado(); return conf.copiar(sol); };
  let a, b, ea, eb;
  sol.position.copy(e.luz);
  sol.target.position.copy(e.alvo);
  g.sombraGuardada.passo = e.passo;
  try {
    a = redesenhar();
    ea = g.sombraGuardada.estado();
    // O passe escreve num vetor que ninguém lê: o vértice vê sempre "tudo dentro".
    Object.defineProperty(u, 'value', { configurable: true, get: () => new Float32Array(18), set: () => {} });
    b = redesenhar();
    eb = g.sombraGuardada.estado();
  } finally {
    Object.defineProperty(u, 'value', { configurable: true, enumerable: true, writable: true, value: valor });
    conf.soltar(redesenhar());
    g.sombraGuardada.passo = null;
    sol.position.copy(luz);
    sol.target.position.copy(alvo);
  }
  const guardadas = Object.fromEntries(Object.keys(window.__glReal).map((f) => [f, P[f]]));
  Object.assign(P, window.__glReal);
  const r = ea?.contorno && eb?.contorno ? { dentro: conf.comparar(a, b, ea.regiao, ea.contorno).diferentes, todo: conf.comparar(a, b, ea.regiao).diferentes } : null;
  Object.assign(P, guardadas);
  conf.soltar(a);
  conf.soltar(b);
  return r;
});

/** Todas as conferências da metade, e quantas ao menos ela tem de ter feito (as duas somadas pedem 13 e 8). */
async function provar(minimo) {
  // Controle: a mesma conferência vê o lobo sumir do redesenho.
  await quadros(10);
  const controle = await conferir('controle: lobo escondido', true);
  resultados.pop();
  expect(controle.semCache).toBeUndefined();
  expect(controle.diferentes).toBeGreaterThan(0);

  const alvo = await pagina.evaluate(() => {
    const r = window.__GALAPAGO__.pipeline.renderer, gl = r.getContext(), antes = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER, r.properties.get(window.__GALAPAGO__.world.sun.shadow.map).__webglFramebuffer);
    const cor = gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE);
    const completo = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, antes);
    const textura = r.properties.get(window.__GALAPAGO__.world.sun.shadow.map.texture).__webglTexture;
    return { semCor: cor === gl.NONE, completo, solta: textura !== undefined && !gl.isTexture(textura) };
  });
  expect(alvo, 'o mapa de sombra só tem profundidade').toEqual({ semCor: true, completo: true, solta: true });

  console.log('AC6b motivos', JSON.stringify(await pagina.evaluate(() => window.__GALAPAGO__.cacheSombra.motivos)));
  const percurso = await pagina.evaluate(() => ({ ...window.__GALAPAGO__.recorteFlora.percurso }));
  expect(percurso.conferidas, 'listas conferidas').toBeGreaterThan(100);
  expect(percurso.divergencias, 'malhas a mais ou a menos na lista').toBe(0);
  const conferidas = resultados.filter((r) => !r.semCache);
  // A prova só vale com conferências de verdade: na mesma pose e depois de remendos.
  expect(conferidas.length).toBeGreaterThanOrEqual(minimo.conferidas);
  for (const r of conferidas) {
    expect(r.mesmaPose, `${r.rotulo}: pose`).toBe(true);
    expect(r.redesenhoB, `${r.rotulo}: o redesenho de referência`).toBe('redesenho:conferir');
    expect(r.desenhados, `${r.rotulo}: texels com sombra desenhada`).toBeGreaterThan(10_000);
    expect(r.diferentes, `${r.rotulo}: texels diferentes (${JSON.stringify(r)})`).toBe(0);
  }
  expect(conferidas.filter((r) => r.ultimo === 'remendo' && r.seguidos >= 8).length).toBeGreaterThanOrEqual(minimo.remendos);
  expect(errors).toEqual([]);
}
