// Duas abas, morte, recarga, SOBREVIVÊNCIA desligada/religada, MONTANHA e pagehide, combinados. Uso: node combinados.mjs [casos separados por vírgula]; VERSAO=0.1.342 roda outra.
import { servidor, navegador, DIST, clicar, dorme, esconder, pronto } from './bancada.mjs';
const so = process.argv[2]?.split(','); const s = await servidor(DIST[process.env.VERSAO ?? 'atual']); const U = s.url + '?semente=42';
const V = 'galapago-vida-v1';
const bruto = (p) => p.evaluate((k) => localStorage.getItem(k), V);
const res = (t) => { const v = JSON.parse(t ?? 'null'); return v && { luas: v.sobrevivencia.ciclo.luas, fome: +v.sobrevivencia.necessidades.fome.toFixed(2), x: Math.round(v.posicao?.x), z: Math.round(v.posicao?.z), dia: +(v.relogioS / 86400).toFixed(2), lua: v.sobrevivencia.lua?.mudanca?.chave ?? undefined, rel: v.sobrevivencia.ciclo.relatorioAberto || undefined, sem: v.posicao?.semente }; };
const jogo = (p) => p.evaluate(() => { const G = __GALAPAGO__, r = JSON.parse(G.registro()).sobrevivencia; return { lig: r.ligada, luas: r.luas, fase: r.fase, fome: +(+r.fome).toFixed(2), x: Math.round(G.origem.x + G.corpo.pos.x / 32), z: Math.round(G.origem.y + G.corpo.pos.y / 32), dia: +(G.tempo.segundos / 86400).toFixed(2), sem: G.semente, crat: G.edicoesRelevo.length, morte: !document.getElementById('morte').hidden, painel: !document.getElementById('relatorio').hidden, lua: r.painelLua }; });
const diz = async (t, p) => console.log(' ', t.padEnd(46), JSON.stringify(await jogo(p)), '| save', JSON.stringify(res(await bruto(p))));
const andar = (p, d = 3) => p.evaluate((d) => { const G = __GALAPAGO__; G.corpo.cancelarRota(); G.corpo.pos = { x: G.corpo.pos.x + d * 32, y: G.corpo.pos.y }; G.tempo.segundos += 86400; }, d);
const lua = (p) => p.evaluate(() => { document.getElementById('pularLua').click(); document.querySelector('#relatorioOpcoes button')?.click(); });
const matar = async (p) => { await p.evaluate(() => { for (let i = 0; i < 4; i++) document.getElementById('ferirVida').click(); for (let i = 0; i < 2; i++) document.getElementById('zerarTrecho').click(); while (!/60/.test(document.getElementById('relogioTeste').textContent)) document.getElementById('relogioTeste').click(); }); await p.waitForFunction(() => !document.getElementById('morte').hidden, null, { timeout: 40000, polling: 50 }); };
const caso = async (nome, titulo, f, pref = {}) => { if (so && !so.includes(nome)) return; const n = await navegador({ pref: { 'galapago-sobrevivencia': '1', ...pref } }); console.log(`\n${nome}: ${titulo}`); try { await f(n); } catch (e) { console.log('  FALHOU A PROVA', String(e).slice(0, 300)); } console.log('  erros', [...new Set(n.erros)].slice(0, 3), n.avisos); await n.fechar(); };
const recarregar = async (p) => { await p.reload({ waitUntil: 'domcontentloaded' }); await pronto(p); await dorme(300); };
const mata = async (p) => { await p.close({ runBeforeUnload: false }); };

