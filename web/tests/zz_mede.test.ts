import { it } from 'vitest';
import * as THREE from 'three';
import { geometriaTerrenoRelevo } from '../src/terreno_relevo_view';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { aguaComBordaEm, alturaProcedural } from '../src/sim/mapa/relevo';
import { lamaNoPonto } from '../src/pegadas_lama';
import { PROF_NADO } from '../src/sim/agua';
const at = (geo: THREE.BufferGeometry, n: string, c: number, k: number) => geo.getAttribute(n).getComponent(k, c);
it('mede', () => {
  for (const s of [42, 7, 1, 3, 978, 5000]) {
    const t: Record<string, [number, number, number]> = {};
    for (let cz = -7; cz < 7; cz++) for (let cx = -7; cx < 7; cx++) {
      const c = gerarChunkRelevo(cx, cz, s), geo = geometriaTerrenoRelevo(c); geo.computeBoundingBox();
      const pos = geo.getAttribute('position'), be = geo.getAttribute('beiraAgua');
      for (let k = 0; k < pos.count; k++) {
        if (be.getX(k) <= 1) continue;
        const x = pos.getX(k), z = pos.getZ(k), a = aguaComBordaEm(x, z, s).agua; if (!a) continue;
        const prof = a.nivel - pos.getY(k); if (prof < 0.02 || prof > PROF_NADO) continue;
        const F = ['folhas','plantas','pedra','areia'].map((n, i) => [n, at(geo, 'fundoLago', i, k)] as const), vz = at(geo, 'margemVarzea', 0, k), lj = at(geo, 'margemLaje', 0, k);
        const qual = lj > 0.4 ? 'laje' : vz > 0.5 ? 'lodo' : (F.find(([, v]) => v > 0.5)?.[0] ?? 'cascalho');
        const nome = a.tipo + ':' + qual + (be.getX(k) < 1.3 ? ':beira' : '') + (at(geo, 'margemAgua', 1, k) > 0.43 ? ':causa' : '');
        const e = (t[nome] ??= [0, 0, 0]); e[0]++; 
        if (lamaNoPonto(null, [{ relevo: { mesh: { geometry: geo } } } as never], x + 1e-4, z + 1e-4) >= 0.2) e[1]++;
        e[2] = Math.max(e[2], prof);
      }
    }
    console.log(s, JSON.stringify(t, null, 0));
  }
}, 600000);
