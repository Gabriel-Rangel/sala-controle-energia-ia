# -*- coding: utf-8 -*-
"""Cria schemas, volume de landing e a tabela bronze que recebe a telemetria via Zerobus Ingest."""
from _comum import args, spark

a = args(); s = spark()
c = f"`{a.catalog}`"
s.sql(f"CREATE SCHEMA IF NOT EXISTS {c}.`{a.schema}` COMMENT 'Sala de Controle — dados de operação (OT), engenharia (ET), SAP (IT) e negócio'")
s.sql(f"CREATE SCHEMA IF NOT EXISTS {c}.`{a.raw}` COMMENT 'Sala de Controle — bronze da telemetria SCADA recebida via Zerobus'")
s.sql(f"CREATE VOLUME IF NOT EXISTS {c}.`{a.schema}`.landing COMMENT 'Arquivos Parquet dos dados de exemplo'")
s.sql(f"""CREATE TABLE IF NOT EXISTS {c}.`{a.raw}`.scada_leituras (
  tag_id STRING COMMENT 'Tag SCADA (FK tag_scada)',
  equipamento_id STRING COMMENT 'Equipamento dono da tag',
  ts TIMESTAMP COMMENT 'Instante da leitura (UTC)',
  valor DOUBLE COMMENT 'Valor medido',
  qualidade STRING COMMENT 'Qualidade OPC (GOOD/BAD/UNCERTAIN)',
  origem STRING COMMENT 'Gateway de borda que publicou a leitura')
COMMENT 'Telemetria SCADA bruta publicada pelo gateway de borda via Zerobus Ingest. [domínio OT, bronze]'""")
print("ok ddl", a.catalog, a.schema, a.raw)
