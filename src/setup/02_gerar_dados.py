# -*- coding: utf-8 -*-
"""Gera os dados da Atlântica Energia (fictícia) em Parquet: ativos (OT), engenharia (ET), SAP PM/MM (IT),
negócio (produção, despacho ONS, carga) e o histórico de telemetria de 7 dias (1 leitura/min).
Ancorado em `now` (re-rodar o job de setup antes de cada demonstração).
Uso (tarefa do job de setup): 02_gerar_dados.py --catalog <c> --schema <s>   |  local: --saida <pasta>
"""
import sys, os, math, hashlib, json
from datetime import datetime, timedelta, timezone
import numpy as np
import pandas as pd

from _comum import args, modelo

M = modelo()
A = args("saida")
OUT = A.saida or f"/Volumes/{A.catalog}/{A.schema}/landing/v1"
os.makedirs(OUT, exist_ok=True)
NOW = datetime.now(timezone.utc).replace(second=0, microsecond=0)
rng = np.random.default_rng(42)


def save(name, df):
    for c in df.columns:
        if str(df[c].dtype).startswith("datetime64"):
            df[c] = df[c].astype("datetime64[us, UTC]")
    df.to_parquet(os.path.join(OUT, f"{name}.parquet"), index=False)
    print(f"{name:24s} {len(df):>9,d} linhas")


def d(days):
    return (NOW - timedelta(days=days)).date()


# ------------------------------------------------------------------ OT / ativos
inst = pd.DataFrame(M.INSTALACOES, columns=["instalacao_id", "nome", "tipo", "segmento", "regiao", "lat", "lon",
                                            "capacidade", "unidade_capacidade"])
save("instalacao", inst)
save("fluxo_instalacao", pd.DataFrame(M.FLUXOS_INSTALACAO, columns=["origem_instalacao_id", "destino_instalacao_id",
                                                                   "tipo_fluxo", "capacidade"]))
eq = pd.DataFrame(M.EQUIPAMENTOS, columns=["equipamento_id", "classe", "instalacao_id", "fabricante", "modelo",
                                           "ano_instalacao", "criticidade", "potencia_nominal"])
eq.insert(1, "nome", [f"{M.NOMES_CLASSE[c]} {i}" for i, c in zip(eq.equipamento_id, eq.classe)])
eq["numero_sap"] = [f"10{abs(hash(i)) % 900000 + 100000:06d}" for i in eq.equipamento_id]
eq["numero_sap"] = [f"1{int(hashlib.md5(i.encode()).hexdigest()[:7], 16) % 9000000 + 1000000}" for i in eq.equipamento_id]
eq["status_operacional"] = "Em operação"
save("equipamento", eq)
save("fluxo_equipamento", pd.DataFrame(M.FLUXOS_EQUIPAMENTO, columns=["origem_equipamento_id", "destino_equipamento_id",
                                                                     "tipo_fluxo"]))
comp = []
for eid, cls, *_ in M.EQUIPAMENTOS:
    for pos, nome, tipo, mat in M.COMP[cls]:
        comp.append((M.componente_id(eid, pos), eid, nome, tipo, pos, mat))
comp = pd.DataFrame(comp, columns=["componente_id", "equipamento_id", "nome", "tipo", "posicao_3d", "material_id"])
save("componente", comp)

TAGS = M.all_tags()
tags = pd.DataFrame([dict(tag_id=t.tag_id, equipamento_id=t.equipamento_id, componente_id=t.componente_id,
                          grandeza=t.grandeza, sigla=t.sigla, unidade=t.unidade, valor_nominal=t.nominal,
                          limite_alarme=t.alarme, limite_trip=t.trip, direcao_limite=t.direcao,
                          ponto_historian=t.historian_ref) for t in TAGS])
save("tag_scada", tags)

