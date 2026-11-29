extends "res://testes/caso.gd"
## Água de grade (sim/agua.gd): conserva, desce a rampa, empoça, não sobe
## parede, o rio mantém o nível e leva o resto, evapora, o chão úmido seca
## devagar, a margem não seca, a bola (`adicionar_agua`) distribui sem tocar no
## rio, a `fonte` enche — e o CONJUNTO ATIVO não muda o resultado (comparado
## com uma referência de passo cheio, célula a célula, numa grade pequena).
const Agua := preload("res://sim/agua.gd")


## cfg que desliga a evaporação (a conservação é testada sem ela).
func _sem_evap() -> Dictionary:
	return {"campo": {"evaporacao": 0.0}}


## Rampa de norte (alta) para sul (baixa) com uma bacia no meio.
func _rampa(w := 9, h := 12, cfg := {}) -> RefCounted:
	var g := Agua.new(w, h, cfg)
	for y in range(h):
		for x in range(w):
			var alt := 1.0 - y * 0.08
			if Vector2(x - 4, y - 5).length() < 1.6:
				alt -= 0.3
			g.definir_chao(Vector2i(x, y), alt)
	return g


func test_dados_agua_json_tem_as_secoes_e_os_numeros_do_padrao() -> void:
	var d = JSON.parse_string(FileAccess.get_file_as_string("res://dados/agua.json"))
	checar(typeof(d) == TYPE_DICTIONARY, "dados/agua.json parseia como dicionário")
	if typeof(d) != TYPE_DICTIONARY:
		return
	checar(d.has("_leia") and typeof(d["_leia"]) == TYPE_STRING and d["_leia"].length() > 0,
		"_leia explica o arquivo em português")
	var esperado := {
		"campo": ["evaporacao", "margem_umidade", "margem_raio", "subpasso_max"],
		"rio": ["superficie", "corrente", "fundo"],
		"bola": ["volume", "raio", "carga_volume_x", "carga_raio_x"],
	}
	for secao in esperado:
		checar(d.has(secao), "seção %s presente" % secao)
		if not d.has(secao) or typeof(d[secao]) != TYPE_DICTIONARY:
			continue
		for chave in esperado[secao]:
			checar(d[secao].has(chave), "%s.%s presente" % [secao, chave])
			if not d[secao].has(chave):
				continue
			perto(float(d[secao][chave]), float(Agua.PADRAO[secao][chave]), 0.000001,
				"%s.%s do JSON é o mesmo do PADRAO" % [secao, chave])


func test_indice_dentro_chao_agua_total_e_campo() -> void:
	var g := Agua.new(3, 2, _sem_evap())
	igual(g.indice(Vector2i(2, 1)), 5, "índice = y * largura + x")
	checar(g.dentro(Vector2i(0, 0)), "canto noroeste dentro")
	checar(g.dentro(Vector2i(2, 1)), "canto sudeste dentro")
	checar(not g.dentro(Vector2i(-1, 0)), "x negativo fora")
	checar(not g.dentro(Vector2i(3, 0)), "x no limite fora")
	checar(not g.dentro(Vector2i(0, 2)), "y no limite fora")
	g.definir_chao(Vector2i(1, 0), 0.7)
	perto(g.chao[g.indice(Vector2i(1, 0))], 0.7, 0.0001, "chão guardado")
	checar(g.definir_agua(Vector2i(1, 0), 0.25), "definir_agua aplica em terra")
	perto(g.agua[g.indice(Vector2i(1, 0))], 0.25, 0.00001, "profundidade instantânea")
	perto(g.total(), 0.25, 0.00001, "total soma a água")
	var f := g.campo(Vector2i(1, 0))
	perto(float(f["agua"]), 0.25, 0.00001, "campo.agua")
	perto(float(f["umidade"]), 0.0, 0.00001, "campo.umidade")
	perto_v(f["fluxo"], Vector2.ZERO, 0.00001, "campo.fluxo parado")
	igual(float(g.campo(Vector2i(-1, 0))["agua"]), 0.0, "campo fora da grade é zero")


func test_conserva_sem_fonte_rio_nem_evaporacao() -> void:
	var g := _rampa(9, 12, _sem_evap())
	g.definir_agua(Vector2i(4, 1), 0.8)
	var antes: float = g.total()
	for i in range(100):
		g.passo(0.1)
	perto(g.total(), antes, 0.001, "a água não aparece nem some sozinha")


