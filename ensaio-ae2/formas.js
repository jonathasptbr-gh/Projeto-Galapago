// Ensaio das FORMAS SIMPLES: troca, na página aberta, a textura da grama e da beira e a malha das plantas baixas por formas
// cheias, redondas e de poucos tons. Só imagem: sem vento nem passagem nas plantas trocadas.
(() => {
  const cena = window.__cena, L = 128;
  const acha = (n) => { let r = null; cena.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.name === n) r = [o, m]; }); return r; };
  const rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  // --- pincel: formas cheias num quadro L×L ------------------------------------------------------------------------
  const tela = (W) => { const d = new Uint8Array(W * L * 4); const px = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= L) return; const k = (y * W + x) * 4; d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255; };
    const forma = (col, dentro, c) => { for (let y = 0; y < L; y++) for (let x = 2; x < L - 2; x++) if (dentro(x + 0.5, y + 0.5)) px(col * L + x, y, c); };
    return { d, W, forma }; };
  // Lâmina larga de ponta redonda, que se curva; `lado` corta a metade para dar dois tons.
  const lamina = (bx, w, alto, verga, lado = 0) => (x, y) => { if (y > alto) return false; const t = y / alto, cx = bx + verga * t * t; const h = w * 0.5 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.55) / 0.45), 2))) * (0.82 + 0.18 * Math.sin(Math.min(1, t * 1.6) * Math.PI)); return Math.abs(x - cx) <= h && (!lado || (x - cx) * lado > 0); };
  const elipse = (cx, cy, a, b, r = 0) => (x, y) => { const c = Math.cos(r), s = Math.sin(r), u = ((x - cx) * c + (y - cy) * s) / a, v = (-(x - cx) * s + (y - cy) * c) / b; return u * u + v * v <= 1; };
  const uniao = (...f) => (x, y) => f.some((g) => g(x, y));
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, srgb = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  // Mips com a cor média só do que é cheio, e o alfa puxado para a forma não sumir de longe.
  const mips = (d, w, h) => { const out = [{ data: d, width: w, height: h }]; while (w > 1 || h > 1) { const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), o = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let r = 0, g = 0, b = 0, a = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const k = (Math.min(h - 1, y * 2 + j) * w + Math.min(w - 1, x * 2 + i)) * 4, p = d[k + 3]; r += lin(d[k]) * p; g += lin(d[k + 1]) * p; b += lin(d[k + 2]) * p; a += p; } const k = (y * W + x) * 4; if (a) { o[k] = srgb(r / a); o[k + 1] = srgb(g / a); o[k + 2] = srgb(b / a); } o[k + 3] = Math.round(a / 4); } out.push({ data: o, width: W, height: H }); d = o; w = W; h = H; } return out; };
  const troca = (tex, t) => { const m = mips(t.d, t.W, L); tex.image.data.set(t.d); if (tex.mipmaps?.length) tex.mipmaps = m; tex.needsUpdate = true; return [tex.image.width, tex.image.height, t.W, tex.mipmaps?.length]; };
  const feito = {};

  // --- grama: quatro lâminas largas de ponta redonda, em dois tons ---------------------------------------------------
  const g = acha('grama-cartao');
  if (g) {
    const t = tela(L), claro = [238, 243, 224], medio = [206, 211, 194];
    for (const [bx, w, a, v, c] of [[38, 30, 84, -14, medio], [88, 32, 92, 12, medio], [62, 34, 112, 6, claro], [26, 24, 58, -8, claro], [104, 24, 62, 6, claro]]) t.forma(0, lamina(bx, w, a, v), c);
    feito.grama = troca(g[1].map, t);
  }
  const cerda = []; cena.traverse((o) => { if ([].concat(o.material || []).some((m) => /^grama(-pre)?$/.test(m.name))) cerda.push(o); });
  for (const o of cerda) o.layers.mask = 0;
  feito.cerdas = cerda.length;

  // --- beira: 8 colunas ----------------------------------------------------------------------------------------------
  const b = acha('grama-beira');
  if (b) {
    const tex = b[1].map, col = tex.image.width / L, t = tela(col * L), r = rng(7);
    // Junco: três hastes grossas, cheias, e a espiga redonda.
    const v1 = hex('#74a648'), v2 = hex('#417a3a'), espiga = hex('#8a5a30');
    for (const [bx, w, a, v, c] of [[34, 27, 88, -5, v2], [95, 28, 100, 4, v2], [65, 30, 122, 1, v1]]) t.forma(0, lamina(bx, w, a, v), c);
    if (window.__espiga) t.forma(0, uniao(elipse(65, 98, 10, 17)), espiga);
    // Ciperácea: folhas largas arqueadas e a flor numa bola.
    for (const [bx, w, a, v, c] of [[50, 24, 66, -34, '#2f6652'], [78, 24, 70, 34, '#2f6652'], [64, 26, 84, -4, '#3f7d62'], [58, 8, 108, -12, '#3f7d62'], [72, 8, 112, 14, '#3f7d62']]) t.forma(1, lamina(bx, w, a, v), hex(c));
    t.forma(1, uniao(elipse(49, 106, 10, 9), elipse(84, 110, 10, 9)), hex('#cf7a35'));
    // O que boia: discos com o corte, sem nervura.
    const disco = (c, cx, cy, ra, cor, corte) => t.forma(c, (x, y) => { const q = Math.hypot(x - cx, y - cy); if (q > ra) return false; if (corte === undefined) return true; const a = Math.atan2(y - cy, x - cx) - corte; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > 0.3; }, hex(cor));
    for (const c of [2, 3]) { disco(c, 58, 66, 30, '#4f8a3a', 0.4 + c); disco(c, 102, 92, 15, '#5f9a42', 2); disco(c, 98, 34, 17, '#4f8a3a', 4); }
    for (let i = 0; i < 5; i++) disco(3, 58 + 9 * Math.cos(i * 1.257), 66 + 9 * Math.sin(i * 1.257), 8, '#f4f0e6'); disco(3, 58, 66, 6, '#efc83e');
    for (const [x, y, q] of [[40, 40, 14], [78, 34, 11], [92, 74, 15], [50, 84, 16], [26, 72, 9]]) disco(4, x, y, q, '#6fb24a');
    for (const [x, y, q, c] of [[36, 40, 0.4, '#b0702e'], [88, 36, 2, '#c99a40'], [60, 74, 1.2, '#8a7a34'], [98, 90, 2.6, '#b0702e'], [28, 96, 0.2, '#c99a40']]) t.forma(5, elipse(x, y, 13, 8, q), hex(c));
    // Arbusto: uma nuvem cheia em três tons.
    for (const [c, tons] of [[6, ['#2f5c2a', '#437a35', '#639a45']], [7, ['#4a6a2e', '#68893c', '#8ba850']]]) {
      const bolas = [[34, 40, 26], [64, 36, 30], [94, 40, 26], [44, 72, 28], [82, 72, 28], [64, 88, 26]];
      t.forma(c, uniao(...bolas.map(([x, y, q]) => elipse(x, y, q, q * 0.92))), hex(tons[0]));
      t.forma(c, uniao(...bolas.map(([x, y, q]) => elipse(x - 2, y + 6, q * 0.82, q * 0.72))), hex(tons[1]));
      t.forma(c, uniao(...bolas.slice(3).map(([x, y, q]) => elipse(x - 4, y + 11, q * 0.56, q * 0.44))), hex(tons[2]));
      if (c === 7) for (const [x, y] of [[40, 78], [66, 100], [88, 80], [60, 62], [96, 50], [32, 46]]) t.forma(c, elipse(x, y, 5, 5), hex('#f4e06a'));
    }
    feito.beira = troca(tex, t);
  }

  // --- plantas baixas: malha simples no lugar -----------------------------------------------------------------------------
  let G0, A0, M0, I0;
  cena.traverse((o) => { if (o.isInstancedMesh) I0 ??= o.constructor; if (o.geometry?.type === 'BufferGeometry') G0 ??= o.geometry.constructor; for (const m of [].concat(o.material || [])) if (m.type === 'MeshLambertMaterial') M0 ??= m.constructor; });
  const malha = () => { const pos = [], nor = [], tom = []; return { pos, nor, tom,
    // Bola achatada, com a normal dela.
    bola(cx, cy, cz, rx, ry, k = 0, n = 10) { for (let i = 0; i < n / 2; i++) for (let j = 0; j < n; j++) { const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]; for (const [a, e] of q) { const te = (a / (n / 2)) * Math.PI, f = (e / n) * 2 * Math.PI, u = [Math.sin(te) * Math.cos(f), Math.cos(te), Math.sin(te) * Math.sin(f)]; pos.push(cx + u[0] * rx, cy + u[1] * ry, cz + u[2] * rx); nor.push(...u); tom.push(k); } } },
    // Espiga: gorda embaixo, ponta redonda em cima.
    espiga(cx, y0, cz, w, h, k) { const n = 7, F = [0, 0.75, 1, 0.92, 0.62, 0]; for (let i = 0; i < 5; i++) for (let j = 0; j < n; j++) for (const [a, e] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { const f = (e / n) * 2 * Math.PI; pos.push(cx + Math.cos(f) * w * F[a], y0 + h * (a / 5), cz + Math.sin(f) * w * F[a]); nor.push(Math.cos(f), 0, Math.sin(f)); tom.push(k); } },
    // Folha larga de ponta redonda, arqueada: sai do pé no rumo `a`.
    folha(a, comp, larg, sobe, k = 0, y0 = 0) { const n = 7, c = Math.cos(a), s = Math.sin(a), P = []; for (let i = 0; i <= n; i++) { const t = i / n, d = comp * t, y = y0 + sobe * (Math.sin(t * 2.5) ), w = larg * 0.5 * Math.sin(Math.min(1, t * 1.05 + 0.06) * Math.PI) ** 0.6 * (t >= 1 ? 0.0 : 1); P.push([[d * c - w * s, y - w * 0.25, d * s + w * c], [d * c, y, d * s], [d * c + w * s, y - w * 0.25, d * s - w * c]]); }
      for (let i = 0; i < n; i++) for (const l of [0, 1]) for (const [p, q] of [[i, l], [i + 1, l], [i + 1, l + 1], [i, l], [i + 1, l + 1], [i, l + 1]]) { pos.push(...P[p][q]); nor.push(0, 1, 0); tom.push(k + (l ? 0.0 : 0.5)); } } }; };
  // Luz chapada em três tons, pela altura e pela face; a cor sai do que a planta tem hoje.
  const materialDe = (cores) => { const m = new M0({ side: 2 }); m.onBeforeCompile = (s) => { s.vertexShader = 'attribute float aTomE;\nvarying float vTomE; varying float vK;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTomE = aTomE; vK = normal.y;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);'); const v = (h) => `vec3(${hex(h).map((x) => lin(x).toFixed(4)).join(',')})`; s.fragmentShader = 'varying float vTomE; varying float vK;\n' + s.fragmentShader.replace('#include <color_fragment>', `float bk = vTomE > 2.5 ? 4.0 : vTomE > 1.5 ? 3.0 : (vTomE > 0.0 ? (vTomE > 0.4 ? 1.0 : 2.0) : (vK > 0.80 ? 2.0 : (vK > 0.12 ? 1.0 : 0.0)));
      diffuseColor.rgb = bk > 3.5 ? ${v(cores[4] ?? cores[2])} : bk > 2.5 ? ${v(cores[3] ?? cores[2])} : bk > 1.5 ? ${v(cores[2])} : bk > 0.5 ? ${v(cores[1])} : ${v(cores[0])};`).replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);'); }; m.customProgramCacheKey = () => `forma${cores.join()}`; return m; };
  const desenhos = {
    fronde(R, H) { const m = malha(); for (let i = 0; i < 7; i++) m.folha(i * 0.898 + 0.3, R * (0.86 + 0.14 * (i % 2)), R * 0.42, H * (0.62 + 0.16 * (i % 3)), 0.01); return m; },
    moita(R, H) { const m = malha(); for (const [a, d, y, q] of [[0.2, 0.52, 0.34, 0.5], [1.5, 0.52, 0.3, 0.48], [2.8, 0.52, 0.36, 0.5], [4.1, 0.52, 0.3, 0.5], [5.3, 0.5, 0.36, 0.46], [0.9, 0.2, 0.66, 0.46], [3.6, 0.22, 0.62, 0.44], [2.2, 0.36, 0.5, 0.42], [5.0, 0.36, 0.56, 0.4]]) m.bola(Math.cos(a) * d * R, y * H, Math.sin(a) * d * R, q * R, q * R * 0.86); return m; },
    roseta(R, H) { const m = malha(); for (let i = 0; i < 6; i++) m.folha(i * 1.047, R * 0.95, R * 0.62, H * (0.45 + 0.2 * (i % 2)), 0.01); for (let i = 0; i < 3; i++) m.folha(i * 2.09 + 0.5, R * 0.55, R * 0.5, H * 0.95, 0.01); return m; },
    flor(R, H) { const m = malha(); for (const [a, d] of [[0, 0.45], [2.1, 0.45], [4.2, 0.45]]) m.bola(Math.cos(a) * d * R, H * 0.16, Math.sin(a) * d * R, R * 0.5, H * 0.2); for (let i = 0; i < 11; i++) { const a = i * 2.4, d = 0.78 * Math.sqrt((i + 0.4) / 11); m.espiga(Math.cos(a) * d * R, H * (0.2 + 0.08 * (i % 3)), Math.sin(a) * d * R, R * 0.078, H * 0.78, i % 2 ? 2 : 3); } return m; },
  };
  window.__formas ??= [];
  for (const [n] of window.__formas) n.parent?.remove(n); window.__formas.length = 0;
  const lista = []; cena.traverse((o) => { if (o.isInstancedMesh && /^planta/.test([].concat(o.material)[0]?.name ?? '')) lista.push(o); });
  const nomes = {};
  for (const o of lista) {
    const g = o.geometry; g.computeBoundingBox(); const q = g.boundingBox, R = Math.max(q.max.x - q.min.x, q.max.z - q.min.z) / 2, H = q.max.y; const n = `${o.name}|${[].concat(o.material)[0].name}`;
    nomes[n] = [o.count, +R.toFixed(2), +H.toFixed(2)];
    const regra = (window.__regras ?? []).find(([re]) => re.test(n));
    if (!regra || !regra[1]) { if (!regra) o.layers.mask = 1; continue; }
    const [, desenho, cores, kr = 1, kh = 1] = regra, m = desenhos[desenho](R * kr, H * kh), geo = new G0(), A = g.attributes.position.constructor, B = o.instanceMatrix.constructor;
    const at = (v, k) => { const C = new B(new Float32Array(1), 1).isInstancedBufferAttribute ? Object.getPrototypeOf(B) : B; return new C(new Float32Array(v), k); };
    geo.setAttribute('position', at(m.pos, 3)); geo.setAttribute('normal', at(m.nor, 3)); geo.setAttribute('aTomE', at(m.tom, 1));
    const novo = new I0(geo, materialDe(cores), o.instanceMatrix.count); novo.instanceMatrix = o.instanceMatrix; novo.count = o.count; novo.frustumCulled = false; novo.receiveShadow = true; novo.castShadow = false; novo.matrixAutoUpdate = false; novo.matrix.copy(o.matrix); o.updateWorldMatrix(true, false); novo.matrixWorld.copy(o.matrixWorld); novo.updateMatrixWorld = () => {}; novo.name = 'forma-simples';
    novo.onBeforeRender = () => { novo.count = o.count; };
    o.parent.add(novo); o.layers.mask = 0; window.__formas.push([novo, o]);
  }
  // --- pássaro e rato: corpo em gota, cabeça redonda, asa numa mancha só ---------------------------------------------
  for (const nome of ['microfauna-formas', 'cenario-formas']) {
    const o = cena.getObjectByName(nome); if (!o || !window.__bichos) continue;
    const g = o.geometry.attributes, a = o.instanceMatrix.array, c = o.instanceColor?.array;
    for (let i = 0; i < o.count; i++) {
      const tipo = g.aPose ? g.aPose.getX(i) : 1; if (tipo !== 1 && tipo !== 3) continue;
      const m = malha(), ave = tipo === 1;
      if (ave) { m.bola(0, 0.17, 0, 0.27, 0.17, 0, 14); m.bola(0.27, 0.31, 0, 0.13, 0.13, 0, 12); m.bola(-0.06, 0.2, 0.19, 0.17, 0.1, 2, 10); m.bola(-0.06, 0.2, -0.19, 0.17, 0.1, 2, 10); m.bola(-0.33, 0.2, 0, 0.13, 0.045, 2, 10); m.bola(0.42, 0.3, 0, 0.06, 0.035, 3, 8); }
      else { m.bola(0, 0.2, 0, 0.36, 0.22, 0, 14); m.bola(0.36, 0.2, 0, 0.18, 0.15, 0, 12); m.bola(0.3, 0.36, 0.12, 0.08, 0.08, 2, 8); m.bola(0.3, 0.36, -0.12, 0.08, 0.08, 2, 8); }
      const geo = new G0(), B = o.instanceMatrix.constructor, C = Object.getPrototypeOf(B), at = (v, k) => new C(new Float32Array(v), k);
      geo.setAttribute('position', at(m.pos, 3)); geo.setAttribute('normal', at(m.nor, 3)); geo.setAttribute('aTomE', at(m.tom, 1));
      const n = new I0(geo, materialDe(ave ? ['#8a5a34', '#b5793f', '#d29a58', '#5a3a26', '#e8b04a'] : ['#6a4a34', '#8a6444', '#a67e58', '#5a3e2c']), 1);
      n.instanceMatrix.array.set(a.slice(i * 16, i * 16 + 16)); n.frustumCulled = false; n.matrixAutoUpdate = false; n.updateMatrixWorld = () => {}; n.receiveShadow = true;
      o.parent.add(n); window.__formas.push([n, o]);
    }
    o.layers.mask = 0;
  }

  // --- criatura e bichos de malha: superfície alisada (média com os vizinhos), sem quinas miúdas ---------------------
  const alisa = (g, voltas, k) => { const p = g.attributes.position; g.userData.antes ??= p.array.slice(); p.array.set(g.userData.antes); const id = new Map(), de = new Int32Array(p.count); for (let i = 0; i < p.count; i++) { const c = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; if (!id.has(c)) id.set(c, id.size); de[i] = id.get(c); } const n = id.size, P = Array.from({ length: n }, () => null), V = Array.from({ length: n }, () => new Set()); for (let i = 0; i < p.count; i++) P[de[i]] = [p.getX(i), p.getY(i), p.getZ(i)]; const ix = g.index, T = ix ? ix.count : p.count, q = (i) => de[ix ? ix.getX(i) : i]; for (let i = 0; i < T; i += 3) { const [a, b, c] = [q(i), q(i + 1), q(i + 2)]; V[a].add(b).add(c); V[b].add(a).add(c); V[c].add(a).add(b); } for (let r = 0; r < voltas; r++) for (const f of [k, -k * 0.94]) { const N = P.map((x, i) => { const m = [0, 0, 0]; for (const j of V[i]) for (let e = 0; e < 3; e++) m[e] += P[j][e] / V[i].size; return x.map((v, e) => v + f * (m[e] - v)); }); N.forEach((x, i) => { P[i] = x; }); } for (let i = 0; i < p.count; i++) p.setXYZ(i, ...P[de[i]]); p.needsUpdate = true; return n; };
  const lisos = {}; if (window.__alisar) cena.traverse((o) => { if ((o.isSkinnedMesh || window.__alisar.test(o.name)) && !o.isInstancedMesh && o.geometry?.attributes.position?.count < 60000) { try { lisos[o.name + '|' + [].concat(o.material)[0].name] = alisa(o.geometry, 6, 0.5); } catch (e) { lisos[o.name] = String(e); } } });
  return { feito, nomes, lisos };
})();
