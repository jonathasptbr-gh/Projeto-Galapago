import { expect, it } from 'vitest';
import { BAIXADA, descreverBacia, esquecerBacias } from '../../src/sim/mapa/hidrografia';
import { aguaComBordaEm, alturaProcedural, baseJogo } from '../../src/sim/mapa/relevo';
it('perfil', () => {
  const s = 2, X = 111, Z = 173.5;
  const perfil = (dx: number, dz: number) => { const l: string[] = []; for (let k = -10; k <= 10; k++) { const x = X + dx * k * 0.5, z = Z + dz * k * 0.5; const a = aguaComBordaEm(x, z, s).agua; l.push(alturaProcedural(x, z, s).toFixed(2) + (a ? `~${a.nivel.toFixed(2)}` : '')); } return l.join(' '); };
  for (const on of [false, true]) { BAIXADA.encaixada = on; esquecerBacias(); console.log(on ? 'LIGADA' : 'DESLIGADA', '\n x:', perfil(1, 0), '\n z:', perfil(0, 1)); 
    const m: string[] = []; for (let z = Z - 14; z <= Z + 14; z += 1) { let l = ''; for (let x = X - 24; x <= X + 24; x += 1) { const a = aguaComBordaEm(x, z, s).agua, h = alturaProcedural(x, z, s); l += a ? (a.tipo === 'rio' ? '~' : 'o') : String(Math.min(9, Math.max(0, Math.floor(h)))); } m.push(l); } console.log(m.join('\n')); }
  console.log('base', baseJogo(X, Z, s), baseJogo(X, Z + .5, s), baseJogo(X + .5, Z, s));
  for (const [a, b] of [[0, 0], [0, 1], [1, 1]]) for (const r of descreverBacia(a, b, s, baseJogo).rios) r.passagens.forEach((p, i) => { if (p.caixa[0] < X && p.caixa[2] > X && p.caixa[1] < Z && p.caixa[3] > Z) console.log(a, b, 'passagem', i, 'nivel', p.nivel, 's', p.s0, p.s1, 'comp', r.comprimento, 'alc', p.alcance, p.banda, 'aberta', p.aberta, 'lagoa', !!p.lagoa, p.lagoas.length); });
  BAIXADA.encaixada = false; expect(1).toBe(1);
});