# ------------------------------------------------------------------ telemetria histórica (7 d, 1/min)
mins = 7 * 24 * 60
ts = pd.date_range(NOW - timedelta(minutes=mins - 1), NOW, freq="1min", tz="UTC")
pre = np.linspace(0, 1, mins)
hour = ts.hour.values + ts.minute.values / 60.0
frames = []
for t in TAGS:
    base = np.array([M.scenario_value(t, 0.0, x) for x in pre[::60]])           # 1 ponto/h e interpola (rápido)
    base = np.interp(np.arange(mins), np.arange(0, mins, 60), base)
    day = 0.0
    if t.sigla in ("CARG", "TOLEO", "TSAI"):
        day = (0.07 * t.nominal) * np.sin((hour - 9) / 24 * 2 * np.pi)            # pico à tarde
    if t.sigla == "MW" and t.equipamento_id == "TG-02":
        day = 8 * np.sin((hour - 9) / 24 * 2 * np.pi)
    osc = np.array([M.oscillation(t, s, 0.0) for s in np.arange(mins) * 60.0])
    noise = rng.normal(0, max(abs(t.nominal) * t.ruido, 1e-6), mins) if t.ruido else 0
    val = base + day + osc + noise
    if t.sigla == "TAP":
        val = np.round(val)
    if t.sigla == "GAS":
        val = np.zeros(mins)
    frames.append(pd.DataFrame({"tag_id": t.tag_id, "equipamento_id": t.equipamento_id, "ts": ts,
                                "valor": np.round(val, 3)}))
hist = pd.concat(frames, ignore_index=True)
save("leitura_minuto", hist)

# ------------------------------------------------------------------ ET / documentos
DOCS = []
def doc(did, tipo, titulo, eid, pos, dias, resumo):
    DOCS.append((did, tipo, titulo, eid, M.componente_id(eid, pos) if pos else None, d(dias),
                 f"/Volumes/{A.catalog}/{A.schema}/documentos/{did}.pdf", resumo))
for eid, cls, inst_id, fab, mod, *_ in M.EQUIPAMENTOS:
    if cls == "COMPRESSOR":
        doc(f"DOC-{eid}-MAN", "Manual", f"Manual do fabricante {fab} {mod} — {eid}", eid, None, 3200,
            "Cap. 6 Mancais: vibração global acima de 6,0 mm/s (alarme) exige análise espectral; 9,0 mm/s = trip. "
            "Cap. 7 Selo seco tandem: vazamento primário acima de 3,0 Nm³/h indica desgaste das faces; programar troca "
            "em até 72 h. Troca do selo: 14 h de parada com equipe certificada nível 2.")
        doc(f"DOC-{eid}-PID", "P&ID", f"P&ID {inst_id} — trem de compressão {eid}", eid, None, 2800,
            "Sucção do coletor dos campos, descarga para o gasoduto da UTE Atlântica; anti-surge FV-2xx; selo seco com painel de gás de selagem.")
    if cls == "TURBINA_GAS":
        doc(f"DOC-{eid}-MAN", "Manual", f"Manual de operação {fab} {mod} — {eid}", eid, None, 4000,
            "Pressão mínima de gás combustível 24,5 bar; abaixo disso o controle reduz carga (derate) para proteger a combustão. "
            "Spread de temperatura acima de 35 °C indica queimador com problema.")
    if cls == "TRANSFORMADOR":
        doc(f"DOC-{eid}-MAN", "Manual", f"Manual {fab} {mod} — {eid}", eid, None, 5000,
            "Limites IEEE C57.104: H2 > 150 ppm e C2H2 > 1 ppm com tendência de alta = condição 2, investigar arco/descarga parcial. "
            "Carregamento acima de 95% com óleo acima de 90 °C reduz vida útil; avaliar transferência de carga.")
    if cls == "BCS":
        doc(f"DOC-{eid}-MAN", "Manual", f"Manual {fab} {mod} — {eid}", eid, None, 2500,
            "Oscilação de corrente acima de ±10 A com queda de pressão de intake indica gás livre ou desgaste de estágios. "
            "Temperatura de motor acima de 150 °C = alarme.")
doc("DOC-C-201-LAU", "Laudo", "Laudo de inspeção preditiva — C-201 (análise de vibração)", "C-201", "mancal_loa", 21,
    "Espectro do mancal LOA com picos em 1x e harmônicos e banda de folga; tendência de alta de 0,4 mm/s por dia. "
    "Recomendação: inspeção do mancal LOA e do selo seco na próxima janela; não ultrapassar 6,0 mm/s sem plano de ação.")
doc("DOC-C-201-SELO", "Procedimento", "Procedimento PR-MEC-118 — Troca do selo seco tandem TC-3600", "C-201", "selo_seco", 900,
    "Isolar e despressurizar o trem; purga com N2; remover cartucho; instalar selo seco novo (material 100045); teste de "
    "estanqueidade com gás de selagem; tempo padrão 14 h; exige técnico com certificação nível 2.")