func test_desce_a_rampa_e_empoca_na_bacia() -> void:
	var g := _rampa(9, 12, _sem_evap())
	g.definir_agua(Vector2i(4, 1), 0.6)
	# enquanto a água desce, o fluxo no meio da rampa aponta para o sul (z+)
	for i in range(10):
		g.passo(0.1)
	var f: Vector2 = g.fluxo[g.indice(Vector2i(4, 3))]
	checar(f.y > 0.0, "há fluxo descendo a rampa")
	perto_v(f.normalized(), Vector2(0.0, 1.0), 0.02, "o fluxo na rampa aponta para baixo (sul)")
	for i in range(70):
		g.passo(0.1)
	checar(g.agua[g.indice(Vector2i(4, 5))] > g.agua[g.indice(Vector2i(4, 1))],
		"a bacia junta mais água que o alto")
	checar(g.agua[g.indice(Vector2i(4, 1))] < 0.05, "o alto da rampa escorreu")


func test_nao_sobe_parede() -> void:
	var g := Agua.new(5, 1, _sem_evap())
	for x in range(5):
		g.definir_chao(Vector2i(x, 0), 0.0 if x < 2 else 2.0)
	g.definir_agua(Vector2i(0, 0), 0.5)
	for i in range(60):
		g.passo(0.1)
	perto(g.agua[2] + g.agua[3] + g.agua[4], 0.0, 0.000001,
		"a água não sobe um degrau mais alto que ela")
	perto(g.agua[0], g.agua[1], 0.01, "nivela no plano")


func test_rio_mantem_nivel_e_leva_o_resto() -> void:
	var g := _rampa(9, 12)
	for x in range(9):
		# leito do riacho abaixo da margem: a superfície dele não inunda a rampa
		g.definir_chao(Vector2i(x, 11), 1.0 - 11 * 0.08 - 0.3)
		g.rio(Vector2i(x, 11), 0.15)
	g.fonte(Vector2i(4, 1), 0.6)
	for i in range(30):
		g.passo(0.1)
	checar(g.agua[g.indice(Vector2i(4, 5))] > 0.05, "a fonte encheu a bacia")
	g.fonte(Vector2i(4, 1), 0.0)
	for i in range(400):
		g.passo(0.1)
	perto(g.agua[g.indice(Vector2i(4, 11))], 0.15, 0.0001, "o riacho mantém o nível")
	var fora_do_rio := 0.0
	for y in range(11):
		for x in range(9):
			fora_do_rio += g.agua[g.indice(Vector2i(x, y))]
	perto(fora_do_rio, 0.0, 0.002, "sem fonte, a água some (escorre ao riacho ou evapora)")
	checar(g.umidade[g.indice(Vector2i(4, 5))] < 1.0, "o chão vai secando")


func test_rio_prescricao_nivel_fluxo_e_sorvedouro() -> void:
	var g := Agua.new(3, 1)
	g.definir_chao(Vector2i(0, 0), 0.9)
	g.definir_chao(Vector2i(1, 0), 0.9)
	g.definir_chao(Vector2i(2, 0), 0.4)
	g.rio(Vector2i(2, 0), 0.3, Vector2(0, 1), 0.9)
	perto(g.agua[2], 0.3, 0.00001, "o rio nasce com o nível pedido")
	perto(g.umidade[2], 1.0, 0.00001, "o rio é sempre úmido")
	perto_v(g.fluxo[2], Vector2(0.0, 0.9), 0.00001, "o fluxo do rio é dir × velocidade")
	var v0: int = g.versao
	for i in range(100):
		g.passo(0.05)
	igual(g.versao, v0, "só o rio: o passo não muda o campo")
	perto(g.agua[2], 0.3, 0.00001, "o nível do rio não muda")
	perto(g.total(), 0.3, 0.00001, "só o rio no total")
	checar(not g.definir_agua(Vector2i(2, 0), 0.9), "definir_agua não mexe no rio")
	perto(g.agua[2], 0.3, 0.00001, "o rio ficou no nível")
	# água na terra ao lado escorre para o rio e é levada embora (sorvedouro)
	g.definir_agua(Vector2i(1, 0), 0.2)
	for i in range(200):
		g.passo(0.05)
	perto(g.agua[1], 0.0, 0.000001, "a terra escoou para o rio")
	perto(g.agua[2], 0.3, 0.00001, "o rio não subiu")
	perto(g.total(), 0.3, 0.00001, "o rio levou a água embora")
	checar(g.fontes.is_empty(), "fonte em célula de rio é ignorada")
	g.fonte(Vector2i(2, 0), 0.5)
	checar(g.fontes.is_empty(), "fonte em célula de rio não é registrada")


