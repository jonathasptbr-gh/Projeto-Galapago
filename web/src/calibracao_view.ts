/**
 * Painel de CALIBRAÇÃO (item 5): `?calib=1` no link (ou `galapago-calib` = 1
 * guardado). Mostra os valores do relógio, do clima e do chão sob o animal e
 * tem botões para pular hora, dia, semana e estação e trocar o clima forçado
 * SEM mexer no relógio. O texto vem de `sim/calibracao.ts`.
 *
 * Tocar no título recolhe/abre o painel (para olhar a cena limpa).
 */

export interface AcoesCalibracao {
  /** Soma segundos de jogo ao relógio. */
  pular: (segundosJogo: number) => void;
  proximaEstacao: () => void;
  /** Próximo clima forçado (AUTO → cada estado → AUTO), sem mexer no relógio. */
  proximoClima: () => void;
}

export interface PainelCalibracao {
  atualizar: (linhas: string[]) => void;
}

export function calibracaoPedida(busca: string, guardado: string | null): boolean {
  return new URLSearchParams(busca).get('calib') === '1' || guardado === '1';
}

export function criarPainelCalibracao(acoes: AcoesCalibracao, saltos: { hora: number; seisHoras: number; dia: number; semana: number }): PainelCalibracao {
  const caixa = document.createElement('div');
  caixa.id = 'calibracao';
  caixa.style.cssText = [
    'position:fixed',
    // Embaixo à direita: o alto é do cartão do HUD e do ⚙; acima da barra de energia.
    'right:8px',
    'bottom:28px',
    'max-width:min(360px, calc(100vw - 16px))',
    'z-index:61',
    'padding:6px 8px',
    'font:11px/1.35 ui-monospace,monospace',
    'color:#fff',
    'background:rgba(0,0,0,.6)',
    'border-radius:8px',
    'text-shadow:0 1px 2px #000',
  ].join(';');

  const titulo = document.createElement('div');
  titulo.textContent = 'CALIBRAÇÃO ▾';
  titulo.style.cssText = 'font-weight:bold;cursor:pointer;user-select:none';
  const corpo = document.createElement('div');
  const texto = document.createElement('pre');
  texto.style.cssText = 'margin:4px 0;white-space:pre-wrap;word-break:break-word';
  const botoes = document.createElement('div');
  botoes.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px';

  const botao = (rotulo: string, f: () => void): void => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = rotulo;
    b.style.cssText = 'font:12px ui-monospace,monospace;padding:6px 8px;border:0;border-radius:6px;background:#2d3b55;color:#fff';
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      f();
    });
    // O toque no botão não pode virar toque no mundo (rota do animal).
    b.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    botoes.appendChild(b);
  };
  botao('+1 h', () => acoes.pular(saltos.hora));
  botao('+6 h', () => acoes.pular(saltos.seisHoras));
  botao('+1 dia', () => acoes.pular(saltos.dia));
  botao('+1 semana', () => acoes.pular(saltos.semana));
  botao('estação ▸', acoes.proximaEstacao);
  botao('clima ▸', acoes.proximoClima);

  corpo.append(texto, botoes);
  caixa.append(titulo, corpo);
  let aberto = true;
  titulo.addEventListener('click', () => {
    aberto = !aberto;
    corpo.style.display = aberto ? '' : 'none';
    titulo.textContent = aberto ? 'CALIBRAÇÃO ▾' : 'CALIBRAÇÃO ▸';
  });
  caixa.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  document.body.appendChild(caixa);

  return {
    atualizar(linhas: string[]): void {
      if (aberto) texto.textContent = linhas.join('\n');
    },
  };
}
