# -*- coding: utf-8 -*-
"""Genie Conversation API: perguntas em linguagem natural sobre as tabelas governadas da operação."""
from __future__ import annotations
import os, logging
from .db import w

log = logging.getLogger("atl.genie")
SPACE_ID = os.getenv("GENIE_SPACE_ID", "").strip()
SPACE_TITLE = os.getenv("GENIE_SPACE_TITLE") or f"Sala de Controle — {os.getenv('CATALOG', 'main')}.{os.getenv('SCHEMA', 'sala_controle')}"
if SPACE_ID in ("__unset__", "none"):
    SPACE_ID = ""


def space_id() -> str:
    """Id do espaço Genie: variável de ambiente ou, se vazia, busca pelo título (criado pelo job de setup)."""
    global SPACE_ID
    if not SPACE_ID:
        try:
            tok = None
            while not SPACE_ID:
                r = w.api_client.do("GET", "/api/2.0/genie/spaces", query={"page_size": 100, **({"page_token": tok} if tok else {})})
                for sp in r.get("spaces", []):
                    if (sp.get("title") or "").strip() == SPACE_TITLE:
                        SPACE_ID = sp["space_id"]
                        break
                tok = r.get("next_page_token")
                if not tok:
                    break
        except Exception as e:
            log.warning("não foi possível localizar o espaço Genie pelo título: %s", e)
    return SPACE_ID


def perguntar(pergunta: str, conversation_id: str | None = None) -> dict:
    sid = space_id()
    if not sid:
        raise RuntimeError("Espaço Genie não encontrado: rode o job de setup ou defina GENIE_SPACE_ID")
    if conversation_id:
        msg = w.genie.create_message_and_wait(sid, conversation_id, pergunta)
    else:
        msg = w.genie.start_conversation_and_wait(sid, pergunta)
    out = {"conversation_id": msg.conversation_id, "texto": "", "sql": None, "colunas": [], "linhas": [], "sugestoes": []}
    for att in msg.attachments or []:
        if att.text and att.text.content:
            out["texto"] += ("\n\n" if out["texto"] else "") + att.text.content.strip()
        if att.query:
            out["sql"] = att.query.query
            if att.query.description:
                out["texto"] = (att.query.description.strip() + ("\n\n" + out["texto"] if out["texto"] else ""))
            try:
                res = w.genie.get_message_attachment_query_result(sid, msg.conversation_id, msg.id, att.attachment_id)
                sr = res.statement_response
                out["colunas"] = [c.name for c in sr.manifest.schema.columns]
                out["linhas"] = (sr.result.data_array or [])[:200] if sr.result else []
            except Exception as e:
                log.warning("sem resultado da consulta Genie: %s", e)
        if getattr(att, "suggested_questions", None) and att.suggested_questions.questions:
            out["sugestoes"] = list(att.suggested_questions.questions)[:3]
    if not out["texto"] and out["linhas"]:
        out["texto"] = f"{len(out['linhas'])} linha(s) encontradas."
    return out
