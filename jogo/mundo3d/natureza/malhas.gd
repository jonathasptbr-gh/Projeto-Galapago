extends RefCounted
## Biblioteca autoral: unidades em metros, Y para cima, origem no pé.
## Folhas são silhuetas recortadas em geometria opaca (sem alpha/overdraw de cards).
## Nenhuma dependência de render, árvore de cena, sorteio global ou asset externo.

class Oficina:
	extends RefCounted
	var vertices := PackedVector3Array()
	var normais := PackedVector3Array()
	var cores := PackedColorArray()

	func tri(a: Vector3, b: Vector3, c: Vector3, cor: Color, normal := Vector3.ZERO) -> void:
		var cruz := (b - a).cross(c - a)
		var n := normal
		if n == Vector3.ZERO:
			n = cruz.normalized()
		# Godot: frente HORÁRIA, portanto cross·normal deve ser negativo.
		# Preserva a normal física de autoria e ajusta só a ordem dos vértices.
		vertices.append_array(PackedVector3Array([a, c, b] if cruz.dot(n) > 0.0 else [a, b, c]))
		normais.append_array(PackedVector3Array([n, n, n]))
		cores.append_array(PackedColorArray([cor, cor, cor]))

	func ramo(a: Vector3, b: Vector3, raio_a: float, raio_b: float, cor: Color, lados := 7) -> void:
		var eixo := (b - a).normalized()
		var u := eixo.cross(Vector3.FORWARD).normalized()
		if u.length_squared() < 0.1:
			u = eixo.cross(Vector3.RIGHT).normalized()
		var v := eixo.cross(u).normalized()
		for i in range(lados):
			var p := u * cos(TAU * i / lados) + v * sin(TAU * i / lados)
			var q := u * cos(TAU * (i + 1) / lados) + v * sin(TAU * (i + 1) / lados)
			var ca := cor * (0.88 + 0.12 * sin(i * 2.4))
			ca.a = 1.0
			tri(a + p * raio_a, b + p * raio_b, b + q * raio_b, ca, (p + q).normalized())
			tri(a + p * raio_a, b + q * raio_b, a + q * raio_a, ca, (p + q).normalized())
			tri(b, b + q * raio_b, b + p * raio_b, cor, eixo)

	func folha(base: Vector3, ponta: Vector3, largura: float, cor: Color, dobra := 0.07) -> void:
		var eixo := ponta - base
		var lado := eixo.cross(Vector3.UP).normalized() * largura
		if lado.length_squared() < 0.000001:
			lado = Vector3.RIGHT * largura
		var meio := base + eixo * 0.46 + Vector3.UP * dobra
		var esq := base + eixo * 0.42 + lado
		var dir := base + eixo * 0.42 - lado
		tri(base, esq, meio, cor)
		tri(esq, ponta, meio, cor)
		tri(ponta, dir, meio, cor.lightened(0.04))
		tri(dir, base, meio, cor.lightened(0.04))

	func malha() -> ArrayMesh:
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = vertices
		arrays[Mesh.ARRAY_NORMAL] = normais
		arrays[Mesh.ARRAY_COLOR] = cores
		var m := ArrayMesh.new()
		m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		return m


const NATURAL := preload("res://jogo/mundo3d/natureza/natural.gdshader")
const FOLHA := preload("res://jogo/mundo3d/natureza/folha.gdshader")


## Material novo (não compartilhado): folhas = duas faces + luz que atravessa;
## o resto = sólido de uma face. Os dois aceitam a COPA VAZADA (`usar_foco`).
static func material(folhas := false) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = FOLHA if folhas else NATURAL
	return m


static func _rng(semente: int) -> RandomNumberGenerator:
	var r := RandomNumberGenerator.new()
	r.seed = semente
	return r


