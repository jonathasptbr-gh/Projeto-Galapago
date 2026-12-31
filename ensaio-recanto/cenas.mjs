// Os quadros do ensaio: onde o lobo está, para onde a câmera olha e a que horas.
export const VALE = { semente: 222732, x: -343.4, z: 184 }, CLAREIRA = { semente: 183137, x: -272, z: 321.3 };
// Só para o ensaio: de perto, para conferir a malha.
const DETALHE = { vale_boca: { ...VALE, lobo: [-346, 187], yaw: -Math.PI / 2, alt: 6, foco: [3.6, -3.6] }, clareira_boca: { ...CLAREIRA, lobo: [-274.5, 319.7], yaw: Math.PI / 5, alt: 8, rumo: -2.3, foco: [-0.7, -0.4] } };
export const FOTOS = {
  ...DETALHE,
  vale_comida: { ...VALE, lobo: [-344.6, 182], yaw: -Math.PI / 2, alt: 6, rumo: -0.8, foco: [0.6, 0] },
  clareira_comida: { ...CLAREIRA, lobo: [-273.1, 321], yaw: 0.2, alt: 6, rumo: -0.6, foco: [0.7, -0.7] },
  vale_chegada: { ...VALE, lobo: [-345.6, 185.2], yaw: -Math.PI / 2, alt: 18.75, rumo: 0, foco: [1.5, -1] },
  vale_perto: { ...VALE, lobo: [-344.1, 184.6], yaw: -Math.PI / 2 + 0.25, alt: 9, rumo: -0.3, foco: [1.4, -1] },
  vale_tarde: { ...VALE, lobo: [-343.1, 183.9], yaw: -Math.PI / 2 + 0.12, alt: 8, rumo: -0.5, hora: 18.4, foco: [0.3, -0.5] },
  clareira_chegada: { ...CLAREIRA, lobo: [-273.6, 322.4], yaw: 0.3, alt: 18.75, rumo: -2.1, foco: [-1, -1.2] },
  clareira_perto: { ...CLAREIRA, lobo: [-274.2, 320.3], yaw: Math.PI / 5 - 0.12, alt: 9, rumo: -2.2, foco: [-0.6, -0.5] },
  clareira_tarde: { ...CLAREIRA, lobo: [-274.1, 321.3], yaw: Math.PI / 5 + 0.2, alt: 9, rumo: -2.1, hora: 18, foco: [-0.7, -1.2] },
};
