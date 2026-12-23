// ALVO=<cópia> node tempo.mjs : R26 pelo controle do painel; parado e para trás com SOBREVIVÊNCIA e relatório; volta ao abrir.
const { abrir } = await import(`${process.env.ALVO}/caca/jogo.mjs`);
const j = await abrir({ semente: Number(process.env.SEMENTE ?? 42), pref: { 'galapago-sobrevivencia': '1' } });
const est = () => j.ev(() => { const t = __GALAPAGO__.tempo, e = t.estado(); return `${t.segundos.toFixed(1)}s dia ${e.diaDaEstacao} est ${e.nomeEstacao} hora ${e.hora.toFixed(2)} v=${t.velocidade} rot=${document.getElementById('velocidadeValor').textContent} hud=${document.getElementById('relogio').textContent}/${document.getElementById('data').textContent}/${document.getElementById('lua').textContent}/${document.getElementById('clima').textContent} rel=${!document.getElementById('relatorio').hidden} ${document.getElementById('faseNec').textContent}`; });
const vel = (p) => j.ev((v) => { const e = document.getElementById('velocidade'); e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, p);
const clicar = (id) => j.ev((i) => document.getElementById(i).click(), id);
const seguir = () => j.ev(() => { const b = [...document.querySelectorAll('#relatorio button')].find((x) => !x.disabled && x.offsetParent); b?.click(); return b?.textContent; });
console.log('inicio', await est());
for (const p of [0, 3, 5, 8, -8, 50, -50, 100, -100]) { await vel(p); const a = await est(); await j.passar(2000, 33); console.log('pos', p, '|', a, '=>', await est()); }
await vel(0); await j.passar(500, 33);
console.log('PARADO + relatório', await est());
await clicar('relatorioAgora'); await j.passar(2000, 33); console.log(' aberto', await est());
for (let k = 0; k < 6 && await j.ev(() => !document.getElementById('relatorio').hidden); k++) { console.log(' botão', await seguir()); await j.passar(500, 33); }
console.log(' fechado', await est());
await clicar('pularLua'); await j.passar(1000, 33); console.log(' lua', await est()); for (let k = 0; k < 6 && await j.ev(() => !document.getElementById('relatorio').hidden); k++) { console.log(' botão', await seguir()); await j.passar(500, 33); }
// noite parada: dorme e o relatório abre uma vez só
await clicar('testeNoiteVagalumes'); await clicar('baixarFomeSono'); await j.passar(500, 33); console.log('noite parada', await est());
let abriu = 0; for (let k = 0; k < 30; k++) { await j.passar(2000, 50); if (await j.ev(() => !document.getElementById('relatorio').hidden)) { abriu++; await seguir(); await j.passar(300, 33); } }
console.log(' 60 s de noite parada: relatórios', abriu, await est());
await vel(-100); await clicar('relatorioAgora'); const s0 = await est(); await j.passar(2000, 33); console.log('para trás com relatório aberto', s0, '=>', await est());
for (let k = 0; k < 6 && await j.ev(() => !document.getElementById('relatorio').hidden); k++) { await seguir(); await j.passar(300, 33); }
await j.passar(12000, 50); console.log('12 s a -1000x', await est());
await j.ev(() => window.dispatchEvent(new Event('pagehide'))); await vel(0);
await j.recarregar(); await j.passar(500, 33); console.log('reaberto', await est(), 'slider', await j.ev(() => document.getElementById('velocidade').value));
for (const b of ['testeVirada', 'testePrimavera', 'testeSolTroca', 'climaForcado']) { await clicar(b); await j.passar(500, 33); console.log(b, await est()); }
console.log('ERROS', j.erros); await j.fechar();
