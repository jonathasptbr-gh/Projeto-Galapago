import type { Fauna, Jogo, Quadro, Sistema, Susto } from './tipos.js';
export function criarFauna(jogo: Pick<Jogo, 'corpo' | 'janela'>) {
  const sustos: { tipo: Susto; x: number; z: number }[] = []; let fugindo = 0, nasceu = false;
  const publico: Fauna = { get fugindo() { return fugindo; }, assustar(tipo, x, z) { if (sustos.length < 16) sustos.push({ tipo, x, z }); } };
  return {
    nome: 'fauna', publico,
    ganchos: { aquecer: () => { nasceu = true; }, rebase: 'nada: os bichos são de mundo', troca: 'nada: relê o chão aos poucos', gravar: 'nada: renasce da semente' },
    passo(_q: Quadro) { if (!nasceu) throw new Error('nasceu no jogo'); fugindo += sustos.length; if (jogo.corpo.eventos.length) fugindo++; sustos.length = 0; },
  } satisfies Sistema<Fauna> & Record<string, unknown>;
}
