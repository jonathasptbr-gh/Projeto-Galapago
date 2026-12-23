// Fogo no jogo: percursos da cena por segundo e CPU por quadro com N focos já apagados. uso: node fogo.mjs <S>
import { abrir, mediana } from './lib.mjs'; const S = process.argv[2];
for (const v of ['base', 'atual']) { const j = await abrir(`${S}/wt-custo/${v}`, { semente: 42 });
  const cpu = async () => (await j.cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ThreadTime').value * 1000;
  await j.ev(async () => { G.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 12 }); G.clima.forcar('limpo'); window.trav = 0; window.sem = false; let arm = false; const P = Object.getPrototypeOf(G.fogo), at = P.ativos, tr = G.scene.traverse;
    P.ativos = function () { arm = true; return at.call(this); }; G.scene.traverse = function (f) { const a = arm; arm = false; if (a) { trav++; if (sem) return; } return tr.call(this, f); }; const q = __c.quadro; __c.quadro = (d) => { const r = q(d); arm = false; return r; }; await __c.passar(2500, 33); });
  const bloco = async (s) => { await j.ev((s) => { sem = s; trav = 0; }, s); const a = await cpu(); await j.passar(1000); return [await cpu() - a, await j.ev(() => trav)]; };
  let tot = 0;
  for (const N of [0, 5, 20, 'rebrotou']) { if (N === 'rebrotou') { await j.ev(() => { const f = G.fogo; for (const i of f.ativos()) { f.calor[i] = 0; f.queimado[i] = 0; for (const k of ['capim', 'arbusto', 'arvore']) f.resta[k][i] = f.carga[k][i]; } f._ativos.clear(); f.versao++; }); await j.passar(3000, 50); }
    const n = await j.ev((N) => { const f = G.fogo; let n = 0; for (let z = 8; z < 74 && n < N; z += 5) for (let x = 8; x < 74 && n < N; x += 5) if (f.calor[f.indice({ x, y: z })] === 0 && f.queimado[f.indice({ x, y: z })] === 0 && f.acender({ x, y: z })) n++; return n; }, +N || 0); tot += n;
    if (+N) await j.passar(60000, 250); const C = [], D = []; await bloco(false); for (let k = 0; k < 6; k++) { C.push(await bloco(false)); D.push(await bloco(true)); }
    const e = await j.ev(() => ({ marcadas: G.fogo.nAtivos, queimando: G.fogo.queimando() })); const c = mediana(C.map((x) => x[0])), d = mediana(D.map((x) => x[0]));
    console.log(v, `focos ${tot} ${N}`, JSON.stringify(e), `percursos/s ${C.map((x) => x[1])}`, `CPU ms por s de jogo: com ${c.toFixed(1)} sem ${d.toFixed(1)}; por refresco ${C[0][1] ? ((c - d) / C[0][1]).toFixed(2) : '-'} ms`); }
  console.log(j.erros.slice(0, 3)); await j.fechar(); }
process.exit(0);
