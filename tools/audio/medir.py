#!/usr/bin/env python3
"""
SM2 — o volume de cada som como ele sai no jogo, para comparar um com o outro.

Refaz a conta do motor (`web/src/audio/motor_som.ts`) sobre os arquivos de
`web/public/audio/` com os números de `dados/audio.json`: corte, taxa, filtro,
entrada suave, volume e a perda do som posicional. A medida é o trecho de 50 ms
mais alto, em dB(A) (a do `preparar.py`): o número do JSON não se compara,
porque cada gravação tem o seu nível.

Uso (precisa de ffmpeg e numpy; outro JSON serve para medir o de antes):
    python3 -I tools/audio/medir.py [audio.json]
"""
import json, os, subprocess, sys
import numpy as np

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SR = 48000
# O som posicional de frente vai igual aos dois lados, 3 dB abaixo do que não tem posição.
FRENTE = np.sqrt(0.5)
FORMA = '{:28s} {:6.1f} {:6.1f} {:6.1f} {:7.1f} {:7.0f}'


def ler(nome):
    arquivo = os.path.join(RAIZ, 'web', 'public', 'audio', nome + '.ogg')
    bruto = subprocess.run(['ffmpeg', '-v', 'error', '-i', arquivo, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                           capture_output=True, check=True).stdout
    return np.frombuffer(bruto, np.float32).astype(np.float64)


def ponderar_a(x):
    n = len(x) + SR // 10
    f2 = np.fft.rfftfreq(n, 1 / SR) ** 2
    r = (12194 ** 2 * f2 ** 2) / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2))
    return np.fft.irfft(np.fft.rfft(x, n) * r * 10 ** (2.0 / 20), n)[:len(x)]


def passa_baixa(x, hz):
    """O `BiquadFilterNode` lowpass com o Q padrão (1 dB)."""
    if not hz:
        return x
    w = 2 * np.pi * min(hz, SR / 2) / SR
    al = np.sin(w) / (2 * 10 ** (1 / 20))
    c = np.cos(w)
    b, a = np.array([(1 - c) / 2, 1 - c, (1 - c) / 2]), np.array([1 + al, -2 * c, 1 - al])
    n = len(x) + SR // 10
    z = np.exp(-2j * np.pi * np.fft.rfftfreq(n, 1 / SR) / SR)
    h = (b[0] + b[1] * z + b[2] * z * z) / (a[0] + a[1] * z + a[2] * z * z)
    return np.fft.irfft(np.fft.rfft(x, n) * h, n)[:len(x)]


def na_taxa(x, taxa):
    return np.interp(np.arange(0, len(x) - 1, taxa), np.arange(len(x)), x)


def janela(x, s):
    n = max(1, int(s * SR))
    return np.sqrt(np.convolve(x ** 2, np.ones(n) / n, 'same'))


def db(v):
    return 20 * np.log10(v + 1e-12)


def golpe(d, i):
    """O corte `i` do som `d` com o volume 1, como o motor o toca."""
    x, taxa = ler(d['arquivo']), d.get('taxa', 1)
    ini = int(d.get('cortes', [0])[i] * SR)
    y = passa_baixa(na_taxa(x[ini:ini + int((d['golpes'][i] if 'golpes' in d else d.get('golpe', 2)) * SR)], taxa), d.get('corte_hz', 0))
    t, real = np.arange(len(y)) / SR, len(y) / SR
    # A frase de um bicho (`vozes_max`) já vem do arquivo com a entrada e a saída.
    env = np.ones(len(y)) if 'vozes_max' in d else np.clip((real - t) / (real * 0.25), 0, 1)
    if d.get('ataque_s'):
        env = np.minimum(env, t / d['ataque_s'])
    return y * env * d.get('ganhos', [1] * (i + 1))[i]


def medir(d, volume, posicional=True):
    """O nível de cada corte (dB(A)), quanto os 5 ms mais altos passam dele (a batida) e o centro do espectro (Hz)."""
    niveis, batida, centro = [], [], []
    for i in range(len(d.get('cortes', [0]))):
        y = ponderar_a(golpe(d, i) * volume * (FRENTE if posicional else 1))
        alto = db(janela(y, 0.05).max())
        niveis.append(alto)
        batida.append(db(janela(y, 0.005).max()) - alto)
        p = np.abs(np.fft.rfft(y)) ** 2
        centro.append((p * np.fft.rfftfreq(len(y), 1 / SR)).sum() / p.sum())
    return niveis, max(batida), np.mean(centro)


