// Apoio: abre a cópia ALVO (caminho) com um save montado e o jogo sem desenho.
const A = process.env.ALVO; if (!A) throw new Error('ALVO=<cópia>');
const { abrir: ab } = await import(`${A}/caca/jogo.mjs`); const { servir } = await import(`${A}/caca/clima_tempo/servidor.mjs`);
export const save = (semente, n = {}, extra = {}, h = 810000, c = {}) => JSON.stringify({ versao: 1, relogioS: h, posicao: null, sobrevivencia: { necessidades: { fome: .9, sede: .9, sono: .9, vida: 1, venenoS: 0, queimaduraS: 0, apagada: false, ...n }, ciclo: { idadeDias: 1, luas: 0, ...c }, afinidade: .95, recusas: {}, dormindo: false, molhado: 0, ...extra } });
export const abrir = async (semente, vida, pref = {}) => {
  const j = await ab({ semente, largura: 300, altura: 600, base: await servir(), pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-fogo': '1', 'galapago-hab-cratera': '1', 'galapago-hab-vento': '1', ...(vida ? { 'galapago-vida-v1': vida } : {}), ...pref } });
  await j.ev(() => { const g = __GALAPAGO__, p = g.pipeline; p.compilarFaltantes = () => 0; p.render = (s, c) => { c.updateMatrixWorld(); };
    window.S = () => { const r = JSON.parse(g.registro()); return { ...(r.sobrevivencia ?? r.jogo.sobrevivencia), perigo: r.perigo ?? r.jogo?.perigo }; };
    window.P = () => [g.origem.x + g.corpo.pos.x / 32, g.origem.y + g.corpo.pos.y / 32];
    window.aviso = () => { const a = document.getElementById('avisoNec'); return a.hidden ? '' : a.textContent; };
    window.telaDe = (x, z, dy = .25) => { const v = g.world.wolf.root.position.clone(); v.x = x; v.z = z; v.y += dy; v.project(g.rig.camera); return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]; };
    window.EV = []; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); EV.push(...e); return e; };
    window.clic = (i) => document.getElementById(i).click(); });
  j.tap = async (x, y, id = 1) => { await j.toque('touchStart', [[x, y, id]]); await j.passar(50); await j.toque('touchEnd', []); };
  j.traco = async (dx, dy, n = 12, de = [150, 330]) => { await j.toque('touchStart', [[...de, 1]]); for (let i = 1; i <= n; i++) { await j.toque('touchMove', [[de[0] + dx * i / n, de[1] + dy * i / n, 1]]); await j.passar(33); } await j.toque('touchEnd', []); };
  return j;
};
export const n = (v) => typeof v === 'number' ? +v.toFixed(3) : v;
