#!/usr/bin/env python3
"""
AU1, SM1 e SM3 — prepara os sons do jogo a partir de fontes CC0 (OpenGameArt e Archive.org).

Baixa cada fonte (a URL e o trecho ficam aqui, para refazer igual), corta,
faz o laço sem emenda (cruzamento no fim), passa para mono, nivela e grava
Opus/OGG em `web/public/audio/`. Origem e licença de cada arquivo:
`web/public/audio/CREDITOS.md`.

Uso (precisa de ffmpeg com libopus e numpy):
    python3 -I tools/audio/preparar.py [pasta_de_cache] [som…]
"""
import os, subprocess, sys, urllib.request
import numpy as np

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SAIDA = os.path.join(RAIZ, 'web', 'public', 'audio')
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(RAIZ, '.cache-audio')
SR = 48000
B = 'https://opengameart.org/sites/default/files/'
IA = 'https://archive.org/download/'
RED = IA + 'Red_Library_'
SSE = IA + 'SSE_Library_'

# (fonte, URL, bytes a baixar — None = tudo). As fitas da biblioteca da USC trazem
# a VOZ de quem anuncia a tomada, quase sempre nos primeiros segundos: corte longe dela.
FONTES = {
    'fantozzi': (B + 'fallfantozi.ogg', None),
    'neve': (B + 'montageAudio-20120408%40150929.mp3', None),
    'coelho': (B + 'RabbitEating.wav', None),
    'respiracao': (B + 'breathing%20tired.ogg', None),
    'cao': (B + 'montageAudio-20120706%40125721.mp3', None),
    'chuva': (B + 'amb_rain_loop_1.ogg', None),
    'folhas': (RED + 'Footsteps_2/R10-44-Footsteps%20in%20Leaves.wav', None),
    'passo_na_agua': (RED + 'Footsteps_2/R10-31-Walking%20in%20Water.wav', None),
    'terra': (RED + 'Footsteps_3/R11-11-Running%20on%20Dirt.wav', None),
    'lambidas': (RED + 'Animals_Dogs/R01-21-Dog%20Lapping.wav', None),
    'ofego': (RED + 'Animals_Dogs/R24-17-Fast%20Dog%20Panting.wav', None),
    'sapo': (RED + 'Animals_Misc/R28-18-Single%20Frog%20Chirps.wav', None),
    'cotovia': (RED + 'Animals_Birds/R30-40-Western%20Meadow%20Lark%20Calls.wav', None),
    'carrica': (RED + 'Animals_Birds/R30-39-Canyon%20Wren%20Sings.wav', None),
    'passarinho': (RED + 'Animals_Birds/R30-38-Small%20Bird%20Calling.wav', None),
    'grilo': (RED + 'Animals_Misc/R28-15-Chirping%20Crickets.wav', None),
    'grilo_agudo': (RED + 'Animals_Misc/R28-17-High%20Chirping%20Crickets.wav', None),
    'respingos': (RED + 'Water_1/R23-09-Water%20Splashes.wav', None),
    'fogo': (RED + 'Fire/R09-66-Close%20Up%20Burning%20Fire.wav', None),
    'riacho': (SSE + 'WATER/FLOW/WATRFlow_Mountain%20stream%20gurgling%20and%20splashing_CS_USC.wav', None),
    'pradaria': (SSE + 'WIND/GENERAL/WIND_Jim%20Cook%3Fs%20wind%3B%20bluster%3B%20prairie%20wind_CS_USC.wav', None),
    'rajada': (SSE + 'WIND/GUST/WIND_Gusty%20desert%20wind_CS_USC.wav', None),
    'trovao': (SSE + 'WEATHER/THUNDER/THUN_Thunder%3B%20long%20distant%20rolling%20sound_CS_USC.wav', None),
}

# saída: (fonte, início s, duração s, laço: cruzamento s ou 0, kbps, alvo RMS dBFS)
SONS = {
    'passo_grama': ('fantozzi', 0.0, 2.1, 0, 24, -20),
    'passo_pedra': ('fantozzi', 2.1, 2.08, 0, 24, -20),
    'passo_neve': ('neve', 2.2, 4.0, 0, 24, -20),
    'comer': ('coelho', 1.0, 4.0, 0, 24, -20),
    'respiracao': ('respiracao', 0.0, 3.0, 0.12, 24, -20),
    'ganido': ('cao', 30.28, 1.65, 0, 24, -18),
    'chuva': ('chuva', 10.0, 14.0, 1.5, 24, -22),
}

# SM1 — nivelados pelo volume PERCEBIDO (ponderação A), não pelo RMS: o grave que o
# celular não toca enganava a conta. Laço: (fonte, início s, duração s, cruzamento s,
# kbps, alvo dB(A), corta abaixo de Hz).
LACOS = {
    'vento': ('pradaria', 34.0, 18.0, 2.0, 24, -40.0, 60),
    'rio': ('riacho', 4.0, 18.0, 1.5, 28, -22.5, 60),
    'fogo': ('fogo', 4.0, 12.0, 1.0, 28, -29.0, 60),
    'ofego': ('ofego', 6.5, 6.5, 0.25, 24, -21.5, 120),
}

