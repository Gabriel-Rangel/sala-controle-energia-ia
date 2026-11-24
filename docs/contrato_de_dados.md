# Contrato de dados

O app, os agentes e o Genie leem **apenas** as tabelas do schema configurado (`<catálogo>.<schema>`) e a tabela bronze `<schema>_raw.scada_leituras`. Para usar dados reais, alimente essas tabelas com os mesmos nomes, colunas e chaves a partir das suas fontes. O job de setup carrega dados de exemplo da Atlântica Energia (fictícia) nas mesmas tabelas.

## Cenário × dados

| | Onde fica | Serve para |
|---|---|---|
| **Cenário** | `app/backend/model.py` | Frota de exemplo (instalações, equipamentos, tags), física simplificada da onda de calor e simulador do gateway de borda |
| **Dados** | tabelas do Unity Catalog (abaixo) | O que o app mostra, o que os agentes consultam e o que o Genie responde |

Com dados reais, o simulador deixa de ser necessário: o gateway de borda (ou o historian) publica na tabela bronze, com o mesmo esquema. O `model.py` continua definindo a posição de cada sensor no modelo 3D (`posicao_3d`) dos quatro equipamentos de exemplo; equipamentos novos aparecem no grafo, nos agentes e no Genie, mas precisam de um modelo 3D próprio no frontend.

## Rotas de ingestão recomendadas