func test_evapora_agua_parada() -> void:
	var g := Agua.new(1, 1)
	g.definir_agua(Vector2i(0, 0), 0.2)
	for i in range(200):
		g.passo(0.05)
	# 10 s na taxa do PADRAO (0,006/s → 0,2 − 0,06). A taxa mora no PADRAO e no
	# dados/agua.json: a poça do tiro precisa durar alguns segundos.
	perto(g.agua[0], 0.2 - Agua.EVAPORA * 10.0, 0.001, "a água parada evapora devagar")


## LÂMINA FINA NÃO ESCORRE (ESCOA_MIN): é o que segura a poça da bola na terra
## plana por alguns segundos, em vez de a espalhar até virar um filme e sumir.
func test_lamina_fina_nao_escorre_e_a_funda_escorre() -> void:
	var g := Agua.new(3, 1, _sem_evap())
	g.definir_agua(Vector2i(1, 0), Agua.ESCOA_MIN * 0.5)
	for i in range(40):
		g.passo(0.05)
	perto(g.agua[1], Agua.ESCOA_MIN * 0.5, 0.000001, "a lâmina fina fica parada")
	igual(g.agua[0], 0.0, "não vaza para a vizinha")
	igual(g.agua[2], 0.0, "não vaza para a vizinha")
	# acima do limiar, escorre: a água da célula desce para as vizinhas de chão
	# igual (superfície plana) e se reparte
	var f := Agua.new(3, 1, _sem_evap())
	f.definir_agua(Vector2i(1, 0), Agua.ESCOA_MIN * 4.0)
	for i in range(20):
		f.passo(0.05)
	checar(f.agua[0] > 0.0 and f.agua[2] > 0.0, "a lâmina funda escorre para os lados")
	checar(f.agua[1] < Agua.ESCOA_MIN * 4.0, "e a célula central esvazia")


func test_umido_seca_devagar_e_margem_nao_seca() -> void:
	var g := Agua.new(1, 1)
	g.definir_agua(Vector2i(0, 0), 0.04)
	g.passo(0.05)
	checar(g.umidade[0] > 0.9, "a água encharca o chão na hora")
	# a umidade acompanha a lâmina (a/ENCHARCA) e depois seca a 0,08/s
	for i in range(40):
		g.passo(0.05)
	var u1: float = g.umidade[0]
	checar(u1 > 0.3, "com a poça ainda rasa o chão segue encharcado")
	for i in range(60):
		g.passo(0.05)
	var u2: float = g.umidade[0]
	checar(u2 > 0.0, "o chão úmido ainda guarda umidade")
	checar(u2 < u1, "a umidade seca devagar")
	for i in range(160):
		g.passo(0.05)
	perto(g.agua[0], 0.0, 0.000001, "a poça de 0,04 secou")
	for i in range(400):
		g.passo(0.05)
	perto(g.umidade[0], 0.0, 0.000001, "o chão seca de vez")
	# margem: piso permanente de umidade, que o passo não seca
	var m := Agua.new(2, 2)
	m.margem(Vector2i(0, 0), 0.4)
	perto(m.umidade[0], 0.4, 0.000001, "margem molha a célula")
	for i in range(200):
		m.passo(0.05)
	perto(m.umidade[0], 0.4, 0.000001, "a margem não seca")
	m.margem(Vector2i(0, 0), 0.2)
	perto(m.umidade[0], 0.4, 0.000001, "margem menor não baixa o piso")
	m.margem(Vector2i(0, 0), 2.0)
	perto(m.umidade[0], 1.0, 0.000001, "margem é limitada a 1")
	# sem valor, o piso vem de campo.margem_umidade (0,55 na reserva)
	var padrao := Agua.new(1, 1)
	padrao.margem(Vector2i(0, 0))
	perto(padrao.umidade[0], 0.55, 0.000001, "margem sem valor usa 0,55")
	var outro := Agua.new(1, 1, {"campo": {"margem_umidade": 0.7}})
	outro.margem(Vector2i(0, 0))
	perto(outro.umidade[0], 0.7, 0.000001, "margem sem valor lê o cfg")