## `simples`: a mesma silhueta com ~1/4 dos ramúsculos e folhas (árvores de
## moldura, longe da criatura).
static func arvore(semente: int, simples := false) -> Dictionary:
	var r := _rng(semente)
	var lenho := Oficina.new()
	var folhas := Oficina.new()
	var sombra := Oficina.new()
	var casca := Color("#6e5134")
	var verde := Color("#4fa63a").lerp(Color("#2d8a46"), r.randf())
	var altura := r.randf_range(8.4, 11.8)
	var raio := r.randf_range(0.16, 0.24)
	var pontos: Array[Vector3] = [Vector3.ZERO]
	for i in range(1, 8):
		pontos.append(Vector3(sin(i * 0.66 + semente) * 0.30, altura * i / 7.0,
			cos(i * 0.81 + semente) * 0.23))
		lenho.ramo(pontos[i - 1], pontos[i], raio * (1.0 - (i - 1) * 0.125),
			raio * (1.0 - i * 0.125), casca, 9)
	# Sapopemas pequenas e raízes que realmente se afilam no solo.
	for i in range(6):
		var a := TAU * i / 6.0 + r.randf_range(-0.2, 0.2)
		var pe := Vector3(cos(a), 0.0, sin(a))
		lenho.ramo(pe * 0.08 + Vector3.UP * 0.65, pe * r.randf_range(0.8, 1.4) - Vector3.UP * 0.15,
			raio * 0.72, 0.025, casca.darkened(0.14), 5)
	# Ramos laterais de comprimentos diferentes, bifurcações e ramúsculos.
	for i in range(13):
		var a := i * 2.399 + r.randf_range(-0.25, 0.25)
		var nivel := 2 + i % 5
		var inicio := pontos[nivel].lerp(pontos[nivel + 1], r.randf_range(0.05, 0.80))
		var alcance := r.randf_range(1.5, 2.7) * (1.0 - maxf(0.0, nivel - 4) * 0.16)
		var radial := Vector3(cos(a), 0.0, sin(a))
		var subida := r.randf_range(0.85, 1.6)
		var desvio := Vector3(-sin(a), 0.0, cos(a)) * r.randf_range(-0.24, 0.24)
		var curva_a := inicio + radial * alcance * 0.32 + Vector3.UP * subida * 0.48
		var curva_b := inicio + radial * alcance * 0.68 + Vector3.UP * subida * 0.80 + desvio
		var fim := inicio + radial * alcance + Vector3.UP * subida + desvio * 1.5
		lenho.ramo(inicio, curva_a, raio * 0.43, 0.057, casca, 6)
		lenho.ramo(curva_a, curva_b, 0.057, 0.034, casca, 6)
		lenho.ramo(curva_b, fim, 0.034, 0.010, casca, 5)
		# Ramúsculos também junto às bifurcações: massas foliares irregulares,
		# não uma única estrela vazia na ponta de cada galho.
		for j in range(2 if simples else 5):
			var giro := a + (j - 2) * 0.63 + (0.63 if simples else 0.0) + r.randf_range(-0.3, 0.3)
			var broto := curva_a.lerp(fim, 0.14 + j * 0.20)
			var direcao := Vector3(cos(giro), r.randf_range(0.10, 0.56), sin(giro))
			var ponta := broto + direcao * r.randf_range(0.75, 1.3)
			lenho.ramo(broto, ponta, 0.019, 0.004, casca, 4)
			var inicio_folhas := folhas.vertices.size()
			for k in range(8 if simples else 12):
				var t := 0.04 + k * (0.12 if simples else 0.081)
				var origem := broto.lerp(ponta, t)
				var ang := giro + (1.0 if k % 2 == 0 else -1.0) * r.randf_range(0.65, 1.8)
				var tamanho := r.randf_range(0.28, 0.50)
				var dest := origem + Vector3(cos(ang) * tamanho, r.randf_range(-0.16, 0.19), sin(ang) * tamanho)
				var esc := 1.35 if simples else 1.0
				folhas.folha(origem, origem + (dest - origem) * esc, tamanho * 0.32 * esc, verde.lightened(r.randf_range(0.0, 0.15)), 0.035)
			_proxy_folhas(sombra, folhas, inicio_folhas)
	# Ponteiro vivo fecha a silhueta no alto em vez de terminar em estaca nua.
	for j in range(3):
		var ang := j * 2.399 + r.randf()
		var base := pontos[6].lerp(pontos[7], 0.4 + j * 0.25)
		var ponta := base + Vector3(cos(ang), 0.6, sin(ang)) * 0.7
		lenho.ramo(base, ponta, 0.024, 0.005, casca, 4)
		var inicio_folhas := folhas.vertices.size()
		for k in range(12):
			var origem := base.lerp(ponta, k / 12.0)
			var lado := ang + (1.2 if k % 2 == 0 else -1.2)
			folhas.folha(origem, origem + Vector3(cos(lado) * 0.4, 0.10, sin(lado) * 0.4),
				0.12, verde.lightened(0.12), 0.035)
		_proxy_folhas(sombra, folhas, inicio_folhas)
	return {"madeira": lenho.malha(), "folhas": folhas.malha(), "sombra": sombra.malha()}


