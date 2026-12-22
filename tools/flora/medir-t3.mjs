#!/usr/bin/env node
// T3: custo de pintura da copa, antes (E3, cartões opacos) e depois (T3,
// ramos recortados + billboards), num raster por software: câmera ortográfica
// do jogo (giro 45°, inclinação −45°; e de lado), 48 px por unidade da malha
// (~97,6 px/u do zoom padrão × a escala ~0,5 das árvores). Conta os pixels da
// silhueta e os FRAGMENTOS que passam no teste de profundidade na ordem de
// envio — o que um GPU móvel pinta quando o recorte (`discard`) desliga o
// descarte antecipado. Com o cartão opaco de hoje o GPU pinta ~1 por pixel.
// Conta também os fragmentos SOMBREADOS (com os recortados pelo alfa).
// Mede imagem e contagem, não FPS. Uso: node tools/flora/medir-t3.mjs
// [--antes <pasta com flora_t3.json e flora_t3_atlas.png de outra versão>]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { PACK_COPAS_ESTILO, PACK_T3 } from './cli-estilo.mjs';
import { ATLAS, gerarAtlas } from './t3.mjs';

const PX = 48, N = 420;
const atlas = gerarAtlas();
const alfaHoje = (u, v) => {
  const x = Math.min(ATLAS.largura - 1, Math.max(0, Math.floor(u * ATLAS.largura)));
  const y = Math.min(ATLAS.altura - 1, Math.max(0, Math.floor(v * ATLAS.altura)));
  return atlas.rgba[(y * ATLAS.largura + x) * 4 + 3] >= 128;
};
function camera(giro, incl) {
  const cy = Math.cos(giro), sy = Math.sin(giro), cp = Math.cos(incl), sp = Math.sin(incl);
  // direita, cima e frente (para a profundidade) da câmera.
  const dir = [cy, 0, -sy], cima = [sy * sp, cp, cy * sp], frente = [sy * cp, -sp, cy * cp];
  return p => [p[0] * dir[0] + p[1] * dir[1] + p[2] * dir[2], p[0] * cima[0] + p[1] * cima[1] + p[2] * cima[2], p[0] * frente[0] + p[1] * frente[1] + p[2] * frente[2]];
}
function raster(m, proj, cy, alfa = alfaHoje) {
  const z = new Float32Array(N * N).fill(Infinity);
  let frag = 0, sombreados = 0;
  const v = m.v, nv = m.c.length;
  const pts = [], uvs = [];
  for (let i = 0; i < nv; i++) {
    let p = proj([v[i * 3], v[i * 3 + 1] - cy, v[i * 3 + 2]]);
    if (m.b && m.b[i * 4 + 2] > 0) p = [p[0] + m.b[i * 4] * m.b[i * 4 + 2], p[1] + m.b[i * 4 + 1] * m.b[i * 4 + 2], p[2]];
    pts.push([N / 2 + p[0] * PX, N / 2 - p[1] * PX, p[2]]);
    uvs.push(m.uv ? [m.uv[i * 2], m.uv[i * 2 + 1]] : null);
  }
  for (let t = 0; t < nv; t += 3) {
    const [a, b, c] = [pts[t], pts[t + 1], pts[t + 2]];
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(N - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(N - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
      const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      sombreados++;
      const d = w0 * a[2] + w1 * b[2] + w2 * c[2];
      if (d >= z[y * N + x]) continue;
      if (uvs[t] && !alfa(w0 * uvs[t][0] + w1 * uvs[t + 1][0] + w2 * uvs[t + 2][0], w0 * uvs[t][1] + w1 * uvs[t + 1][1] + w2 * uvs[t + 2][1])) continue;
      frag++;
      z[y * N + x] = d;
    }
  }
  let px = 0;
  for (const d of z) if (d < Infinity) px++;
  return { px, frag, sombreados };
}

/** Lê um PNG RGBA da oficina (`png` de t3.mjs: filtro 0 em todas as linhas). */
function lerPng(buf) {
  const largura = buf.readUInt32BE(16), altura = buf.readUInt32BE(20);
  const partes = [];
  for (let o = 8; o < buf.length;) {
    const n = buf.readUInt32BE(o), tipo = buf.toString('ascii', o + 4, o + 8);
    if (tipo === 'IDAT') partes.push(buf.subarray(o + 8, o + 8 + n));
    o += 12 + n;
  }
  const cru = zlib.inflateSync(Buffer.concat(partes)), rgba = new Uint8Array(largura * altura * 4);
  for (let y = 0; y < altura; y++) rgba.set(cru.subarray(y * (largura * 4 + 1) + 1, (y + 1) * (largura * 4 + 1)), y * largura * 4);
  return { largura, altura, rgba };
}
const alfaDe = img => (u, v) => {
  const x = Math.min(img.largura - 1, Math.max(0, Math.floor(u * img.largura)));
  const y = Math.min(img.altura - 1, Math.max(0, Math.floor(v * img.altura)));
  return img.rgba[(y * img.largura + x) * 4 + 3] >= 128;
};

/**
 * Por copa `_0`: triângulos, silhueta, pintura (fragmentos que passam) e
 * fragmentos SOMBREADOS (todo pixel coberto por um triângulo, recortado ou
 * não: com `discard` o GPU roda o shader em todos) ÷ os pixels da copa E3.
 * Com `antes` (pasta com flora_t3.json e flora_t3_atlas.png de outra versão),
 * mede também aquela versão (T3 × T3b).
 */
export function medir(antes) {
  const e3 = JSON.parse(fs.readFileSync(PACK_COPAS_ESTILO, 'utf8')).meshes;
  const t3 = JSON.parse(fs.readFileSync(PACK_T3, 'utf8')).meshes;
  const velho = antes && { meshes: JSON.parse(fs.readFileSync(path.join(antes, 'flora_t3.json'), 'utf8')).meshes, alfa: alfaDe(lerPng(fs.readFileSync(path.join(antes, 'flora_t3_atlas.png')))) };
  const vistas = { jogo: camera(Math.PI / 4, -Math.PI / 4), lado: camera(Math.PI / 4, 0) };
  const linhas = [];
  for (const nome of Object.keys(t3).filter(n => n.endsWith('_0'))) {
    let ymin = Infinity, ymax = -Infinity;
    for (let i = 1; i < e3[nome].v.length; i += 3) { ymin = Math.min(ymin, e3[nome].v[i]); ymax = Math.max(ymax, e3[nome].v[i]); }
    const cy = (ymin + ymax) / 2, linha = { nome, tri: [e3[nome].tri, t3[nome].tri, velho?.meshes[nome]?.tri] };
    for (const [vista, proj] of Object.entries(vistas)) {
      const a = raster(e3[nome], proj, cy), d = raster(t3[nome], proj, cy);
      const v = velho?.meshes[nome] && raster(velho.meshes[nome], proj, cy, velho.alfa);
      const razao = r => r && { silhueta: r.px / a.px, pintura: r.frag / a.px, sombreados: r.sombreados / a.px };
      linha[vista] = { ...razao(d), camadasHoje: a.frag / a.px, antes: razao(v) };
    }
    linhas.push(linha);
  }
  return linhas;
}

if (process.argv[1]?.endsWith('medir-t3.mjs')) {
  const i = process.argv.indexOf('--antes'), antes = i > 0 ? process.argv[i + 1] : null;
  const f = x => (x === undefined ? '—' : x.toFixed(2));
  console.log('Tudo ÷ os pixels da copa E3 (jogo / lado).' + (antes ? ' Entre colchetes, a versão de --antes.' : ''));
  console.log('copa | triângulos E3 → agora | silhueta | pintura | sombreados (com os recortados)');
  for (const l of medir(antes)) {
    const c = k => `${f(l.jogo[k])} / ${f(l.lado[k])}` + (antes ? ` [${f(l.jogo.antes?.[k])} / ${f(l.lado.antes?.[k])}]` : '');
    console.log(`${l.nome} | ${l.tri[0]} → ${l.tri[1]}${antes ? ` [${l.tri[2] ?? '—'}]` : ''} | ${c('silhueta')} | ${c('pintura')} | ${c('sombreados')}`);
  }
}
