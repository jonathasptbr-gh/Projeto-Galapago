// Extrai o texto dos dois `main.ts` e roda cada um com os `sim/` da própria árvore; câmera, tela e relógio são de mentira.
// PROVA_VELHO e PROVA_NOVO: a raiz de cada árvore. Roda copiada para `web/tests/` (LEIAME.md).
import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import terrenosJson from '../../dados/terrenos.json';

/** 'velho' ou outro nome: a árvore de cada lado. */
const ARVORE = (qual: string): string => (qual === 'velho' ? process.env.PROVA_VELHO! : process.env.PROVA_NOVO!);
const NOMES = ['mundoDeTela', 'caminhoVale', 'livePath', 'rebasearJanela', 'girarNaMao', 'atualizarCameraAuto', 'telaMudou', 'porNoPonto', 'decidirDepoisDaFila',
  'onBarDown', 'pontoDoDedo', 'onBarMove', 'onBarUp', 'onDown', 'onMove', 'onUp', 'onCancel', 'cancelarToquesAtivos', 'simDeMundo', 'localDe', 'nowMs', 'quandoFoi'];
const VELHOS = ['pontosMundo', 'pontosMundoGest', 'processar', 'moverPara', 'tratarToque', 'comecouTraco', 'anularGesto'];

function funcao(src: string, nome: string): string {
  const i = src.indexOf(`\nfunction ${nome}(`);
  if (i < 0) throw new Error(nome);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
}
function entre(src: string, a: string, b: string): string {
  const i = src.indexOf(a);
  if (i < 0) throw new Error(a);
  const j = src.indexOf(b, i);
  if (j < 0) throw new Error(b);
  return src.slice(i, j);
}