## Um octaedro (8 triângulos) por ramúsculo, inscrito na caixa das folhas que
## ACABARAM de nascer. Mesmos centros/variantes, sem sortear nem alterar o RNG.
## Não é a variante visual `simples`: esta muda a sequência dos ramos.
static func _proxy_folhas(sombra: Oficina, folhas: Oficina, inicio: int) -> void:
	var menor := folhas.vertices[inicio]
	var maior := menor
	for i in range(inicio + 1, folhas.vertices.size()):
		menor = menor.min(folhas.vertices[i])
		maior = maior.max(folhas.vertices[i])
	var centro := (menor + maior) * 0.5
	var raio := (maior - menor) * 0.5
	var anel: Array[Vector3] = [Vector3(raio.x, 0, 0), Vector3(0, 0, raio.z),
		Vector3(-raio.x, 0, 0), Vector3(0, 0, -raio.z)]
	for i in 4:
		var a := centro + anel[i]
		var b := centro + anel[(i + 1) % 4]
		var topo := centro + Vector3.UP * raio.y
		var fundo := centro - Vector3.UP * raio.y
		sombra.tri(topo, a, b, Color.WHITE, (b - topo).cross(a - topo).normalized())
		sombra.tri(fundo, b, a, Color.WHITE, (a - fundo).cross(b - fundo).normalized())


## Maciço foliar de uma copa: `n` folhas opacas em volta de `centro` (raio do
## maciço e tamanho da folha). `caida` pende as pontas para baixo — é o que
## faz a figueira e a arvoreta lerem como massas, não como esferas de copa.
## Fecha com um octaedro de sombra por maciço, o mesmo proxy da mata alta.
static func _massa_foliar(folhas: Oficina, sombra: Oficina, r: RandomNumberGenerator,
		centro: Vector3, raio: float, n: int, tam_min: float, tam_max: float,
		verde: Color, caida := 0.0, achatar := 1.0) -> void:
	var inicio := folhas.vertices.size()
	for k in range(n):
		var ang := TAU * k / n + r.randf_range(-0.35, 0.35)
		var alt := r.randf_range(-0.85, 0.95)
		var s := sqrt(maxf(0.0, 1.0 - alt * alt))
		var dir := Vector3(cos(ang) * s, alt, sin(ang) * s)
		if achatar != 1.0:
			dir.y *= achatar
			dir = dir.normalized()
		var base := centro + dir * raio * 0.55
		var tam := r.randf_range(tam_min, tam_max)
		var ponta := dir
		ponta.y -= caida
		if ponta.length_squared() < 0.01:
			ponta = Vector3.DOWN
		ponta = ponta.normalized()
		folhas.folha(base, base + ponta * tam, tam * 0.30,
			verde.lightened(r.randf_range(0.0, 0.12)), 0.045)
	_proxy_folhas(sombra, folhas, inicio)