# SM1 — golpes tirados de uma gravação longa e postos em fila, um a cada `vão` s:
# (fonte, inícios s, vão s, kbps, alvo dB(A) do trecho mais alto, corta abaixo de Hz, forma).
GOLPES = {
    'passo_folhas': ('folhas', [16.1, 18.32, 19.96, 25.91, 44.62, 51.9], 0.45, 24, -20.0, 100, None),
    'passo_agua': ('passo_na_agua', [6.44, 10.06, 12.01, 15.55, 24.67, 28.27], 0.5, 24, -15.5, 100, None),
    'passo_terra': ('terra', [6.94, 7.47, 8.02, 8.56, 9.12], 0.16, 24, -20.0, 60, None),
    'gole': ('lambidas', [30.53, 31.0, 31.5, 32.02, 33.04, 33.68], 0.2, 24, -23.0, 150, None),
    'sapo': ('sapo', [0.76, 1.95, 3.2, 4.27, 5.31, 6.36], 0.45, 24, -21.0, 150, None),
    'mergulho': ('respingos', [0.4, 2.1, 3.79], 1.1, 24, -20.0, 80, None),
    'vento_pulo': ('rajada', [4.6, 8.2, 14.4], 2.0, 28, -20.0, 160, 'sopro'),
    'trovao': ('trovao', [0.3], 9.0, 24, -20.0, 40, 'trovao'),
}

# SM3 — a voz de UM bicho: frases inteiras, cada uma com a sua duração, em fila com um
# vão mudo entre elas: (kbps, alvo dB(A), corta abaixo de Hz, [(fonte, corta acima de Hz
# ou 0, [(início s, fim s)…])…]). Imprime os `cortes` e os `golpes` de `dados/audio.json`.
VAO_MUDO = 0.1
FRASES = {
    'passaros': (28, -21.0, 900, [
        ('cotovia', 0, [(2.63, 4.85), (6.74, 8.2), (10.84, 12.5)]),
        ('carrica', 0, [(3.5, 6.4), (12.1, 14.2)]),
        ('passarinho', 5500, [(2.74, 4.45), (5.45, 6.42)]),
    ]),
    'insetos': (24, -24.0, 900, [('grilo', 0, [(4.42, 6.1), (6.12, 7.36), (7.82, 9.06)])]),
    'cigarra': (24, -24.0, 900, [('grilo_agudo', 0, [(1.24, 2.46), (2.58, 3.74), (3.84, 5.18)])]),
}


def baixar(nome):
    url, limite = FONTES[nome]
    os.makedirs(CACHE, exist_ok=True)
    caminho = os.path.join(CACHE, nome + os.path.splitext(url)[1].replace('%40', ''))
    if not os.path.exists(caminho):
        req = urllib.request.Request(url, headers={'User-Agent': 'galapago-audio/1'})
        if limite:
            req.add_header('Range', f'bytes=0-{limite - 1}')
        with urllib.request.urlopen(req, timeout=300) as r, open(caminho, 'wb') as f:
            f.write(r.read())
    return caminho


def ler(caminho):
    bruto = subprocess.run(['ffmpeg', '-v', 'error', '-i', caminho, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                           capture_output=True).stdout
    return np.frombuffer(bruto, np.float32).astype(np.float64)


def preparar(nome, fonte, ini, dur, cruz, kbps, alvo):
    x = ler(baixar(fonte))
    a, n, f = int(ini * SR), int(dur * SR), int(cruz * SR)
    trecho = x[a:a + n + f].copy()
    if len(trecho) < n + f:
        raise SystemExit(f'{nome}: fonte curta ({len(x) / SR:.1f} s)')
    y = trecho[:n].copy()
    if f:
        # Laço sem emenda: o início recebe o que vem depois do fim (potência igual).
        t = np.linspace(0, np.pi / 2, f)
        y[:f] = y[:f] * np.sin(t) + trecho[n:n + f] * np.cos(t)
    else:
        # Um golpe: entrada e saída curtas, sem clique.
        r = min(len(y) // 4, int(0.006 * SR))
        y[:r] *= np.linspace(0, 1, r)
        r = min(len(y) // 4, int(0.03 * SR))
        y[-r:] *= np.linspace(1, 0, r)
    y = y - y.mean()
    rms = np.sqrt(np.mean(y ** 2)) + 1e-12
    y *= 10 ** (alvo / 20) / rms
    pico = np.abs(y).max()
    if pico > 0.95:
        y *= 0.95 / pico
    destino = os.path.join(SAIDA, nome + '.ogg')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-',
                    '-c:a', 'libopus', '-b:a', f'{kbps}k', '-application', 'audio', '-map_metadata', '-1',
                    '-fflags', '+bitexact', '-flags:a', '+bitexact', destino],
                   input=y.astype(np.float32).tobytes(), check=True)
    return os.path.getsize(destino)


def espectro(x, ganho):
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) * ganho(f), len(x))


