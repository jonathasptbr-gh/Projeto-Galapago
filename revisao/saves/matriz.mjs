// Save entre versões, campo a campo: joga e grava em VELHA, abre em NOVA, volta para VELHA. Uso: node matriz.mjs <velha> [nova=atual]
import { servidor, navegador, DIST, guardado, clicar, versaoDe, dorme, esconder, diferenca } from './bancada.mjs';
const [velha, nova = 'atual'] = process.argv.slice(2);
const s = await servidor(DIST[velha]);
const n = await navegador({ pref: { 'galapago-sobrevivencia': '1' } });
const vida = (g) => JSON.parse(g['galapago-vida-v1'] ?? 'null'), crat = (g) => JSON.parse(g['galapago-save-42'] ?? 'null');
const tela = (p) => p.evaluate(() => { const G = __GALAPAGO__, r = JSON.parse(G.registro()); const t = (i) => document.getElementById(i)?.textContent ?? null; const media = (a) => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3);
  const ids = ['modo', 'somLigado', 'cameraAuto', 'puloAuto', 'caminhoModo', 'habFogo', 'habCratera', 'habAgua', 'habVento', 'sobrevivencia', 'dieta', 'relogioTeste', 'frutosDestaque', 'testeNitidez', 'testeFxaa', 'testeLamina', 'testeCartaoAjustado', 'testeCartaoCopas', 'testeOrdemOpacos', 'testeMediump', 'testeAtributosCompactos', 'testeCopaCaida', 'testeContornoLinha', 'sombraGrade', 'sombraGuardada', 'tetoSombra', 'sensTracoValor', 'somVolumeValor', 'versaoInfo'];
  return { rot: Object.fromEntries(ids.map((i) => [i, t(i)])), crateras: G.edicoesRelevo.length, neve: media(G.superficie.neve), estacao: G.tempo.estado().nomeEstacao, relatorio: !document.getElementById('relatorio').hidden, titulo: t('relatorioTitulo'), fase: r.sobrevivencia?.fase }; });
let p = await n.pagina(s.url + '?semente=42');
console.log('== ', await versaoDe(p));
await p.evaluate(() => { const c = (i, k = 1) => { for (; k > 0; k--) document.getElementById(i)?.click(); };
  const f = (i, v) => { const e = document.getElementById(i); if (e) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } };
  c('dieta'); c('cameraAuto'); c('puloAuto'); c('caminhoModo'); c('habFogo'); c('habVento'); c('habCratera'); c('modo'); c('somLigado'); c('sombraGrade'); c('tetoSombra'); c('frutosDestaque'); c('testeNitidez'); c('testeFxaa'); c('testeLamina'); c('testeContornoLinha'); c('testeOrdemOpacos');
  f('sensTraco', '1.7'); f('somVolume', '0.35');
  // vida: três luas, fase, ferida, molhada, fome e sono baixos
  const seguir = () => document.querySelector('#relatorioOpcoes button')?.click();
  for (let k = 0; k < 3; k++) { c('relatorioAgora'); seguir(); c('pularLua'); seguir(); }
  c('ferirVida'); c('baixarFomeSono'); c('molharTeste');
  const G = __GALAPAGO__; G.editarRelevo('cratera'); G.corpo.pos = { x: G.corpo.pos.x + 9 * 32, y: G.corpo.pos.y }; G.editarRelevo('aterro'); G.corpo.pos = { x: G.corpo.pos.x, y: G.corpo.pos.y + 9 * 32 }; G.editarRelevo('cratera');
  G.tempo.pularPara({ ...G.tempo.estado(), estacao: 3, diaDaEstacao: 12, hora: 14 }); });
await dorme(1500);
await clicar(p, 'relatorioAgora'); // o relatório da noite fica aberto
await esconder(p);
const gA = await guardado(p), tA = await tela(p);
await p.close({ runBeforeUnload: true }); await dorme(300);
// recusas e lembranças que o jogo curto não dá, no mesmo formato
p = await n.pagina(s.url + 'version.json', { espera: false });
await p.evaluate(() => { const v = JSON.parse(localStorage.getItem('galapago-vida-v1')); v.sobrevivencia.recusas = { cogumelo: 2, baga_azul: 1 }; v.sobrevivencia.afinidade = 0.73; v.sobrevivencia.ciclo.adulto = { ...v.sobrevivencia.ciclo.adulto, correr: 321.5 }; localStorage.setItem('galapago-vida-v1', JSON.stringify(v)); });
const g0 = await guardado(p);
const abre = async (d) => { s.dist = DIST[d]; await p.goto(s.url + '?semente=42', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 90000 }); await esconder(p); const g = await guardado(p), t = await tela(p); return { g, t }; };
const confere = (t, v) => { if (!t.rot.versaoInfo.includes(v === "atual" ? "0.1.402" : v)) console.log("  !! VERSÃO ERRADA", t.rot.versaoInfo); };
const mostra = (tit, a, b, ta, tb) => { console.log(tit); console.log('  vida  ', JSON.stringify(diferenca(vida(a), vida(b)))); console.log('  crateras ', crat(a)?.relevo?.length, '(gerador', crat(a)?.gerador + ') ->', crat(b)?.relevo?.length, '(gerador', crat(b)?.gerador + '); no mundo', tb.crateras); const pa = { ...a }, pb = { ...b }; for (const k of ['galapago-vida-v1', 'galapago-save-42', 'galapago-save-dono']) { delete pa[k]; delete pb[k]; } console.log('  chaves ', JSON.stringify(diferenca(pa, pb))); console.log('  tela  ', JSON.stringify(diferenca(ta, tb))); };
console.log('gravado em', velha, JSON.stringify(vida(g0)).slice(0, 1700)); console.log('chaves', Object.keys(g0).length, 'tela', JSON.stringify(tA));
const B = await abre(nova); confere(B.t, nova); mostra(`-> ${nova}`, g0, B.g, tA, B.t);
// joga na nova: uma cratera nova, e volta
await esconder(p, false); await p.evaluate(() => { document.querySelector('#relatorioOpcoes button')?.click(); const G = __GALAPAGO__; G.corpo.pos = { x: G.corpo.pos.x - 6 * 32, y: G.corpo.pos.y }; G.editarRelevo('cratera'); }); await dorme(600); await esconder(p); const gB = await guardado(p), tB = await tela(p);
console.log('   cratera nova feita na', nova, ':', crat(gB)?.relevo?.length, 'gerador', crat(gB)?.gerador);
const C = await abre(velha); confere(C.t, velha); mostra(`-> de volta a ${velha}`, gB, C.g, tB, C.t);
const D = await abre(nova); mostra(`-> outra vez ${nova}`, C.g, D.g, C.t, D.t);
console.log('avisos', n.avisos, 'erros', [...new Set(n.erros)].slice(0, 6)); await n.fechar(); process.exit(0);