## FIGUEIRA: copa chata e larga (9,5–11,5 m), pernadas quase horizontais saindo
## a 3,0–3,6 m, massas penduradas SOB os galhos e sapopemas largas na base.
static func figueira(semente: int, simples := false) -> Dictionary:
	var r := _rng(semente)
	var lenho := Oficina.new()
	var folhas := Oficina.new()
	var sombra := Oficina.new()
	var casca := Color("#6a4d33")
	var verde := Color("#2a7434").lerp(Color("#3f8f3d"), r.randf())
	var altura := r.randf_range(8.5, 10.5)
	var raio := r.randf_range(0.32, 0.42)
	var alcance := r.randf_range(4.3, 4.6)
	# tronco curto e grosso: a copa larga sai das pernadas, não do tronco.
	var pontos: Array[Vector3] = [Vector3.ZERO]
	for i in range(1, 8):
		var t := i / 7.0
		pontos.append(Vector3(sin(t * 2.1 + semente) * 0.22, altura * 0.46 * t,
			cos(t * 1.6 + semente) * 0.18))
		lenho.ramo(pontos[i - 1], pontos[i], raio * (1.0 - (i - 1) * 0.07),
			raio * (1.0 - i * 0.07), casca, 9)
	# sapopemas largas: nadadeiras que descem do tronco até o chão.
	for i in range(8):
		var a := TAU * i / 8.0 + r.randf_range(-0.16, 0.16)
		var pe := Vector3(cos(a), 0.0, sin(a))
		var alto := Vector3(sin(a * 0.8) * 0.10, r.randf_range(0.95, 1.45),
			cos(a * 0.9) * 0.10)
		lenho.ramo(alto, pe * r.randf_range(1.35, 1.95) + Vector3.UP * 0.02,
			raio * 0.60, 0.045, casca.darkened(0.12), 5)
	# pernadas quase horizontais: a copa chata começa em ~4,5 m.
	var n_pernadas := r.randi_range(3, 4)
	for i in range(n_pernadas):
		var a := TAU * i / n_pernadas + r.randf_range(-0.28, 0.28)
		var radial := Vector3(cos(a), 0.0, sin(a))
		var lateral := Vector3(-sin(a), 0.0, cos(a))
		var inicio := Vector3(0.0, r.randf_range(3.2, 3.8), 0.0)
		var p1 := inicio + radial * alcance * 0.34 + Vector3.UP * r.randf_range(0.80, 1.10)
		var p2 := inicio + radial * alcance * 0.70 + Vector3.UP * r.randf_range(1.25, 1.65) \
			+ lateral * r.randf_range(-0.30, 0.30)
		var p3 := inicio + radial * alcance + Vector3.UP * r.randf_range(1.15, 1.55) \
			+ lateral * r.randf_range(-0.45, 0.45)
		lenho.ramo(inicio, p1, raio * 0.72, raio * 0.52, casca, 7)
		lenho.ramo(p1, p2, raio * 0.52, raio * 0.28, casca, 6)
		lenho.ramo(p2, p3, raio * 0.28, 0.035, casca, 5)
		# massas penduradas SOB a pernada: copa chata, não bola.
		var massas := 4 if simples else 7
		for j in range(massas):
			var t := 0.22 + 0.72 * (j + 1) / (massas + 1)
			var centro := inicio.lerp(p3, t) - Vector3.UP * r.randf_range(0.10, 0.30)
			_massa_foliar(folhas, sombra, r, centro, r.randf_range(0.80, 1.05),
				16 if simples else 19, 0.46, 0.60, verde, 0.55, 0.62)
		# galhos secundários quase horizontais, com massa na ponta.
		for j in range(2 if simples else 3):
			var base2 := inicio.lerp(p3, 0.50 + j * 0.17)
			var dir2 := (radial * 0.55 + lateral * (1.0 if j % 2 == 0 else -1.0)).normalized()
			var fim2 := base2 + dir2 * r.randf_range(0.85, 1.40) + Vector3.UP * r.randf_range(-0.10, 0.28)
			lenho.ramo(base2, fim2, raio * 0.18, 0.025, casca, 5)
			_massa_foliar(folhas, sombra, r, fim2 - Vector3.UP * 0.15,
				r.randf_range(0.70, 0.90), 14 if simples else 17, 0.46, 0.58, verde, 0.60, 0.62)
	# miolo alto: o tronco continua como líder e sustenta as massas do topo chato.
	var topo_tronco := pontos[pontos.size() - 1]
	var lider := topo_tronco + Vector3(0.0, altura * 0.36, 0.0)
	lenho.ramo(topo_tronco, lider, raio * 0.58, 0.055, casca, 7)
	for j in range(3):
		var a := TAU * j / 3.0 + r.randf_range(-0.25, 0.25)
		var fim := lider + Vector3(cos(a), 0.0, sin(a)) * alcance * 0.45 \
			+ Vector3.UP * r.randf_range(-0.15, 0.30)
		lenho.ramo(lider, fim, raio * 0.24, 0.022, casca, 5)
		_massa_foliar(folhas, sombra, r, fim, r.randf_range(0.75, 0.95),
			14 if simples else 17, 0.46, 0.58, verde, 0.35, 0.65)
		var meio := lider.lerp(fim, 0.60)
		_massa_foliar(folhas, sombra, r, meio, r.randf_range(0.55, 0.75),
			12 if simples else 15, 0.46, 0.56, verde, 0.50, 0.65)
	# coluna do líder: fecha o vão entre as pernadas e o topo chato.
	for j in range(2 if simples else 3):
		var t := 0.35 + 0.22 * j
		var centro := topo_tronco.lerp(lider, t) + Vector3(0.0, 0.0, 0.0)
		_massa_foliar(folhas, sombra, r, centro, r.randf_range(0.80, 1.00),
			14 if simples else 16, 0.46, 0.58, verde, 0.45, 0.62)
	# topo chato: massas no mesmo plano, cobrindo o miolo da copa.
	var topo := 3 if simples else 7
	for j in range(topo):
		var a := TAU * j / topo + r.randf_range(-0.30, 0.30)
		var rr := alcance * r.randf_range(0.12, 0.72)
		var centro := Vector3(cos(a) * rr, altura - r.randf_range(1.15, 1.55), sin(a) * rr)
		_massa_foliar(folhas, sombra, r, centro, r.randf_range(0.90, 1.15),
			14 if simples else 18, 0.46, 0.60, verde, 0.35, 0.62)
	return {"madeira": lenho.malha(), "folhas": folhas.malha(), "sombra": sombra.malha()}


