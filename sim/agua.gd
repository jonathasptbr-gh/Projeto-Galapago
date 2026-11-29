extends RefCounted
## ÁGUA DE GRADE — LÓGICA PURA (sem nó, sem desenho, sem relógio real).
##
## Cada célula guarda a ALTURA do chão (`chao`, unidades) e a PROFUNDIDADE de
## água (`agua`, unidades). A cada `passo(dt)` a água escorre para as vizinhas
## (4-vizinhança) cuja superfície (chão + água) é mais baixa, evapora devagar e
## deixa o chão úmido (`umidade` 0..1, que seca mais devagar ainda). Não é
## simulação de fluido: é "física mínima" barata e determinística (sem
## sorteio), para o riacho do mapa NATUREZA e para as habilidades.
##
## - `fonte(c, vazao)`: célula que recebe água (unidades/s) — o jato.
## - `rio(c, prof, dir, velocidade)`: célula FIXA de riacho: nível constante,
##   fluxo prescrito, umidade 1. Recebe água e a leva embora (sorvedouro); não
##   entra no conjunto ativo.
## - `margem(c, valor)`: terra mantida úmida (margem do rio) — piso permanente
##   de `umidade`, que não seca.
## - `adicionar_agua(c, volume, raio)`: despejo instantâneo (a bola de água do
##   tiro carregado), distribuído nas células de terra dentro do raio.
## - `fluxo[i]`: para onde a água da célula está indo (Vector2 x/z, suavizado);
##   o desenho usa para correr os filetes.
## - Conservação: sem fontes, rios e evaporação a soma de `agua` não muda.
##
## MODELO DE CANOS VIRTUAIS: cada célula guarda o fluxo de saída para cada
## vizinha; o fluxo ganha embalo com a diferença de superfície (GRAVIDADE) e
## perde com o ATRITO, e nunca tira mais água do que a célula tem — por isso
## conserva e não fica negativo. A água nunca sobe: o termo de gravidade só
## empurra para superfície mais baixa (e o embalo antigo é vencido por ele).
##
## DESEMPENHO (o mapa NATUREZA é 46×62): só as células ATIVAS (com água, umidade
## ou fonte) são iteradas; o rio e a terra seca ficam de fora. Os volumes são
## aplicados DIRETO em `agua` (cada célula desconta a própria saída e cada
## vizinha soma a entrada uma única vez), sem `duplicate()` do array inteiro
## por subpasso — os fluxos já foram calculados antes de aplicar. Com só o rio,
## `passo(0.016)` custa quase nada; com ~150 células ativas fica abaixo de 3 ms.
##
## Todo número de design mora em dados/agua.json; o PADRAO abaixo repete os
## MESMOS valores (cfg ausente, parcial ou inválido não quebra), no padrão de
## sim/vento.gd. `versao` incrementa quando o campo muda (o desenho só reenvia
## a textura então).

## Gravidade dos canos virtuais (unidades/s²).
const GRAVIDADE := 9.0
## Fração do fluxo que sobrevive a cada segundo (o resto é atrito).
const ATRITO := 0.25
## Maior subpasso (s): acima disso o passo é dividido.
const SUBPASSO_MAX := 0.05
## Piso do subpasso: cfg absurdo não faz o passo virar milhões de subpassos.
const SUBPASSO_MIN := 0.001
## Evaporação (unidades/s) e profundidade abaixo da qual a célula seca.
const EVAPORA := 0.006
const SECO := 0.002
## Fluxo (unidades³/s) a partir do qual a água conta como correnteza (evapora
## só 15% do normal).
const CORRENTE := 0.25
## Profundidade mínima para uma célula ESCOAR (unidades): a lâmina fina fica
## parada (tensão superficial da "física mínima"). Sem isto a poça da bola
## espalha até virar um filme de sub-milímetro e some em menos de 1 s.
const ESCOA_MIN := 0.030
## Quanto de água deixa o chão totalmente úmido, e quanto a umidade seca por s.
const ENCHARCA := 0.04
const SECA_UMIDADE := 0.08
## Suavização do vetor de fluxo (por segundo).
const SUAVE_FLUXO := 6.0
## Margem padrão (piso de umidade das células marcadas com `margem`).
const MARGEM_UMIDADE := 0.55
## Abaixo disto a direção prescrita do rio é "sem fluxo".
const MIN_DIR := 0.0001

## Reserva do JSON (mesmos valores), usada com cfg ausente, parcial ou inválido.
const PADRAO := {
	"campo": {
		"evaporacao": 0.006,
		"margem_umidade": 0.55,
		"margem_raio": 1.0,
		"subpasso_max": 0.05,
	},
	"rio": {"superficie": -0.12, "corrente": 0.9, "fundo": -0.48},
	"bola": {"volume": 0.35, "raio": 0.9, "carga_volume_x": 2.5, "carga_raio_x": 1.4},
}

