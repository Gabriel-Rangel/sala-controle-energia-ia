# -*- coding: utf-8 -*-
"""Grafo OT · ET · IT da Atlântica.

Fonte preferida: o triple store materializado pelo OntoBricks (view Delta no UC, colunas subject/predicate/object),
configurado em ONTOBRICKS_TRIPLESTORE. Se não houver, o grafo é montado das mesmas tabelas do UC com as mesmas
classes/predicados da ontologia (fallback para a demo nunca quebrar)."""
from __future__ import annotations
import os, re, logging
from collections import defaultdict, deque
from .db import sql, cache
from .meta import load as meta
from . import live

log = logging.getLogger("atl.graph")
TRIPLESTORE = os.getenv("ONTOBRICKS_TRIPLESTORE", "").strip().replace("__unset__", "")   # view do OntoBricks (opcional)
DOMINIO = {"Instalacao": "OT", "Equipamento": "OT", "Componente": "OT", "Tag": "OT", "Documento": "ET",
           "OrdemServico": "IT", "NotaManutencao": "IT", "Material": "IT", "CentroLogistico": "IT",
           "ContratoGas": "NEG", "Despacho": "NEG", "ClienteCritico": "NEG"}


def _build_from_meta():
    m = meta()
    nodes, links = {}, []

    def node(i, label, classe, **kw):
        nodes[i] = {"id": i, "label": label, "classe": classe, "dominio": DOMINIO[classe], **kw}

    def link(a, b, p, **kw):
        if a in nodes and b in nodes:
            links.append({"source": a, "target": b, "predicado": p, **kw})

    for i in m["instalacao"].values():
        node(i["instalacao_id"], i["nome"], "Instalacao", descricao=f"{i['nome']} — {i['segmento']}")
    for e in m["equipamento"].values():
        node(e["equipamento_id"], e["nome"], "Equipamento", descricao=f"{e['nome']} ({e['fabricante']} {e['modelo']})")
    for c in m["componente"].values():
        node(c["componente_id"], f"{c['nome']} · {c['equipamento_id']}", "Componente")
    for t in m["tag"].values():
        node(t["tag_id"], f"{t['grandeza']} · {t['equipamento_id']}", "Tag", unidade=t["unidade"])
    for d in m["documento"]:
        node(d["documento_id"], d["titulo"], "Documento", descricao=d["resumo"][:220])
    for o in m["ordem"]:
        if o["status_sistema"] != "ENCE" or o["ordem_id"] in ("4000131",):
            node(o["ordem_id"], f"OS {o['ordem_id']} — {o['descricao']}", "OrdemServico",
                 descricao=f"{o['tipo_ordem']} {o['descricao']} · planejada {o['data_planejada']}"
                           + (" · ATRASADA" if o.get("atrasada") else ""), atrasada=bool(o.get("atrasada")))
    for n in m["nota"]:
        node(n["nota_id"], f"Nota {n['nota_id']} — {n['descricao'][:40]}", "NotaManutencao")
    for mt in m["material"].values():
        node(mt["material_id"], f"{mt['material_id']} — {mt['descricao']}", "Material")
    for c in m["centro"].values():
        node(c["centro"], c["nome_centro"], "CentroLogistico")
    for ct in m["contrato"]:
        node(ct["contrato_id"], f"Contrato {ct['contrato_id']}", "ContratoGas")
    for dp in m["despacho"]:
        node(f"DESP-{dp['equipamento_id']}", f"Despacho ONS {dp['equipamento_id']}", "Despacho")
    for cl in m["cliente"]:
        node(cl["cliente_id"], cl["nome"], "ClienteCritico", descricao=f"{cl['tipo_cliente']} · {cl['unidades_consumidoras']} UC")

    for e in m["equipamento"].values():
        link(e["equipamento_id"], e["instalacao_id"], "instaladoEm")
    for f in m["fluxo_instalacao"]:
        link(f["origem_instalacao_id"], f["destino_instalacao_id"], "alimentaGas" if f["tipo_fluxo"] == "gas" else "alimentaEnergia")
    for f in m["fluxo_equipamento"]:
        link(f["origem_equipamento_id"], f["destino_equipamento_id"], "alimentaGas" if f["tipo_fluxo"] == "gas" else "alimentaEnergia")
    for c in m["componente"].values():
        link(c["componente_id"], c["equipamento_id"], "componenteDe")
        if c.get("material_id"):
            link(c["componente_id"], c["material_id"], "usaMaterial")
    for t in m["tag"].values():
        link(t["tag_id"], t["componente_id"], "mede")
    for d in m["documento"]:
        link(d["documento_id"], d["componente_id"] or d["equipamento_id"], "documenta")
    for o in m["ordem"]:
        if o["ordem_id"] in nodes:
            link(o["equipamento_id"], o["ordem_id"], "possuiOrdem")
            if o.get("componente_id"):
                link(o["ordem_id"], o["componente_id"], "atuaEm")
            if o.get("nota_id"):
                link(o["nota_id"], o["ordem_id"], "originou")
    for n in m["nota"]:
        link(n["nota_id"], n["equipamento_id"], "relataSintomaEm")
    for s in m["estoque"]:
        if s["quantidade"] > 0:
            link(s["material_id"], s["centro"], "estoqueEm", quantidade=s["quantidade"])
    for ct in m["contrato"]:
        link(ct["origem_instalacao_id"], ct["contrato_id"], "forneceVia")
        if ct["destino"] in nodes:
            link(ct["contrato_id"], ct["destino"], "atende")
    for dp in m["despacho"]:
        link(dp["equipamento_id"], f"DESP-{dp['equipamento_id']}", "despachadoPor")
    for cl in m["cliente"]:
        link(cl["equipamento_id"], cl["cliente_id"], "atende")
    return nodes, links, "unity-catalog"