doc("DOC-TR-07-LAU", "Laudo", "Laudo de cromatografia (DGA) — TR-07", "TR-07", "tanque", 12,
    "H2 128 ppm e C2H2 0,8 ppm, ambos em alta nas últimas 3 coletas. Recomendação: monitoramento online diário, "
    "limitar carregamento a 90% em dias de pico e programar inspeção interna.")
doc("DOC-TG-01-LAU", "Laudo", "Relatório de desempenho — TG-01", "TG-01", "skid_gas", 30,
    "Unidade sensível à pressão de suprimento de gás: cada 1 bar abaixo de 28 bar reduz cerca de 4 MW de capacidade.")
doc("DOC-BCS-P07-LAU", "Laudo", "Análise de desempenho — BCS-P07", "BCS-P07", "motor", 9,
    "Corrente com oscilação crescente e temperatura do motor 8 °C acima da média do campo; suspeita de gás livre "
    "na sucção. Recomendação: ajustar frequência e programar intervenção com sonda.")
save("documento", pd.DataFrame(DOCS, columns=["documento_id", "tipo_documento", "titulo", "equipamento_id",
                                               "componente_id", "data_emissao", "caminho_arquivo", "resumo"]))

# ------------------------------------------------------------------ IT / SAP MM
centros = pd.DataFrame([
    ("2100", "Base Norte", "Planície Norte (fictício)", "Base de manutenção", -21.80, -41.40),
    ("2300", "Base Macaé", "Macaé (fictício)", "Almoxarifado central", -22.37, -41.78),
    ("2400", "Base Itaboraí", "Itaboraí (fictício)", "Base de manutenção", -22.74, -42.86),
    ("2500", "Base Metropolitana", "Rio de Janeiro (fictício)", "Almoxarifado da distribuição", -22.90, -43.25),
], columns=["centro", "nome_centro", "cidade", "tipo_centro", "lat", "lon"])
save("centro_logistico", centros)
MATS = [
    ("100041", "Mancal radial bipartido TC-3600", "Mancais", "UN", "A", 60, 48000.0),
    ("100042", "Mancal axial de sapatas TC-3600", "Mancais", "UN", "A", 75, 61000.0),
    ("100045", "Selo seco tandem TC-3600", "Vedações", "UN", "A", 120, 385000.0),
    ("100052", "Kit acoplamento flexível de lâminas", "Transmissão", "UN", "B", 45, 52000.0),
    ("100060", "Rolamento do motor 7,5 MW", "Elétricos", "UN", "B", 40, 18000.0),
    ("100070", "Kit de reparo da válvula anti-surge", "Válvulas", "UN", "B", 30, 27000.0),
    ("200301", "Bomba BCS 120 estágios", "BCS", "UN", "A", 90, 410000.0),
    ("200302", "Separador de gás rotativo", "BCS", "UN", "B", 60, 96000.0),
    ("200303", "Protetor/selo BCS", "BCS", "UN", "B", 60, 88000.0),
    ("200304", "Motor de fundo 220 HP", "BCS", "UN", "A", 100, 520000.0),
    ("200305", "Sensor de fundo P/T", "Instrumentação", "UN", "B", 30, 41000.0),
    ("200310", "Cabo de potência BCS (m)", "Elétricos", "M", "B", 45, 210.0),
    ("300110", "Elementos filtrantes casa de filtros", "Turbina", "JG", "B", 20, 34000.0),
    ("300120", "Kit de queimadores (DLN)", "Turbina", "JG", "A", 150, 1250000.0),
    ("300130", "Mancal da turbina VP-200F", "Turbina", "UN", "A", 110, 230000.0),
    ("400210", "Bucha AT 138 kV", "Subestação", "UN", "A", 180, 160000.0),
    ("400211", "Bucha BT 13,8 kV", "Subestação", "UN", "B", 60, 22000.0),
    ("400220", "Kit de contatos do OLTC", "Subestação", "JG", "A", 90, 95000.0),
    ("400230", "Ventilador de radiador", "Subestação", "UN", "C", 20, 6500.0),
    ("400240", "Relé Buchholz", "Subestação", "UN", "B", 30, 9800.0),
]
save("material", pd.DataFrame(MATS, columns=["material_id", "descricao", "grupo_material", "unidade", "criticidade",
                                             "lead_time_dias", "preco_unitario_rs"]))
