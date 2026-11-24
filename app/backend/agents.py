# -*- coding: utf-8 -*-
"""Agentes da Sala de Controle: Saúde de Ativos, Produção & Despacho e Rede.

Os fatos são levantados de forma determinística (SCADA ao vivo + SAP PM/MM + documentos + negócio, seguindo o
grafo de dependências), e um LLM servido no Databricks (Foundation Model API, endpoint configurável) escreve o raciocínio e ranqueia as ações.
Se o LLM falhar, um texto determinístico é usado — a demo nunca fica sem resposta."""
from __future__ import annotations
import os, json, uuid, time, logging, re
from datetime import datetime, timezone
from .db import w, sql, T, pg, pg_available, cache
from .meta import load as meta
from . import live
from .simulator import SIM

log = logging.getLogger("atl.agents")
LLM = os.getenv("LLM_ENDPOINT", "databricks-gpt-6-luna")
LLM_FALLBACK = os.getenv("LLM_FALLBACK_ENDPOINT", "databricks-claude-sonnet-5-5")
NOMES = {"saude": "Saúde de Ativos", "despacho": "Produção & Despacho", "rede": "Rede"}
SEVTXT = {0: "normal", 1: "atenção", 2: "alarme", 3: "trip"}


def _tags_alerta(eid, st, minimo=1):
    m = meta()
    out = []
    for tid, s in st.items():
        t = m["tag"].get(tid)
        if t and t["equipamento_id"] == eid and s["severidade"] >= minimo:
            out.append({"tag": tid, "grandeza": t["grandeza"], "valor": round(s["valor"], 2 if abs(s["valor"]) < 100 else 1), "unidade": t["unidade"],
                        "alarme": t["limite_alarme"], "severidade": SEVTXT[s["severidade"]],
                        "componente": m["componente"][t["componente_id"]]["nome"], "componente_id": t["componente_id"]})
    return sorted(out, key=lambda x: -["normal", "atenção", "alarme", "trip"].index(x["severidade"]))


def _vizinhos(eid, direcao):
    m = meta()
    if direcao == "montante":
        return [f["origem_equipamento_id"] for f in m["fluxo_equipamento"] if f["destino_equipamento_id"] == eid]
    return [f["destino_equipamento_id"] for f in m["fluxo_equipamento"] if f["origem_equipamento_id"] == eid]


def _mw(st, eid):
    tid = f"UTE-ATL.{eid}.MW.GERADOR"
    return st.get(tid, {}).get("valor")


def pld_atual():
    base = max(d["pld_rs_mwh"] for d in meta()["despacho"])
    return round(base + 280 * SIM.p(), 2)


