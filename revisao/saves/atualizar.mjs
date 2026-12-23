// Atualizar com o service worker instalado. Uso: node atualizar.mjs <velha> <caso>
//   normal    velha instalada -> atual publicada -> ATUALIZAR/recarregar -> fecha e reabre -> sem rede
//   queda     a rede cai no meio (bundle novo, depois tudo) -> TENTAR DE NOVO -> rede volta
//   meio      a instalação do worker novo cai no meio e o app reabre sem rede; depois a rede volta
//   t3        a copa T3 nova cai na primeira abertura da atual (html novo, binário que não vem)
//   velhafora a atual já jogou (save novo) e, antes de o worker novo assumir, o app abre sem rede (volta à velha)
import { servidor, navegador, DIST, guardado, versaoDe, dorme, esconder, pronto, clicar } from './bancada.mjs';
const [velha, caso] = process.argv.slice(2);
const s = await servidor(DIST[velha]);
const n = await navegador({ sw: true, pref: { 'galapago-sobrevivencia': '1' } });
const est = async (p) => ({ v: await versaoDe(p), ...(await p.evaluate(async () => { let nada = 0, com = 0; const G = window.__GALAPAGO__; G?.scene.traverse((o) => { if (o.isInstancedMesh && /^Folhas_/.test(o.userData.malha ?? '')) (o.geometry.getAttribute('position')?.count > 3 ? com++ : nada++); });
  const r = await navigator.serviceWorker.getRegistration(); const c = (await caches.keys()); const k = (await (await caches.open('galapago-web-arquivos')).keys()).map((x) => new URL(x.url)); const l = document.getElementById('loading');
  return { jogo: !!G, carga: l?.classList.contains('off') ? 'off' : l?.textContent, copas: [com, nada], sw: [!!r?.active, !!r?.waiting, !!r?.installing], caches: c, noCache: k.length, t3: k.filter((u) => /flora_t3/.test(u.pathname)).map((u) => u.pathname.split('/').pop() + u.search.slice(0, 7)), index: k.filter((u) => /index-|index\.html/.test(u.pathname)).map((u) => u.pathname.split('/').pop() + u.search.slice(0, 7)), luas: G ? JSON.parse(G.registro()).sobrevivencia?.luas : null, crat: G?.edicoesRelevo.length, pos: G ? [Math.round(G.origem.x + G.corpo.pos.x / 32), Math.round(G.origem.y + G.corpo.pos.y / 32)] : null }; })) });