| Domínio | Fonte típica | Rota na Databricks |
|---|---|---|
| OT · telemetria | SCADA/DCS, gateway OPC-UA/MQTT, historian | [Zerobus Ingest](https://docs.databricks.com/aws/en/ingestion/zerobus-overview) direto na tabela bronze |
| IT · SAP PM/MM | SAP S/4HANA, SAP BW | [SAP Business Data Cloud Connect](https://docs.databricks.com/aws/en/opensharing/sap-bdc) (compartilhamento sem cópia) ou [SAP Databricks](https://docs.databricks.com/sap/en/) |
| ET · engenharia | Manuais, laudos, P&ID, cadastro de ativos | [Auto Loader](https://docs.databricks.com/aws/en/ingestion/cloud-object-storage/auto-loader/) + [`ai_parse_document`](https://docs.databricks.com/aws/en/sql/language-manual/functions/ai_parse_document) |
| NEG · negócio | Produção, despacho ONS, PLD, contratos, clientes | [Lakeflow Connect](https://docs.databricks.com/aws/en/ingestion/lakeflow-connect/) (bancos e SaaS) ou arquivos |

## Telemetria ao vivo (bronze)

#### `<schema>_raw.scada_leituras`

Recebida via Zerobus. O Zerobus não evolui o esquema sozinho: mantenha os produtores alinhados com estas colunas.

| Coluna | Tipo | Descrição |
|---|---|---|
| `tag_id` | string | Tag SCADA (FK `tag_scada.tag_id`) |
| `equipamento_id` | string | Equipamento dono da tag |
| `ts` | timestamp | Instante da leitura (UTC). Pelo SDK, em microssegundos desde a época |
| `valor` | double | Valor medido |
| `qualidade` | string | Qualidade OPC (GOOD/BAD/UNCERTAIN) |
| `origem` | string | Gateway que publicou |

O pipeline gera a partir dela `leitura_live` (leituras enriquecidas com limites e severidade) e `tag_estado` (último valor e severidade por tag), usadas pelo Genie e pelos agentes.

## Tabelas do schema

### OT · operação (SCADA)

#### `instalacao`

Instalações da Atlântica Energia: campos de produção, estações de compressão (ECOMP), usina termelétrica (UTE) e subestações.

- **Chave primária:** instalacao_id

| Coluna | Tipo | Descrição |
|---|---|---|
| `instalacao_id` | string |  |
| `nome` | string |  |
| `tipo` | string | CAMPO, ECOMP, UTE ou SUBESTACAO |
| `segmento` | string | Upstream, Midstream, Geração ou Distribuição |
| `regiao` | string |  |
| `lat` | double |  |
| `lon` | double |  |
| `capacidade` | double |  |
| `unidade_capacidade` | string |  |

#### `fluxo_instalacao`

Topologia física: de qual instalação para qual instalação flui gás ou energia.

- **Chaves estrangeiras:** `origem_instalacao_id` → `instalacao.instalacao_id`; `destino_instalacao_id` → `instalacao.instalacao_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `origem_instalacao_id` | string |  |
| `destino_instalacao_id` | string |  |
| `tipo_fluxo` | string | gas ou energia |
| `capacidade` | double |  |

#### `equipamento`

Equipamentos críticos (modelo do ativo): bombas BCS, compressores, turbinas a gás e transformadores. numero_sap = EQUNR no SAP PM.

- **Chave primária:** equipamento_id
- **Chaves estrangeiras:** `instalacao_id` → `instalacao.instalacao_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `equipamento_id` | string |  |
| `nome` | string |  |
| `classe` | string | BCS, COMPRESSOR, TURBINA_GAS ou TRANSFORMADOR |
| `instalacao_id` | string |  |
| `fabricante` | string |  |
| `modelo` | string |  |
| `ano_instalacao` | bigint |  |
| `criticidade` | string | A (mais crítico), B ou C |
| `potencia_nominal` | double |  |
| `numero_sap` | string |  |
| `status_operacional` | string |  |

#### `fluxo_equipamento`

Cascata física entre equipamentos: qual equipamento alimenta qual (gás ou energia).

- **Chaves estrangeiras:** `origem_equipamento_id` → `equipamento.equipamento_id`; `destino_equipamento_id` → `equipamento.equipamento_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `origem_equipamento_id` | string |  |
| `destino_equipamento_id` | string |  |
| `tipo_fluxo` | string |  |

#### `componente`

Componentes de cada equipamento (mancais, selo seco, motor, buchas, OLTC...). posicao_3d liga o componente à peça do gêmeo 3D.

- **Chave primária:** componente_id
- **Chaves estrangeiras:** `equipamento_id` → `equipamento.equipamento_id`; `material_id` → `material.material_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `componente_id` | string |  |
| `equipamento_id` | string |  |
| `nome` | string |  |
| `tipo` | string |  |
| `posicao_3d` | string |  |
| `material_id` | string | Material SAP (sobressalente) usado no componente |

#### `tag_scada`

Pontos de medição SCADA/historian (PI) por componente, com limites de alarme e trip.

- **Chave primária:** tag_id
- **Chaves estrangeiras:** `componente_id` → `componente.componente_id`; `equipamento_id` → `equipamento.equipamento_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `tag_id` | string |  |
| `equipamento_id` | string |  |
| `componente_id` | string |  |
| `grandeza` | string |  |
| `sigla` | string |  |
| `unidade` | string |  |
| `valor_nominal` | double |  |
| `limite_alarme` | double |  |
| `limite_trip` | double |  |
| `direcao_limite` | string | alto = alarma acima do limite; baixo = alarma abaixo |
| `ponto_historian` | string | Referência do ponto no historian PI |

#### `leitura_minuto`

Telemetria SCADA consolidada em 1 minuto (últimos 7 dias).

- **Chaves estrangeiras:** `tag_id` → `tag_scada.tag_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `tag_id` | string |  |
| `equipamento_id` | string |  |
| `ts` | timestamp |  |
| `valor` | double | Valor medido na unidade do tag |


### ET · engenharia

#### `documento`

Documentos de engenharia (ET): manuais, P&IDs, laudos de inspeção e procedimentos, com resumo do conteúdo.

- **Chave primária:** documento_id
- **Chaves estrangeiras:** `equipamento_id` → `equipamento.equipamento_id`; `componente_id` → `componente.componente_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `documento_id` | string |  |
| `tipo_documento` | string |  |
| `titulo` | string |  |
| `equipamento_id` | string |  |
| `componente_id` | string |  |
| `data_emissao` | date |  |
| `caminho_arquivo` | string |  |
| `resumo` | string | Trecho-chave do documento |


### IT · SAP PM/MM

#### `centro_logistico`

Centros logísticos SAP (WERKS): bases de manutenção e almoxarifados.

- **Chave primária:** centro

| Coluna | Tipo | Descrição |
|---|---|---|
| `centro` | string |  |
| `nome_centro` | string |  |
| `cidade` | string |  |
| `tipo_centro` | string |  |
| `lat` | double |  |
| `lon` | double |  |

#### `material`

Mestre de materiais SAP MM (MATNR): sobressalentes críticos, lead time e preço.

- **Chave primária:** material_id

| Coluna | Tipo | Descrição |
|---|---|---|
| `material_id` | string |  |
| `descricao` | string |  |
| `grupo_material` | string |  |
| `unidade` | string |  |
| `criticidade` | string |  |
| `lead_time_dias` | bigint |  |
| `preco_unitario_rs` | double |  |

#### `estoque`

Estoque SAP MM por material e centro (MARD).

- **Chaves estrangeiras:** `material_id` → `material.material_id`; `centro` → `centro_logistico.centro`

| Coluna | Tipo | Descrição |
|---|---|---|
| `material_id` | string |  |
| `centro` | string |  |
| `deposito` | string |  |
| `quantidade` | bigint | Quantidade disponível em estoque |

#### `lista_tecnica`

Lista técnica (BOM) SAP: quais materiais compõem cada componente de equipamento.

- **Chaves estrangeiras:** `equipamento_id` → `equipamento.equipamento_id`; `componente_id` → `componente.componente_id`; `material_id` → `material.material_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `equipamento_id` | string |  |
| `componente_id` | string |  |
| `material_id` | string |  |
| `quantidade` | bigint |  |

#### `ordem_servico`

Ordens de manutenção SAP PM (AUFNR): PM01 corretiva, PM02 preventiva, PM03 preditiva.

- **Chave primária:** ordem_id
- **Chaves estrangeiras:** `equipamento_id` → `equipamento.equipamento_id`; `componente_id` → `componente.componente_id`; `nota_id` → `nota_manutencao.nota_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `ordem_id` | string |  |
| `tipo_ordem` | string |  |
| `descricao_tipo` | string |  |
| `equipamento_id` | string |  |
| `componente_id` | string |  |
| `descricao` | string |  |
| `status_sistema` | string | ABER aberta, LIB liberada, ENCE encerrada |
| `prioridade` | bigint |  |
| `data_planejada` | date |  |
| `data_conclusao` | date |  |
| `centro_trabalho` | string |  |
| `custo_estimado_rs` | double |  |
| `nota_id` | string |  |
| `atrasada` | boolean | Ordem não encerrada com data planejada vencida |

#### `nota_manutencao`

Notas de manutenção SAP PM (QMEL): sintomas registrados pela operação.

- **Chave primária:** nota_id
- **Chaves estrangeiras:** `equipamento_id` → `equipamento.equipamento_id`; `componente_id` → `componente.componente_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `nota_id` | string |  |
| `tipo_nota` | string |  |
| `equipamento_id` | string |  |
| `componente_id` | string |  |
| `descricao` | string |  |
| `data_nota` | date |  |
| `notificador` | string |  |


### NEG · negócio

#### `contrato_gas`

Contratos de fornecimento/transporte de gás, com take-or-pay e penalidade diária.

- **Chave primária:** contrato_id
- **Chaves estrangeiras:** `origem_instalacao_id` → `instalacao.instalacao_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `contrato_id` | string |  |
| `origem_instalacao_id` | string |  |
| `destino` | string |  |
| `volume_mmm3_dia` | double |  |
| `take_or_pay_pct` | double |  |
| `penalidade_dia_rs` | double |  |
| `modalidade` | string |  |

#### `producao_diaria`

Produção diária por campo (óleo, gás, boe) vs plano.

- **Chaves estrangeiras:** `instalacao_id` → `instalacao.instalacao_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `data` | date |  |
| `instalacao_id` | string |  |
| `oleo_bbl` | bigint |  |
| `gas_mmm3` | double |  |
| `producao_boe` | bigint |  |
| `plano_boe` | bigint |  |

#### `despacho_ons`

Despacho horário do ONS por turbina: MW despachado vs gerado e PLD (R$/MWh).

- **Chaves estrangeiras:** `instalacao_id` → `instalacao.instalacao_id`; `equipamento_id` → `equipamento.equipamento_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `ts_hora` | timestamp |  |
| `instalacao_id` | string |  |
| `equipamento_id` | string |  |
| `mw_despachado` | double |  |
| `mw_gerado` | double |  |
| `pld_rs_mwh` | double |  |

#### `cliente_critico`

Clientes atendidos por cada transformador, incluindo hospitais e eletrodependentes (DEC/FEC).

- **Chave primária:** cliente_id
- **Chaves estrangeiras:** `equipamento_id` → `equipamento.equipamento_id`

| Coluna | Tipo | Descrição |
|---|---|---|
| `cliente_id` | string |  |
| `nome` | string |  |
| `tipo_cliente` | string |  |
| `equipamento_id` | string |  |
| `unidades_consumidoras` | bigint |  |
| `prioritario` | boolean | Cliente com prioridade de atendimento |