## Vizinhos na ordem dos canos: +x, −x, +z, −z.
const VIZINHOS := [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]

var largura := 0
var altura := 0
var chao := PackedFloat32Array()
var agua := PackedFloat32Array()
var umidade := PackedFloat32Array()
var fluxo := PackedVector2Array()
## Fluxo de saída por vizinha: índice × 4 (+x, −x, +z, −z), em unidades³/s.
var canos := PackedFloat32Array()
## Células fixas de rio: índice -> profundidade.
var rios := {}
## Fontes contínuas: índice -> vazão (unidades/s).
var fontes := {}
## Incrementa quando o campo muda (o desenho só reenvia a textura então).
var versao := 0

var _cfg: Dictionary = {}
var _viz := PackedInt32Array()
## Conjunto ativo: índice -> true (só estas células são iteradas).
var _ativos := {}
var _lista := PackedInt32Array()
## Células marcadas neste subpasso, entram na lista no começo do próximo.
var _novos := PackedInt32Array()
## Piso permanente de umidade: índice -> valor (margens).
var _margens := {}
var _evaporacao := EVAPORA
var _margem_umidade := MARGEM_UMIDADE
var _subpasso_max := SUBPASSO_MAX


func _init(w: int, h: int, cfg := {}) -> void:
	largura = maxi(1, w)
	altura = maxi(1, h)
	_cfg = _mesclar(PADRAO, cfg)
	var campo := _secao("campo")
	_evaporacao = maxf(0.0, _num(campo, "evaporacao", EVAPORA))
	_margem_umidade = clampf(_num(campo, "margem_umidade", MARGEM_UMIDADE), 0.0, 1.0)
	_subpasso_max = clampf(_num(campo, "subpasso_max", SUBPASSO_MAX), SUBPASSO_MIN, SUBPASSO_MAX)
	var n := largura * altura
	chao.resize(n)
	agua.resize(n)
	umidade.resize(n)
	fluxo.resize(n)
	canos.resize(n * 4)
	_viz.resize(n * 4)
	for y in range(altura):
		for x in range(largura):
			var i := y * largura + x
			_viz[i * 4] = -1
			_viz[i * 4 + 1] = -1
			_viz[i * 4 + 2] = -1
			_viz[i * 4 + 3] = -1
			if x + 1 < largura:
				_viz[i * 4] = i + 1
			if x > 0:
				_viz[i * 4 + 1] = i - 1
			if y + 1 < altura:
				_viz[i * 4 + 2] = i + largura
			if y > 0:
				_viz[i * 4 + 3] = i - largura


func indice(c: Vector2i) -> int:
	return c.y * largura + c.x


func dentro(c: Vector2i) -> bool:
	return c.x >= 0 and c.y >= 0 and c.x < largura and c.y < altura


## Altura do chão da célula (unidades). Instantâneo: não mexe na água.
func definir_chao(c: Vector2i, altura: float) -> void:
	if not dentro(c):
		return
	chao[indice(c)] = altura
	versao += 1


## Profundidade instantânea (testes/ferramentas). Não vale em célula de rio,
## que mantém o nível fixo; devolve se aplicou.
func definir_agua(c: Vector2i, profundidade: float) -> bool:
	if not dentro(c):
		return false
	var i := indice(c)
	if rios.has(i):
		return false
	agua[i] = maxf(0.0, profundidade)
	_marcar(i)
	versao += 1
	return true


## Despejo instantâneo: `volume` distribuído nas células de TERRA dentro de
## `raio_celulas`, com peso linear (1 no centro, 0 na borda). Células fixas de
## rio são ignoradas (a água da bola não é depositada no rio). Marca as células
## como ativas e devolve o volume aplicado (0 se não havia terra no raio).
func adicionar_agua(c: Vector2i, volume: float, raio_celulas: float) -> float:
	if not dentro(c) or volume <= 0.0 or raio_celulas <= 0.0:
		return 0.0
	var raio := raio_celulas
	var x0 := maxi(0, c.x - ceili(raio))
	var x1 := mini(largura - 1, c.x + ceili(raio))
	var y0 := maxi(0, c.y - ceili(raio))
	var y1 := mini(altura - 1, c.y + ceili(raio))
	var soma := 0.0
	for y in range(y0, y1 + 1):
		for x in range(x0, x1 + 1):
			var d := Vector2(x - c.x, y - c.y).length()
			if d >= raio:
				continue
			var i := y * largura + x
			if rios.has(i):
				continue
			soma += 1.0 - d / raio
	if soma <= 0.0:
		return 0.0
	var fator := volume / soma
	for y in range(y0, y1 + 1):
		for x in range(x0, x1 + 1):
			var d := Vector2(x - c.x, y - c.y).length()
			if d >= raio:
				continue
			var i := y * largura + x
			if rios.has(i):
				continue
			agua[i] = agua[i] + (1.0 - d / raio) * fator
			_marcar(i)
	versao += 1
	return volume


