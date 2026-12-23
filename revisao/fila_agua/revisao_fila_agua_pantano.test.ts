/** LEVAR A UM PÂNTANO: a busca de até 600 m trava a tela por quanto? */
import { expect, test } from 'vitest';
import { pantanoPerto } from '../src/sim/agua_esteira';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
test('pantano', () => { for (const s of [42, 7, 1, 3, 6, 99, 2024, 123]) { const u = process.cpuUsage(); let n = 0; const p = pantanoPerto((x, z) => { n++; return aguaFixaEm(x, z, s); }, 0, 0); const d = process.cpuUsage(u); console.log(`PANTANO s${s} ${p ?? 'nenhum'}: ${n} consultas, ${((d.user + d.system) / 1000).toFixed(0)} ms de CPU`); } expect(1).toBe(1); }, 160000);
