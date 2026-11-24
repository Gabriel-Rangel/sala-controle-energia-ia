# -*- coding: utf-8 -*-
"""Modelo da Atlântica Energia (empresa fictícia): ativos, tags SCADA e física simplificada do cenário
"onda de calor". Compartilhado pelo gerador de histórico (data/gen_master.py) e pelo simulador ao vivo
(backend do app, que publica via Zerobus). Sem dependências além de numpy.

Convenção de tempo: `p` = progresso do cenário ao vivo (0 = antes do evento, 1 = pico do evento).
`pre` = pré-tendência histórica (0 há 7 dias → 1 agora), usada só no histórico.
"""
from __future__ import annotations
import math, hashlib
from dataclasses import dataclass, field

# ------------------------------------------------------------------ instalações
INSTALACOES = [
    # id, nome, tipo, segmento, municipio, lat, lon, capacidade, unidade
    ("CAMPO-SUL", "Campo Sul", "CAMPO", "Upstream", "Carmópolis-like (fictício)", -22.95, -42.55, 32000, "boe/d"),
    ("CAMPO-LESTE", "Campo Leste", "CAMPO", "Upstream", "Litoral Leste (fictício)", -22.70, -41.90, 26000, "boe/d"),
    ("CAMPO-NORTE", "Campo Norte", "CAMPO", "Upstream", "Planície Norte (fictício)", -21.75, -41.30, 37000, "boe/d"),
    ("ECOMP-NORTE", "ECOMP Norte", "ECOMP", "Midstream", "Planície Norte (fictício)", -21.90, -41.60, 6.5, "MMm³/d"),
    ("ECOMP-SUL", "ECOMP Sul", "ECOMP", "Midstream", "Baixada Sul (fictício)", -22.80, -42.30, 5.0, "MMm³/d"),
    ("UTE-ATL", "UTE Atlântica", "UTE", "Geração", "Baixada Sul (fictício)", -22.85, -42.95, 400, "MW"),
    ("SE-BARRA", "SE Barra", "SUBESTACAO", "Distribuição", "Zona Oeste (fictício)", -23.00, -43.36, 180, "MVA"),
    ("SE-CENTRO", "SE Centro", "SUBESTACAO", "Distribuição", "Centro (fictício)", -22.90, -43.18, 150, "MVA"),
    ("SE-NITEROI", "SE Niterói", "SUBESTACAO", "Distribuição", "Leste Metropolitano (fictício)", -22.88, -43.10, 120, "MVA"),
    ("SE-LAGOS", "SE Lagos", "SUBESTACAO", "Distribuição", "Região dos Lagos (fictício)", -22.88, -42.02, 100, "MVA"),
]

FLUXOS_INSTALACAO = [  # origem, destino, tipo, capacidade
    ("CAMPO-SUL", "ECOMP-SUL", "gas", 2.2), ("CAMPO-LESTE", "ECOMP-SUL", "gas", 1.8),
    ("CAMPO-NORTE", "ECOMP-NORTE", "gas", 2.6), ("ECOMP-NORTE", "UTE-ATL", "gas", 1.4),
    ("ECOMP-SUL", "UTE-ATL", "gas", 2.6), ("UTE-ATL", "SE-BARRA", "energia", 180),
    ("UTE-ATL", "SE-CENTRO", "energia", 150), ("UTE-ATL", "SE-NITEROI", "energia", 120),
    ("UTE-ATL", "SE-LAGOS", "energia", 100),
]

# ------------------------------------------------------------------ equipamentos
# id, classe, instalacao, fabricante, modelo, ano, criticidade, potencia_nominal
EQUIPAMENTOS = []
for i in range(1, 13):
    campo = "CAMPO-SUL" if i <= 4 else ("CAMPO-LESTE" if i <= 8 else "CAMPO-NORTE")
    if i == 7:
        campo = "CAMPO-SUL"   # BCS-P07 é do Campo Sul (herói)
    if i == 4:
        campo = "CAMPO-LESTE"
    EQUIPAMENTOS.append((f"BCS-P{i:02d}", "BCS", campo, "Petrolift", "ESP-562 / 220 HP", 2017 + i % 6,
                         "A" if i == 7 else "B", 0.16))
