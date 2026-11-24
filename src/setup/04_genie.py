# -*- coding: utf-8 -*-
"""Cria ou atualiza (pelo título) o espaço Genie da Sala de Controle e dá CAN_RUN ao service principal do app.
Uso (tarefa do job de setup): 04_genie.py --catalog <c> --schema <s> --warehouse_id <id> --app_sp <client_id> [--titulo <t>]"""
import json, os, sys, hashlib
from _comum import args
from databricks.sdk import WorkspaceClient

A = args("warehouse_id", "app_sp", "titulo")
TITULO = A.titulo or "Sala de Controle — Operação, Manutenção e Despacho"
C = f"`{A.catalog}`.`{A.schema}`"
CI = f"{A.catalog}.{A.schema}"   # identificador sem crases (data_sources/join_specs)
hid = lambda s: hashlib.md5(s.encode()).hexdigest()
TABLES = ["cliente_critico", "componente", "contrato_gas", "despacho_ons", "documento", "equipamento", "estoque", "instalacao",
          "material", "nota_manutencao", "ordem_servico", "producao_diaria", "tag_estado", "tag_scada", "centro_logistico", "leitura_minuto"]
cols = {"equipamento": [{"column_name": "classe", "enable_entity_matching": True, "synonyms": ["tipo de equipamento"]},
                        {"column_name": "equipamento_id", "enable_entity_matching": True, "synonyms": ["ativo", "TAG do equipamento"]}],
        "instalacao": [{"column_name": "nome", "enable_entity_matching": True}, {"column_name": "segmento", "enable_entity_matching": True}],
        "ordem_servico": [{"column_name": "status_sistema", "enable_entity_matching": True},
                          {"column_name": "tipo_ordem", "enable_entity_matching": True, "synonyms": ["tipo de OS"]}],
        "tag_estado": [{"column_name": "severidade", "description": ["0 normal, 1 atenção, 2 alarme, 3 trip. Alarme ativo = severidade >= 2."]}]}
tables = sorted([{"identifier": f"{CI}.{t}", **({"column_configs": sorted(cols[t], key=lambda c: c["column_name"])} if t in cols else {})}
                 for t in TABLES], key=lambda t: t["identifier"])
TXT = """Contexto: Atlântica Energia é uma empresa FICTÍCIA integrada gas-to-wire (campos de produção → estações de compressão ECOMP → UTE a gás → subestações de distribuição). Responda sempre em português do Brasil, com números no formato brasileiro.
- Estado atual / "agora" / alarme ativo de equipamentos: use tag_estado (último valor de cada tag SCADA, alimentado em tempo real via Zerobus). Alarme ativo = severidade >= 2; atenção = 1; trip = 3. Junte com tag_scada (tag_id) e equipamento (equipamento_id) para nomes e limites.
- Histórico de telemetria (tendência, médias por hora/dia): leitura_minuto.
- Ordens de manutenção SAP PM: ordem_servico. OS atrasada = atrasada = true (não encerrada e vencida). Status: ABER aberta, LIB liberada, ENCE encerrada. Tipos: PM01 corretiva, PM02 preventiva, PM03 preditiva.
- Sobressalentes: material (MATNR) + estoque por centro (centro_logistico). Componente.material_id indica a peça usada em cada componente.
- Produção diferida de um campo = plano_boe - producao_boe (producao_diaria), somente valores positivos.
- Geração abaixo do despacho = mw_despachado - mw_gerado (despacho_ons, horário, por turbina). Impacto financeiro ≈ (déficit MW) × pld_rs_mwh por hora.
- Ativos críticos = equipamento.criticidade = 'A'.
- Clientes prioritários (hospitais, eletrodependentes) em cliente_critico, ligados ao transformador (equipamento_id).
- Para "resumo da operação", combine: ativos em alarme agora (tag_estado), OS atrasadas, produção vs plano do último dia e déficit de geração vs despacho da última hora."""
EX = [
 ("Quais ativos críticos têm alarme ativo e OS atrasada no SAP?",
  f"""SELECT e.equipamento_id, e.nome, i.nome AS instalacao, max(s.severidade) AS severidade_max,
       count(DISTINCT CASE WHEN s.severidade >= 2 THEN s.tag_id END) AS tags_em_alarme,
       count(DISTINCT o.ordem_id) AS os_atrasadas, array_join(collect_set(o.descricao), '; ') AS ordens
FROM {C}.equipamento e JOIN {C}.instalacao i ON e.instalacao_id = i.instalacao_id
JOIN {C}.tag_estado s ON s.equipamento_id = e.equipamento_id
JOIN {C}.ordem_servico o ON o.equipamento_id = e.equipamento_id AND o.atrasada = true
WHERE e.criticidade = 'A' GROUP BY ALL HAVING max(s.severidade) >= 2 ORDER BY severidade_max DESC, tags_em_alarme DESC"""),
 ("Qual a produção diferida por campo nos últimos 7 dias?",
  f"""SELECT i.nome AS campo, sum(greatest(p.plano_boe - p.producao_boe, 0)) AS producao_diferida_boe,
       round(100 * sum(p.producao_boe) / sum(p.plano_boe), 1) AS aderencia_plano_pct
FROM {C}.producao_diaria p JOIN {C}.instalacao i ON p.instalacao_id = i.instalacao_id
WHERE p.data >= date_sub(current_date(), 7) GROUP BY i.nome ORDER BY producao_diferida_boe DESC"""),
 ("Quanto a UTE gerou abaixo do despacho hoje e qual o impacto ao PLD?",
  f"""SELECT d.equipamento_id AS turbina, round(sum(greatest(d.mw_despachado - d.mw_gerado, 0)), 1) AS mwh_abaixo_despacho,
       round(sum(greatest(d.mw_despachado - d.mw_gerado, 0) * d.pld_rs_mwh), 0) AS impacto_rs, round(avg(d.pld_rs_mwh), 2) AS pld_medio
FROM {C}.despacho_ons d WHERE to_date(d.ts_hora) = current_date() GROUP BY d.equipamento_id ORDER BY impacto_rs DESC"""),
 ("Onde há estoque do selo seco do compressor C-201?",
  f"""SELECT m.material_id, m.descricao, c.nome_centro, s.quantidade, m.lead_time_dias
FROM {C}.componente k JOIN {C}.material m ON k.material_id = m.material_id
JOIN {C}.estoque s ON s.material_id = m.material_id JOIN {C}.centro_logistico c ON c.centro = s.centro
WHERE k.componente_id = 'C-201.SELO_SECO' ORDER BY s.quantidade DESC"""),
]
SAMPLE = ["Quais ativos críticos têm alarme ativo e OS atrasada no SAP?", "Qual a produção diferida por campo nos últimos 7 dias?",
          "Quanto a UTE gerou abaixo do despacho hoje e qual o impacto ao PLD?", "Resumo da operação em 3 linhas"]