await caso('c1', 'A morre; B abre nos 3 s e joga; A volta à frente', async (n) => {
  const a = await n.pagina(U); await lua(a); await dorme(4500); await diz('A viva', a); await matar(a); await esconder(a); await diz('A morta, escondida', a);
  const b = await n.pagina(U); await lua(b); await lua(b); await andar(b); await dorme(4500); await diz('B jogou', b); await esconder(b);
  const antes = await bruto(b); await dorme(5000); console.log('  save de B intacto com A morta atrás:', antes === await bruto(b) || JSON.stringify(res(antes)) === JSON.stringify(res(await bruto(b))));
  const r = a.waitForNavigation({ timeout: 15000 }).catch(() => null); await esconder(a, false); await r; await pronto(a); await dorme(500); await diz('A à frente (recarregou?)', a);
});
await caso('c2', 'A joga; em B desliga a opção e joga; volta a A; religa em A', async (n) => {
  const a = await n.pagina(U); await lua(a); await andar(a, 4); await dorme(4500); await esconder(a); await diz('A', a);
  const b = await n.pagina(U); await lua(b); await andar(b, 4); await dorme(4500); await diz('B ligada', b); const l = await bruto(b); await clicar(b, 'sobrevivencia'); await andar(b, 6); await dorme(4500); await diz('B desligada', b); console.log('  vida parada ao desligar:', JSON.stringify(res(l)) === JSON.stringify(res(await bruto(b)))); await esconder(b);
  const r = a.waitForNavigation({ timeout: 15000 }).catch(() => null); await esconder(a, false); await r; await pronto(a); await dorme(4500); await diz('A à frente (desligada, 9 h)', a);
  const r2 = a.waitForNavigation({ timeout: 15000 }).catch(() => null); await clicar(a, 'sobrevivencia'); await r2; await pronto(a); await dorme(4500); await diz('A religada', a);
});
await caso('c3', 'morre, desliga na tela de morte, esconde, recarrega, religa', async (n) => {
  const p = await n.pagina(U); await lua(p); await andar(p, 30); await dorme(4500); await matar(p); await clicar(p, 'sobrevivencia'); await dorme(500); await diz('desligou na morte', p); await esconder(p); await p.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await esconder(p, false);
  await clicar(p, 'sobrevivencia'); await dorme(4600); await diz('religou na mesma partida', p); await clicar(p, 'sobrevivencia'); await recarregar(p); await diz('desligada, recarregou', p); const r = p.waitForNavigation({ timeout: 15000 }).catch(() => null); await clicar(p, 'sobrevivencia'); await r; await pronto(p); await dorme(4600); await diz('religou depois da recarga', p);
});
await caso('c4', 'morre e o Android mata a aba na tela de morte; reabre a mesma URL', async (n) => {
  const p = await n.pagina(U); const i = await jogo(p); await lua(p); await andar(p, 40); await dorme(5000); await diz('viva', p); await matar(p); const u = p.url(); await esconder(p); console.log('  url na morte', new URL(u).search, 'save', await bruto(p)); await mata(p); const q = await n.pagina(U); await dorme(4500); await diz(`reabriu (nascer em ${i.x},${i.z})`, q);
});
await caso('c5', 'desliga e religa na mesma partida, com pagehide no meio', async (n) => {
  const p = await n.pagina(U); await lua(p); await lua(p); await andar(p, 4); await dorme(4500); await diz('ligada', p); await clicar(p, 'sobrevivencia'); await andar(p, 5); await esconder(p); await p.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await esconder(p, false); await diz('desligada', p); await clicar(p, 'sobrevivencia'); await dorme(4600); await diz('religada', p); await recarregar(p); await diz('recarregou', p);
});
await caso('c6', 'entra desligada com vida guardada: nada a toca (4 s, esconder, pagehide, recarga, outra semente)', async (n) => {
  let p = await n.pagina(U); await lua(p); await lua(p); await andar(p, 6); await dorme(4500); await clicar(p, 'sobrevivencia'); await dorme(200); const l = await bruto(p); await recarregar(p); await andar(p, 9); await p.evaluate(() => __GALAPAGO__.editarRelevo('cratera')); await dorme(4600); await esconder(p); await p.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await esconder(p, false); await diz('desligada jogou', p); await clicar(p, 'relogioTeste'); await clicar(p, 'reporNecessidades'); await clicar(p, 'pularLua'); await recarregar(p); await diz('recarregou', p); console.log('  vida intacta byte a byte:', l === await bruto(p));
  const r = p.waitForNavigation({ timeout: 15000 }).catch(() => null); await clicar(p, 'sobrevivencia'); await r; await pronto(p); await esconder(p); await diz('religou', p); await esconder(p, false); await clicar(p, 'sobrevivencia'); await dorme(200); const m = res(await bruto(p));
  await p.goto(s.url + '?semente=7'); await pronto(p); await dorme(4500); await diz('desligada, semente 7', p); const r3 = p.waitForNavigation({ timeout: 15000 }).catch(() => null); await clicar(p, 'sobrevivencia'); await r3; await pronto(p); await dorme(4600); await diz('religada na 7', p); await p.goto(U); await pronto(p); await dorme(300); await diz(`de volta à 42 (estava em ${m.x},${m.z})`, p);
});
await caso('c8', 'MONTANHA ligada com vida e crateras guardadas; morre nela; desliga', async (n) => {
  let p = await n.pagina(U); await lua(p); await andar(p, 6); await p.evaluate(() => __GALAPAGO__.editarRelevo('cratera')); await dorme(4500); await diz('sem montanha', p); const nav = p.waitForNavigation({ timeout: 15000 }); await clicar(p, 'testeMontanha'); await nav; await pronto(p); await dorme(4600); const l = await bruto(p), c = await p.evaluate(() => localStorage.getItem('galapago-save-42')); await diz('com montanha', p); await p.evaluate(() => __GALAPAGO__.editarRelevo('cratera')); await clicar(p, 'sobrevivencia'); await clicar(p, 'sobrevivencia'); await dorme(500); await diz('desligou/religou nela', p); await matar(p); await diz('morreu nela', p); await p.waitForNavigation({ timeout: 20000 }).catch(() => console.log('  não recomeçou')); await pronto(p); await dorme(4600); await diz('recomeçou nela', p);
  console.log('  vida e crateras intactas:', l === await bruto(p), c === await p.evaluate(() => localStorage.getItem('galapago-save-42'))); const n2 = p.waitForNavigation({ timeout: 15000 }); await clicar(p, 'testeMontanha'); await n2; await pronto(p); await dorme(500); await diz('montanha desligada', p);
});
await caso('c10', 'painel da lua aberto: esconde e a aba morre; reabre; desliga e religa com o painel', async (n) => {
  let p = await n.pagina(U); await lua(p); await clicar(p, 'pularLua'); await esconder(p); await diz('painel aberto', p); await mata(p); p = await n.pagina(U); await dorme(300); await diz('reabriu', p); await clicar(p, 'sobrevivencia'); await diz('desligou com o painel', p); await dorme(1000); await clicar(p, 'sobrevivencia'); await dorme(4600); await diz('religou', p); await p.evaluate(() => document.querySelector('#relatorioOpcoes button')?.click()); await dorme(4600); await diz('SEGUIR', p); await clicar(p, 'relatorioAgora'); await clicar(p, 'sobrevivencia'); await diz('relatório da noite + desliga', p); await clicar(p, 'sobrevivencia'); await esconder(p); await mata(p); p = await n.pagina(U); await dorme(300); await diz('reabriu', p);
});
await caso('c11', 'relógio para trás do começo: grava e volta', async (n) => {
  let p = await n.pagina(U); await lua(p); await p.evaluate(() => { __GALAPAGO__.tempo.segundos -= 12 * 86400; __GALAPAGO__.editarRelevo('cratera'); }); await dorme(300); await esconder(p); await diz('dia negativo', p); await mata(p); p = await n.pagina(U); await dorme(300); await diz('reabriu', p);
});
await caso('c12', 'ALTERNA: A e B três vezes, com cratera em cada volta', async (n) => {
  const a = await n.pagina(U); await a.evaluate(() => __GALAPAGO__.editarRelevo('cratera')); await lua(a); await esconder(a); const b = await n.pagina(U); let vez = [b, a, b, a]; await esconder(b, false);
  for (let k = 0; k < 4; k++) { const p = vez[k], o = p === a ? b : a; if (k) { await esconder(o); const r = p.waitForNavigation({ timeout: 15000 }).catch(() => null); await esconder(p, false); await r; await pronto(p); await dorme(300); } await p.evaluate((k) => { const G = __GALAPAGO__; G.corpo.pos = { x: G.corpo.pos.x + 7 * 32, y: G.corpo.pos.y + (k % 2) * 160 }; G.editarRelevo('cratera'); }, k); await lua(p); await dorme(600); await esconder(p); await diz(`volta ${k + 1} (${p === a ? 'A' : 'B'}): esperado ${k + 2} crateras e luas`, p); }
});
process.exit(0);
