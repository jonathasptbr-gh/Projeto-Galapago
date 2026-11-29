// ÁGUA DE GRADE (Fase B do pacote de água) — a superfície desenhada a partir de
// sim/agua.gd (ensaio do P27, commit 64f0d2f, ampliado para as duas formas).
//
// O campo é uma textura RGBA8, 1 texel por célula da sim, lida com filtro
// LINEAR: R = profundidade × escala_prof (0 = seca), G/B = fluxo x/z
// (0,5 = parado) e A = umidade do chão (lida pelo natural.gdshader, não aqui).
//   campo_ret = (origem X, origem Z, 1/largura, 1/altura) em MUNDO:
//   uv = (XZ do mundo − ret.xy) × ret.zw.
// O campo das POÇAS (`campo_poca`) é uma versão ESPACIALMENTE FILTRADA do
// campo, só com a água dinâmica: o modelo de canos alterna célula a célula e a
// lâmina crua viraria um xadrez de círculos; filtrada, ela é UMA poça com a
// borda orgânica. O rio fixo é zero nela (a fita cobre; a poça acaba no banco).
//
// Duas formas, um shader só:
//   lamina = true  → a FITA do riacho (UV.x −1..1, 0 no meio, 1 na borda). A
//                    fita JÁ é a superfície (y = SUPERFICIE_RIO), então o
//                    vértice não sobe; a borda orgânica sai do UV com ruído.
//   lamina = false → as POÇAS: UMA lâmina contínua sobre as células molhadas
//                    (malha de 0,5 em 0,5); o vértice sobe a profundidade do
//                    campo filtrado e o fragmento descarta abaixo de `limiar`.
//                    A borda é o limiar de profundidade (orgânico pelo ruído),
//                    não um círculo por célula.
//
// Cor por profundidade (raso → fundo), ESPUMA DE MARGEM nos dois lados da fita
// (e na borda da poça) e filetes AO LONGO da correnteza com TIME. A onda da
// lâmina e o brilho viajam na direção do fluxo; o vento só entra quando a água
// está parada. Opaco, sem transparência: a borda é recorte.
// Compila no Mobile e no Compatibility (sem tela, sem compute; OUTPUT_IS_SRGB
// como os outros shaders da pasta).
shader_type spatial;
render_mode cull_back;

uniform sampler2D campo : filter_linear, repeat_disable;
uniform sampler2D campo_poca : filter_linear, repeat_disable;
uniform vec4 campo_ret = vec4(0.0, 0.0, 1.0, 1.0);
// true = fita do riacho; false = poças do campo.
uniform bool lamina = false;
uniform float escala_prof = 2.0;
uniform float escala_fluxo = 1.5;
uniform float limiar = 0.005;
// vento da mata (mapa.aplicar_vento): direção em XZ, força 0..~1,5 e relógio.
uniform vec2 vento_direcao = vec2(1.0, 0.0);
uniform float vento_forca = 0.0;
uniform float vento_tempo = 0.0;
uniform vec3 raso : source_color = vec3(0.46, 0.88, 0.81);
uniform vec3 fundo : source_color = vec3(0.08, 0.48, 0.55);
uniform vec3 espuma : source_color = vec3(0.86, 0.97, 0.93);