def _dominio(cls: str) -> str:
    if cls in DOMINIO:
        return DOMINIO[cls]
    c = cls.lower()
    for keys, dom in ((("document", "manual", "laudo", "pid", "procedimento"), "ET"),
                      (("ordem", "nota", "material", "estoque", "centro", "sap"), "IT"),
                      (("contrato", "despacho", "producao", "cliente"), "NEG")):
        if any(k in c for k in keys):
            return dom
    return "OT"


def _build_from_ontobricks():
    """Lê o triple store do OntoBricks. URIs → id de negócio pelo último segmento; rdf:type → classe."""
    rows = sql(f"SELECT subject, predicate, object FROM {TRIPLESTORE}")
    tail = lambda u: re.split(r"[/#]", u.rstrip("/"))[-1]
    types, labels, edges = {}, {}, []
    subjects = {r["subject"] for r in rows}
    for r in rows:
        s, p, o = r["subject"], r["predicate"], r["object"]
        pt = tail(p)
        if pt == "type":
            types[s] = tail(o)
        elif pt in ("label", "prefLabel", "name"):
            labels[s] = o
        elif o in subjects:
            edges.append((s, o, pt))
    nodes = {}
    for s, cls in types.items():
        cls_n = {"Ordem": "OrdemServico", "OrdemDeServico": "OrdemServico", "Centro": "CentroLogistico",
                 "TagScada": "Tag", "TagSCADA": "Tag", "Nota": "NotaManutencao"}.get(cls, cls)
        i = tail(s)
        nodes[i] = {"id": i, "label": labels.get(s, i), "classe": cls_n, "dominio": _dominio(cls_n), "uri": s}
    links = [{"source": tail(a), "target": tail(b), "predicado": p} for a, b, p in edges if tail(a) in nodes and tail(b) in nodes]
    return nodes, links, "ontobricks"


def grafo_completo():
    def build():
        if TRIPLESTORE:
            try:
                n, l, src = _build_from_ontobricks()
                if len(n) > 50:
                    return n, l, src
            except Exception as e:
                log.warning("triple store do OntoBricks indisponível (%s); usando UC", e)
        return _build_from_meta()
    return cache.get("grafo", 300, build)


def _decorate(nodes: dict):
    st = live.estado()["tags"]
    sc, se = live.sev_componentes(st), live.sev_equipamentos(st)
    out = []
    for n in nodes.values():
        n = dict(n)
        if n["classe"] == "Tag" and n["id"] in st:
            n["severidade"] = st[n["id"]]["severidade"]
            n["valor"] = st[n["id"]]["valor"]
        elif n["classe"] == "Componente":
            n["severidade"] = sc.get(n["id"], 0)
        elif n["classe"] == "Equipamento":
            n["severidade"] = se.get(n["id"], 0)
        out.append(n)
    return out


def subgrafo(foco: str | None, hops: int = 2, limite: int = 320) -> dict:
    nodes, links, src = grafo_completo()
    if not foco or foco not in nodes:
        sel = set(nodes)
    else:
        adj = defaultdict(set)
        for l in links:
            adj[l["source"]].add(l["target"])
            adj[l["target"]].add(l["source"])
        sel, q = {foco}, deque([(foco, 0)])
        while q and len(sel) < limite:
            u, dpt = q.popleft()
            if dpt >= hops:
                continue
            # prioriza vizinhos não-tag para o grafo ficar legível
            for v in sorted(adj[u], key=lambda x: nodes[x]["classe"] == "Tag"):
                if v not in sel:
                    sel.add(v)
                    q.append((v, dpt + 1))
    sub = {k: nodes[k] for k in sel}
    ls = [l for l in links if l["source"] in sel and l["target"] in sel]
    return {"nodes": _decorate(sub), "links": ls, "fonte": src}