const diz = async (t, p) => console.log(t.padEnd(38), JSON.stringify(await est(p).catch((e) => String(e).slice(0, 160))));
const espSW = (p) => p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); for (let i = 0; i < 60 && !(r.waiting && !r.installing); i++) await new Promise((x) => setTimeout(x, 250)); return !!r.waiting; });
const U = s.url + '?semente=42';
let p = await n.pagina(U); await p.evaluate(() => navigator.serviceWorker.ready); await dorme(2500);
await p.close(); p = await n.pagina(U); await dorme(500); // segunda visita: o worker já manda
await p.evaluate(() => { document.getElementById('pularLua').click(); document.querySelector('#relatorioOpcoes button')?.click(); const G = __GALAPAGO__; G.editarRelevo('cratera'); G.corpo.pos = { x: G.corpo.pos.x + 96, y: G.corpo.pos.y }; }); await dorme(4500);
await diz(`${velha} instalada`, p);
const offline = (v) => n.ctx.setOffline(v);
const abrir = async (espera = true) => { p = await n.pagina(U, { espera, limite: 60000 }); if (!espera) await dorme(9000); else await dorme(1500); return p; };
s.dist = DIST.atual; s.pedidos.length = 0; s.faltou = [];
if (caso === 'normal') {
  await p.reload({ waitUntil: 'domcontentloaded' }); await pronto(p); await dorme(1000); await diz('recarregou com a atual no ar', p);
  console.log('worker novo pronto', await espSW(p)); await diz('atual, worker novo esperando', p);
  await p.close(); await dorme(1500); await abrir(); await diz('fechou e reabriu', p);
  await p.close(); await offline(true); await abrir(); await diz('sem rede', p);
  console.log('404 no servidor', s.faltou, 'baixou', new Set(s.pedidos.filter((x) => !x.startsWith('/version'))).size);
} else if (caso === 'queda') {
  s.regra = (q) => (/assets\/|data\/|models\//.test(q) ? 'corta' : undefined);
  await p.reload({ waitUntil: 'domcontentloaded' }).catch(() => {}); await dorme(3000); await diz('html novo, arquivos caem', p);
  await dorme(16000); await diz('+16 s (tentou sozinha?)', p);
  if (!(await est(p)).jogo) { await clicar(p, 'cargaDenovo'); await dorme(12000); await diz('TENTAR DE NOVO', p); }
  s.regra = () => 'mudo'; await p.close(); await abrir(false); await diz('rede muda, reabriu (9 s)', p);
  s.regra = () => undefined; await p.close(); await abrir(); await diz('rede voltou', p);
} else if (caso === 'meio') {
  let k = 0; s.regra = (q) => (/assets\/|data\/|models\//.test(q) && ++k > 2 ? 'corta' : undefined);
  await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); }); await dorme(5000); await diz('instalação caiu no meio', p);
  await p.close(); await offline(true); await abrir(); await diz('reabriu sem rede', p);
  await offline(false); s.regra = () => undefined; await p.close(); await abrir(); console.log('worker', await espSW(p)); await diz('rede voltou', p);
  await p.close(); await dorme(1000); await offline(true); await abrir(); await diz('sem rede de novo', p);
} else if (caso === 't3') {
  s.regra = (q) => (/flora_t3/.test(q) ? 'corta' : undefined);
  await p.reload({ waitUntil: 'domcontentloaded' }); await dorme(9000); await diz('html novo, T3 cai', p);
  s.regra = () => undefined; await clicar(p, 'cargaDenovo'); await dorme(14000); await diz('TENTAR DE NOVO (rede voltou)', p);
  await p.close(); await abrir(); console.log('worker', await espSW(p)); await p.close(); await dorme(1000); await offline(true); await abrir(); await diz('sem rede', p);
} else if (caso === 'velhafora') {
  s.regra = (q) => (q === '/sw.js' ? '404' : undefined); // o worker novo ainda não veio
  await p.reload({ waitUntil: 'domcontentloaded' }); await pronto(p); await dorme(1000); await diz('atual aberta pelo worker velho', p);
  const recuo = Number(process.argv[4] ?? 0);
  await p.evaluate((d) => { document.getElementById('pularLua').click(); document.querySelector('#relatorioOpcoes button')?.click(); const G = __GALAPAGO__; if (d) G.tempo.segundos -= d * 86400; }, recuo); await dorme(800); await esconder(p);
  const g1 = await guardado(p); const v = JSON.parse(g1['galapago-vida-v1']); console.log('gravado na atual: luas', v.sobrevivencia.ciclo.luas, 'relógio', Math.round(v.relogioS), 'gerador', JSON.parse(g1['galapago-save-42'] ?? '{}').gerador);
  await diz('atual jogada', p); await p.close(); await offline(true); await abrir(); await diz('sem rede: abre', p);
  await esconder(p); const g2 = await guardado(p); console.log('vida depois', g2['galapago-vida-v1'] ? JSON.parse(g2['galapago-vida-v1']).sobrevivencia.ciclo.luas + ' luas' : 'APAGADA', n.avisos);
  await p.close(); await offline(false); s.regra = () => undefined; await abrir(); await diz('rede voltou: atual', p);
}
console.log('erros', [...new Set(n.erros)].slice(0, 6)); await n.fechar(); process.exit(0);
