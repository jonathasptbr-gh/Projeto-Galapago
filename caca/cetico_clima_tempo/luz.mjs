// CLIMA-1: clima NATURAL do plano, quadros CONSECUTIVOS de 16,7 ms desenhados; controle = 40 quadros antes e, no mesmo dia, luz do meio da noite.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const [dia, h, sem] = [+(process.argv[2] ?? 19), +(process.argv[3] ?? 22.1), +(process.argv[4] ?? 7)];
const j = await abrir({ base: await servir(), semente: sem, largura: 240, altura: 400 });
const r = await j.ev(async ({ dia, h }) => {
  const g = window.__GALAPAGO__, c = window.__caca; let ch; g.scene.traverse((x) => { if (x.name === 'particulas_chuva') ch = x; });
  const u = ch.material.uniforms, L = (v) => .2126 * v.r + .7152 * v.g + .0722 * v.b;
  g.tempo.segundos = dia * 86400 + h * 3600; for (let k = 0; k < 240; k++) c.quadro(16.7);
  let a = L(u.uLuz.value), s = 0;
  for (let n = 0; n < 900; n++) { const s0 = g.tempo.segundos; c.quadro(16.7); const b = L(u.uLuz.value); if (Math.max(a / b, b / a) > 1.5) { s = s0; break; } a = b; }
  if (!s) return 'sem salto';
  g.tempo.segundos = s - 9 * 3.73; c.quadro(16.7); c.desenho = true;
  const cv = document.querySelector('canvas'), o = document.createElement('canvas'); o.width = 120; o.height = 200; const x = o.getContext('2d', { willReadFrequently: true });
  const saida = []; let ant;
  for (let k = 0; k < 16; k++) { c.quadro(16.7); x.drawImage(cv, 0, 0, 120, 200); const d = x.getImageData(0, 0, 120, 200).data; let m = 0, dif = 0; for (let i = 0; i < d.length; i += 4) { m += L({ r: d[i], g: d[i + 1], b: d[i + 2] }); if (ant) dif += Math.abs(d[i + 1] - ant[i + 1]); } ant = d;
    const e = g.tempo.estado(); saida.push({ hora: +e.hora.toFixed(4), uLuz: +L(u.uLuz.value).toFixed(4), pingos: ch.visible ? ch.geometry.drawRange.count / 6 : 0, tela: +(m / 24000).toFixed(2), difQuadro: +(dif / 24000).toFixed(2), clima: g.clima.atualizar(e).rotulo }); }
  return saida;
}, { dia, h });
console.log(`semente ${sem}`); console.table(r); console.log('ESPERADO: uLuz e tela contínuos. erros', j.erros.length); await j.fechar(); process.exit(0);