## EMERGENTE: tronco alto e limpo (sem galho abaixo de ~9 m) e copa pequena
## acima de ~10,5 m. É o porte que quebra a linha do teto da mata (~12 m).
static func emergente(semente: int) -> Dictionary:
	var r := _rng(semente)
	var lenho := Oficina.new()
	var folhas := Oficina.new()
	var sombra := Oficina.new()
	var casca := Color("#70543a")
	var verde := Color("#63b03e").lerp(Color("#7cc04d"), r.randf())
	var altura := r.randf_range(13.0, 14.8)
	var raio := r.randf_range(0.28, 0.34)
	# tronco alto, quase reto; nenhum galho abaixo de ~10 m.
	var pontos: Array[Vector3] = [Vector3.ZERO]
	for i in range(1, 12):
		var t := i / 11.0
		pontos.append(Vector3(sin(t * 2.3 + semente) * 0.18, altura * 0.96 * t,
			cos(t * 1.8 + semente) * 0.14))
		lenho.ramo(pontos[i - 1], pontos[i], raio * (1.0 - (i - 1) * 0.075),
			raio * (1.0 - i * 0.075), casca, 9)
	var topo := pontos[pontos.size() - 1]
	# copa pequena e alta, só no terço de cima.
	for i in range(5):
		var a := TAU * i / 5.0 + r.randf_range(-0.25, 0.25)
		var radial := Vector3(cos(a), 0.0, sin(a))
		var base := Vector3(0.0, lerpf(10.8, altura - 1.8, i / 4.0), 0.0)
		var fim := base + radial * r.randf_range(1.55, 1.85) \
			+ Vector3.UP * r.randf_range(0.55, 0.95)
		lenho.ramo(base, fim, raio * 0.30, 0.030, casca, 5)
		_massa_foliar(folhas, sombra, r, fim + Vector3.UP * 0.10,
			r.randf_range(0.65, 0.85), 20, 0.30, 0.40, verde, 0.15)
		_massa_foliar(folhas, sombra, r, base.lerp(fim, 0.55),
			r.randf_range(0.52, 0.70), 15, 0.30, 0.40, verde, 0.25)
		# um raminho lateral por galho: a copa não fica em estrela.
		var a2 := a + (0.7 if i % 2 == 0 else -0.7)
		var meio := base.lerp(fim, 0.55)
		var fim2 := meio + Vector3(cos(a2), 0.35, sin(a2)) * r.randf_range(0.55, 0.85)
		lenho.ramo(meio, fim2, raio * 0.16, 0.022, casca, 4)
		_massa_foliar(folhas, sombra, r, fim2, r.randf_range(0.50, 0.70),
			16, 0.30, 0.40, verde, 0.20)
	# tufo do topo fecha a silhueta alta; fica abaixo da fatia de 15 m da câmera.
	for j in range(3):
		var a := TAU * j / 3.0 + r.randf()
		var centro := topo + Vector3(cos(a) * 0.55, -0.25, sin(a) * 0.55)
		_massa_foliar(folhas, sombra, r, centro, r.randf_range(0.70, 0.90),
			18, 0.30, 0.40, verde, 0.10)
	return {"madeira": lenho.malha(), "folhas": folhas.malha(), "sombra": sombra.malha()}


