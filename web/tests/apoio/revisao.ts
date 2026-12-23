/** LC4: a conferência de `dados/revisao.json`: os tetos do operador e o que cada cena cita. */
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN } from '../../src/controls';
import type { ConfigRevisao } from '../../src/sim/revisao';

/** Freio (operador): pacotes à espera ao mesmo tempo, e cenas em cada um. */
export const PACOTES_MAX = 3;
export const CENAS_MAX = 6;
/** O nome do pacote e o que olhar cabem em duas linhas da barra, em pé. */
const LETRAS_MAX = 64;

/** O que existe no jogo, para conferir os dados. */
export interface NomesDoJogo { opcoes: readonly string[]; estacoes: readonly string[]; lugares: readonly string[]; climas: readonly string[]; paradas: readonly string[];
  /** As paradas que só existem com a MONTANHA ligada (a água dela). */
  paradasDaMontanha: readonly string[]; paradasDaSerra: readonly string[] }

/** Os limites de cada número da cena: mês, dia do mês, hora e altura da vista. */
const FAIXAS = { mes: [0, 3], dia: [0, 27], hora: [0, 23.99], zoom: [ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX] } as const;

/** Os erros dos dados, com o pacote e a cena. */
export function errosDaRevisao(cfg: ConfigRevisao, n: NomesDoJogo): string[] {
  const erros: string[] = [];
  if (!Number.isInteger(cfg.semente)) erros.push('semente');
  if (cfg.pacotes.length > PACOTES_MAX) erros.push(`${cfg.pacotes.length} pacotes à espera; o teto é ${PACOTES_MAX}: um precisa do sim ou do não antes`);
  const vistas = new Set<string>();
  for (const p of cfg.pacotes) {
    if (!p.nome) erros.push('pacote sem nome');
    if (!p.opcoes.length) erros.push(`${p.nome}: sem opção`);
    if (!p.cenas.length || p.cenas.length > CENAS_MAX) erros.push(`${p.nome}: ${p.cenas.length} cenas (1 a ${CENAS_MAX})`);
    for (const o of p.opcoes) {
      if (!n.opcoes.includes(o)) erros.push(`${p.nome}: a opção ${o} não existe`);
      if (vistas.has(o)) erros.push(`${p.nome}: a opção ${o} está em dois pacotes`);
      vistas.add(o);
    }
    for (const o of p.fixas ?? []) {
      if (!n.opcoes.includes(o)) erros.push(`${p.nome}: a opção ${o} não existe`);
      if (p.opcoes.includes(o)) erros.push(`${p.nome}: a opção ${o} é julgada e fixa`);
    }
    for (const c of p.cenas) {
      const onde = `${p.nome} › ${c.nome}`;
      if (!c.nome || !c.olhe) erros.push(`${onde}: falta o nome ou o que olhar`);
      if (p.nome.length + c.olhe.length > LETRAS_MAX) erros.push(`${onde}: texto longo demais (${LETRAS_MAX} letras com o nome do pacote)`);
      const lugares = [[c.estacao, n.estacoes], [c.lugar, n.lugares], [c.montanha, n.paradas], [c.serra, n.paradasDaSerra]] as const;
      const dados = lugares.filter(([v]) => v !== undefined);
      if (dados.length !== 1) erros.push(`${onde}: um lugar só (estacao, lugar, montanha ou serra)`);
      for (const [v, lista] of dados) if (!lista.includes(v!)) erros.push(`${onde}: o lugar ${v} não existe`);
      if (n.paradasDaMontanha.includes(c.montanha ?? '') && ![...p.opcoes, ...(p.fixas ?? [])].includes('montanha')) erros.push(`${onde}: ${c.montanha} só existe com a opção montanha`);
      for (const k of ['mes', 'dia', 'hora', 'zoom'] as const) {
        const v = c[k], [de, ate] = FAIXAS[k];
        if (v !== undefined && !(v >= de && v <= ate)) erros.push(`${onde}: ${k} ${v} fora de ${de} a ${ate}`);
      }
      if (!n.climas.includes(c.clima)) erros.push(`${onde}: o clima ${c.clima} não existe`);
    }
  }
  return erros;
}