func test_determinismo() -> void:
	var a := _rampa(9, 12)
	var b := _rampa(9, 12)
	for g in [a, b]:
		g.fonte(Vector2i(4, 1), 0.5)
		g.adicionar_agua(Vector2i(4, 5), 0.2, 1.5)
		for i in range(25):
			g.passo(0.1)
	igual(a.agua, b.agua, "mesmos passos, mesma água")
	igual(a.umidade, b.umidade, "mesmos passos, mesma umidade")
	igual(a.fluxo, b.fluxo, "mesmos passos, mesmo fluxo")
	igual(a.versao, b.versao, "mesmos passos, mesma versão")


func test_adicionar_agua_distribui_e_nao_mexe_no_rio() -> void:
	var g := Agua.new(7, 1, _sem_evap())
	g.rio(Vector2i(6, 0), 0.3)
	var antes: float = g.total()
	var aplicado := g.adicionar_agua(Vector2i(4, 0), 0.35, 2.5)
	perto(aplicado, 0.35, 0.000001, "devolve o volume aplicado")
	perto(g.agua[6], 0.3, 0.000001, "o rio não recebe o despejo")
	perto(g.total(), antes + 0.35, 0.0001, "o volume foi todo para a terra")
	checar(g.agua[4] > g.agua[5] and g.agua[4] > g.agua[3],
		"o centro recebe mais (peso linear)")
	checar(g.agua[1] == 0.0 and g.agua[0] == 0.0, "fora do raio nada")
	# centro no rio: distribui só na terra do raio, e o rio fica intacto
	var h := Agua.new(3, 1, _sem_evap())
	h.rio(Vector2i(1, 0), 0.2)
	var veio := h.adicionar_agua(Vector2i(1, 0), 0.35, 1.2)
	perto(veio, 0.35, 0.000001, "volume todo aplicado na terra vizinha")
	perto(h.agua[1], 0.2, 0.000001, "rio intacto")
	perto(h.agua[0] + h.agua[2], 0.35, 0.00001, "a terra vizinha recebeu tudo")
	# sem terra no raio (só rio): nada aplicado
	var z := Agua.new(1, 1, _sem_evap())
	z.rio(Vector2i(0, 0), 0.2)
	perto(z.adicionar_agua(Vector2i(0, 0), 0.35, 0.9), 0.0, 0.000001,
		"sem terra no raio, o volume não é aplicado")


func test_fonte_enche() -> void:
	var g := Agua.new(1, 1)
	g.fonte(Vector2i(0, 0), 0.5)
	for i in range(40):
		g.passo(0.05)
	# 2 s a 0,5/s menos 2 s de evaporação (a taxa do PADRAO)
	perto(g.agua[0], 2.0 * 0.5 - Agua.EVAPORA * 2.0, 0.002, "a fonte enche no ritmo pedido")
	g.fonte(Vector2i(0, 0), 0.0)
	checar(g.fontes.is_empty(), "fonte 0 remove")
	var antes: float = g.agua[0]
	for i in range(40):
		g.passo(0.05)
	checar(g.agua[0] < antes, "sem fonte a água evapora")


func test_passo_invalido_nao_muda_nada() -> void:
	var g := _rampa(5, 5, _sem_evap())
	g.definir_agua(Vector2i(2, 2), 0.3)
	var antes: float = g.total()
	var v0: int = g.versao
	g.passo(0.0)
	g.passo(-0.1)
	g.passo(NAN)
	perto(g.total(), antes, 0.000001, "passo 0/negativo/NaN não mexe")
	igual(g.versao, v0, "passo inválido não muda a versão")


# --- equivalência: conjunto ativo × passo completo ---------------------------

## Grade pequena com rampa, bacia, rio, fonte e uma poça inicial.
func _grade_equivalencia() -> RefCounted:
	var g := Agua.new(9, 7)
	for y in range(7):
		for x in range(9):
			var alt := 1.0 - y * 0.12
			if Vector2(x - 4, y - 3).length() < 1.4:
				alt -= 0.25
			g.definir_chao(Vector2i(x, y), alt)
	for x in range(2, 7):
		g.definir_chao(Vector2i(x, 6), 1.0 - 6 * 0.12 - 0.15)
		g.rio(Vector2i(x, 6), 0.2, Vector2(0, 1), 0.4)
	g.fonte(Vector2i(3, 0), 0.3)
	g.definir_agua(Vector2i(6, 1), 0.15)
	return g