for eid, inst, crit in [("C-101", "ECOMP-NORTE", "A"), ("C-102", "ECOMP-NORTE", "B"),
                        ("C-201", "ECOMP-SUL", "A"), ("C-202", "ECOMP-SUL", "B")]:
    EQUIPAMENTOS.append((eid, "COMPRESSOR", inst, "Turbomaq", "TC-3600", 2014 if inst == "ECOMP-NORTE" else 2016, crit, 7.5))
for eid in ["TG-01", "TG-02"]:
    EQUIPAMENTOS.append((eid, "TURBINA_GAS", "UTE-ATL", "Ventura Power", "VP-200F", 2012, "A", 200))
_TR_SE = {"TR-01": "SE-CENTRO", "TR-02": "SE-CENTRO", "TR-03": "SE-NITEROI", "TR-04": "SE-NITEROI",
          "TR-05": "SE-LAGOS", "TR-06": "SE-LAGOS", "TR-07": "SE-BARRA", "TR-08": "SE-BARRA"}
for eid, se in _TR_SE.items():
    EQUIPAMENTOS.append((eid, "TRANSFORMADOR", se, "Eletrofase", "TP-138/13,8 kV 60 MVA", 2009 + int(eid[-1]), "A" if eid == "TR-07" else "B", 60))

NOMES_CLASSE = {"BCS": "Bomba BCS", "COMPRESSOR": "Compressor", "TURBINA_GAS": "Turbina a gás", "TRANSFORMADOR": "Transformador"}
HEROIS = {"BCS-P07", "C-201", "TG-01", "TR-07"}

FLUXOS_EQUIPAMENTO = [  # quem alimenta quem (cascata física)
    ("BCS-P07", "C-201", "gas"), ("BCS-P03", "C-201", "gas"), ("BCS-P01", "C-202", "gas"),
    ("C-201", "TG-01", "gas"), ("C-202", "TG-02", "gas"), ("C-101", "TG-02", "gas"), ("C-102", "TG-01", "gas"),
    ("TG-01", "TR-07", "energia"), ("TG-01", "TR-08", "energia"), ("TG-01", "TR-01", "energia"),
    ("TG-02", "TR-03", "energia"), ("TG-02", "TR-05", "energia"), ("TG-02", "TR-02", "energia"),
    ("TG-02", "TR-04", "energia"), ("TG-02", "TR-06", "energia"),
]

# ------------------------------------------------------------------ componentes e tags por classe
# componente(posicao_3d, nome, tipo, material_id or None)
# tag: (posicao_3d, sigla, grandeza, unidade, nominal, alarme, trip, direcao, ruido_rel)
COMP = {
    "BCS": [("cabeca_poco", "Cabeça do poço", "Estrutura", None), ("revestimento", "Revestimento", "Estrutura", None),
            ("cabo", "Cabo de potência", "Elétrico", "200310"), ("bomba", "Bomba centrífuga (estágios)", "Rotativo", "200301"),
            ("separador_gas", "Separador de gás", "Rotativo", "200302"), ("protetor", "Protetor/selo", "Vedação", "200303"),
            ("motor", "Motor elétrico de fundo", "Elétrico", "200304"), ("sensor_fundo", "Sensor de fundo", "Instrumento", "200305")],
    "COMPRESSOR": [("skid", "Skid e tubulação", "Estrutura", None), ("motor", "Motor elétrico 7,5 MW", "Elétrico", "100060"),
                   ("acoplamento", "Acoplamento flexível", "Transmissão", "100052"), ("mancal_la", "Mancal radial LA", "Mancal", "100041"),
                   ("carcaca", "Carcaça / rotor", "Rotativo", None), ("mancal_loa", "Mancal radial LOA", "Mancal", "100041"),
                   ("mancal_axial", "Mancal axial", "Mancal", "100042"), ("selo_seco", "Selo seco tandem", "Vedação", "100045"),
                   ("anti_surge", "Válvula anti-surge", "Válvula", "100070"), ("resfriador", "Resfriador de gás", "Trocador", None)],
    "TURBINA_GAS": [("skid_gas", "Skid de gás combustível", "Estrutura", None), ("entrada_ar", "Casa de filtros / entrada de ar", "Estrutura", "300110"),
                    ("compressor_axial", "Compressor axial", "Rotativo", None), ("camara_combustao", "Câmara de combustão", "Combustão", "300120"),
                    ("turbina", "Turbina de potência", "Rotativo", None), ("exaustao", "Duto de exaustão", "Estrutura", None),
                    ("mancal_1", "Mancal nº 1", "Mancal", "300130"), ("mancal_2", "Mancal nº 2", "Mancal", "300130"),
                    ("gerador", "Gerador síncrono", "Elétrico", None)],
    "TRANSFORMADOR": [("tanque", "Tanque principal / parte ativa", "Estrutura", None), ("bucha_at", "Buchas AT 138 kV", "Isolação", "400210"),
                      ("bucha_bt", "Buchas BT 13,8 kV", "Isolação", "400211"), ("oltc", "Comutador sob carga (OLTC)", "Comutação", "400220"),
                      ("radiador", "Radiadores", "Resfriamento", None), ("ventiladores", "Ventiladores", "Resfriamento", "400230"),
                      ("conservador", "Tanque conservador", "Estrutura", None), ("buchholz", "Relé Buchholz", "Proteção", "400240")],
}

