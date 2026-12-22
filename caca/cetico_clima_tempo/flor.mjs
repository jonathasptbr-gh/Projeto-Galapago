// CLIMA-5: semente 7, clima natural, relógio corrido (1x) pela 1ª semana da primavera do ano 2 por amostra de quadros e pela meia-noite do verão; pixels em quadros consecutivos na virada.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const j = await abrir({ base: await servir(), semente: 7, largura: 240, altura: 400 }); const D = 86400;
const r = await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca, uf = g.grama.uniforms, D = 86400, out = [];
  const cv = document.querySelector('canvas'), o = document.createElement('canvas'); o.width = 240; o.height = 400; const x = o.getContext('2d', { willReadFrequently: true });
  const px = () => { x.drawImage(cv, 0, 0, 240, 400); return x.getImageData(0, 0, 240, 400).data; };
  const vira = (nome, s0, passo, fim) => { // procura grosso, depois passa em 1x
    let s = s0; g.tempo.segundos = s; c.quadro(16.7); let a = uf.uFlor.value, achou = 0;
    while (s < fim) { s += passo; g.tempo.segundos = s; c.quadro(16.7); if (uf.uFlor.value !== a) { achou = 1; break; } }
    if (!achou) { out.push({ nome, nada: 1 }); return s; }
    g.tempo.segundos = s - passo; c.quadro(16.7); let lim = 0; while (uf.uFlor.value === a && lim++ < 400) c.quadro(16.7);
    const sv = g.tempo.segundos; g.tempo.segundos = sv - 5 * 3.73; c.desenho = true; c.quadro(16.7); let ant = px(); const seq = [];
    for (let k = 0; k < 8; k++) { c.quadro(16.7); const d = px(); let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - ant[i]) + Math.abs(d[i + 1] - ant[i + 1]) + Math.abs(d[i + 2] - ant[i + 2]) > 45) n++; ant = d; seq.push(`${uf.uFlor.value}:${n}`); }
    c.desenho = false; const e = g.tempo.estado(); out.push({ nome, dia: e.diaNoAno, hora: +e.hora.toFixed(2), 'uFlor:pixels mudados': seq.join(' ') }); g.tempo.segundos = sv + 60; c.quadro(16.7); return sv + 60; };
  vira('verão', 28 * D - 600, 300, 28 * D + 600);
  let s = 224 * D + 60; for (let k = 0; k < 4; k++) s = vira('neve ' + k, s, 300, 228 * D);
  return out; });
for (const l of r) console.log(JSON.stringify(l)); console.log('erros', j.erros.length); await j.fechar(); process.exit(0);