## ARVORETA: porte baixo, 2–3 hastes finas inclinadas, copa arejada e pequena.
## Preenche o estrato médio sem competir com a mata alta.
static func arvoreta(semente: int) -> Dictionary:
	var r := _rng(semente)
	var lenho := Oficina.new()
	var folhas := Oficina.new()
	var sombra := Oficina.new()
	var casca := Color("#6b5338")
	var verde := Color("#3f9440").lerp(Color("#57a94a"), r.randf())
	var altura := r.randf_range(4.0, 6.2)
	var raio := r.randf_range(0.09, 0.12)
	var n_hastes := r.randi_range(2, 3)
	for h in range(n_hastes):
		var a := TAU * h / n_hastes + r.randf_range(-0.5, 0.5)
		var radial := Vector3(cos(a), 0.0, sin(a))
		var incl := r.randf_range(0.08, 0.15)
		var base := radial * r.randf_range(0.05, 0.16)
		var comp := altura * r.randf_range(0.82, 1.0)
		var topo := base + (radial * sin(incl) + Vector3.UP * cos(incl)) * comp
		var pontos: Array[Vector3] = [base]
		for i in range(1, 6):
			var t := i / 5.0
			var p := base.lerp(topo, t) + Vector3(sin(t * 2.4 + h) * 0.05, 0.0,
				cos(t * 1.9 + h) * 0.05)
			pontos.append(p)
			lenho.ramo(pontos[i - 1], p, raio * (1.0 - (i - 1) * 0.12),
				raio * (1.0 - i * 0.12), casca, 5)
		# quatro raminhos finos no terço de cima, com massas pequenas e separadas.
		for j in range(4):
			var base2 := base.lerp(topo, 0.42 + j * 0.15)
			var a2 := a + (1.1 if j % 2 == 0 else -1.1)
			var fim := base2 + Vector3(cos(a2) * 0.48, 0.35, sin(a2) * 0.48) \
				* r.randf_range(0.9, 1.15)
			lenho.ramo(base2, fim, raio * 0.35, 0.018, casca, 4)
			_massa_foliar(folhas, sombra, r, fim, r.randf_range(0.44, 0.55),
				16, 0.24, 0.32, verde, 0.20)
		_massa_foliar(folhas, sombra, r, topo + Vector3.UP * 0.04,
			r.randf_range(0.50, 0.64), 20, 0.24, 0.32, verde, 0.10)
		_massa_foliar(folhas, sombra, r, base.lerp(topo, 0.62),
			r.randf_range(0.42, 0.53), 14, 0.24, 0.32, verde, 0.25)
	return {"madeira": lenho.malha(), "folhas": folhas.malha(), "sombra": sombra.malha()}