TAGS = {
    "BCS": [("cabeca_poco", "PRES", "Pressão de cabeça", "bar", 18, 26, 30, "alto", .03),
            ("cabeca_poco", "VAZ", "Vazão do poço", "bbl/d", 2600, 1900, 1400, "baixo", .03),
            ("cabo", "ISOL", "Isolação do cabo", "MΩ", 1500, 500, 100, "baixo", .02),
            ("bomba", "PDESC", "Pressão de descarga", "bar", 210, 240, 255, "alto", .02),
            ("bomba", "VIB", "Vibração da bomba", "mm/s", 2.0, 5.0, 8.0, "alto", .08),
            ("separador_gas", "FGAS", "Fração de gás", "%", 12, 25, 35, "alto", .05),
            ("protetor", "TEMP", "Temperatura do protetor", "°C", 98, 125, 140, "alto", .02),
            ("motor", "CORR", "Corrente do motor", "A", 92, 110, 125, "alto", .03),
            ("motor", "TEMP", "Temperatura do motor", "°C", 121, 150, 165, "alto", .02),
            ("motor", "VIB", "Vibração do motor", "mm/s", 1.8, 5.0, 8.0, "alto", .08),
            ("sensor_fundo", "PINT", "Pressão de intake", "bar", 85, 60, 45, "baixo", .02),
            ("sensor_fundo", "TINT", "Temperatura de intake", "°C", 92, 110, 120, "alto", .01)],
    "COMPRESSOR": [("skid", "VAZAO", "Vazão de gás", "MMm³/d", 2.3, 1.7, 1.3, "baixo", .02),
                   ("motor", "CORR", "Corrente do motor", "A", 410, 520, 580, "alto", .02),
                   ("motor", "TEMP", "Temperatura do enrolamento", "°C", 86, 120, 135, "alto", .015),
                   ("acoplamento", "VIB", "Vibração do acoplamento", "mm/s", 1.8, 6.0, 9.0, "alto", .06),
                   ("mancal_la", "VIB", "Vibração mancal LA", "mm/s", 2.1, 6.0, 9.0, "alto", .06),
                   ("mancal_la", "TEMP", "Temperatura mancal LA", "°C", 78, 95, 105, "alto", .01),
                   ("carcaca", "PDESC", "Pressão de descarga", "bar", 98, 108, 112, "alto", .01),
                   ("carcaca", "PSUC", "Pressão de sucção", "bar", 52, 44, 40, "baixo", .01),
                   ("mancal_loa", "VIB", "Vibração mancal LOA", "mm/s", 2.3, 6.0, 9.0, "alto", .06),
                   ("mancal_loa", "TEMP", "Temperatura mancal LOA", "°C", 80, 95, 105, "alto", .01),
                   ("mancal_axial", "DESL", "Deslocamento axial", "µm", 120, 300, 400, "alto", .04),
                   ("selo_seco", "VAZ", "Vazamento primário do selo", "Nm³/h", 1.2, 3.0, 4.5, "alto", .05),
                   ("anti_surge", "ABERT", "Abertura da anti-surge", "%", 8, 40, 70, "alto", .1),
                   ("resfriador", "TEMP", "Temperatura de saída do gás", "°C", 42, 55, 62, "alto", .015)],
    "TURBINA_GAS": [("skid_gas", "PRES", "Pressão do gás combustível", "bar", 28.0, 24.5, 22.0, "baixo", .008),
                    ("entrada_ar", "DP", "Perda de carga do filtro", "mbar", 6.0, 10, 12, "alto", .03),
                    ("compressor_axial", "PDESC", "Pressão de descarga do compressor", "bar", 18.5, 21, 22, "alto", .01),
                    ("camara_combustao", "SPREAD", "Spread de temperatura", "°C", 18, 35, 50, "alto", .06),
                    ("turbina", "ROT", "Rotação", "rpm", 3600, 3700, 3780, "alto", .001),
                    ("exaustao", "EGT", "Temperatura de exaustão", "°C", 562, 590, 610, "alto", .005),
                    ("mancal_1", "VIB", "Vibração mancal 1", "mm/s", 2.4, 7.1, 11, "alto", .06),
                    ("mancal_1", "TEMP", "Temperatura mancal 1", "°C", 82, 105, 115, "alto", .01),
                    ("mancal_2", "VIB", "Vibração mancal 2", "mm/s", 2.6, 7.1, 11, "alto", .06),
                    ("mancal_2", "TEMP", "Temperatura mancal 2", "°C", 84, 105, 115, "alto", .01),
                    ("gerador", "MW", "Potência ativa", "MW", 198, None, None, "alto", .004),
                    ("gerador", "TEST", "Temperatura do estator", "°C", 96, 130, 140, "alto", .01)],
    "TRANSFORMADOR": [("tanque", "CARG", "Carregamento", "%", 82, 95, 110, "alto", .01),
                      ("tanque", "TOLEO", "Temperatura do óleo (topo)", "°C", 76, 90, 105, "alto", .01),
                      ("tanque", "H2", "Hidrogênio dissolvido (DGA)", "ppm", 85, 150, 1000, "alto", .03),
                      ("tanque", "C2H2", "Acetileno dissolvido (DGA)", "ppm", 0.4, 1.0, 5.0, "alto", .05),
                      ("bucha_at", "FP", "Fator de potência da bucha", "%", 0.42, 0.7, 1.0, "alto", .02),
                      ("bucha_bt", "TEMP", "Temperatura da bucha BT", "°C", 64, 90, 105, "alto", .01),
                      ("oltc", "TAP", "Posição do tap", "-", 9, None, None, "alto", 0),
                      ("radiador", "TSAI", "Temperatura do óleo na saída", "°C", 62, 80, 95, "alto", .01),
                      ("ventiladores", "CORR", "Corrente dos ventiladores", "A", 18, 30, 36, "alto", .03),
                      ("conservador", "NIVEL", "Nível de óleo", "%", 68, 40, 25, "baixo", .005),
                      ("buchholz", "GAS", "Gás acumulado (Buchholz)", "ml", 0.0, 50, 100, "alto", 0)],
}

