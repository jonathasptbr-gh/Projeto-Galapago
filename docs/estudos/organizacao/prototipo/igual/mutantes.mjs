import { readFileSync, writeFileSync } from 'node:fs';
const s = readFileSync('L.ts', 'utf8');
const a = s.indexOf('  return [\n    [\'corpo\''), b = s.indexOf('\n  ];\n}\nconst QUADRO');
const cab = s.slice(0, a + '  return [\n'.length), rab = s.slice(b);
const it = s.slice(a + '  return [\n'.length, b).split(/\n(?=    \['\w+', \(\) => \{\n  if \(!mundo)/);
const nomes = it.map((x) => /'(\w+)'/.exec(x)[1]); console.log(it.length);
for (let i = 0; i + 1 < it.length; i++) { const t = [...it]; [t[i], t[i + 1]] = [t[i + 1], t[i]]; writeFileSync(`mut/${String(i).padStart(2, '0')}_${nomes[i]}-${nomes[i + 1]}.ts`, cab + t.join('\n') + rab); }
writeFileSync('mut/90_janela_velha.ts', s.replace('function alturaChaoEm(l: { x: number; z: number }): number {', 'let _velha: MapaGerado | null = null;\nfunction alturaChaoEm(l: { x: number; z: number }): number {\n  _velha ??= mapaJanela; if (_velha) return alturaVisivelPeloTeto(_velha, l.x, l.z);'));
writeFileSync('mut/91_sem_rebase_do_carimbo.ts', s.replace('  ultimoCarimbo = null;\n}', '}'));
writeFileSync('mut/92_sem_rebase_do_gesto.ts', s.replace("  for (const p of [posAnterior, vistaAnterior]) {\n    p.x -= dx * PX;", "  for (const p of [posAnterior]) {\n    p.x -= dx * PX;"));