est = []
for m in MATS:
    for c in centros.centro:
        q = int(rng.integers(0, 4))
        est.append((m[0], c, "0001", q))
est = pd.DataFrame(est, columns=["material_id", "centro", "deposito", "quantidade"])
def setq(mat, c, q):
    est.loc[(est.material_id == mat) & (est.centro == c), "quantidade"] = q
for c, q in [("2100", 0), ("2300", 1), ("2400", 0), ("2500", 0)]:
    setq("100045", c, q)                    # selo seco: só 1 em Macaé
for c, q in [("2100", 1), ("2300", 2), ("2400", 0), ("2500", 0)]:
    setq("100041", c, q)
for c, q in [("2100", 0), ("2300", 0), ("2400", 1), ("2500", 0)]:
    setq("200304", c, q)                    # motor BCS: só em Itaboraí
setq("400210", "2500", 1)
save("estoque", est)
bom = comp[comp.material_id.notna()][["equipamento_id", "componente_id", "material_id"]].copy()
bom["quantidade"] = 1
save("lista_tecnica", bom)

# ------------------------------------------------------------------ IT / SAP PM (ordens e notas)
TIPOS = [("PM01", "Corretiva"), ("PM02", "Preventiva"), ("PM03", "Preditiva")]
DESC = {"BCS": ["Troca do conjunto BCS", "Ajuste de frequência do VSD", "Teste de isolação do cabo", "Intervenção com sonda"],
        "COMPRESSOR": ["Inspeção de mancais", "Troca de filtros de gás de selagem", "Análise de vibração", "Calibração da anti-surge", "Inspeção do selo seco"],
        "TURBINA_GAS": ["Inspeção boroscópica", "Troca de elementos filtrantes", "Lavagem do compressor axial", "Inspeção de combustão"],
        "TRANSFORMADOR": ["Coleta de óleo para DGA", "Manutenção do OLTC", "Inspeção termográfica", "Limpeza de radiadores"]}
CT = {"BCS": "MEC-POCOS", "COMPRESSOR": "MEC-ECOMP", "TURBINA_GAS": "MEC-UTE", "TRANSFORMADOR": "ELE-SE"}
ords, notas = [], []
n = 4000000
for eid, cls, *_ in M.EQUIPAMENTOS:
    comps = [c for c in comp[comp.equipamento_id == eid].componente_id]
    for k in range(int(rng.integers(55, 95))):
        n += 1
        tp = TIPOS[int(rng.choice(3, p=[.25, .55, .20]))]
        dp = d(int(rng.integers(20, 1100)))
        ords.append((str(n), tp[0], tp[1], eid, comps[int(rng.integers(len(comps)))], DESC[cls][int(rng.integers(len(DESC[cls])))],
                     "ENCE", int(rng.integers(1, 4)), dp, dp + timedelta(days=int(rng.integers(0, 6))), CT[cls],
                     float(rng.integers(3, 90)) * 1000, None))
# ordens da narrativa (abertas)
SPECIAL = [
    ("4000123", "PM02", "Preventiva", "C-201", "C-201.SELO_SECO", "Inspeção do selo seco e mancais (janela de 72 h)", "LIB", 1, d(18), None, "MEC-ECOMP", 46000.0, "10017"),
    ("4000131", "PM03", "Preditiva", "C-201", "C-201.MANCAL_LOA", "Análise espectral de vibração — mancal LOA", "ENCE", 2, d(21), d(21), "MEC-ECOMP", 8000.0, None),
    ("4000140", "PM03", "Preditiva", "TR-07", "TR-07.TANQUE", "Coleta de óleo e cromatografia (DGA) — tendência de H2", "LIB", 2, d(-2), None, "ELE-SE", 6500.0, "10021"),
    ("4000142", "PM01", "Corretiva", "BCS-P07", "BCS-P07.MOTOR", "Oscilação de corrente — avaliar gás livre na sucção", "ABER", 2, d(-5), None, "MEC-POCOS", 120000.0, "10024"),
    ("4000150", "PM02", "Preventiva", "TG-01", "TG-01.ENTRADA_AR", "Troca de elementos filtrantes", "LIB", 3, d(-12), None, "MEC-UTE", 34000.0, None),
]
ords += SPECIAL
ords = pd.DataFrame(ords, columns=["ordem_id", "tipo_ordem", "descricao_tipo", "equipamento_id", "componente_id", "descricao",
                                   "status_sistema", "prioridade", "data_planejada", "data_conclusao", "centro_trabalho",
                                   "custo_estimado_rs", "nota_id"])
