import { gravarPreferencia, lerEscolhaDoJogador } from './armazenamento';
import necessidadesJson from './data/necessidades.json';
import {
  TOM_ORIGINAL,
  coresNoTom,
  passoTom,
  tomDoBioma,
  type DefsTomBarra,
  type LugarBarraTopo,
  type TomBioma,
} from './sim/barra';

/**
 * R15 — o TOM da barra pelo bioma e o lugar dela no topo (a regra é
 * `sim/barra`; aqui só as variáveis de CSS em `#necessidades` e o botão
 * TOM DA BARRA: BIOMA / ORIGINAL em ⚙). Fica fora de `sobrevivencia.ts`:
 * quem chama é o laço do `main.ts`, com o bioma onde ela está.
 */
const BARRA = (necessidadesJson as unknown as { barra: { tom: DefsTomBarra; topo: LugarBarraTopo } }).barra;
const CHAVE_TOM = 'galapago-barra-tom';
/** O bioma não precisa ser lido a cada quadro. */
const LER_BIOMA_S = 0.5;

export function criarTomDaBarra(opts: { bioma: () => string | null }): { quadro(dt: number): void } {
  const caixa = document.getElementById('necessidades');
  const botao = document.getElementById('tomBarra') as HTMLButtonElement | null;
  let original = lerEscolhaDoJogador(CHAVE_TOM) === 'original';
  let bioma: string | null = null;
  let lerS = 0;
  let atual: TomBioma = original ? TOM_ORIGINAL : tomDoBioma(null, BARRA.tom);
  let pintado = '';

  if (caixa) {
    const t = BARRA.topo;
    // RT2: a barra começa na borda; cada estado aceso a empurra `estado_px` (`--estados-n`, de `sobrevivencia.ts`).
    caixa.style.setProperty('--topo-esquerda', `${t.esquerda_px}px`);
    caixa.style.setProperty('--topo-estado', `${t.estado_px}px`);
    caixa.style.setProperty('--topo-topo', `${t.topo_px}px`);
    caixa.style.setProperty('--topo-direita', `${t.direita_px}px`);
  }
  const pintar = (): void => {
    if (!caixa) return;
    const chave = `${atual.saturacao.toFixed(3)}|${atual.brilho.toFixed(3)}|${atual.puxa.toFixed(3)}|${atual.matiz}`;
    if (chave === pintado) return;
    pintado = chave;
    const c = coresNoTom(atual, BARRA.tom);
    const s = caixa.style;
    for (const [nome, v] of Object.entries(c)) {
      s.setProperty(`--c-${nome}`, v.base);
      s.setProperty(`--c-${nome}-claro`, v.claro);
      s.setProperty(`--c-${nome}-escuro`, v.escuro);
    }
  };
  const desenharBotao = (): void => {
    if (!botao) return;
    botao.textContent = `TOM DA BARRA: ${original ? 'ORIGINAL' : 'BIOMA'}`;
    botao.classList.toggle('on', original);
  };
  botao?.addEventListener('click', () => {
    original = !original;
    gravarPreferencia(CHAVE_TOM, original ? 'original' : 'bioma');
    desenharBotao();
  });
  desenharBotao();
  pintar();

  return {
    quadro(dt: number) {
      if (!caixa || caixa.hidden) return;
      lerS -= dt;
      if (lerS <= 0) {
        lerS = LER_BIOMA_S;
        bioma = opts.bioma();
      }
      const alvo = original ? TOM_ORIGINAL : tomDoBioma(bioma, BARRA.tom);
      atual = passoTom(atual, alvo, dt, BARRA.tom);
      pintar();
    },
  };
}
