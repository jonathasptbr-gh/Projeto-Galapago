// Cetico 5: no jogo, com o relógio correndo (acelerado) pela meia-noite da virada; imagem do chão com as folhas de agora x as da véspera.
import { inverno } from '../r3_estacoes_neve/base.mjs';
import { writeFileSync } from 'node:fs';
const j = await inverno({ semente: 7, largura: 240, altura: 320, pref: { 'galapago-sobrevivencia': '0' } });
const r = await j.ev(async () => { window.PX = 32; const g = G; g.corpo._autonomia = () => {}; g.clima.forcar('limpo', 0);
  let c = null, bm = 9; for (let x = g.origem.x + 22; x < g.origem.x + 58; x += 2) for (let z = g.origem.y + 22; z < g.origem.y + 58; z += 2) { let s = 0, w = 0; for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) { s += g.gramaEm(x + a, z + b); if (g.profundidadeAgua(x + a, z + b) > 0) w++; } s /= 121; if (w < 8 && s < bm) { bm = s; c = { x, z }; } } por(c.x, c.z); window.BM = bm; const est = g.tempo.estado(); const dpe = est.diasDaEstacao; g.tempo.pularPara({ estacao: 1, diaDaEstacao: dpe - 1, hora: 11 }); g.tempo.definirVelocidade(60);
  const B = () => { const s = g.superficie.serapilheira; let t = 0; for (const v of s) t += v; return +(t / s.length).toFixed(2); }; const L = []; let v = null, ult = -1;
  for (let k = 0; k < 6000; k++) { __caca.quadro(50); if (k % 8 === 0) await new Promise((r) => setTimeout(r)); const e = g.tempo.estado(); const h = Math.floor(e.hora); if (h !== ult && h % 6 === 0) { ult = h; L.push(`est ${e.estacao} dia ${e.diaDaEstacao} ${h}h folhas ${B()} virada ${(e.posicaoEstacao - 1).toFixed(2)}`); } if (e.estacao === 1 && e.hora > 23) v = g.superficie.serapilheira.slice(); if (e.estacao === 2 && e.diaDaEstacao >= 1 && e.hora >= 12) break; if (L.length > 14) break; }
  g.tempo.definirVelocidade(1);
  const cv = g.pipeline.renderer.domElement, c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height; const x = c2.getContext('2d', { willReadFrequently: true }); g.corpo.passo = () => {}; __caca.desenho = true;
  const foto = () => { for (let i = 0; i < 3; i++) __caca.quadro(.01); x.drawImage(cv, 0, 0); return [x.getImageData(0, 0, cv.width, cv.height).data, c2.toDataURL()]; };
  const s = g.superficie, por2 = (q) => { s.serapilheira.set(q); const n = q.length; for (let k = 0; k < n; k++) s.textura[k * 4 + 2] = Math.round(q[k] * 255); s.sujo = true; };
  const agora = s.serapilheira.slice(); foto(); const a = foto(), a2 = foto(); if (v) por2(v); foto(); const b = foto(); por2(agora);
  const dif = (p, q) => { let n = 0, t = 0; for (let i = 0; i < p.length; i += 4) { const d = Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]); t += d; if (d > 12) n++; } return { mudou: +(n / (p.length / 4)).toFixed(3), media: +(t / (p.length / 4) / 3).toFixed(2) }; };
  return { gramaMedia: BM, L, tinhaVespera: !!v, ruido: dif(a[0], a2[0]), folhas: dif(a[0], b[0]), pa: a[1], pb: b[1] }; });
for (const k of ['pa', 'pb']) { writeFileSync(new URL(`./outono_ralo_${k}.png`, import.meta.url), Buffer.from(r[k].split(',')[1], 'base64')); delete r[k]; }
console.log(JSON.stringify(r, null, 1)); console.log(j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