HOP_TXT = {
    "Tag": "O tag {label} está em {sev} no SCADA (valor {valor}).",
    "Componente": "O sinal vem do componente {label}.",
    "Equipamento": "Equipamento {label}.",
    "OrdemServico": "No SAP PM: {descricao}.",
    "Material": "O reparo exige o material {label}.",
    "CentroLogistico": "Estoque disponível em {label}.",
    "ClienteCritico": "Na ponta, {label} depende desse transformador.",
}
SEV = {0: "normal", 1: "atenção", 2: "alarme", 3: "trip"}


def origem_padrao() -> str | None:
    """Equipamento de maior risco agora (telemetria × limites do UC); empate → criticidade A, depois id."""
    m, st = meta(), live.estado()["tags"]
    if not m["equipamento"]:
        return None
    eqs = sorted(m["equipamento"].values(), key=lambda e: e["equipamento_id"])
    return max(eqs, key=lambda e: (live.risco_equipamento(e["equipamento_id"], st), e.get("criticidade") == "A"))["equipamento_id"]


def _ramo_manutencao(eid: str, m: dict, st: dict, sc: dict) -> list[str]:
    """tag mais grave → componente → equipamento → OS aberta (atrasada primeiro) → componente da OS → material → centro com estoque."""
    ramo = []
    tags = [t for t in m["tag"].values() if t["equipamento_id"] == eid and t["tag_id"] in st]
    tags.sort(key=lambda t: (-st[t["tag_id"]]["severidade"], t["tag_id"]))
    comp = None
    if tags and st[tags[0]["tag_id"]]["severidade"] > 0:
        ramo += [tags[0]["tag_id"], tags[0]["componente_id"]]
        comp = tags[0]["componente_id"]
    ramo.append(eid)
    ordens = [o for o in m["ordem"] if o["equipamento_id"] == eid and o["status_sistema"] != "ENCE"]
    ordens.sort(key=lambda o: (not o.get("atrasada"), o.get("componente_id") != comp, str(o.get("data_planejada"))))
    if ordens:
        o = ordens[0]
        ramo.append(o["ordem_id"])
        if o.get("componente_id"):
            comp = o["componente_id"]
            if comp not in ramo:
                ramo.append(comp)
    if comp is None:   # sem alarme nem OS: componente mais grave do equipamento
        cs = [c["componente_id"] for c in m["comp_por_eq"].get(eid, [])]
        comp = max(cs, key=lambda c: sc.get(c, 0), default=None)
    mat = m["componente"].get(comp, {}).get("material_id") if comp else None
    if mat:
        ramo.append(mat)
        est = [x for x in m["estoque"] if x["material_id"] == mat and x["quantidade"] > 0]
        if est:
            ramo.append(max(est, key=lambda x: x["quantidade"])["centro"])
    return ramo


def _ramo_impacto(eid: str, m: dict) -> list[str]:
    """Caminho a jusante (fluxo de gás/energia) até o cliente prioritário mais exposto."""
    dest = defaultdict(list)
    for f in m["fluxo_equipamento"]:
        dest[f["origem_equipamento_id"]].append(f["destino_equipamento_id"])
    clientes = defaultdict(list)
    for c in m["cliente"]:
        clientes[c["equipamento_id"]].append(c)
    prev, q, achados = {eid: None}, deque([eid]), []
    while q:
        u = q.popleft()
        for c in clientes.get(u, []):
            achados.append((u, c))
        for v in dest.get(u, []):
            if v not in prev:
                prev[v] = u
                q.append(v)
    if not achados:
        u = max(prev, key=lambda x: len(_caminho(prev, x)))   # sem cliente: até onde o fluxo chega
        return _caminho(prev, u)
    essencial = lambda c: any(k in (str(c.get("tipo_cliente", "")) + " " + str(c.get("nome", ""))).lower() for k in ("hospital", "saúde", "saude"))
    u, c = max(achados, key=lambda x: (bool(x[1].get("prioritario")), essencial(x[1]), x[1].get("unidades_consumidoras") or 0))
    return _caminho(prev, u) + [c["cliente_id"]]