## PALMEIRA: estipe único com anéis e um leque caído de 9–11 folhas longas
## (ráquis fina + folíolos pareados). O topo é uma fonte, não uma copa redonda.
static func palmeira(semente: int) -> Dictionary:
	var r := _rng(semente)
	var lenho := Oficina.new()
	var folhas := Oficina.new()
	var sombra := Oficina.new()
	var casca := Color("#7a6748")
	var verde := Color("#3f9a3c").lerp(Color("#2f8a46"), r.randf())
	var altura := r.randf_range(6.5, 9.0)
	var raio := r.randf_range(0.10, 0.13)
	var topo := Vector3(r.randf_range(-0.35, 0.35), altura, r.randf_range(-0.30, 0.30))
	var pontos: Array[Vector3] = [Vector3.ZERO]
	for i in range(1, 9):
		var t := i / 8.0
		pontos.append(Vector3(topo.x * t * t + sin(t * 3.0 + semente) * 0.05, altura * t,
			topo.z * t * t + cos(t * 2.2 + semente) * 0.04))
		lenho.ramo(pontos[i - 1], pontos[i], raio * (1.0 - (i - 1) * 0.06),
			raio * (1.0 - i * 0.06), casca, 8)
	# anéis do estipe: discos curtos e um pouco mais largos.
	for i in range(1, 8):
		var p := pontos[i]
		lenho.ramo(p + Vector3.UP * 0.035, p - Vector3.UP * 0.035, raio * 1.15,
			raio * 1.15, casca.darkened(0.20), 8)
	var n_folhas := r.randi_range(9, 11)
	for i in range(n_folhas):
		var a := TAU * i / n_folhas + r.randf_range(-0.14, 0.14)
		var radial := Vector3(cos(a), 0.0, sin(a))
		var lateral := Vector3(-sin(a), 0.0, cos(a))
		var comp := r.randf_range(2.0, 2.8)
		var sobe := r.randf_range(0.35, 0.60)
		var caida := r.randf_range(1.15, 1.65)
		var inicio := topo + Vector3(0.0, 0.06, 0.0)
		var inicio_folhas := folhas.vertices.size()
		var anterior := inicio
		var n_seg := 14
		for j in range(1, n_seg + 1):
			var t := j / float(n_seg)
			var h := sin(t * PI * 0.78) * sobe - t * t * caida
			var p := inicio + radial * (comp * t * 0.95) + Vector3.UP * h
			# ráquis fina em fita de dois triângulos.
			var lado := lateral * (0.030 * (1.0 - 0.55 * t))
			folhas.tri(anterior - lado, p - lado, p + lado, Color("#5c7a3a"))
			folhas.tri(anterior - lado, p + lado, anterior + lado, Color("#5c7a3a"))
			# folíolos pareados, como a samambaia em escala maior.
			var tam := sin(t * PI) * 0.42 + 0.16
			for sinal in [-1.0, 1.0]:
				var dest: Vector3 = p + lateral * float(sinal) * tam * 1.35 \
					- Vector3.UP * tam * 0.35 + radial * 0.05
				folhas.folha(p, dest, tam * 0.24,
					verde.lightened(0.06 + 0.10 * sin(t * PI)), 0.012)
			anterior = p
		_proxy_folhas(sombra, folhas, inicio_folhas)
	return {"madeira": lenho.malha(), "folhas": folhas.malha(), "sombra": sombra.malha()}


static func samambaia(semente: int) -> ArrayMesh:
	var r := _rng(semente)
	var o := Oficina.new()
	for i in range(8):
		var ang := TAU * i / 8.0 + r.randf_range(-0.18, 0.18)
		var radial := Vector3(cos(ang), 0.0, sin(ang))
		var lateral := Vector3(-sin(ang), 0.0, cos(ang))
		var comprimento := r.randf_range(0.8, 1.3)
		var anterior := Vector3(0.0, 0.06, 0.0)
		for j in range(1, 11):
			var t := j / 10.0
			var p := radial * comprimento * t + Vector3.UP * (0.07 + sin(t * 2.3) * comprimento * 0.55)
			# Ráquis fina em fita de 2 triângulos: o volume vem dos folíolos.
			var lado_haste := lateral * (0.007 * (1.05 - t))
			o.tri(anterior - lado_haste, p - lado_haste, p + lado_haste, Color("#5c9a3c"))
			o.tri(anterior - lado_haste, p + lado_haste, anterior + lado_haste, Color("#5c9a3c"))
			var tamanho := sin(t * PI) * comprimento * 0.25 + 0.025
			for lado in [-1.0, 1.0]:
				var dest: Vector3 = p + lateral * lado * tamanho + radial * 0.10 - Vector3.UP * tamanho * 0.13
				o.folha(p, dest, tamanho * 0.16, Color("#3f9a3a").lightened(t * 0.13), 0.015)
			anterior = p
	return o.malha()