## Fonte contínua (unidades/s); `0` (ou menos) remove. Fonte em célula de rio é
## ignorada: o rio levaria a água embora de qualquer jeito.
func fonte(c: Vector2i, vazao: float) -> void:
	if not dentro(c):
		return
	var i := indice(c)
	if rios.has(i):
		return
	if vazao <= 0.0:
		if fontes.erase(i):
			versao += 1
		return
	fontes[i] = vazao
	_marcar(i)
	versao += 1


## Célula fixa de rio: profundidade constante, umidade 1 e fluxo prescrito
## (`dir` unitária × `velocidade`). Recebe água e a leva embora (sorvedouro);
## não entra no conjunto ativo. `profundidade` é limitada a >= 0.
func rio(c: Vector2i, profundidade: float, dir := Vector2.ZERO, velocidade := 0.0) -> void:
	if not dentro(c):
		return
	var i := indice(c)
	rios[i] = maxf(0.0, profundidade)
	agua[i] = rios[i]
	umidade[i] = 1.0
	var d: Vector2 = dir
	if d.length() > MIN_DIR:
		fluxo[i] = d.normalized() * maxf(0.0, velocidade)
	else:
		fluxo[i] = Vector2.ZERO
	if _ativos.has(i):
		_ativos.erase(i)
	versao += 1


## Terra mantida úmida (margem): piso permanente de `umidade`, que o `passo`
## não seca. Sem `valor` (ou negativo) usa `campo.margem_umidade` do cfg —
## 0,55 na reserva; é limitado a 0..1 e chamadas repetidas guardam o MAIOR piso.
## `campo.margem_raio` é a meia-faixa que o MAPA usa para escolher as células:
## a Fase A não espalha margem sozinha.
func margem(c: Vector2i, valor := -1.0) -> void:
	if not dentro(c):
		return
	var i := indice(c)
	if rios.has(i):
		return
	var v := _margem_umidade if valor < 0.0 or not is_finite(valor) else valor
	v = clampf(v, 0.0, 1.0)
	if v > float(_margens.get(i, 0.0)):
		_margens[i] = v
	if v > umidade[i]:
		umidade[i] = v
		versao += 1


## Soma de toda a água do campo (profundidades × células, rio incluído).
func total() -> float:
	var s := 0.0
	for a in agua:
		s += a
	return s


## Leitura do campo numa célula (o desenho usa). Fora da grade devolve zeros.
func campo(c: Vector2i) -> Dictionary:
	if not dentro(c):
		return {"agua": 0.0, "umidade": 0.0, "fluxo": Vector2.ZERO}
	var i := indice(c)
	return {"agua": agua[i], "umidade": umidade[i], "fluxo": fluxo[i]}


## Um passo de `dt` segundos (dividido em subpassos de até `subpasso_max`).
## `dt` não finito ou <= 0 é ignorado.
func passo(dt: float) -> void:
	if dt <= 0.0 or not is_finite(dt):
		return
	var n := maxi(1, ceili(dt / _subpasso_max))
	var sub := dt / float(n)
	var mudou := false
	for _i in range(n):
		if _subpasso(sub):
			mudou = true
	if mudou:
		versao += 1


# --- simulação ---------------------------------------------------------------

