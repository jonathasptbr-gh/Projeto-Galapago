// Fim das copas de reserva (decisão do operador, 2026-12-14): a copa clássica
// `Folhas_*` de flora.json e flora_f1.json não vai mais ao jogo. A alta e a
// média usam só a copa T3 (flora_t3.json); a baixa, só a do estilo
// (flora_estilo_copas.json). No asset fica um RESUMO da copa, com o que o
// plano da flora lê dela: triângulos e a faixa de altura (o encaixe da curva
// da beira e o pé engrossado do tronco). As âncoras de fruto e de flor, que o
// jogo levava à casca da copa clássica, já vão levadas (mesma conta de
// `web/src/sim/frutos.ts`, `ancoraNaCasca`; o teste
// `web/tests/copa_sem_reserva.test.ts` amarra as duas).

/** Resumo de uma copa clássica: sem vértices, com `tri`, `y0` e `y1`. */
export function resumoDaCopa(m) {
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 1; i < m.v.length; i += 3) {
    if (m.v[i] < y0) y0 = m.v[i];
    if (m.v[i] > y1) y1 = m.v[i];
  }
  return { v: [], c: [], tri: m.tri ?? m.c.length / 3, y0, y1 };
}

/** As copas `Folhas_*` de `meshes` trocadas pelo resumo (o resto intacto). */
export function comCopasResumidas(meshes) {
  const out = {};
  for (const [nome, m] of Object.entries(meshes)) out[nome] = nome.startsWith('Folhas_') ? resumoDaCopa(m) : m;
  return out;
}

// Constantes de `web/src/sim/frutos.ts`.
const FOLHAS_POR_FORA = 3;
const CILINDRO_CASCA = 0.45;
const CASCA_MAX = 1.6;

/** Cópia exata de `ancoraNaCasca` (`web/src/sim/frutos.ts`): a âncora na casca da copa. */
export function ancoraNaCasca(ancoras, folhas) {
  let cx = 0, cy = 0, cz = 0;
  const nv = Math.floor(folhas.length / 3);
  for (let i = 0; i < nv * 3; i += 3) { cx += folhas[i]; cy += folhas[i + 1]; cz += folhas[i + 2]; }
  if (nv) { cx /= nv; cy /= nv; cz /= nv; }
  const saida = [];
  const frente = [];
  for (const a of ancoras) {
    let ux = a[0] - cx, uy = a[1] - cy, uz = a[2] - cz;
    const lh = Math.hypot(ux, uz);
    if (lh < 1e-6) { saida.push([a[0], a[1], a[2]]); continue; }
    uy = Math.max(uy, 0);
    const l = Math.hypot(ux, uy, uz);
    ux /= l; uy /= l; uz /= l;
    frente.length = 0;
    for (let i = 0; i < nv * 3; i += 3) {
      const dx = folhas[i] - a[0], dy = folhas[i + 1] - a[1], dz = folhas[i + 2] - a[2];
      const s = dx * ux + dy * uy + dz * uz;
      if (s <= 0) continue;
      const px = dx - ux * s, py = dy - uy * s, pz = dz - uz * s;
      if (px * px + py * py + pz * pz < CILINDRO_CASCA * CILINDRO_CASCA) frente.push(s);
    }
    frente.sort((p, q) => q - p);
    const t = frente.length > FOLHAS_POR_FORA ? Math.min(CASCA_MAX, frente[FOLHAS_POR_FORA]) : 0;
    saida.push([a[0] + ux * t, a[1] + uy * t, a[2] + uz * t]);
  }
  return saida;
}

/** As âncoras (`Tilia_0` → pontos) já na casca da copa `Folhas_<nome>` de `meshes` (copa completa). */
export function ancorasNaCasca(ancoras, meshes) {
  const out = {};
  for (const nome of Object.keys(ancoras).sort()) {
    const folhas = meshes[`Folhas_${nome}`]?.v;
    out[nome] = folhas?.length ? ancoraNaCasca(ancoras[nome], folhas) : ancoras[nome].map((a) => [a[0], a[1], a[2]]);
  }
  return out;
}