static func sub_bosque(semente: int) -> ArrayMesh:
	var r := _rng(semente)
	var o := Oficina.new()
	for i in range(7):
		var a := TAU * i / 7.0 + r.randf_range(-0.3, 0.3)
		var altura := r.randf_range(0.45, 1.2)
		var p := Vector3(cos(a) * 0.15, altura * 0.72, sin(a) * 0.15)
		o.ramo(Vector3.ZERO, p, 0.012, 0.005, Color("#5f7a3c"), 3)
		o.folha(p * 0.55, p + Vector3(cos(a) * 0.53, altura * 0.2, sin(a) * 0.53),
			0.14, Color("#2c8a50").lightened(r.randf_range(0.0, 0.12)), 0.06)
		o.folha(p * 0.8, p + Vector3(-sin(a) * 0.4, -0.1, cos(a) * 0.4),
			0.12, Color("#3a8f4a"), 0.04)
	return o.malha()


static func capim(semente: int) -> ArrayMesh:
	var r := _rng(semente)
	var o := Oficina.new()
	for i in range(11):
		var a := r.randf_range(0.0, TAU)
		var p := Vector3(r.randf_range(-0.18, 0.18), 0.015, r.randf_range(-0.18, 0.18))
		var h := r.randf_range(0.15, 0.42)
		o.folha(p, p + Vector3(cos(a) * h * 0.65, h, sin(a) * h * 0.65),
			0.022, Color("#8fae48").lerp(Color("#4f8a36"), r.randf()), 0.01)
	return o.malha()


static func rocha(semente: int) -> ArrayMesh:
	var r := _rng(semente)
	var o := Oficina.new()
	var aneis: Array[PackedVector3Array] = []
	for j in range(3):
		var anel := PackedVector3Array()
		for i in range(8):
			var a := TAU * i / 8.0
			var raio := r.randf_range(0.75, 1.04) * (0.68 if j == 2 else 1.0)
			anel.append(Vector3(cos(a) * raio, j * 0.33 + r.randf_range(-0.07, 0.07), sin(a) * raio * 0.72))
		aneis.append(anel)
	for i in range(8):
		var n := (i + 1) % 8
		for j in range(2):
			var cor := Color("#7f8077").lerp(Color("#8f8c80"), r.randf() * 0.5)
			if j == 1 and i % 3 != 0:
				cor = cor.lerp(Color("#4f9a3c"), 0.40)
			o.tri(aneis[j][i], aneis[j + 1][i], aneis[j + 1][n], cor)
			o.tri(aneis[j][i], aneis[j + 1][n], aneis[j][n], cor)
		o.tri(aneis[2][i], Vector3(0.05, 0.78, 0.0), aneis[2][n], Color("#87897d"))
	return o.malha()


static func tronco(semente: int) -> ArrayMesh:
	var r := _rng(semente)
	var o := Oficina.new()
	var fim := Vector3(3.7, 0.22, 0.14)
	o.ramo(Vector3(0.0, 0.24, 0.0), fim, 0.27, 0.19, Color("#5e4630"), 11)
	# Cerne claro nos cortes e lascas, musgo geométrico na face de cima.
	o.ramo(fim, fim + Vector3(0.014, 0.0, 0.0), 0.154, 0.15, Color("#c4a477"), 11)
	for i in range(4):
		var p := Vector3(0.6 + i * 0.72, 0.35, 0.04)
		o.ramo(p, p + Vector3(0.22, r.randf_range(0.3, 0.6), -0.31), 0.07, 0.017, Color("#6a5036"), 5)
	for i in range(24):
		var p := Vector3(r.randf_range(0.1, 3.5), 0.49, r.randf_range(-0.09, 0.12))
		o.folha(p, p + Vector3(0.19, 0.015, 0.07), 0.08, Color("#5aa23e"), 0.01)
	return o.malha()