def fatos(eid: str) -> dict:
    m, st = meta(), live.estado()["tags"]
    envolvidos = [eid]
    for up in _vizinhos(eid, "montante"):
        envolvidos.append(up)
        envolvidos += [x for x in _vizinhos(up, "montante") if x not in envolvidos]
    alarmes = {e: _tags_alerta(e, st) for e in envolvidos}
    alarmes = {e: v for e, v in alarmes.items() if v}
    ordens = [o for o in m["ordem"] if o["equipamento_id"] in envolvidos and o["status_sistema"] != "ENCE"]
    comps = {a["componente_id"] for v in alarmes.values() for a in v}
    comps |= {o["componente_id"] for o in ordens if o.get("componente_id")}
    materiais = []
    for cid in comps:
        mat = m["componente"].get(cid, {}).get("material_id")
        if mat:
            est = [{"centro": s["centro"], "centro_nome": m["centro"][s["centro"]]["nome_centro"], "quantidade": s["quantidade"]}
                   for s in m["estoque"] if s["material_id"] == mat]
            materiais.append({"componente": m["componente"][cid]["nome"], "material_id": mat,
                              "descricao": m["material"][mat]["descricao"], "lead_time_dias": m["material"][mat]["lead_time_dias"],
                              "preco_rs": m["material"][mat]["preco_unitario_rs"], "estoque": est})
    docs = [{"titulo": d["titulo"], "trecho": d["resumo"]} for d in m["documento"]
            if d["equipamento_id"] in envolvidos and d["tipo_documento"] in ("Laudo", "Manual", "Procedimento")][:6]
    jusante, clientes = [], []
    for dn in _vizinhos(eid, "jusante"):
        jusante.append({"equipamento": dn, "alertas": _tags_alerta(dn, st)})
        clientes += [c for c in m["cliente"] if c["equipamento_id"] == dn]
    neg = {}
    desp = {d["equipamento_id"]: d["mw_despachado"] for d in m["despacho"]}
    if eid in desp:
        ger = _mw(st, eid) or desp[eid]
        deficit = max(0.0, desp[eid] - ger)
        pld = pld_atual()
        neg = {"mw_despachado": desp[eid], "mw_gerado": round(ger, 1), "deficit_mw": round(deficit, 1), "pld_rs_mwh": pld,
               "exposicao_rs_h": round(deficit * pld), "exposicao_rs_dia": round(deficit * pld * 24)}
    # gás entregue pela ECOMP Sul vs contrato firme (take-or-pay) e risco regulatório na distribuição
    vaz_sul = sum((st.get(f"ECOMP-SUL.{c}.VAZAO.SKID") or {}).get("valor") or 0 for c in ("C-201", "C-202"))
    ct_sul = next((c for c in m["contrato"] if c["origem_instalacao_id"] == "ECOMP-SUL"), None)
    if ct_sul and vaz_sul:
        entregue_util = vaz_sul * 0.58      # parcela da ECOMP Sul destinada à UTE
        minimo = ct_sul["volume_mmm3_dia"] * ct_sul["take_or_pay_pct"]
        neg["gas_para_ute_mmm3_d"] = round(entregue_util, 2)
        neg["minimo_contratual_mmm3_d"] = round(minimo, 2)
        neg["risco_take_or_pay_rs_dia"] = round(ct_sul["penalidade_dia_rs"] * min(1.0, max(0.0, (minimo - entregue_util) / minimo) * 6), 0)
    uc = sum(c["unidades_consumidoras"] for j in jusante for c in m["cliente"] if c["equipamento_id"] == j["equipamento"])
    if uc:
        neg["unidades_consumidoras_em_risco"] = uc
        neg["estimativa_regulatoria_rs"] = round(uc * 85 + 250000, 0)   # compensação DEC/FEC (4 h) + multa por cliente prioritário
    for ct in m["contrato"]:
        if ct["destino"] == m["equipamento"][eid]["instalacao_id"]:
            neg.setdefault("contratos", []).append({k: ct[k] for k in ("contrato_id", "origem_instalacao_id", "take_or_pay_pct",
                                                                     "penalidade_dia_rs")})
    return {"equipamento": eid, "nome": m["equipamento"][eid]["nome"], "envolvidos": envolvidos, "alarmes": alarmes,
            "ordens_abertas": ordens, "materiais": materiais, "documentos": docs, "jusante": jusante,
            "clientes_impactados": clientes, "negocio": neg, "cenario_progresso": SIM.p()}


PROMPT = """Você é o orquestrador de 3 agentes da Sala de Controle da Atlântica Energia (empresa fictícia integrada gas-to-wire):
- agente "saude" = Saúde de Ativos (SCADA + SAP PM); agente "despacho" = Produção & Despacho (ONS, PLD, contratos);
- agente "rede" = Rede (transformadores, DEC/FEC, clientes).
Com base SOMENTE nos FATOS abaixo, produza um diagnóstico 360° em português do Brasil, objetivo, para executivos.
Regras:
- Seja assertivo e conciso, linguagem de sala de controle. 4 a 5 passos, cada "texto" com no máximo 220 caracteres,
  citando os números dos fatos (valor vs limite, nº da OS, nº do material, centro com estoque). Números no formato brasileiro.
- Siga a cadeia: efeito no negócio (despacho/PLD) → causa física a montante (C-201: mancal LOA e selo seco) → SAP (OS vencida,
  sobressalente e onde está) → impacto a jusante (TR-07, clientes prioritários).
- 3 a 4 ações ordenadas por impacto_rs = R$ evitados em 24 h, usando exposicao_rs_dia, risco_take_or_pay_rs_dia e
  estimativa_regulatoria_rs dos fatos (some as parcelas que a ação de fato evita). "detalhe" com no máximo 160 caracteres.
- Inclua sempre 1 ação operacional imediata de baixo risco, sem aprovação (ex.: elevar carga do C-202 e usar o linepack
  do gasoduto para recompor a pressão da TG-01), além das ações de manutenção/logística/rede que exigem aprovação.
- "causa_raiz" em 1 frase de no máximo 200 caracteres.
- Ações de manutenção, abertura de OS no SAP, logística de sobressalente e manobras de rede: requer_aprovacao=true.
  Ajustes operacionais de baixo risco: requer_aprovacao=false.
- Não invente dados ausentes. Responda APENAS com um objeto JSON válido (sem markdown, sem comentários), exatamente com as chaves:
{"passos":[{"agente":"despacho","texto":"..."}],"causa_raiz":"...","acoes":[{"id":"A1","titulo":"...","detalhe":"...","impacto_rs":123456,"risco":"baixo","requer_aprovacao":false,"tipo":"operacao"}]}
Valores permitidos: agente ∈ saude|despacho|rede; risco ∈ baixo|medio|alto; tipo ∈ operacao|manutencao|logistica|comercial|rede.
FATOS:
"""