## Referência "burra": um subpasso percorrendo TODAS as células da grade, com
## cópia inteira do array de água. Só o teste paga esse custo.
func _subpasso_completo(g: RefCounted, dt: float) -> void:
	var w: int = g.largura
	var h: int = g.altura
	var guarda := pow(Agua.ATRITO, dt)
	for chave in g.fontes:
		var fi: int = chave
		g.agua[fi] = g.agua[fi] + float(g.fontes[fi]) * dt
	# 1) fluxos de saída de todas as células
	for y in range(h):
		for x in range(w):
			var i := y * w + x
			if g.rios.has(i):
				continue
			# MESMA regra do passo real: lâmina fina não escorre.
			if g.agua[i] < Agua.ESCOA_MIN:
				for k in range(4):
					g.canos[i * 4 + k] = 0.0
				continue
			var s: float = g.chao[i] + g.agua[i]
			var soma := 0.0
			for k in range(4):
				var v: Vector2i = Vector2i(x, y) + Agua.VIZINHOS[k]
				var f := 0.0
				if v.x >= 0 and v.y >= 0 and v.x < w and v.y < h:
					var j := v.y * w + v.x
					f = g.canos[i * 4 + k] * guarda + dt * Agua.GRAVIDADE * (s - g.chao[j] - g.agua[j])
					if f < 0.0:
						f = 0.0
				g.canos[i * 4 + k] = f
				soma += f
			if soma > 0.0:
				var escala: float = g.agua[i] / (soma * dt)
				if escala < 1.0:
					for k in range(4):
						g.canos[i * 4 + k] *= escala
	# 2) volumes (a cópia inteira é aceitável na referência do teste)
	var nova: PackedFloat32Array = g.agua.duplicate()
	for y in range(h):
		for x in range(w):
			var i := y * w + x
			if g.rios.has(i):
				continue
			var sai := 0.0
			var vetor := Vector2.ZERO
			for k in range(4):
				var f: float = g.canos[i * 4 + k]
				if f <= 0.0:
					continue
				sai += f
				vetor += Vector2(Agua.VIZINHOS[k]) * f
				var v: Vector2i = Vector2i(x, y) + Agua.VIZINHOS[k]
				if v.x < 0 or v.y < 0 or v.x >= w or v.y >= h:
					continue
				var j := v.y * w + v.x
				if g.rios.has(j):
					continue
				nova[j] = nova[j] + f * dt
			nova[i] = nova[i] - sai * dt
			if nova[i] < 0.0:
				nova[i] = 0.0
			g.fluxo[i] = g.fluxo[i].lerp(vetor, clampf(Agua.SUAVE_FLUXO * dt, 0.0, 1.0))
	# 3) evaporação e umidade em todas as células
	for i in range(g.agua.size()):
		if g.rios.has(i):
			g.agua[i] = float(g.rios[i])
			g.umidade[i] = 1.0
			continue
		var a: float = nova[i]
		if a > 0.0 and Agua.EVAPORA > 0.0:
			var parada := 1.0 - clampf(g.fluxo[i].length() / Agua.CORRENTE, 0.0, 0.85)
			a = maxf(0.0, a - Agua.EVAPORA * parada * dt)
			if a < Agua.SECO and not g.fontes.has(i):
				a = 0.0
		g.agua[i] = a
		var molhado := clampf(a / Agua.ENCHARCA, 0.0, 1.0)
		g.umidade[i] = maxf(molhado, g.umidade[i] - Agua.SECA_UMIDADE * dt)


func test_conjunto_ativo_igual_ao_passo_completo() -> void:
	var ativo := _grade_equivalencia()
	var cheio := _grade_equivalencia()
	# dt <= subpasso_max: um subpasso por chamada nos dois lados.
	for i in range(60):
		ativo.passo(0.04)
		_subpasso_completo(cheio, 0.04)
	igual(ativo.agua.size(), cheio.agua.size(), "mesma grade")
	for i in range(ativo.agua.size()):
		perto(ativo.agua[i], cheio.agua[i], 0.0001, "água da célula %d" % i)
		perto(ativo.umidade[i], cheio.umidade[i], 0.0001, "umidade da célula %d" % i)
	perto(ativo.total(), cheio.total(), 0.001, "mesmo total")