ords["atrasada"] = (ords.status_sistema != "ENCE") & (pd.to_datetime(ords.data_planejada) < pd.Timestamp(NOW.date()))
save("ordem_servico", ords)
notas = pd.DataFrame([
    ("10017", "M2", "C-201", "C-201.SELO_SECO", "Vazamento do selo seco acima do usual no painel de selagem", d(25), "Operação ECOMP Sul"),
    ("10021", "M2", "TR-07", "TR-07.TANQUE", "Alarme de tendência de H2 no monitor online de DGA", d(12), "COS Distribuição"),
    ("10024", "M2", "BCS-P07", "BCS-P07.MOTOR", "Corrente do motor oscilando ±12 A", d(6), "Operação Campo Sul"),
], columns=["nota_id", "tipo_nota", "equipamento_id", "componente_id", "descricao", "data_nota", "notificador"])
save("nota_manutencao", notas)

# ------------------------------------------------------------------ negócio
contr = pd.DataFrame([
    ("CG-2024-011", "ECOMP-SUL", "UTE-ATL", 2.6, 0.95, 1850000.0, "Firme"),
    ("CG-2024-012", "ECOMP-NORTE", "UTE-ATL", 1.4, 0.90, 990000.0, "Firme"),
    ("CG-2025-003", "ECOMP-NORTE", "Distribuidora de gás (fictícia)", 1.1, 0.85, 640000.0, "Interruptível"),
], columns=["contrato_id", "origem_instalacao_id", "destino", "volume_mmm3_dia", "take_or_pay_pct",
            "penalidade_dia_rs", "modalidade"])
save("contrato_gas", contr)
prod = []
for dd in range(90, -1, -1):
    for cid, cap in [("CAMPO-SUL", 32000), ("CAMPO-LESTE", 26000), ("CAMPO-NORTE", 37000)]:
        plano = cap * 0.97
        real = plano * (1 - 0.012 * (90 - dd) / 90 - (0.035 if cid == "CAMPO-SUL" and dd < 6 else 0)) + rng.normal(0, cap * .01)
        prod.append((d(dd), cid, round(real * .62), round(real * .38 * 5.8 / 1000, 3), round(real), round(plano)))
save("producao_diaria", pd.DataFrame(prod, columns=["data", "instalacao_id", "oleo_bbl", "gas_mmm3", "producao_boe",
                                                     "plano_boe"]))
desp = []
for h in range(14 * 24, -1, -1):
    t = NOW.replace(minute=0) - timedelta(hours=h)
    hr = t.hour
    pld = 220 + 260 * max(0, math.sin((hr - 10) / 24 * 2 * math.pi)) + (14 * 24 - h) * 0.9 + rng.normal(0, 12)
    for tg, cap in [("TG-01", 198.0), ("TG-02", 182.0)]:
        desp_mw = cap
        ger = cap - abs(rng.normal(0, 1.2))
        desp.append((t, "UTE-ATL", tg, desp_mw, round(ger, 1), round(pld, 2)))
save("despacho_ons", pd.DataFrame(desp, columns=["ts_hora", "instalacao_id", "equipamento_id", "mw_despachado",
                                                  "mw_gerado", "pld_rs_mwh"]))
cli = pd.DataFrame([
    ("CLI-0091", "Hospital Costa Azul (fictício)", "Hospital", "TR-07", 1, True),
    ("CLI-0102", "Clínica de hemodiálise Barra Sul (fictícia)", "Saúde", "TR-07", 1, True),
    ("CLI-0150", "Consumidores eletrodependentes cadastrados", "Eletrodependente", "TR-07", 14, True),
    ("CLI-0151", "Consumidores residenciais e comerciais", "Residencial/Comercial", "TR-07", 2285, False),
    ("CLI-0201", "Shopping Oceânico (fictício)", "Comercial", "TR-08", 1, False),
    ("CLI-0310", "Estação de bombeamento de água (fictícia)", "Serviço essencial", "TR-03", 1, True),
], columns=["cliente_id", "nome", "tipo_cliente", "equipamento_id", "unidades_consumidoras", "prioritario"])
save("cliente_critico", cli)

json.dump({"anchored_at": NOW.isoformat(), "tags": len(TAGS)}, open(os.path.join(OUT, "_manifest.json"), "w"))
print("ok", OUT)