SCHEMA = {"type": "object", "additionalProperties": False, "required": ["passos", "causa_raiz", "acoes"], "properties": {
    "passos": {"type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["agente", "texto"],
               "properties": {"agente": {"type": "string", "enum": ["saude", "despacho", "rede"]}, "texto": {"type": "string"}}}},
    "causa_raiz": {"type": "string"},
    "acoes": {"type": "array", "items": {"type": "object", "additionalProperties": False,
              "required": ["id", "titulo", "detalhe", "impacto_rs", "risco", "requer_aprovacao", "tipo"],
              "properties": {"id": {"type": "string"}, "titulo": {"type": "string"}, "detalhe": {"type": "string"},
                             "impacto_rs": {"type": "number"}, "risco": {"type": "string", "enum": ["baixo", "medio", "alto"]},
                             "requer_aprovacao": {"type": "boolean"},
                             "tipo": {"type": "string", "enum": ["operacao", "manutencao", "logistica", "comercial", "rede"]}}}}}}


def _text(content) -> str:
    if isinstance(content, list):   # blocos (reasoning + text)
        return "".join(b.get("text", "") if isinstance(b, dict) else getattr(b, "text", "") or "" for b in content
                       if (b.get("type") if isinstance(b, dict) else getattr(b, "type", "text")) == "text")
    return content or ""


def _llm(fx: dict) -> dict | None:
    oa = w.serving_endpoints.get_open_ai_client()
    msg = [{"role": "user", "content": PROMPT + json.dumps(fx, ensure_ascii=False, default=str)}]
    for model, structured in ((LLM, True), (LLM_FALLBACK, False)):
        try:
            kw = {"response_format": {"type": "json_schema", "json_schema": {"name": "diagnostico", "schema": SCHEMA, "strict": True}},
                  "reasoning_effort": "low"} if structured else {}
            r = oa.chat.completions.create(model=model, max_tokens=8000, messages=msg, **kw)
            txt = re.sub(r"^```(json)?|```$", "", _text(r.choices[0].message.content).strip(), flags=re.M).strip()
            raw = txt[txt.find("{"): txt.rfind("}") + 1]
            try:
                out = json.loads(raw)
            except json.JSONDecodeError:
                out = json.loads(re.sub(r",\s*([}\]])", r"\1", raw))
            assert out.get("acoes") and out.get("passos")
            out["modelo"] = model
            log.info("diagnóstico via %s (%d passos, %d ações)", model, len(out["passos"]), len(out["acoes"]))
            return out
        except Exception as e:
            log.warning("LLM %s falhou: %s", model, str(e)[:200])
    return None