INST_DE = {e[0]: e[2] for e in EQUIPAMENTOS}
CLASSE_DE = {e[0]: e[1] for e in EQUIPAMENTOS}


@dataclass
class Tag:
    tag_id: str
    equipamento_id: str
    componente_id: str
    posicao_3d: str
    sigla: str
    grandeza: str
    unidade: str
    nominal: float
    alarme: float | None
    trip: float | None
    direcao: str
    ruido: float
    historian_ref: str = ""


def componente_id(eid: str, pos: str) -> str:
    return f"{eid}.{pos.upper()}"


def all_tags() -> list[Tag]:
    out = []
    for eid, cls, inst, *_ in EQUIPAMENTOS:
        for pos, sig, gr, un, nom, al, tr, dr, rz in TAGS[cls]:
            tid = f"{inst}.{eid}.{sig}.{pos.upper()}"
            # pequena variação de baseline por equipamento (determinística)
            h = int(hashlib.md5(tid.encode()).hexdigest()[:6], 16) / 0xFFFFFF
            nom2 = nom * (1 + (h - .5) * .06) if nom else nom
            if sig == "MW":
                nom2 = 198.0 if eid == "TG-01" else 176.0
            if sig in ("TAP",):
                nom2 = nom
            out.append(Tag(tid, eid, componente_id(eid, pos), pos, sig, gr, un, round(nom2, 4), al, tr, dr, rz,
                           f"\\\\PI-ATL\\{inst}\\{eid}.{sig}.{pos}"))
    return out


# ------------------------------------------------------------------ física do cenário
def _lerp(a, b, x):
    return a + (b - a) * x