async function jogo(qual: string) {
  const S = `${ARVORE(qual)}/web/src/`, novo = existsSync(S + 'sim/caminho.ts');
  const src = readFileSync(S + 'main.ts', 'utf8');
  const imp = (m: string) => import(/* @vite-ignore */ `${S}sim/${m}.ts`);
  const [corpoM, mundoM, gestosM, comM, tecM, dd, toqueM, traj, vec, cam, contato, rngM] = await Promise.all(
    ['corpo', 'mundo', 'gestos', 'comandos', 'teclado', 'dois_dedos', 'toque', 'trajetoria', 'vec', 'camera3d', 'contato', 'rng'].map(imp));
  const camM = novo ? await imp('caminho') : {};
  const passoEntrada = entre(src, novo ? '  if (intervalo > ENGASGO_MS)' : '  if (gestos) {\n    if (intervalo', '  time += dt;');
  const batida = entre(src, '    // B71: o traço em curso', '  // E3c: a rajada');
  const ini = novo ? entre(src, '  caminho = criarCaminho(', '  overlays = new') : entre(src, '  gestos = new Gestos(', '  overlays = new');
  const corpoTs = `
    let gestos = null, caminho = null, teclado = null, agoraMs = 0, fila = [];
    const nowPerf = { now: () => agoraMs };
    let mundo = null, corpo = null, alvos = [], origemMundo = { x: 0, y: 0 };
    let toqueSolto = null, tracoStarted = false, gestoPontosMundo = [], gestoIndice = 0, gestoCorpoInicio = v2(0,0), pontosPerdidos = 0;
    let sensTraco = 1, ultimoCarimbo = null, cenaJanela = null, world = {}, pathView = null;
    let habilidades = { fogo: true, cratera: true, agua: false, vento: false };
    const FOLGA_TOQUE_PX = 26, ENGASGO_MS = 100, PX = 32;
    const posAnterior = v2(0,0), vistaAnterior = v2(0,0);
    let telaLarga = 400, telaAlta = 800, telaAngulo = 0;
    const window = { innerWidth: 400, innerHeight: 800, setTimeout: (f) => { fila.push(f); } };
    const screen = { orientation: { angle: 0 } };
    const performance = nowPerf;
    const log = [];
    const rig = { yaw: 0, height: 14, camera: { updateMatrixWorld() {} },
      rotatePixels(px) { this.yaw += px * 0.006; log.push(['gira', px]); }, setHeight(h) { this.height = h; log.push(['zoom', h]); }, updatePosition() {}, chacoalhar() {},
      // câmera de mentira: segue ela, gira com o yaw, tem horizonte e muda com a tela
      screenToGround(x, y, r) {
        if (y < r.height * 0.12) return null;
        const e = this.height / 14 * 20 / Math.min(r.width, r.height), px = (x - r.width / 2) * e, d = (y - r.height * 0.12) / r.height, py = 20 * (0.45 - d) / (0.3 + d) * this.height / 14;
        const c = Math.cos(this.yaw), s = Math.sin(this.yaw), b = localDe(corpo.pos);
        return { x: b.x + c * px - s * py, z: b.y - s * px - c * py };
      } };
    const cameraAuto = new CameraAuto(true);
    for (const n of ['esperar', 'tracoNovo', 'pausar']) { const f = cameraAuto[n].bind(cameraAuto); cameraAuto[n] = () => { log.push([n]); return f(); }; }
    const vistaDePerto = () => 0, calmaDoGiro = () => 1, alturaChaoEm = () => 0, pontoNaJanela = (p) => p;
    const ndcAlvo = { x: 0, set(x, y, z) { this.a = [x, z]; return this; }, project() { const b = localDe(corpo.pos), dx = this.a[0] - b.x, dz = this.a[1] - b.y; this.x = (Math.cos(rig.yaw) * dx - Math.sin(rig.yaw) * dz) / 10; return this; } };
    const virarVista = (p) => { rig.yaw = Math.atan2(Math.sin(rig.yaw + p), Math.cos(rig.yaw + p)); };
    const resize = () => { telaLarga = window.innerWidth; telaAlta = window.innerHeight; };
    const dedos = new DoisDedos(), dedosNoGiro = new DedosNoGiro(), giroDaBarra = new BarraGiro();
    const canvas = { setPointerCapture() {} }, bar = canvas, botaoDeGesto = () => true;
    const paraCena = localDe, alturaCaminho = () => 0, comprimentoLoboPx = () => 40;
    const animalTocavel = () => corpo && { pos: { ...corpo.pos }, raio: 12, visto: { x: corpo.pos.x, y: corpo.pos.y - 9 } };
    pathView = { update(t, tt) { log.push(['via', t.length, tt]); } };
    ${novo ? 'const comandos = criarComandos(() => (corpo && mundo ? { corpo, mundo, alvos, comFogo: habilidades.fogo } : null));' : ''}
    ${[...NOMES, ...(novo ? [] : VELHOS)].map((n) => funcao(src, n)).join('\n')}
    function iniciar(c, m, a, t) { corpo = c; mundo = m; alvos = a; teclado = t; ${ini} }
    function quadro(intervalo) {
      const dtReal = Math.min(0.1, intervalo / 1000), now = agoraMs;
      ${passoEntrada}
      acc += dt;
      while (acc >= 1 / 60) { corpo.passo(1 / 60, mundo, alvos); acc -= 1 / 60; }
      const eventosCorpo = corpo.drenarEventos();
      const batidaArvore = eventosCorpo.includes('esbarrao:arvore') ? corpo.esbarraoEm : null;
      if (batidaArvore) {
      ${batida}
      livePath();
      atualizarCameraAuto(dtReal);
      log.push(eventosCorpo);
    }
    let acc = 0;
    return { iniciar, quadro, onDown, onMove, onUp, onCancel, onBarDown, onBarMove, onBarUp, cancelarToquesAtivos, porNoPonto, log,
      get corpo() { return corpo; }, rig, dedos,
      tempo(t) { agoraMs = t; }, tecla(k, on) { on ? teclado.pressionar(k) : teclado.soltar(k); }, esvaziar() { const f = fila; fila = []; for (const g of f) g(); },
      janela(dx, dz) { rebasearJanela(dx, dz); origemMundo = { x: origemMundo.x + dx, y: origemMundo.y + dz }; for (const a of alvos) { a.pos.x -= dx * 32; a.pos.y -= dz * 32; } },
      gira(l, a, ang) { window.innerWidth = l; window.innerHeight = a; screen.orientation.angle = ang; telaMudou(); },
      set fogo(v) { habilidades = { ...habilidades, fogo: v }; }, set sens(v) { sensTraco = v; },
      estado() { return JSON.stringify([log.splice(0), corpo, rig.yaw, rig.height, dedos.modo, ${novo ? 'caminho.perdidos(), caminho.desenhando(), caminho.planejando(), caminho.fim()' : 'pontosPerdidos, gestos.desenhando(), gestos.planejando(), gestoPontosMundo.at(-1) ?? null'}]); } };
  `;
  const js = ts.transpileModule(corpoTs.replace(/^/, 'function __f() {') + '\n}', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const env: Record<string, unknown> = { gestosJson, ...gestosM, ...comM, ...camM, ...dd, ...toqueM, ...traj, v2: vec.v2, CameraAuto: cam.CameraAuto, TRACO_JA_ANDADO: corpoM.TRACO_JA_ANDADO };
  delete env.FOLGA_TOQUE_PX;
  const chaves = Object.keys(env);
  const fab = new Function(...chaves, js + '\nreturn __f();');
  return (semente: number) => {
    const j = fab(...chaves.map((k) => env[k]));
    const cel = Array.from({ length: 80 }, (_, y) => Array.from({ length: 80 }, (_, x) => ((x * 7 + y * 13 + semente) % 97 === 0 ? '#' : (x + semente) % 40 > 36 && y % 20 > 5 ? '~' : ',')).join(''));
    const mundo = mundoM.Mundo.criar({ celula_px: 32, celulas: cel, objetos: [] }, structuredClone(terrenosJson));
    contato.colisoresDe(mundo).definir('arvores', Array.from({ length: 60 }, (_, k) => { const c = { x: ((k * 37 + semente * 5) % 78) * 32, y: ((k * 53 + semente * 3) % 78) * 32 }; return { tipo: 'arvore', a: c, b: { ...c }, raio: 10, altura: 99 }; }) as never);
    const corpo = new corpoM.Corpo(structuredClone(acoesJson));
    corpo.rng = new rngM.Rng(semente);
    corpo.pos = { x: 40.5 * 32, y: 40.5 * 32 };
    const alvos = [{ id: 'x', tipo: 'inimigo', pos: { x: 45 * 32, y: 42 * 32 }, raio: 14, vida: 3, vidaMax: 3, vel: { x: 0, y: 0 } }];
    j.iniciar(corpo, mundo, alvos, new tecM.ControleTeclado());
    return j;
  };
}
type J = any;

it('o velho e o novo dão o mesmo corpo, quadro a quadro', async () => {
  const fv = await jogo('velho'), fn = await jogo(process.env.QUAL ?? 'a');
  const conta: Record<string, number> = {};
  const N = Number(process.env.SEMENTES ?? 150), DE = Number(process.env.DE ?? 1);
  for (let semente = DE; semente < DE + N; semente++) {
    let s = semente * 2654435761 >>> 0;
    const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 2 ** 32);
    const js: J[] = [fv(semente), fn(semente)];
    const cada = (f: (j: J) => void) => js.forEach(f);
    let t = 1000; const seq: string[] = [];
    const dedos = new Map<number, { x: number; y: number; vx: number; vy: number; barra: boolean; sai?: number; anda?: number }>();
    let id = 1, outro = -1;
    cada((j) => { j.fogo = rnd2(semente) < 0.7; j.sens = 1 + (semente % 3) * 0.5; j.corpo.cargaTiroS = [0, 0.5][semente % 2]; });
    for (let q = 0; q < 500; q++) {
      const lento = rnd() < 0.02, intervalo = lento ? 120 + rnd() * 1300 : 16.7;
      const t0 = t;
      t += intervalo;
      const acoes = 1 + (rnd() < 0.2 ? 1 : 0);
      const eventos: Array<() => void> = [];
      for (let a = 0; a < acoes; a++) {
        const quando = t0 + rnd() * intervalo, r = rnd();
        const faz = (nome: string, f: (j: J) => void) => { conta[nome] = (conta[nome] ?? 0) + 1; seq.push(`${q}:${nome}`); eventos.push(() => cada(f)); };
        const ev = (k: number, p: { x: number; y: number }) => ({ pointerId: k, clientX: p.x, clientY: p.y, timeStamp: quando, pointerType: 'touch', button: 0 });
        if ((outro === q && !dedos.size) || r < (dedos.size === 0 ? 0.12 : semente % 2 ? 0 : dedos.size === 1 ? 0.012 : 0.004)) {
          const k = id++, barra = rnd() < 0.08, anda = rnd() < 0.6, d = { x: 40 + rnd() * 320, y: 60 + rnd() * 700, vx: anda ? (rnd() - 0.5) * 24 : 0, vy: anda ? (rnd() - 0.6) * 24 : 0, barra };
          const plano = rnd();
          if (!barra && plano < 0.45) { d.vx = d.vy = 0; (d as J).sai = q + 2 + Math.floor(rnd() * 14); if (rnd() < 0.6) outro = (d as J).sai + 2 + Math.floor(rnd() * 14); }
          else if (!barra && plano < 0.7) { d.vx = d.vy = 0; (d as J).sai = q + 28 + Math.floor(rnd() * 60); if (rnd() < 0.6) (d as J).anda = q + 24 + Math.floor(rnd() * 8); }
          dedos.set(k, d);
          const e = ev(k, d);
          faz(barra ? 'barra' : 'desce', (j) => (barra ? j.onBarDown(e) : j.onDown(e)));
        } else if (dedos.size && ([...dedos.values()].some((d) => d.sai === q) || r < 0.012)) {
          const k = [...dedos].find(([, d]) => d.sai === q)?.[0] ?? [...dedos.keys()][Math.floor(rnd() * dedos.size)], d = dedos.get(k)!;
          dedos.delete(k);
          const e = ev(k, d), c = rnd() < 0.08;
          faz(c ? 'cancela' : 'sobe', (j) => (d.barra ? j.onBarUp(e) : c ? j.onCancel(e) : j.onUp(e)));
        } else if (semente % 3 === 0 && r > 0.9 && r < 0.93) {
          const k = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftLeft', 'Space'][Math.floor(rnd() * 7)];
          faz(`+${k}`, (j) => j.tecla(k, true));
        } else if (r > 0.93 && r < 0.965) {
          const k = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftLeft', 'Space'][Math.floor(rnd() * 7)];
          faz(`-${k}`, (j) => j.tecla(k, false));
        } else if (r > 0.965 && r < 0.972) {
          const dx = Math.round((rnd() - 0.5) * 6), dz = Math.round((rnd() - 0.5) * 6);
          faz('janela', (j) => j.janela(dx, dz));
        } else if (r > 0.975 && r < 0.982) {
          const g = rnd() < 0.5 ? [400, 800, 0] : rnd() < 0.5 ? [800, 400, 90] : [800, 400, 270];
          faz('gira', (j) => j.gira(...g));
        } else if (r > 0.985 && r < 0.99) {
          const a2 = rnd() * 6.28;
          faz('golpe', (j) => j.corpo.levarGolpe({ x: Math.cos(a2), y: Math.sin(a2) }, 30, 0.4));
        } else if (r > 0.992 && r < 0.9935) faz('oculta', (j) => j.cancelarToquesAtivos());
        else if (r > 0.995 && r < 0.9965) faz('teleporte', (j) => { const p = j.corpo.pos; j.porNoPonto(p.x / 32 + 3, p.y / 32 + 2); });
      }
      for (const d of dedos.values()) if (d.anda === q) { d.vx = (rnd() - 0.5) * 24; d.vy = (rnd() - 0.5) * 24; }
      for (const [k, d] of dedos) if (d.vx || d.vy) {
        if (rnd() < 0.05) { d.vx = d.vy = 0; continue; }
        d.x += d.vx; d.y += d.vy;
        if (d.x < 5 || d.x > 395) d.vx *= -1;
        if (d.y < 5 || d.y > 790) d.vy *= -1;
        const e = { pointerId: k, clientX: d.x, clientY: d.y, timeStamp: t - rnd() * 5, pointerType: 'touch', button: 0 };
        eventos.push(() => cada((j) => (d.barra ? j.onBarMove(e) : j.onMove(e))));
      } else if (!d.sai && rnd() < 0.02) d.vx = (rnd() - 0.5) * 24, d.vy = (rnd() - 0.5) * 24;
      cada((j) => j.tempo(t));
      // no quadro lento, os eventos chegam DEPOIS do quadro e antes da decisão adiada
      if (!lento) for (const f of eventos) f();
      cada((j) => j.quadro(intervalo));
      if (lento) { cada((j) => j.tempo(t + 3)); for (const f of eventos) f(); }
      cada((j) => j.esvaziar());
      const [a, b] = js.map((j) => j.estado());
      for (const l of JSON.parse(a)[0]) if (Array.isArray(l) && l[0] !== 'via') for (const x of l) if (typeof x === 'string') { const n = 'ev ' + x.split(':').slice(0, 2).join(':'); conta[n] = (conta[n] ?? 0) + 1; }
      if (a !== b) {
        let i = 0;
        while (a[i] === b[i]) i++;
        throw new Error(`semente ${semente} quadro ${q}\nvelho ${a.slice(Math.max(0, i - 200), i + 80)}\nnovo  ${b.slice(Math.max(0, i - 200), i + 80)}\n${seq.slice(-15).join(' ')}`);
      }
    }
  }
  console.log(conta);
  expect(N).toBeGreaterThan(0);
}, 200000);