varying float prof;
varying vec2 fluxo;
varying vec3 mundo;
varying float borda;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float ruido(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

vec3 srgb_para_linear(vec3 c) {
	return mix(c / 12.92, pow((c + vec3(0.055)) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

void vertex() {
	mundo = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec2 uv_campo = (mundo.xz - campo_ret.xy) * campo_ret.zw;
	vec4 c = lamina ? textureLod(campo, uv_campo, 0.0)
		: textureLod(campo_poca, uv_campo, 0.0);
	prof = c.r / escala_prof;
	fluxo = (c.gb - 0.5) * 2.0 * escala_fluxo;
	borda = abs(UV.x);
	// A fita é mais larga que a célula do campo num dos lados (a célula é
	// quantizada e a fita não). Sem isto, a borda "seca" de um lado só e a
	// água clareia assimétrica; amostrar puxado para dentro do canal dá a
	// profundidade cheia nos DOIS lados e a espuma de margem simétrica.
	if (lamina && length(fluxo) > 0.01) {
		vec2 d0 = normalize(fluxo);
		vec2 lado0 = vec2(-d0.y, d0.x);
		vec2 uv2 = ((mundo.xz - lado0 * UV.x * 0.55) - campo_ret.xy) * campo_ret.zw;
		prof = textureLod(campo, uv2, 0.0).r / escala_prof;
	}
	// A onda da LÂMINA segue a CORRENTEZA (não o vento): a frente de onda
	// viaja para onde o rio corre, com uma ondulação curta atravessada.
	vec2 dir = length(fluxo) > 0.01 ? normalize(fluxo) : vec2(0.0, 1.0);
	vec2 lado = vec2(-dir.y, dir.x);
	if (lamina) {
		float onda = sin(dot(mundo.xz, dir) * 3.2 - TIME * 3.0) * 0.005
			+ sin(dot(mundo.xz, lado) * 5.0 + TIME * 2.0) * 0.002;
		VERTEX.y += onda * (0.6 + 0.4 * clamp(vento_forca, 0.0, 1.0));
	} else {
		// o patch das poças sobe a profundidade do campo filtrado (a malha já
		// está no chão); a lâmina é uma lente contínua, não uma quadra.
		VERTEX.y += prof;
	}
}

void fragment() {
	float n = ruido(mundo.xz * 2.6) * 0.65 + ruido(mundo.xz * 7.0) * 0.35;
	float beira = 0.0;
	if (lamina) {
		// borda orgânica da fita e ESPUMA DE MARGEM contínua nos dois lados
		float org = 0.90 + (n - 0.5) * 0.18;
		if (borda > org) {
			discard;
		}
		beira = smoothstep(0.84, 0.99, borda + (n - 0.5) * 0.06);
	} else {
		// poça contínua: o campo FILTRADO diz onde há lâmina; a borda é o
		// limiar de profundidade (com o recorte ORGÂNICO do ruído, senão o
		// nível do campo filtrado desenha um polígono), não um círculo por
		// célula.
		float recorte = limiar * (0.72 + 0.62 * ruido(mundo.xz * 3.2 + 7.0));
		if (prof < recorte) {
			discard;
		}
		beira = 1.0 - smoothstep(recorte, recorte + 0.005, prof);
	}
	// cor por profundidade: rasa clara, funda escura. Na POÇA a escala é
	// menor (a lâmina é rasa), senão ela sairia toda na cor mais clara — e uma
	// poça grande de 5 cm precisa ler como ÁGUA, não como leite.
	vec3 cor = lamina
		? mix(raso, fundo, smoothstep(0.02, 0.30, prof))
		: mix(raso, fundo, smoothstep(0.004, 0.030, prof));
	cor *= 0.94 + 0.12 * (n - 0.5);
	float vel = length(fluxo);
	vec2 dir = vel > 0.01 ? fluxo / vel : vec2(0.0, 1.0);
	// FILETES AO LONGO DA CORRENTEZA (só na FITA, onde a UV é a própria fita):
	// UV.x é a travessa (−1..1) e UV.y é o rio ABAIXO (0..1 nos 62 de z), então
	// o ruído ANISOTRÓPICO — devagar no sentido da água, depressa na travessa —
	// vira riscos compridos rio abaixo, nunca fileiras atravessadas. A poça não
	// pinta correnteza (a lâmina rasa não a tem).
	if (lamina) {
		float along = UV.y * 62.0;
		float across = UV.x;
		float streak = ruido(vec2(along * 0.45 - TIME * 1.5, across * 11.0));
		float fio = smoothstep(0.66, 0.80, streak);
		fio *= 0.35 + 0.65 * ruido(vec2(across * 4.0, along * 0.2 - TIME * 0.4));
		fio *= smoothstep(0.02, 0.12, vel);
		cor = mix(cor, espuma, fio * 0.40);
	}
	// espuma de margem (beirada da fita) / beirada fina da poça
	cor = mix(cor, espuma, beira * (lamina ? 0.34 : 0.22));
	// brilho: faixas do sol descendo com a correnteza (só na fita; a poça
	// rasa e parada não ganha ondulação pintada, que viraria moiré). Sem
	// estourar: 7% de amplitude.
	if (lamina) {
		float brilho = 0.5 + 0.5 * sin(dot(mundo.xz, dir) * 4.2 - TIME * 3.0 + n * 6.283);
		cor *= 1.0 + 0.07 * (brilho - 0.5) * clamp(0.5 + vento_forca, 0.0, 1.5);
	}
	if (!OUTPUT_IS_SRGB) {
		cor = srgb_para_linear(cor);
	}
	ALBEDO = cor;
	EMISSION = cor * 0.05;
	ROUGHNESS = 0.22;
	SPECULAR = 0.55;
}