## Um subpasso. Devolve se mexeu no campo (para `versao`).
func _subpasso(dt: float) -> bool:
	# 1) fontes: entram antes dos fluxos (a água nova já pode escorrer).
	for chave in fontes:
		var i: int = chave
		agua[i] = agua[i] + float(fontes[i]) * dt
		_marcar(i)
	_juntar()
	if _lista.is_empty():
		return not fontes.is_empty()
	# 2) fluxos de saída das células ativas (embalo + gravidade, limitados à
	#    água disponível). O rio e a terra seca não são iterados.
	var guarda := pow(ATRITO, dt)
	for i in _lista:
		if rios.has(i):
			continue
		var base := i * 4
		if agua[i] < ESCOA_MIN:
			# lâmina fina: não escorre (o cano é zerado e a célula segura a água)
			for k in range(4):
				canos[base + k] = 0.0
			continue
		var s := chao[i] + agua[i]
		var soma := 0.0
		for k in range(4):
			var viz := _viz[base + k]
			var f := 0.0
			if viz >= 0:
				f = canos[base + k] * guarda + dt * GRAVIDADE * (s - chao[viz] - agua[viz])
				if f < 0.0:
					f = 0.0
			canos[base + k] = f
			soma += f
		if soma > 0.0:
			var escala := agua[i] / (soma * dt)
			if escala < 1.0:
				for k in range(4):
					canos[base + k] *= escala
	# 3) volumes: aplica direto (saída descontada uma vez, entrada somada uma
	#    vez) — sem cópia do array inteiro. Água que entra no rio é sorvida.
	for i in _lista:
		if rios.has(i):
			continue
		var base := i * 4
		var sai := 0.0
		var vetor := Vector2.ZERO
		for k in range(4):
			var f := canos[base + k]
			if f <= 0.0:
				continue
			sai += f
			vetor += Vector2(VIZINHOS[k]) * f
			var viz := _viz[base + k]
			if viz < 0:
				continue
			if rios.has(viz):
				continue
			agua[viz] = agua[viz] + f * dt
			_marcar(viz)
		agua[i] = agua[i] - sai * dt
		if agua[i] < 0.0:
			agua[i] = 0.0
		fluxo[i] = fluxo[i].lerp(vetor, clampf(SUAVE_FLUXO * dt, 0.0, 1.0))
	# 4) as vizinhas que acabaram de receber água já secam/umedecem neste
	#    subpasso (o mesmo resultado do passo completo, sem esperar o próximo).
	_juntar()
	for i in _lista:
		if rios.has(i):
			continue
		var a := agua[i]
		if a > 0.0 and _evaporacao > 0.0:
			# a água PARADA é a que seca à vista; correnteza quase não perde
			var parada := 1.0 - clampf(fluxo[i].length() / CORRENTE, 0.0, 0.85)
			a = maxf(0.0, a - _evaporacao * parada * dt)
			# a película fina some de vez (é evaporação: sem ela, conserva)
			if a < SECO and not fontes.has(i):
				a = 0.0
		agua[i] = a
		var molhado := clampf(a / ENCHARCA, 0.0, 1.0)
		var seco := umidade[i] - SECA_UMIDADE * dt
		var piso := float(_margens.get(i, 0.0))
		umidade[i] = maxf(molhado, maxf(seco, piso))
	# 5) tira do conjunto ativo quem secou de vez (sem água, sem umidade acima
	#    do piso e sem fonte). O rio também sai, se alguém o tornou rio depois.
	for k in range(_lista.size() - 1, -1, -1):
		var i := _lista[k]
		var piso := float(_margens.get(i, 0.0))
		var secou := agua[i] <= 0.0 and umidade[i] <= piso + 0.000001 and not fontes.has(i)
		if rios.has(i) or secou:
			_lista.remove_at(k)
			_ativos.erase(i)
			fluxo[i] = Vector2.ZERO
			var base := i * 4
			for m in range(4):
				canos[base + m] = 0.0
	return true


## Marca a célula como ativa (entra na lista no próximo ponto de junção).
func _marcar(i: int) -> void:
	if i < 0 or rios.has(i):
		return
	if _ativos.has(i):
		return
	_ativos[i] = true
	_novos.append(i)


## Junta as células marcadas à lista de iteração, na ordem em que nasceram.
func _juntar() -> void:
	if _novos.is_empty():
		return
	var pend := _novos
	_novos = PackedInt32Array()
	for i in pend:
		if _ativos.has(i) and not rios.has(i):
			_lista.append(i)


# --- configuração ------------------------------------------------------------

## Mescla `sobre` no `base`, seção a seção (cfg parcial é aceito). Valor de
## tipo errado que não seja dicionário sobrescreve; `_secao` cai na reserva.
static func _mesclar(base: Dictionary, sobre) -> Dictionary:
	var out: Dictionary = base.duplicate(true)
	if typeof(sobre) != TYPE_DICTIONARY:
		return out
	for chave in sobre:
		var v = sobre[chave]
		if out.has(chave) and typeof(out[chave]) == TYPE_DICTIONARY and typeof(v) == TYPE_DICTIONARY:
			out[chave] = _mesclar(out[chave], v)
		else:
			out[chave] = v
	return out


## Seção da configuração (sempre completa: veio do PADRAO mesclado).
func _secao(nome: String) -> Dictionary:
	var s = _cfg.get(nome, null)
	if typeof(s) != TYPE_DICTIONARY:
		s = PADRAO.get(nome, {})
	return s


## Número da configuração com reserva: valor de tipo errado, NaN ou infinito
## não contamina o campo (cfg absurdo continua finito).
static func _num(d: Dictionary, chave: String, reserva: float) -> float:
	return _num_valor(d.get(chave, reserva), reserva)


## Número avulso (argumento de API) com a mesma reserva.
static func _num_valor(v, reserva: float) -> float:
	if typeof(v) != TYPE_INT and typeof(v) != TYPE_FLOAT:
		return reserva
	var f := float(v)
	if not is_finite(f):
		return reserva
	return f