it('sequências dirigidas: traço, toque e o que acontece no meio', async () => {
  const fv = await jogo('velho'), fn = await jogo(process.env.QUAL ?? 'a');
  const conta: Record<string, number> = {};
  const N = Number(process.env.CASOS ?? 1500);
  for (let semente = 1; semente <= N; semente++) {
    let s = (semente * 2654435761) >>> 0;
    const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 2 ** 32), ent = (n: number) => Math.floor(rnd() * n);
    const js: J[] = [fv(7), fn(7)];
    const cada = (f: (j: J) => void) => js.forEach(f);
    let t = 1000, passos: string[] = [];
    cada((j) => { j.fogo = true; j.corpo.cargaTiroS = 0; j.corpo.pos = { x: 1300, y: 1300 }; });
    const ev = (k: number, x: number, y: number) => ({ pointerId: k, clientX: x, clientY: y, timeStamp: t, pointerType: 'touch', button: 0 });
    const conf = (onde: string) => {
      const [a, b] = js.map((j) => j.estado());
      for (const l of JSON.parse(a)[0]) if (Array.isArray(l) && l[0] !== 'via') for (const x of l) if (typeof x === 'string') { const n = 'ev ' + x.split(':').slice(0, 2).join(':'); conta[n] = (conta[n] ?? 0) + 1; }
      if (a !== b) { let i = 0; while (a[i] === b[i]) i++; throw new Error(`semente ${semente} ${onde}\n${passos.join(' ')}\nvelho ${a.slice(Math.max(0, i - 150), i + 80)}\nnovo  ${b.slice(Math.max(0, i - 150), i + 80)}`); }
    };
    const quadro = (n = 1, dt = 16.7) => { for (let k = 0; k < n; k++) { t += dt; cada((j) => { j.tempo(t); j.quadro(dt); j.esvaziar(); }); conf('quadro'); } };
    const faz = (n: string, f: (j: J) => void) => { passos.push(n); conta[n] = (conta[n] ?? 0) + 1; cada(f); };
    const PC = [120, 200, 280, 330][ent(4)];
    const traco = (k: number, solta: boolean) => {
      let x = 200, y = 500; const vx = (rnd() - 0.5) * 30, vy = -5 - rnd() * 20;
      faz('desce', (j) => j.onDown(ev(k, x, y))); quadro();
      for (let q = 0; q < 8; q++) {
        x += vx; y += vy; t += 3; const e = ev(k, x, y); cada((j) => j.tempo(t)); faz('move', (j) => j.onMove(e));
        if (rnd() < 0.06) meio(); // com ponto que ainda não virou chão
        quadro();
      }
      if (rnd() < 0.15) quadro(60 + ent(120));
      if (solta) { const e = ev(k, x + ent(3), y); faz('sobe', (j) => j.onUp(e)); }
    };
    let deitada = false;
    const meio = () => {
      const r = ent(8);
      if (r === 0) { const dx = ent(9) - 4, dz = ent(9) - 4; faz('janela', (j) => j.janela(dx, dz)); }
      else if (r === 1) { deitada = !deitada; faz('gira', (j) => j.gira(deitada ? 800 : 400, deitada ? 400 : 800, deitada ? 90 : 0)); }
      else if (r === 2) quadro(1 + ent(5));
      else if (r === 3) quadro(1, 150 + rnd() * 1300);
      else if (r === 4) { const a = rnd() * 6; faz('golpe', (j) => j.corpo.levarGolpe({ x: Math.cos(a), y: Math.sin(a) }, 20, 0.2)); }
      else if (r === 5) { const kk = ['KeyW', 'KeyD', 'ShiftLeft', 'Space'][ent(4)], on = rnd() < 0.6; faz((on ? '+' : '-') + kk, (j) => j.tecla(kk, on)); }
      else if (r === 6 && rnd() < 0.3) faz('oculta', (j) => j.cancelarToquesAtivos());
      else if (r === 7 && rnd() < 0.3) faz('teleporte', (j) => { const p = j.corpo.pos; j.porNoPonto(p.x / 32 + 1, p.y / 32 + 1); });
    };
    traco(1, true); quadro(ent(4));
    let id = 2;
    for (let v = 0; v < 3; v++) {
      const oq = ent(5), k = id++;
      if (oq < 3) { // toque, às vezes nela (o centro da tela), às vezes duplo ou seguido de traço
        const x = rnd() < 0.4 ? 200 + ent(20) - 10 : 60 + ent(280), y = rnd() < 0.4 ? PC + ent(40) : 100 + ent(600);
        faz('desce', (j) => j.onDown(ev(k, x, y)));
        for (let q = ent(3); q >= 0; q--) { if (rnd() < 0.4) meio(); quadro(); }
        t += ent(12); cada((j) => j.tempo(t));
        const e = ev(k, x + ent(4), y); faz('sobe', (j) => (rnd3(semente + v) < 0.08 ? j.onCancel(e) : j.onUp(e)));
        for (let q = ent(4); q > 0; q--) { meio(); quadro(ent(4)); }
      } else if (oq === 3) traco(k, rnd() < 0.8);
      else { // segura, e às vezes arrasta
        faz('desce', (j) => j.onDown(ev(k, 200, 450))); quadro(24 + ent(10)); if (rnd() < 0.4) meio();
        if (rnd() < 0.6) for (let q = 1; q < 7; q++) { const e = ev(k, 200 + q * 12, 450 - q * 9); faz('move', (j) => j.onMove(e)); if (rnd() < 0.1) meio(); quadro(); }
        const e = ev(k, 260, 400); faz('sobe', (j) => j.onUp(e));
      }
      quadro(ent(rnd() < 0.5 ? 6 : 30));
    }
    quadro(25);
  }
  console.log(conta);
  expect(N).toBeGreaterThan(0);
}, 200000);
function rnd3(n: number): number { return (n * 0.7548776) % 1; }

