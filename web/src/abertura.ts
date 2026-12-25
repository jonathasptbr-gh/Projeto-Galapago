/**
 * Tela de abertura (S1): antes de entrar no jogo, o campo da semente — a
 * última usada vem preenchida e há um botão de semente aleatória. A semente
 * passa pela mesma regra da URL (`normalizarSemente`).
 *
 * Prioridade: um link com `?semente=` (ou `?seed=`) válida entra direto, sem a
 * tela — o link é "este mundo". Link com semente inválida abre a tela com o
 * aviso, em vez de cair calado na semente padrão.
 */

import { gravarPreferencia, lerPreferencia } from './armazenamento';
import { SEMENTE_MUNDO } from './sim/mapa/campo';
import {
  SEMENTE_MAX,
  normalizarSemente,
  origemDaBusca,
  sementeCruaDaBusca,
  sementeDaFracao,
} from './sim/mapa/semente';

/** Chave da última semente usada (`localStorage`). */
const CHAVE_ULTIMA_SEMENTE = 'galapago-semente-ultima';

/** Parâmetros da URL que descrevem o mundo; "trocar semente" tira todos. */
const PARAMS_MUNDO = ['semente', 'seed', 'x', 'z'];

export type DecisaoAbertura =
  | { tipo: 'link'; semente: number; origem: [number, number] | null }
  | { tipo: 'tela'; preenchida: number; aviso: string | null };

export function avisoForaDaFaixa(texto: string): string {
  const t = texto.trim();
  return t === ''
    ? 'Digite uma semente.'
    : `Semente "${t.length > 16 ? `${t.slice(0, 16)}…` : t}" recusada: use um número inteiro de 0 a ${SEMENTE_MAX}.`;
}

/** Decide, sem DOM, se o boot vai direto pelo link ou passa pela tela. */
export function decidirAbertura(search: string, ultimaGuardada: string | null): DecisaoAbertura {
  const ultima = (ultimaGuardada === null ? null : normalizarSemente(ultimaGuardada)) ?? SEMENTE_MUNDO;
  const crua = sementeCruaDaBusca(search);
  if (crua === null) return { tipo: 'tela', preenchida: ultima, aviso: null };
  const semente = normalizarSemente(crua);
  if (semente === null) return { tipo: 'tela', preenchida: ultima, aviso: `Link: ${avisoForaDaFaixa(crua)}` };
  return { tipo: 'link', semente, origem: origemDaBusca(search) };
}

/** URL da tela de abertura: a atual sem semente nem canto (o resto fica). */
export function urlSemMundo(href: string): string {
  const url = new URL(href);
  for (const p of PARAMS_MUNDO) url.searchParams.delete(p);
  return url.toString();
}

/** A semente com que a TELA abre (a mais provável: o mundo dela já vai sendo feito); `null` com link, que entra direto. */
export function sementePrevista(): number | null {
  const d = decidirAbertura(location.search, lerPreferencia(CHAVE_ULTIMA_SEMENTE));
  return d.tipo === 'tela' ? d.preenchida : null;
}

/** Guarda a semente que entrou no jogo (pela tela ou pelo link); sem armazenamento, a tela só não lembra. */
function lembrarSemente(semente: number): void {
  gravarPreferencia(CHAVE_ULTIMA_SEMENTE, String(semente));
}

/**
 * Resolve a semente do boot: pelo link (sem tela) ou pela tela. A origem só
 * vem da URL quando a semente também veio dela.
 */
export function escolherSemente(): Promise<{ semente: number; origem: [number, number] | null }> {
  const decisao = decidirAbertura(location.search, lerPreferencia(CHAVE_ULTIMA_SEMENTE));
  if (decisao.tipo === 'link') {
    lembrarSemente(decisao.semente);
    return Promise.resolve({ semente: decisao.semente, origem: decisao.origem });
  }
  const tela = document.getElementById('abertura');
  const form = document.getElementById('aberturaForm') as HTMLFormElement | null;
  const campo = document.getElementById('sementeCampo') as HTMLInputElement | null;
  const aviso = document.getElementById('sementeAviso');
  const sorteio = document.getElementById('sementeSorteio');
  if (!tela || !form || !campo || !aviso) {
    return Promise.resolve({ semente: decisao.preenchida, origem: null });
  }
  campo.value = String(decisao.preenchida);
  aviso.textContent = decisao.aviso ?? '';
  tela.hidden = false;
  return new Promise((resolve) => {
    sorteio?.addEventListener('click', () => {
      campo.value = String(sementeDaFracao(Math.random()));
      aviso.textContent = '';
    });
    campo.addEventListener('input', () => {
      aviso.textContent = '';
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const semente = normalizarSemente(campo.value);
      if (semente === null) {
        aviso.textContent = avisoForaDaFaixa(campo.value);
        campo.focus();
        return;
      }
      lembrarSemente(semente);
      campo.blur();
      tela.hidden = true;
      resolve({ semente, origem: null });
    });
  });
}
