import { execFileSync } from 'node:child_process';
const INDICE = new Set(['web/src/sistemas/lista.ts', 'web/src/sistemas/tipos.ts', 'web/src/sim/toque.ts', 'web/src/hud.ts', 'web/index.html']);
const base = { antes: '3f8905bbc', hoje: '9c93425b' };
for (const [q, ns] of [['sistema', ['S1', 'S2', 'S3']], ['habilidade', ['H1', 'H2']], ['corpo', ['C1', 'C2']]]) for (const v of ['antes', 'hoje']) {
  const g = (...a) => execFileSync('git', ['-C', `${v}_${q}`, ...a], { encoding: 'utf8' });
  const shas = g('log', '--format=%h %s', `${base[v]}..HEAD`).trim().split('\n').map((l) => l.split(' ')).reverse();
  for (const [sha, n] of shas) {
    const st = g('diff', '--no-renames', '--name-status', base[v], sha).trim().split('\n').map((l) => l.split('\t'));
    const c = { dado: [], novo: [], indice: [], sistema: [], teste: [] };
    for (const [s, f] of st) { if (f === 'web/node_modules') continue;
      const d = g('diff', '-U0', base[v], sha, '--', f), lugares = d.split('\n').filter((l) => l.startsWith('@@')).length, mais = d.split('\n').filter((l) => /^\+(?!\+\+)/.test(l)).length, nome = f.replace('web/src/', '').replace('web/', '');
      const onde = f.startsWith('web/tests/') ? 'teste' : f.startsWith('dados/') ? 'dado' : s === 'A' ? 'novo' : INDICE.has(f) ? 'indice' : 'sistema';
      c[onde].push(`${nome}(${lugares}l +${mais})`);
    }
    const jogo = c.dado.length + c.novo.length + c.indice.length + c.sistema.length;
    console.log(`${n} ${v.padEnd(5)} total ${jogo} | dado ${c.dado.length} novo ${c.novo.length} índice ${c.indice.length} SISTEMA ${c.sistema.length} | existentes ${c.indice.length + c.sistema.length}\n     novo: ${c.novo.join(' ')}\n     índice: ${c.indice.join(' ')}\n     sistema: ${c.sistema.join(' ')}\n     teste: ${c.teste.join(' ')}`);
  }
}