it('casos escolhidos', async () => {
  const fs = [await jogo('velho'), await jogo(process.env.QUAL ?? 'a')];
  const linhas: string[] = [];
  let difere = 0;
  const caso = (nome: string, f: (h: { q: (n?: number, dt?: number) => void; e: (tipo: string, id: number, x: number, y: number) => void; j: J }) => void) => {
    const r = fs.map((fab) => {
      const j: J = fab(7); let t = 1000; const est: string[] = [], evs: string[] = [];
      j.fogo = true; j.corpo.cargaTiroS = 0; j.corpo.pos = { x: 1300, y: 1300 }; j.tempo(t);
      const q = (n = 1, dt = 16.7) => { for (let k = 0; k < n; k++) { t += dt; j.tempo(t); j.quadro(dt); j.esvaziar(); const a = j.estado(); est.push(a); for (const l of JSON.parse(a)[0]) if (l[0] !== 'via') evs.push(...l.filter((x: unknown) => typeof x === 'string')); } };
      f({ q, j, e: (tipo, id, x, y) => j[tipo]({ pointerId: id, clientX: x, clientY: y, timeStamp: t, pointerType: 'touch', button: 0 }) });
      q(40);
      return { est: est.join('\n'), evs };
    });
    if (r[0].est !== r[1].est) difere++;
    linhas.push(`${r[0].est === r[1].est ? 'IGUAL ' : 'DIFERE'} ${nome}: ${r[0].evs.filter((x) => !['esperar', 'tracoNovo', 'gira'].includes(x)).join(' ').slice(0, 150)}`);
  };
  type H = Parameters<Parameters<typeof caso>[1]>[0];
  const traco = ({ q, e }: H, id = 1, n = 10, solta = true) => { e('onDown', id, 200, 600); q(); for (let k = 1; k <= n; k++) { e('onMove', id, 200 + k * 9, 600 - k * 22); q(); } if (solta) e('onUp', id, 200 + n * 9, 600 - n * 22); };
  caso('toque no meio do traço atira', (h) => { traco(h); h.q(2); h.e('onDown', 2, 60, 700); h.q(3); h.e('onUp', 2, 60, 700); h.q(25); });
  for (const y of [300, 330, 360, 390, 420, 450, 480]) caso(`toque nela? y=${y}`, (h) => { traco(h); h.q(2); h.e('onDown', 2, 200, y); h.q(3); h.e('onUp', 2, 200, y); h.q(25); });
  for (const y of [100, 130, 160, 180, 200, 220, 250]) caso(`gira com o dedo do toque nela y=${y}`, (h) => { traco(h); h.q(2); h.e('onDown', 2, 60, 700); h.q(3); h.j.gira(800, 400, 90); h.e('onUp', 2, 400, y); h.q(25); });
  caso('toque e, perto dele, traço novo antes do duplo', (h) => { traco(h); h.q(2); h.e('onDown', 2, 200, 620); h.q(3); h.e('onUp', 2, 200, 620); h.q(3); traco(h, 3, 40); });
  caso('duplo no meio da corrida', (h) => { traco(h, 1, 20); h.e('onDown', 2, 60, 700); h.q(30); h.e('onUp', 2, 60, 700); h.q(2); for (const k of [3, 4]) { h.e('onDown', k, 60, 700); h.q(3); h.e('onUp', k, 60, 700); h.q(3); } });
  caso('segura correndo, arrasta, golpe, solta', (h) => { traco(h, 1, 24); h.e('onDown', 2, 200, 600); h.q(30); for (let k = 1; k < 9; k++) { h.e('onMove', 2, 200 - k * 12, 600 - k * 12); if (k === 4) h.j.corpo.levarGolpe({ x: 1, y: 0 }, 20, 0.2); h.q(); } h.e('onUp', 2, 104, 504); h.q(30); });
  caso('segura correndo, segundo dedo', (h) => { traco(h, 1, 24); h.e('onDown', 2, 200, 600); h.q(30); h.e('onDown', 3, 100, 300); h.q(5); h.e('onUp', 2, 200, 600); h.e('onUp', 3, 100, 300); h.q(5); });
  caso('dedo parado no fim do traço já andado, solta', (h) => { traco(h, 1, 3, false); h.q(300); h.e('onUp', 1, 227, 534); h.q(30); });
  caso('Shift+W, dedo segura e solta, tecla segue', (h) => { h.j.tecla('KeyW', true); h.j.tecla('ShiftLeft', true); h.q(10); h.e('onDown', 1, 60, 700); h.q(30); h.e('onUp', 1, 60, 700); h.q(10); h.j.tecla('ShiftLeft', false); h.q(5); h.j.tecla('KeyW', false); h.q(5); });
  caso('W durante o traço ao vivo', (h) => { traco(h, 1, 6, false); h.j.tecla('KeyW', true); h.q(8); h.j.tecla('KeyW', false); for (let k = 7; k < 14; k++) { h.e('onMove', 1, 200 + k * 9, 600 - k * 22); h.q(); } h.e('onUp', 1, 320, 300); h.q(30); });
  caso('gira com ponto que ainda não virou chão', (h) => { traco(h, 1, 6, false); h.e('onMove', 1, 290, 380); h.j.gira(800, 400, 90); h.q(); h.e('onMove', 1, 300, 370); h.q(3); h.e('onUp', 1, 300, 370); h.q(9); });
  caso('cratera interrompida pelo sistema', (h) => { h.e('onDown', 1, 60, 700); h.q(25); h.e('onCancel', 1, 60, 700); h.q(9); });
  console.log(linhas.join('\n'));
  expect(difere).toBe(0);
}, 60000);
function rnd2(n: number): number { return (n * 0.618) % 1; }
