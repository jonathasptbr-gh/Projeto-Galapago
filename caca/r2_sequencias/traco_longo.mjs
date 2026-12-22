// custo de CPU do quadro com o traço vivo comprido (dedo rabiscando sem soltar)
import { abrir } from './base.mjs';
const j = await abrir({ semente: 42, largura: 412, altura: 915 });
await j.passar(1000);
const r = await j.ev(async () => { const g = __GALAPAGO__, el = document.querySelector('canvas'); el.setPointerCapture = () => {}; const d = (t, x, y) => el.dispatchEvent(new PointerEvent(t, { pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true })); const out = [];
  const med = () => { const t = []; for (let k = 0; k < 40; k++) { const a = performance.timeOrigin + 0, h = Date.now(); __caca.quadro(1000 / 60); t.push(Date.now() - h); } t.sort((a, b) => a - b); return [t.reduce((a, b) => a + b) / 40, t[20]]; };
  const c = g.corpo; const v = c.tracar.bind(c); let soma = 0, n = 0; const hr = () => Number(new Event('x').timeStamp); // relógio real, fora do virtual
  c.tracar = (...a) => { const t = hr(); const q = v(...a); soma += hr() - t; n++; return q; };
  out.push(['sem dedo', ...med()]); d('pointerdown', 206, 500); let i = 0;
  for (const alvo of [100, 500, 1000, 2000]) { for (; i < alvo; i++) { d('pointermove', 206 + 150 * Math.sin(i / 23), 500 + 200 * Math.sin(i / 31)); if (i % 4 === 0) __caca.quadro(1000 / 60); if (i % 40 === 0) await new Promise((r) => setTimeout(r)); } soma = 0; n = 0; const m = med(); out.push([alvo + ' pontos', ...m, 'tracar ms', (soma / n).toFixed(2), 'pontos do traço', c.traco.length]); }
  d('pointerup', 206, 500); return out; });
for (const l of r) console.log(l.join('  ')); await j.fechar(); process.exit(0);
