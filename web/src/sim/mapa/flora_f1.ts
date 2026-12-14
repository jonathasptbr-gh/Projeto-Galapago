import registro from '../../../../dados/flora_especies.json';
import { hash2 } from './ruido';
import type { Especie as EspecieAtual } from './vegetacao';

/** Espécies da F1 (perfil `f1`, o do jogo); sem o perfil ficam os cinco tipos anteriores. */
export type EspecieF1 = keyof typeof registro.especies;
export const ESPECIES_F1 = Object.keys(registro.especies) as EspecieF1[];

/** Projeção de segurança: se o asset opcional faltar, não há árvore invisível. */
export const BASE_DA_F1: Readonly<Record<EspecieF1, EspecieAtual>> = {
  carvalho: 'figueira',
  macieira: 'arvoreta',
  cerejeira: 'arvoreta',
  castanheiro: 'mata',
  pereira: 'arvoreta',
  conifera: 'emergente',
};

/** Mancha suave, ancorada em coordenada mundial, sem dependência da janela. */
function bosque(x: number, z: number, escala: number, sal: number): number {
  const fx = x / escala, fz = z / escala;
  const gx = Math.floor(fx), gz = Math.floor(fz);
  const tx = (fx - gx) ** 2 * (3 - 2 * (fx - gx));
  const tz = (fz - gz) ** 2 * (3 - 2 * (fz - gz));
  const a = hash2(gx, gz, sal), b = hash2(gx + 1, gz, sal);
  const c = hash2(gx, gz + 1, sal), d = hash2(gx + 1, gz + 1, sal);
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

/** Escolhe nicho sem adicionar árvores à janela nem alterar a distribuição padrão. */
export function escolherArvoreF1(bioma: string, x: number, z: number): EspecieF1 | null {
  const pesos: Array<[EspecieF1, number]> = [];
  const anterior = bioma === 'montanha' ? 0.25 : 0.30; // árvores anteriores permanecem no sorteio
  let soma = anterior;
  ESPECIES_F1.forEach((chave, i) => {
    const especie = registro.especies[chave];
    const nicho = especie.nicho as Record<string, number>;
    const peso = nicho[bioma] ?? 0;
    if (peso <= 0) return;
    const { escala_bosque, influencia_bosque } = especie.distribuicao;
    const mancha = bosque(x, z, escala_bosque, 64111 + i * 103);
    const ajustado = peso * (1 + (mancha - 0.5) * 2 * influencia_bosque);
    pesos.push([chave, ajustado]);
    soma += ajustado;
  });
  if (!pesos.length) return null;
  let escolha = hash2(x, z, 63113) * soma;
  if (escolha < anterior) return null;
  escolha -= anterior;
  for (const [chave, peso] of pesos) {
    if (escolha < peso) return chave;
    escolha -= peso;
  }
  return pesos.at(-1)![0];
}