def _fallback(fx: dict) -> dict:
    neg, passos, acoes = fx["negocio"], [], []
    if neg:
        passos.append({"agente": "despacho", "texto": f"{fx['nome']} gera {neg['mw_gerado']} MW contra {neg['mw_despachado']} MW "
                                                      f"despachados pelo ONS: déficit de {neg['deficit_mw']} MW com PLD de R$ {neg['pld_rs_mwh']:.0f}/MWh."})
    for e, al in fx["alarmes"].items():
        a = al[0]
        passos.append({"agente": "saude", "texto": f"{e}: {a['grandeza']} em {a['valor']} {a['unidade']} ({a['severidade']}, limite {a['alarme']})."})
    for o in fx["ordens_abertas"]:
        if o.get("atrasada"):
            passos.append({"agente": "saude", "texto": f"OS {o['ordem_id']} ({o['descricao']}) está vencida desde {o['data_planejada']}."})
    for j in fx["jusante"]:
        if j["alertas"]:
            passos.append({"agente": "rede", "texto": f"{j['equipamento']} a jusante já opera em {j['alertas'][0]['grandeza'].lower()} "
                                                      f"{j['alertas'][0]['valor']} {j['alertas'][0]['unidade']}."})
    exp = neg.get("exposicao_rs_dia", 300000) if neg else 300000
    acoes = [{"id": "A1", "titulo": "Usar linepack e redistribuir gás do C-202", "detalhe": "Elevar carga do C-202 para recompor a pressão de suprimento da TG-01.",
              "impacto_rs": round(exp * 0.55), "risco": "baixo", "requer_aprovacao": False, "tipo": "operacao"},
             {"id": "A2", "titulo": "Abrir OS corretiva no C-201 (selo seco + mancal LOA)", "detalhe": "Antecipar a OS 4000123 para a próxima janela de 14 h.",
              "impacto_rs": round(exp * 0.35), "risco": "medio", "requer_aprovacao": True, "tipo": "manutencao"},
             {"id": "A3", "titulo": "Transferir selo seco 100045 da Base Macaé", "detalhe": "Único item em estoque; reservar e despachar para a ECOMP Sul.",
              "impacto_rs": round(exp * 0.2), "risco": "baixo", "requer_aprovacao": True, "tipo": "logistica"},
             {"id": "A4", "titulo": "Transferir carga do TR-07 para o TR-08", "detalhe": "Reduzir o carregamento do TR-07 abaixo de 90% no pico.",
              "impacto_rs": round(exp * 0.1), "risco": "medio", "requer_aprovacao": True, "tipo": "rede"}]
    return {"passos": passos[:6], "causa_raiz": "Degradação do mancal LOA e do selo seco do C-201 reduz a pressão de gás da TG-01, que entra em derate.",
            "acoes": acoes}


def diagnostico(eid: str) -> dict:
    fx = fatos(eid)
    out = _llm(fx) or _fallback(fx)
    run_id = uuid.uuid4().hex[:10]
    for i, a in enumerate(out["acoes"]):
        a["id"] = f"{run_id}-{a.get('id') or 'A' + str(i + 1)}"
        a.setdefault("risco", "medio")
        a.setdefault("requer_aprovacao", True)
        a["impacto_rs"] = float(a.get("impacto_rs") or 0)
        if a["impacto_rs"] <= 0:   # nenhuma ação "de graça": parcela mínima da exposição diária
            a["impacto_rs"] = round(0.08 * (fx["negocio"].get("exposicao_rs_dia") or 250000), -3)
    out["acoes"].sort(key=lambda a: -a["impacto_rs"])
    out.update({"run_id": run_id, "equipamento_id": eid, "fatos": {"negocio": fx["negocio"], "envolvidos": fx["envolvidos"]},
                "modelo": out.get("modelo", "deterministico"), "ts": datetime.now(timezone.utc).isoformat()})
    _ACOES.update({a["id"]: {**a, "equipamento_id": eid, "run_id": run_id} for a in out["acoes"]})
    if pg_available():
        try:
            pg("INSERT INTO sala.diagnostico(run_id, equipamento_id, payload) VALUES (%s,%s,%s)", (run_id, eid, json.dumps(out, default=str)))
            for a in out["acoes"]:
                pg("""INSERT INTO sala.acao(acao_id, run_id, equipamento_id, titulo, detalhe, impacto_rs, risco, requer_aprovacao, status)
                      VALUES (%s,%s,%s,%s,%s,%s,%s,%s,'proposta') ON CONFLICT DO NOTHING""",
                   (a["id"], run_id, eid, a["titulo"], a.get("detalhe", ""), a["impacto_rs"], a["risco"], a["requer_aprovacao"]))
        except Exception as e:
            log.warning("Lakebase indisponível para gravar diagnóstico: %s", e)
    return out


