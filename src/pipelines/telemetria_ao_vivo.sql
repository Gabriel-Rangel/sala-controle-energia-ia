-- Sala de Controle — telemetria ao vivo (Lakeflow Spark Declarative Pipelines)
-- Zerobus → <schema>_raw.scada_leituras (bronze)  →  leitura_live (silver enriquecida)  →  tag_estado (último valor por tag, SCD1)
-- tag_estado é consultada pelo Genie e pelos agentes; o app lê o bronze para a visão ao vivo.
-- Parâmetros (configuração do pipeline no bundle): catalog, schema_raw, starting_timestamp.

CREATE OR REFRESH STREAMING TABLE leitura_live (
  CONSTRAINT tag_valida EXPECT (tag_id IS NOT NULL) ON VIOLATION DROP ROW,
  CONSTRAINT valor_valido EXPECT (valor IS NOT NULL AND NOT isnan(valor)) ON VIOLATION DROP ROW
)
CLUSTER BY (equipamento_id, ts)
COMMENT 'Telemetria SCADA ao vivo enriquecida com componente, limites e severidade (0 normal, 1 atenção, 2 alarme, 3 trip). [domínio OT, silver]'
AS SELECT
  r.tag_id, r.equipamento_id, t.componente_id, t.grandeza, t.unidade, r.ts, r.valor, r.qualidade,
  t.limite_alarme, t.limite_trip, t.direcao_limite,
  CASE
    WHEN t.limite_alarme IS NULL THEN 0
    WHEN t.direcao_limite = 'alto' AND t.limite_trip IS NOT NULL AND r.valor >= t.limite_trip THEN 3
    WHEN t.direcao_limite = 'alto' AND r.valor >= t.limite_alarme THEN 2
    WHEN t.direcao_limite = 'alto' AND r.valor >= t.limite_alarme - (t.limite_alarme - t.valor_nominal) * 0.25 THEN 1
    WHEN t.direcao_limite = 'baixo' AND t.limite_trip IS NOT NULL AND r.valor <= t.limite_trip THEN 3
    WHEN t.direcao_limite = 'baixo' AND r.valor <= t.limite_alarme THEN 2
    WHEN t.direcao_limite = 'baixo' AND r.valor <= t.limite_alarme + (t.valor_nominal - t.limite_alarme) * 0.25 THEN 1
    ELSE 0 END AS severidade
-- startingTimestamp (configuração do pipeline): num full refresh, ignora o acumulado antigo do Zerobus.
-- Só vale para checkpoint novo. Padrão 1970-01-01 = lê tudo.
FROM STREAM `${catalog}`.`${schema_raw}`.scada_leituras WITH (startingTimestamp = '${starting_timestamp}') AS r
JOIN tag_scada t ON r.tag_id = t.tag_id;

CREATE OR REFRESH STREAMING TABLE tag_estado
COMMENT 'Último valor e severidade de cada tag SCADA (estado atual do gêmeo digital). [domínio OT, gold]'
TBLPROPERTIES (delta.enableChangeDataFeed = true);

CREATE FLOW tag_estado_cdc AS AUTO CDC INTO tag_estado
FROM STREAM(leitura_live)
KEYS (tag_id)
SEQUENCE BY ts
COLUMNS tag_id, equipamento_id, componente_id, grandeza, unidade, ts, valor, severidade
STORED AS SCD TYPE 1;