def scenario_value(tag: Tag, p: float, pre: float = 1.0) -> float:
    """Valor 'sem ruído' de um tag dado o progresso do cenário p (0..1) e a pré-tendência pre (0..1)."""
    e, s, pos, v = tag.equipamento_id, tag.sigla, tag.posicao_3d, tag.nominal
    p = max(0.0, min(1.0, p))
    # ---- C-201: degradação de mancal LOA + selo seco (já vinha subindo nos últimos dias)
    if e == "C-201":
        if s == "VIB" and pos == "mancal_loa":
            return _lerp(2.3, 5.2, pre ** 1.6) if p == 0 else _lerp(5.2, 6.9, p)
        if s == "TEMP" and pos == "mancal_loa":
            return _lerp(80, 88, pre ** 1.6) + 9.0 * p
        if s == "VIB" and pos in ("mancal_la", "acoplamento"):
            return v * (1 + .5 * pre ** 2) + 1.6 * p
        if s == "VAZ" and pos == "selo_seco":
            return _lerp(1.2, 2.2, pre ** 1.4) + 1.5 * p
        if s == "PDESC":
            return v - 7.5 * p
        if s == "VAZAO":
            return v - 0.55 * p
        if s == "ABERT":
            return v + 26 * p
        if s == "CORR" and pos == "motor":
            return v * (1 + .06 * p)
    # ---- ECOMP-SUL C-202 compensa parcialmente (carga sobe)
    if e == "C-202" and s in ("CORR", "VAZAO"):
        return v * (1 + .07 * p)
    # ---- TG-01: pressão de gás cai → derate
    if e == "TG-01":
        if s == "PRES" and pos == "skid_gas":
            return v - 3.9 * p
        if s == "MW":
            return 198.0 - 16.0 * p
        if s == "EGT":
            return v + 9 * p
        if s == "SPREAD":
            return v + 14 * p
    if e == "TG-02" and s == "MW":
        return v + 6 * p   # despachado ao máximo
    # ---- TR-07: onda de calor
    if e == "TR-07":
        if s == "CARG":
            return _lerp(80, 88, pre) + 10.2 * p
        if s == "TOLEO":
            return _lerp(74, 82, pre) + 11 * p
        if s == "H2":
            return _lerp(85, 128, pre ** 1.3) + 64 * p
        if s == "C2H2":
            return _lerp(0.4, 0.8, pre ** 1.3) + 0.85 * p
        if s in ("TSAI", "CORR", "TEMP"):
            return v * (1 + .2 * p)
        if s == "TAP":
            return 9 + round(3 * p)
    if e.startswith("TR-") and s in ("CARG", "TOLEO"):
        return v * (1 + .08 * p)     # calor afeta todos um pouco
    # ---- BCS-P07: precursor de falha (corrente oscila, temperatura sobe)
    if e == "BCS-P07":
        if s == "TEMP" and pos == "motor":
            return _lerp(121, 134, pre ** 1.5) + 12 * p
        if s == "VIB":
            return v * (1 + .9 * pre ** 2) + 2.2 * p
        if s == "VAZ":
            return v * (1 - .08 * pre - .12 * p)
        if s == "PINT":
            return v - 6 * pre - 9 * p
    return v


def oscillation(tag: Tag, t_sec: float, p: float) -> float:
    """Componentes periódicas determinísticas (ex.: corrente da BCS-P07 oscilando)."""
    if tag.equipamento_id == "BCS-P07" and tag.sigla == "CORR":
        amp = 4 + 14 * p
        return amp * math.sin(2 * math.pi * t_sec / 45.0)
    if tag.sigla in ("CARG", "MW") and not tag.equipamento_id == "TG-01":
        return 0.6 * math.sin(2 * math.pi * t_sec / 600.0)
    return 0.0


def severidade(tag: Tag, valor: float) -> int:
    al, tr = tag.alarme, tag.trip
    if al is None:
        return 0
    if tag.direcao == "alto":
        if tr is not None and valor >= tr:
            return 3
        if valor >= al:
            return 2
        if valor >= al - (al - tag.nominal) * 0.25:
            return 1
        return 0
    if tr is not None and valor <= tr:
        return 3
    if valor <= al:
        return 2
    if valor <= al + (tag.nominal - al) * 0.25:
        return 1
    return 0