def medir_junto(partes):
    """O mesmo, das `partes` que tocam ao mesmo tempo, no primeiro corte de cada uma."""
    sons = [golpe(d, 0) * d['volume'] * FRENTE for d in partes]
    y = ponderar_a(np.sum([np.pad(s, (0, max(map(len, sons)) - len(s))) for s in sons], axis=0))
    alto, p = db(janela(y, 0.05).max()), np.abs(np.fft.rfft(y)) ** 2
    return [alto], db(janela(y, 0.005).max()) - alto, (p * np.fft.rfftfreq(len(y), 1 / SR)).sum() / p.sum()


def linhas(j):
    P, C, A, W = j['passos'], j['criatura'], j['ambiente'], j['area']
    for tipo, d in P['tipos'].items():
        yield f'passo {tipo}', d, P['volume'] * d.get('volume', 1), True
        yield f'passo {tipo}, correndo', d, P['volume_correndo'] * d.get('volume', 1), True
    yield 'arbusto (roçar)', P['rocar'], P['rocar']['volume'], True
    yield 'esbarrão (roçar)', P['rocar'], P['rocar']['volume_contato'], True
    for nome in ('comer', 'beber', 'respiracao', 'dormir', 'ganido', 'mergulho', 'vento_pulo'):
        yield nome, C[nome], C[nome]['volume'], True
    yield 'pássaros', A['passaros'], A['passaros']['volume'], True
    yield 'insetos', A['insetos'], A['insetos']['volume'], True
    if 'cigarra' in A:
        yield 'cigarra', A['cigarra'], A['cigarra']['volume'], True
    yield 'sapo', A['sapos'], A['sapos']['volume'], True
    yield 'fogo', A['fogo'], A['fogo']['volume'], True
    yield 'corredeira', {**A['agua'], 'corte_hz': W['agua']['corte_cheio_hz']}, W['agua']['volume'], True
    for nome in ('degraus', 'coluna'):
        yield f'cachoeira ({nome})', {**A['agua'], 'taxa': W['queda'][f'taxa_{nome}'], 'corte_hz': W['queda']['corte_cheio_hz']}, W['queda']['volume'], True
    yield 'vento forte', {**A['vento'], 'corte_hz': W['vento']['corte_forte_hz']}, W['vento']['volume'], False
    yield 'vento calmo', {**A['vento'], 'corte_hz': W['vento']['corte_calmo_hz']}, W['vento']['volume'] * W['vento']['piso'], False
    yield 'chuva', A['chuva'], A['chuva']['volume'], False
    yield 'trovão', A['trovao'], A['trovao']['volume'], False


if __name__ == '__main__':
    with open(sys.argv[1] if len(sys.argv) > 1 else os.path.join(RAIZ, 'dados', 'audio.json'), encoding='utf-8') as f:
        j = json.load(f)
    print(f'{"som":28s} {"dB(A)":>6s} {"de":>6s} {"a":>6s} {"batida":>7s} {"centro":>7s}')
    for nome, d, volume, posicional in linhas(j):
        d = {k: v for k, v in d.items() if k != 'golpe' or 'cortes' in d}
        if 'cortes' not in d:
            d['golpe'] = 30
        n, b, c = medir(d, volume, posicional)
        print(FORMA.format(nome, np.mean(n), min(n), max(n), b, c))
    # A árvore de `cheio_m` que cai ao lado dela, com a copa cheia e sem copa.
    if 'estalo' in j:
        n, b, c = medir_junto([j['estalo']])
        print(FORMA.format('graveto que parte', n[0], n[0], n[0], b, c))
    if 'baque' in j:
        B = j['baque']
        for nome, partes in (('árvore que cai', ('tronco', 'grave', 'folhas')), ('árvore que cai, sem copa', ('tronco', 'grave'))):
            n, b, c = medir_junto([B[k] for k in partes])
            print(FORMA.format(nome, n[0], n[0], n[0], b, c))
