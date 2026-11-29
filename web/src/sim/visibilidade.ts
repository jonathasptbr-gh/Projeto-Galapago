export function alfaCobertura(dist: number, raio: number, faixa = 24, alfaMin = 0.28): number {
  let u = Math.min(1, Math.max(0, (dist - raio) / Math.max(faixa, 0.001)));
  u = u * u * (3 - 2 * u);
  return alfaMin + (1 - alfaMin) * u;
}

export function aproximar(atual: number, alvo: number, dt: number, velocidade = 6): number {
  return atual + (alvo - atual) * (1 - Math.exp(-velocidade * dt));
}
