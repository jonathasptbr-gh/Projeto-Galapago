// Quantos inícios (semente × ponto de partida) o LEVAR AO RIACHO QUE ENCONTRA O LAGO deixa sem lugar, e se há um mais longe.
import { expect, it } from 'vitest';
import { encontroRioLago } from '../src/sim/agua_esteira';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
it.each([1, 2, 3, 5, 7, 11, 42, 77, 1234, 999])('semente %i', (s) => {
  let nenhum = 0, longe = 0;
  for (const [x, z] of [[40, 40], [300, 40], [40, 300], [-250, -250]]) {
    const f = (a: number, b: number) => aguaFixaEm(a, b, s);
    if (encontroRioLago(f, x, z)) continue;
    nenhum++;
    if (encontroRioLago(f, x, z, 400, 4, 4)) longe++;
  }
  console.log(`RIACHO semente ${s}: sem lugar a 120 m em ${nenhum}/4; desses, com um até 400 m: ${longe}`);
  expect(nenhum).toBeGreaterThanOrEqual(0);
});