def corta_grave(x, hz):
    """Passa-alta suave (Butterworth de 4 polos, sem atraso)."""
    return espectro(x, lambda f: 1 / np.sqrt(1 + (hz / np.maximum(f, 1e-3)) ** 8))


def ponderar_a(x):
    def a(f):
        f2 = f ** 2
        r = (12194 ** 2 * f2 ** 2) / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2))
        return r * 10 ** (2.0 / 20)
    return espectro(x, a)


def db(x):
    return 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-12)


def pico_a(x, s=0.05):
    """dB(A) do trecho de `s` segundos mais alto."""
    n = int(s * SR)
    e = np.convolve(ponderar_a(x) ** 2, np.ones(n) / n, 'same')
    return 10 * np.log10(e.max() + 1e-24)


def forma(nome, n):
    t = np.arange(n) / SR
    if nome == 'sopro':
        # A força do sopro do pulo (sim/sopro: arranca a 9 m/s e o ar freia em 2,2 m), com 60 ms para abrir.
        v = 1 / (1 + (9 / 2.2) * t)
        return np.sin(np.pi / 2 * np.minimum(1, t / 0.06)) * v * np.clip((n / SR - t) / 0.8, 0, 1)
    if nome == 'trovao':
        return np.minimum(1, t / 0.25) * np.clip((n / SR - t) / 5, 0, 1)
    return np.minimum(1, t / 0.004) * np.clip((n / SR - t) / 0.05, 0, 1)


def gravar(nome, y, kbps):
    pico = np.abs(y).max()
    if pico > 0.9:
        print(f'  {nome}: pico {pico:.2f}, baixado {20 * np.log10(pico / 0.9):.1f} dB')
        y = y * 0.9 / pico
    destino = os.path.join(SAIDA, nome + '.ogg')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-',
                    '-c:a', 'libopus', '-b:a', f'{kbps}k', '-application', 'audio', '-map_metadata', '-1',
                    '-fflags', '+bitexact', '-flags:a', '+bitexact', destino],
                   input=y.astype(np.float32).tobytes(), check=True)
    return os.path.getsize(destino)


def laco(nome, fonte, ini, dur, cruz, kbps, alvo, grave):
    x = corta_grave(ler(baixar(fonte)), grave)
    a, n, f = int(ini * SR), int(dur * SR), int(cruz * SR)
    trecho = x[a:a + n + f]
    if len(trecho) < n + f:
        raise SystemExit(f'{nome}: fonte curta ({len(x) / SR:.1f} s)')
    y = trecho[:n].copy()
    t = np.linspace(0, np.pi / 2, f)
    y[:f] = y[:f] * np.sin(t) + trecho[n:n + f] * np.cos(t)
    return gravar(nome, y * 10 ** ((alvo - db(ponderar_a(y))) / 20), kbps)


def golpes(nome, fonte, inicios, vao, kbps, alvo, grave, molde):
    x = corta_grave(ler(baixar(fonte)), grave)
    n = int(vao * SR)
    partes = []
    for i in inicios:
        p = x[int(i * SR):int(i * SR) + n] * forma(molde, n)
        # Todos os golpes no mesmo volume: a variação é do timbre, não da distância ao microfone.
        partes.append(p * 10 ** ((alvo - pico_a(p)) / 20))
    return gravar(nome, np.concatenate(partes), kbps)


def frases(nome, kbps, alvo, grave, vozes):
    partes, cortes, duracoes, em = [], [], [], 0.0
    for fonte, agudo, trechos in vozes:
        x = corta_grave(ler(baixar(fonte)), grave)
        if agudo:
            x = espectro(x, lambda f: 1 / np.sqrt(1 + (f / agudo) ** 4))
        for a, b in trechos:
            n = int(round((b - a) * SR))
            p = x[int(a * SR):int(a * SR) + n] * forma(None, n)
            partes += [p * 10 ** ((alvo - pico_a(p)) / 20), np.zeros(int(VAO_MUDO * SR))]
            cortes.append(round(em, 2))
            duracoes.append(round(b - a, 2))
            em += b - a + VAO_MUDO
    print(f'  {nome}: cortes {cortes}, golpes {duracoes}')
    return gravar(nome, np.concatenate(partes), kbps)


if __name__ == '__main__':
    # Sem nomes, refaz todos; com nomes, só esses (cada arquivo sai igual).
    so = set(sys.argv[2:])
    os.makedirs(SAIDA, exist_ok=True)
    total = 0
    for tabela, fazer in ((SONS, preparar), (LACOS, laco), (GOLPES, golpes), (FRASES, frases)):
        for nome, args in tabela.items():
            if so and nome not in so:
                continue
            b = fazer(nome, *args)
            total += b
            print(f'{nome:14s} {b / 1024:6.1f} KB')
    print(f'{"total":14s} {total / 1024:6.1f} KB')
