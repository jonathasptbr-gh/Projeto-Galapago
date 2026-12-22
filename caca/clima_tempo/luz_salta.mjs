// CLIMA-1: no jogo real, a luz da chuva/névoa/água salta ~12x num quadro ao anoitecer. Mede uniforms e pixels.
import { abrir } from '../jogo.mjs';
import { writeFileSync } from 'node:fs';
import { servir } from './servidor.mjs';
const estado = process.argv[2] ?? 'chuva', dia = +(process.argv[3] ?? 19), h = +(process.argv[4] ?? 18.95);
const j = await abrir({ base: await servir(), semente: 42, largura: 240, altura: 400 });
const a = await j.ev(({ estado, dia, h }) => {
  const g = window.__GALAPAGO__, c = window.__caca; g.clima.forcar(estado);
  let chuva; g.scene.traverse((x) => { if (x.name === 'particulas_chuva') chuva = x; });
  const u = chuva.material.uniforms.uLuz.value, pu = g.pipeline.uniforms;
  const lum = (u) => .2126 * u.r + .7152 * u.g + .0722 * u.b;
  window.__lum = () => ({ hora: +g.tempo.estado().hora.toFixed(3), uLuz_chuva: +lum(u).toFixed(4), uBrumaCor: +lum(pu.uBrumaCor.value).toFixed(4), uNevoaCor: +lum(pu.uNevoaCor.value).toFixed(4), uNevoaForca: +pu.uNevoaForca.value.toFixed(3) });
  g.tempo.segundos = dia * 86400 + h * 3600;
  for (let k = 0; k < 240; k++) c.quadro(16.7); // chuva engrossa
  let ant = window.__lum(), n = 0;
  while (n++ < 1200) { const s = g.tempo.segundos; c.quadro(16.7); const b = window.__lum(); if (ant.uLuz_chuva / b.uLuz_chuva > 1.5) return { s, ant, b }; ant = b; }
  return { ant };
}, { estado, dia, h });
console.log('quadro antes:', a.ant, '\nquadro depois:', a.b);
const foto = async (ds, nome) => {
  await j.ev((s) => { const g = window.__GALAPAGO__, c = window.__caca; c.desenho = true; g.tempo.segundos = s; c.quadro(1); }, a.s + ds);
  const l = await j.ev(async () => {
    const cv = document.querySelector('canvas'); const c = window.__caca;
    c.quadro(1); // lê no mesmo turno do desenho
    const o = document.createElement('canvas'); o.width = 120; o.height = 200; const x = o.getContext('2d'); x.drawImage(cv, 0, 0, 120, 200);
    const d = x.getImageData(0, 0, 120, 200).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
    return { media: +(s / (d.length / 4)).toFixed(2), url: o.toDataURL() };
  });
  writeFileSync(new URL(`./luz_${estado}_${nome}.png`, import.meta.url), Buffer.from(l.url.split(',')[1], 'base64'));
  return l.media;
};
const m = [];
for (const [ds, nome] of [[-30, 'controle'], [-4, 'antes'], [4, 'depois'], [30, 'controle2']]) m.push([ds, await foto(ds, nome)]);
console.log('luminância média da tela (0-255) por segundos de jogo em volta do salto:', JSON.stringify(m));
console.log('ESPERADO: 8 s de jogo (2 quadros) não mudam a tela. erros', j.erros.length);
await j.fechar(); process.exit(0);