def _caminho(prev: dict, u: str) -> list[str]:
    out = []
    while u is not None:
        out.append(u)
        u = prev[u]
    return out[::-1]


def cascata(origem: str | None = None) -> dict:
    """Cascata de impacto calculada a partir dos dados: ramo 1 = manutenção e suprimentos; ramo 2 = impacto a jusante."""
    m, st = meta(), live.estado()["tags"]
    origem = origem if origem in m["equipamento"] else origem_padrao()
    sc = live.sev_componentes(st)
    ramos = [r for r in (_ramo_manutencao(origem, m, st, sc), _ramo_impacto(origem, m)) if len(r) > 1] or [[origem]]
    ids = []
    for r in ramos:
        for i in r:
            if i not in ids:
                ids.append(i)
    nodes, links, src = grafo_completo()
    keep = set(ids)
    for l in links:   # contexto de 1 salto dos nós da cascata (sem tags)
        for a, b in ((l["source"], l["target"]), (l["target"], l["source"])):
            if a in ids and nodes.get(b, {}).get("classe") not in ("Tag", None):
                keep.add(b)
    sub = _decorate({k: nodes[k] for k in keep if k in nodes})
    byid = {n["id"]: n for n in sub}
    extra = _narrativa(ramos, m, st)
    for i in ids:
        n = byid.get(i)
        if not n:
            continue
        tpl = HOP_TXT.get(n["classe"], "{label}.")
        n["descricao"] = extra.get(i) or tpl.format(label=n["label"], sev=SEV.get(n.get("severidade", 0), "normal"),
                                                   valor=(f"{n['valor']:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".") if isinstance(n.get("valor"), (int, float)) else "—"), descricao=n.get("descricao", n["label"]))
    ls = [l for l in links if l["source"] in keep and l["target"] in keep]
    return {"nodes": sub, "links": ls, "caminho": ids, "ramos": ramos, "origem": origem, "fonte": src}


def _narrativa(ramos: list, m: dict, st: dict) -> dict:
    """Frase de cada salto, gerada dos dados (fluxos, despacho, estoque, alertas)."""
    out = {}
    eqs, ins = m["equipamento"], m["instalacao"]
    tipo = {(f["origem_equipamento_id"], f["destino_equipamento_id"]): f["tipo_fluxo"] for f in m["fluxo_equipamento"]}
    desp = {d["equipamento_id"]: d for d in m["despacho"]}
    sev_eq = live.sev_equipamentos(st)
    fluxo = {}
    for r in ramos:
        for a, b in zip(r, r[1:]):
            if a in eqs and b in eqs and a not in desp:   # usina: a frase do despacho é mais útil
                via = "o gás que alimenta" if tipo.get((a, b)) == "gas" else "a energia que abastece"
                fluxo.setdefault(a, f"fornece {via} {eqs[b]['nome']}")
    cli = {c["cliente_id"]: c for c in m["cliente"]}
    for r in ramos:
        for k, x in enumerate(r):
            if x in out:
                continue
            if x in eqs:
                nome = f"{eqs[x]['nome']} ({ins.get(eqs[x]['instalacao_id'], {}).get('nome', eqs[x]['instalacao_id'])})"
                if x in desp:
                    out[x] = f"{nome} tem despacho do ONS de {desp[x]['mw_despachado']:.0f} MW; o que falta a montante vira geração abaixo do despacho."
                else:
                    partes = ([f"já opera em {SEV[sev_eq[x]]} na telemetria"] if sev_eq.get(x, 0) >= 1 else []) + ([fluxo[x]] if x in fluxo else [])
                    if partes:
                        out[x] = f"{nome} " + " e ".join(partes) + "."
            elif x in m["centro"]:
                mat = r[k - 1] if k > 0 else None
                zeros = [m["centro"][e["centro"]]["nome_centro"] for e in m["estoque"] if e["material_id"] == mat and e["quantidade"] == 0]
                q = next((e["quantidade"] for e in m["estoque"] if e["material_id"] == mat and e["centro"] == x), None)
                out[x] = f"{m['centro'][x]['nome_centro']} tem {q} un. em estoque" + (f"; {', '.join(zeros[:2])} têm zero." if zeros else ".")
            elif x in cli:
                c, eq = cli[x], (r[k - 1] if k > 0 else "")
                out[x] = (f"Na ponta: {c.get('nome', x)} ({c.get('tipo_cliente', 'cliente')}, {c.get('unidades_consumidoras', 0)} UC)"
                          + (f", atendido pelo {eqs[eq]['nome'] if eq in eqs else eq}." if eq else "."))
    return out