JOINS = [("equipamento", "instalacao", "instalacao_id", "instalacao_id", "MANY_TO_ONE"), ("componente", "equipamento", "equipamento_id", "equipamento_id", "MANY_TO_ONE"),
         ("tag_scada", "componente", "componente_id", "componente_id", "MANY_TO_ONE"), ("tag_estado", "tag_scada", "tag_id", "tag_id", "ONE_TO_ONE"),
         ("ordem_servico", "equipamento", "equipamento_id", "equipamento_id", "MANY_TO_ONE"), ("estoque", "material", "material_id", "material_id", "MANY_TO_ONE"),
         ("estoque", "centro_logistico", "centro", "centro", "MANY_TO_ONE"), ("despacho_ons", "equipamento", "equipamento_id", "equipamento_id", "MANY_TO_ONE"),
         ("cliente_critico", "equipamento", "equipamento_id", "equipamento_id", "MANY_TO_ONE"), ("producao_diaria", "instalacao", "instalacao_id", "instalacao_id", "MANY_TO_ONE")]
space = {"version": 2,
         "config": {"sample_questions": sorted([{"id": hid("s" + q), "question": [q]} for q in SAMPLE], key=lambda x: x["id"])},
         "data_sources": {"tables": tables},
         "instructions": {
             "text_instructions": [{"id": hid("txt"), "content": [l + "\n" for l in TXT.split("\n")]}],
             "example_question_sqls": sorted([{"id": hid("q" + q), "question": [q], "sql": [s]} for q, s in EX], key=lambda x: x["id"]),
             "join_specs": sorted([{"id": hid("j" + a + b), "left": {"identifier": f"{CI}.{a}", "alias": a}, "right": {"identifier": f"{CI}.{b}", "alias": b},
                                    "sql": [f"`{a}`.`{ca}` = `{b}`.`{cb}`", f"--rt=FROM_RELATIONSHIP_TYPE_{rt}--"]} for a, b, ca, cb, rt in JOINS], key=lambda x: x["id"])}}
body = {"title": TITULO, "warehouse_id": A.warehouse_id,
        "description": "Empresa fictícia gas-to-wire: estado SCADA ao vivo, SAP PM/MM, produção, despacho ONS e clientes críticos.",
        "serialized_space": json.dumps(space, ensure_ascii=False)}
def _listar_espacos(w):
    """Lista os espaços Genie via REST (independe da versão do SDK)."""
    tok = None
    while True:
        r = w.api_client.do("GET", "/api/2.0/genie/spaces", query={"page_size": 100, **({"page_token": tok} if tok else {})})
        for sp in r.get("spaces", []):
            yield sp
        tok = r.get("next_page_token")
        if not tok:
            break


w = WorkspaceClient()
sid = None
for sp in _listar_espacos(w):
    if (sp.get("title") or "").strip() == TITULO:
        sid = sp["space_id"]
        break
if sid:
    w.api_client.do("PATCH", f"/api/2.0/genie/spaces/{sid}", body=body)
    print("Genie atualizado:", sid)
else:
    sid = w.api_client.do("POST", "/api/2.0/genie/spaces", body=body)["space_id"]
    print("Genie criado:", sid)
if A.app_sp:
    w.api_client.do("PATCH", f"/api/2.0/permissions/genie/{sid}",
                    body={"access_control_list": [{"service_principal_name": A.app_sp, "permission_level": "CAN_RUN"}]})
    print("CAN_RUN para o SP do app:", A.app_sp)
