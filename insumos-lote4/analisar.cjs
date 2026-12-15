// Resume as saídas do corrida2.cjs: uma linha por configuração + detalhes.
// uso: node analisar.cjs [dir]  → imprime tabela e grava resumo.json
const fs = require('fs'), path = require('path');
const DIR = process.argv[2] || '/tmp/claude-0/s/402062612561/scratchpad/corrida/out';
const arqs = fs.readdirSync(DIR).filter((f) => /^corrida-.*\.json$/.test(f)).sort();
const out = [];
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
for (const a of arqs) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, a), 'utf8'));
  const F = d.dados.f.filter((f) => f.q > 3); // os 3 primeiros: arranque do throttle
  const c = d.cfg;
  const r = { tag: c.TAG, T: c.THROTTLE, V: c.V, A: c.ANG, H: c.H, quadros: F.length };
  // (1) vazio
  r.vazioFoco = F.filter((f) => f.foco.faltando > 0).length;
  r.vazioBaixo3 = F.filter((f) => f.baixo3.faltando > 0).length;
  r.folgaMin = Math.min(...F.map((f) => f.baixo3.folga));
  // (2) trocas
  r.trocasPre = F.filter((f) => f.troca === 'pre').length;
  r.trocasSinc = F.filter((f) => f.troca === 'sinc').length;
  let ep = 0, pend = 0, ant = false; for (const f of F) { const p = f.mudou && !f.troca; if (p) pend++; if (p && !ant) ep++; ant = p; }
  r.adiamentos = ep; r.quadrosPendentes = pend;
  // (4) sombra do anel seguinte
  r.sombraQuadros = F.filter((f) => f.sombraForaPegada > 0 && f.baixo3.faltando === 0).length;
  r.sombraMaxArv = Math.max(0, ...F.map((f) => f.sombraForaPegada));
  r.solY = F.length ? F[0].solY : null;
  // (3) quadros: JS fora do render, por causa
  const causa = (f) => {
    const s = f.seg; const passo = s.passo || 0, prep = s.preparar || 0;
    const comp = { troca: f.janela, dados: Math.max(0, f.prefetch - passo - prep), passo, preparar: prep, descarte: s.descarte || 0, refeitos: s.refeitos || 0, msg: (s.clone || 0) + (s.entrega || 0) };
    const soma = Object.values(comp).reduce((x, y) => x + y, 0); comp.base = Math.max(0, f.js - soma);
    let k = 'base'; for (const [n, v] of Object.entries(comp)) if (v > comp[k]) k = n; return { k, comp };
  };
  const baseMed = med(F.filter((f) => !f.troca && f.prefetch < 0.5 && !(f.seg.descarte > 0.5)).map((f) => f.js));
  r.jsBaseMediana = baseMed;
  const top = [...F].sort((x, y) => y.js - x.js)[0];
  r.maiorQuadro = top ? `${top.js} (${causa(top).k})` : '-';
  const c16 = {}, c33 = {}; let n16 = 0, n33 = 0;
  for (const f of F) { if (f.js > 16) { n16++; const k = causa(f).k; c16[k] = (c16[k] || 0) + 1; } if (f.js > 33) { n33++; const k = causa(f).k; c33[k] = (c33[k] || 0) + 1; } }
  r.q16 = n16; r.q16causa = c16; r.q33 = n33; r.q33causa = c33;
  // troca: quadro, herança, render do quadro seguinte (subida à GPU) / mediana
  const renMed = med(F.map((f) => f.render));
  r.trocas = F.filter((f) => f.troca).map((f) => { const i = F.indexOf(f); const prox = F[i + 1];
    return { q: f.q, tipo: f.troca, js: f.js, janela: f.janela, heranca: f.seg.heranca || 0, aplicar: f.seg.aplicar || 0, sinc: f.seg.atualizarSinc || 0, render: f.render, renderProx: prox ? prox.render : null }; });
  r.renderMediana = renMed;
  const jl = d.logs.filter((l) => l.includes('GALAPAGO_JANELA')).map((l) => { try { return JSON.parse(l)[1]; } catch { return null; } }).filter(Boolean);
  r.trocasLog = jl.map((j) => ({ ms: j.ms, pre: j.prefetch, etapas: j.etapas, novos: j.cena && j.cena.chunksNovos }));
  // prefetch: maior quadro de dados (1ª etapa = Mundo), maior passo, maior prefetch_frame
  r.prefetchMax = Math.max(0, ...F.map((f) => f.prefetch));
  r.passoMax = Math.max(0, ...F.map((f) => f.seg.passo || 0));
  const dadosQ = []; let prevD = false; for (const f of F) { const dd = causa(f).comp.dados; const ehD = dd > 2.5 && !(f.seg.passo > 0); if (ehD && !prevD) dadosQ.push({ q: f.q, mundo: +dd.toFixed(1) }); prevD = ehD || (prevD && !(f.seg.passo > 0) && dd > 2.5); }
  r.dadosPrimeiro = dadosQ.map((x) => x.mundo);
  r.dadosMax = Math.max(0, ...F.map((f) => causa(f).comp.dados));
  r.descarteMax = Math.max(0, ...F.map((f) => f.seg.descarte || 0));
  r.msgMax = Math.max(0, ...F.map((f) => (f.seg.clone || 0) + (f.seg.entrega || 0)));
  // Worker: pedidos, ms, folga entre "montagem pronta" e a troca
  const wk = d.dados.wk;
  r.worker = wk.filter((w) => w.chega !== undefined).map((w) => ({ id: w.chega, ms: w.ms, novos: w.novos, q: w.q, entrega: w.entrega }));
  const pl = d.logs.filter((l) => l.includes('GALAPAGO_PREFETCH"')).map((l) => { try { return JSON.parse(l)[1]; } catch { return null; } }).filter(Boolean);
  r.prefetchLog = pl.map((p) => ({ origem: p.origem, workerMs: p.workerMs, dadosMs: p.dadosMs, cenaMs: p.cenaMs, totalMs: p.totalMs }));
  // antecedência: para cada troca pré-construída, quadros desde o último passo (pronto) até ela
  r.antecedencia = F.filter((f) => f.troca === 'pre').map((f) => { let k = F.indexOf(f) - 1; while (k >= 0 && !(F[k].seg.passo > 0)) k--; return k >= 0 ? f.q - F[k].q : null; });
  r.tarefas = d.logs.filter((l) => l.includes('GALAPAGO_TAREFA')).length;
  r.erros = d.logs.filter((l) => /rror/.test(l) && !/GALAPAGO_BOOT/.test(l)).slice(0, 3);
  out.push(r);
}
fs.writeFileSync(path.join(DIR, '..', 'resumo.json'), JSON.stringify(out, null, 1));
const fmt = (o) => Object.entries(o).map(([k, v]) => `${k}:${v}`).join(',') || '-';
console.log('tag | quadros | vazioFoco/baixo3 | folgaMin | trocas pre/sinc | adiam(pend) | sombra q/maxArv | maior | >16 (causa) | >33 (causa) | troca js[herança] | dados1ª(Mundo) | passoMax | prefetchMax | antecedência');
for (const r of out) {
  console.log([r.tag, r.quadros, `${r.vazioFoco}/${r.vazioBaixo3}`, r.folgaMin, `${r.trocasPre}/${r.trocasSinc}`, `${r.adiamentos}(${r.quadrosPendentes})`, `${r.sombraQuadros}/${r.sombraMaxArv}`, r.maiorQuadro,
    `${r.q16} ${fmt(r.q16causa)}`, `${r.q33} ${fmt(r.q33causa)}`, r.trocas.map((t) => `${t.js}[${t.heranca.toFixed(1)}]${t.tipo === 'sinc' ? 'S' : ''}`).join(' '), r.dadosPrimeiro.join(' '), r.passoMax, r.prefetchMax.toFixed(1), r.antecedencia.join(' ')].join(' | '));
}