_ACOES: dict[str, dict] = {}
_seq = [4000187]


def aprovar(acao_id: str, usuario: str = "operador") -> dict:
    a = _ACOES.get(acao_id, {"id": acao_id, "titulo": "Ação", "equipamento_id": "C-201", "tipo": "manutencao"})
    ordem = None
    if a.get("tipo") in ("manutencao", "logistica", "rede") or a.get("requer_aprovacao"):
        _seq[0] += 1
        ordem = str(_seq[0])
        try:   # "write-back" no SAP simulado: a OS nasce na mesma tabela governada que Genie e o grafo leem
            comp = "C-201.SELO_SECO" if a.get("equipamento_id") == "C-201" or "selo" in a.get("titulo", "").lower() else None
            sql(f"""INSERT INTO {T('ordem_servico')} (ordem_id, tipo_ordem, descricao_tipo, equipamento_id, componente_id, descricao,
                        status_sistema, prioridade, data_planejada, data_conclusao, centro_trabalho, custo_estimado_rs, nota_id, atrasada)
                    VALUES (:o, 'PM01', 'Corretiva', :e, :c, :d, 'LIB', 1, current_date(), NULL, 'MEC-ECOMP', 46000, NULL, false)""",
                {"o": ordem, "e": "C-201" if comp else a.get("equipamento_id", "C-201"), "c": comp, "d": a.get("titulo", "")[:120]})
        except Exception as e:
            log.warning("não gravou OS no Delta: %s", e)
    if pg_available():
        try:
            pg("""UPDATE sala.acao SET status='aprovada', ordem_sap=%s, aprovado_por=%s, aprovado_em=now() WHERE acao_id=%s""",
               (ordem, usuario, acao_id))
            pg("INSERT INTO sala.memoria_agente(agente, equipamento_id, decisao, resultado) VALUES (%s,%s,%s,%s)",
               ("saude", a.get("equipamento_id"), a.get("titulo"), f"aprovada por {usuario}; OS {ordem}"))
        except Exception as e:
            log.warning("Lakebase indisponível ao aprovar: %s", e)
    return {"ok": True, "acao_id": acao_id, "ordem_sap": ordem, "status": "aprovada"}


def painel() -> list[dict]:
    st = live.estado()["tags"]
    m = meta()
    top = []
    for e in m["equipamento"]:
        al = _tags_alerta(e, st, 2)
        if al:
            top.append(f"{e}: {al[0]['grandeza']} {al[0]['valor']} {al[0]['unidade']}")
    desp = {d["equipamento_id"]: d["mw_despachado"] for d in m["despacho"]}
    mw = {e: _mw(st, e) for e in desp}
    deficit = sum(max(0, desp[e] - (mw[e] or desp[e])) for e in desp)
    trs = sorted(((st.get(f"{m['equipamento'][e]['instalacao_id']}.{e}.CARG.TANQUE", {}).get("valor") or 0, e)
                  for e in m["equipamento"] if e.startswith("TR-")), reverse=True)
    return [
        {"id": "saude", "nome": NOMES["saude"], "status": "alerta" if top else "monitorando",
         "resumo": f"{len(top)} equipamentos em alarme" if top else "Nenhum alarme ativo", "ultimos": top[:4]},
        {"id": "despacho", "nome": NOMES["despacho"], "status": "alerta" if deficit > 3 else "monitorando",
         "resumo": f"Déficit de {deficit:.1f} MW vs despacho ONS · PLD R$ {pld_atual():.0f}/MWh",
         "ultimos": [f"{e}: {mw[e]:.1f} / {desp[e]:.0f} MW" for e in desp if mw[e]]},
        {"id": "rede", "nome": NOMES["rede"], "status": "alerta" if any(_tags_alerta(e, st, 2) for e in m["equipamento"] if e.startswith("TR-")) else "monitorando",
         "resumo": f"Maior carregamento: {trs[0][1]} em {trs[0][0]:.1f}%" if trs else "",
         "ultimos": [f"{e}: {v:.1f}%" for v, e in trs[:4]]},
    ]
