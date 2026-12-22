// Bola de pelo atravessa o lago natural (sem cratera nem chuva): por quanto tempo o corpo inteiro fica debaixo da lâmina. E nadando numa cratera cheia.
import { abrir, fim } from './base.mjs';
for (const sob of ['1', '0']) { const j = await abrir({ semente: 5, query: 'x=128&z=48', pref: { 'galapago-sobrevivencia': sob } });
  console.log(await j.ev(async () => { const G = __GALAPAGO__, c = G.corpo, out = []; let x0 = 168.5, x1 = 168.5; while (T.lam(x0, 96.5) !== null) x0--; while (T.lam(x1, 96.5) !== null) x1++; T.por(x0, 96.5); await __caca.passar(300, 16.7); T.ir([[x0, 96.5], [x0 + 3, 96.5], [x1, 96.5]]); let sub = 0, mol = 0, t = 0, pior = 9;
    for (; t < 40 && c.emRota(); t += .1) { for (let k = 0; k < 6; k++) __caca.quadro(16.7); await new Promise((r) => setTimeout(r, 0)); const m = T.m(), l = T.lam(m.x, m.z); if (l === null) continue; mol += .1; const d = T.topo().alto - l; pior = Math.min(pior, d); if (d < 0) sub += .1; }
    out.push(`porte ${G.corpo.porte}: lago de ${x1 - x0} m, ${mol.toFixed(1)} s na água, ${sub.toFixed(1)} s com o corpo INTEIRO sob a lâmina, topo−lâmina mínimo ${pior.toFixed(3)} m, chegou ${(!c.emRota())}`);
    T.por(168.5, 96.5); c.olhar = { x: 1, y: 0 }; G.editarRelevo('cratera'); await __caca.passar(9000, 16.7); const e = G.edicoesRelevo.at(-1); T.por(e.x, e.z); await __caca.passar(500, 16.7); const f = G.profundidadeAgua(e.x, e.z); out.push(`nadando em ${f.toFixed(2)} m: topo do corpo − lâmina = ${(T.topo().alto - T.lam(e.x, e.z)).toFixed(3)} m`); return out.join('\n'); }));
  if (sob === '0') await fim(j); await j.fechar(); }
