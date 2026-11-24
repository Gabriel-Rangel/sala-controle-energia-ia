# -*- coding: utf-8 -*-
"""Acesso a dados: SQL warehouse (Delta/UC, analítico + bronze do Zerobus) e Lakebase (estado operacional,
ações aprovadas). Autenticação sempre pelo service principal do app (Config/WorkspaceClient)."""
from __future__ import annotations
import os, time, threading, logging
from typing import Any
from databricks.sdk import WorkspaceClient
from databricks.sdk.service.sql import StatementParameterListItem

log = logging.getLogger("atl.db")
CATALOG = os.getenv("CATALOG", "main")
SCHEMA = os.getenv("SCHEMA", "sala_controle")
RAW = os.getenv("RAW_TABLE") or os.getenv("ZEROBUS_TABLE_NAME") or f"{CATALOG}.{SCHEMA}_raw.scada_leituras"
WAREHOUSE_ID = os.getenv("DATABRICKS_WAREHOUSE_ID", "")
LAKEBASE_ENDPOINT = os.getenv("LAKEBASE_ENDPOINT", "")   # projects/<projeto>/branches/<branch>/endpoints/<endpoint>

class _ClientePreguicoso:
    """WorkspaceClient criado no primeiro uso (o import do app não depende de rede)."""
    _c = None

    def __getattr__(self, nome):
        if _ClientePreguicoso._c is None:
            _ClientePreguicoso._c = WorkspaceClient()
        return getattr(_ClientePreguicoso._c, nome)


w = _ClientePreguicoso()


def T(name: str) -> str:
    return f"{CATALOG}.{SCHEMA}.{name}"


def sql(statement: str, params: dict[str, Any] | None = None) -> list[dict]:
    """Statement Execution API (serverless warehouse). Retorna lista de dicts com tipos simples."""
    ps = [StatementParameterListItem(name=k, value=None if v is None else str(v)) for k, v in (params or {}).items()]
    t0 = time.perf_counter()
    r = w.statement_execution.execute_statement(warehouse_id=WAREHOUSE_ID, statement=statement, parameters=ps or None,
                                                wait_timeout="30s")
    st = r.status.state.value if r.status and r.status.state else "?"
    if st != "SUCCEEDED":
        raise RuntimeError(f"SQL {st}: {r.status.error.message if r.status and r.status.error else ''}")
    cols = [(c.name, c.type_name.value if c.type_name else "STRING") for c in r.manifest.schema.columns]
    rows = []
    for arr in (r.result.data_array or []) if r.result else []:
        d = {}
        for (n, ty), v in zip(cols, arr):
            if v is not None and ty in ("INT", "LONG", "SHORT", "BYTE"):
                v = int(v)
            elif v is not None and ty in ("DOUBLE", "FLOAT", "DECIMAL"):
                v = float(v)
            elif v is not None and ty == "BOOLEAN":
                v = v in ("true", "True", True)
            d[n] = v
        rows.append(d)
    log.debug("sql %.0f ms %s", (time.perf_counter() - t0) * 1000, statement[:80])
    return rows


class TTLCache:
    def __init__(self):
        self._d, self._lock = {}, threading.Lock()

    def get(self, key, ttl, fn):
        now = time.time()
        with self._lock:
            hit = self._d.get(key)
            if hit and now - hit[0] < ttl:
                return hit[1]
        val = fn()
        with self._lock:
            self._d[key] = (time.time(), val)
        return val


cache = TTLCache()

# ------------------------------------------------------------------ Lakebase
_pool = None
try:
    import psycopg
    from psycopg_pool import ConnectionPool

    def _pg_password() -> str:
        if LAKEBASE_ENDPOINT:
            try:
                return w.api_client.do("POST", "/api/2.0/postgres/credentials", body={"endpoint": LAKEBASE_ENDPOINT})["token"]
            except Exception as e:
                log.warning("credencial Lakebase via endpoint falhou (%s); usando token OAuth do app", e)
        return w.config.oauth_token().access_token

    class _OAuthConnection(psycopg.Connection):
        @classmethod
        def connect(cls, conninfo="", **kwargs):
            kwargs["password"] = _pg_password()
            return super().connect(conninfo, **kwargs)
except Exception:  # pragma: no cover
    psycopg = None


def pg_available() -> bool:
    return psycopg is not None and bool(os.getenv("PGHOST"))


def pool():
    global _pool
    if _pool is None:
        conninfo = (f"host={os.getenv('PGHOST')} port={os.getenv('PGPORT', '5432')} "
                    f"dbname={os.getenv('PGDATABASE', 'databricks_postgres')} "
                    f"user={os.getenv('PGUSER') or os.getenv('DATABRICKS_CLIENT_ID')} sslmode=require")
        _pool = ConnectionPool(conninfo, connection_class=_OAuthConnection, min_size=1, max_size=4,
                               max_lifetime=2700, open=True, kwargs={"autocommit": True})
    return _pool


def pg(statement: str, params=None) -> list[dict]:
    with pool().connection() as c, c.cursor() as cur:
        cur.execute(statement, params or ())
        if not cur.description:
            return []
        names = [d.name for d in cur.description]
        return [dict(zip(names, row)) for row in cur.fetchall()]


def pg_init():
    """Tabelas operacionais do app (idempotente)."""
    pg("""CREATE SCHEMA IF NOT EXISTS sala""")
    pg("""CREATE TABLE IF NOT EXISTS sala.acao (
            acao_id text PRIMARY KEY, run_id text, equipamento_id text, titulo text, detalhe text,
            impacto_rs double precision, risco text, requer_aprovacao boolean, status text,
            ordem_sap text, aprovado_por text, criado_em timestamptz DEFAULT now(), aprovado_em timestamptz)""")
    pg("""CREATE TABLE IF NOT EXISTS sala.diagnostico (
            run_id text PRIMARY KEY, equipamento_id text, payload jsonb, criado_em timestamptz DEFAULT now())""")
    pg("""CREATE TABLE IF NOT EXISTS sala.memoria_agente (
            id bigserial PRIMARY KEY, agente text, equipamento_id text, decisao text, resultado text,
            criado_em timestamptz DEFAULT now())""")
