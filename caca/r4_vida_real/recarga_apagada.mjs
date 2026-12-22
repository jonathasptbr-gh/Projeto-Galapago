// Ela apagou de sono (sem copa por perto ou no prazo) e dorme; o jogador recarrega. ESPERADO: segue dormindo onde estava.
import { abrir, instalar, save } from './ap.mjs';
const sem = Number(process.argv[2] ?? 42);
const j = await abrir({ semente: sem, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1' } });
const prep = async () => { await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; window.L = () => { const s = window.S(), P = window.P(); return { p: P.map((v) => +v.toFixed(1)), sono: s.sono, apag: s.apagada, dorm: s.dormindo, abrigo: s.abrigo && [+s.abrigo.x.toFixed(1), +s.abrigo.z.toFixed(1)], anda: window.__GALAPAGO__.corpo.emDeslocamento(), av: window.aviso() }; }; }); };
await prep(); await j.passar(500);
// anda pelo mundo até um lugar com copa a 3..12 m e nenhuma em cima; zera o sono; no meio do caminho o prazo/obstáculo a faz apagar onde está
await j.ev(() => { const b = document.getElementById('zerarTrecho'); while (!b.textContent.includes('SONO')) b.click(); document.getElementById('reporNecessidades').click(); b.click(); });
for (let k = 0; k < 24; k++) { await j.passar(1000, 50); const e = await j.ev(() => window.L()); if (k % 4 === 0 || k === 23) console.log(k + 1, 's', JSON.stringify(e)); if (k > 11 && !e.abrigo && !e.anda) break; }
await j.ev(() => window.dispatchEvent(new Event('pagehide'))); const a = await j.ev(() => window.L()); console.log('ANTES da recarga', JSON.stringify(a)); await j.recarregar(); await prep();
let m = 0, linhas = []; for (let k = 0; k < 24; k++) { await j.passar(k < 4 ? 250 : 500, 50); const e = await j.ev(() => window.L()); const d = Math.hypot(e.p[0] - a.p[0], e.p[1] - a.p[1]); m = Math.max(m, d); if (k < 6 || k % 4 === 0) linhas.push(JSON.stringify(e)); }
console.log('DEPOIS\n  ' + linhas.join('\n  ')); console.log(`andou dormindo: ${m.toFixed(1)} m | ESPERADO 0`); await j.fechar(); process.exit(0);
