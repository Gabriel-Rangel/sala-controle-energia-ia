# Sala de Controle Atlântica — contrato frontend ↔ backend

Empresa fictícia **Atlântica Energia** (gas-to-wire). Todo texto de UI em **pt-BR**.
Backend FastAPI servido no mesmo host (prefixo `/api`). Em dev o frontend usa mocks (`src/mocks/*.json`)
quando `VITE_USE_MOCKS=true`.

## Domínios de dado (cores fixas em toda a UI)
| domínio | significado | cor |
|---|---|---|
| `OT` | operação: tags SCADA, leituras, equipamentos, componentes | `#00B4D8` (ciano) |
| `ET` | engenharia: documentos, manuais, P&ID, laudos, modelo do ativo | `#FFAB00` (âmbar) |
| `IT` | corporativo/SAP: ordens de serviço, notas, materiais, estoque, centros, contratos | `#7B61FF` (violeta) |
| `NEG` | negócio: produção, despacho ONS, carga, clientes críticos | `#00B378` (verde) |
Destaque/alerta: coral `#FE5F45`; crítico `#FF3620`. Fundo base `#0B2026`, painéis `#122E36`/`#16353E`, texto `#E8F1F2`, secundário `#9EB7BE`.
Severidade: `0` normal (verde `#00B378`), `1` atenção (âmbar `#FFAB00`), `2` alarme (coral `#FE5F45`), `3` trip/crítico (`#FF3620`, pulsando).

## Equipamentos herói (os 4 com o mesmo nível de detalhe 3D)
| id | classe | instalação | narrativa |
|---|---|---|---|
| `BCS-P07` | `BCS` (bomba centrífuga submersa / ESP) | `CAMPO-SUL` | corrente oscilando, vibração e temperatura do motor subindo |
| `C-201` | `COMPRESSOR` (centrífugo, acionado por motor elétrico) | `ECOMP-SUL` | **herói**: vibração mancal LOA ↑, vazamento do selo seco ↑, OS preventiva vencida |
| `TG-01` | `TURBINA_GAS` (+ gerador) | `UTE-ATL` | derate: 182 MW vs 198 MW despachado, pressão de gás de entrada ↓ |
| `TR-07` | `TRANSFORMADOR` de potência | `SE-BARRA` | carregamento 98%, DGA (H2, C2H2) ↑, temperatura do óleo ↑, 2.300 clientes (hospital) |

### Nomes de peças (`posicao_3d`) — o modelo 3D DEVE ter um grupo/mesh nomeado para cada um
- `BCS`: `cabeca_poco`, `revestimento`, `cabo`, `bomba`, `separador_gas`, `protetor`, `motor`, `sensor_fundo`
- `COMPRESSOR`: `skid`, `motor`, `acoplamento`, `mancal_la`, `carcaca`, `mancal_loa`, `mancal_axial`, `selo_seco`, `anti_surge`, `resfriador`
- `TURBINA_GAS`: `skid_gas`, `entrada_ar`, `compressor_axial`, `camara_combustao`, `turbina`, `exaustao`, `mancal_1`, `mancal_2`, `gerador`
- `TRANSFORMADOR`: `tanque`, `bucha_at`, `bucha_bt`, `oltc`, `radiador`, `ventiladores`, `conservador`, `buchholz`

## Endpoints

### `GET /api/overview`
```json
{"ts":"2026-11-25T18:40:12Z",
 "kpis":{"producao_boe_d":92310,"plano_boe_d":95000,"gas_entregue_mm3_d":4.12,"mw_gerado":182.0,"mw_despachado":198.0,
         "pld_rs_mwh":712.4,"carga_max_pct":98.1,"ativos_em_alarme":3},
 "instalacoes":[{"id":"CAMPO-SUL","nome":"Campo Sul","tipo":"CAMPO","segmento":"Upstream","risco":0.62,"severidade":1,
                 "kpi":{"label":"Produção","valor":31200,"unidade":"boe/d"},"equipamentos":["BCS-P07","BCS-P03"]}],
 "fluxos":[{"origem":"CAMPO-SUL","destino":"ECOMP-SUL","tipo":"gas"},{"origem":"UTE-ATL","destino":"SE-BARRA","tipo":"energia"}]}
```
`tipo` ∈ `CAMPO|ECOMP|UTE|SUBESTACAO`; `segmento` ∈ `Upstream|Midstream|Geração|Distribuição`.
Instalações: `CAMPO-SUL`, `CAMPO-LESTE`, `CAMPO-NORTE`, `ECOMP-NORTE`, `ECOMP-SUL`, `UTE-ATL`, `SE-BARRA`, `SE-CENTRO`, `SE-NITEROI`, `SE-LAGOS`.

### `GET /api/equipamentos/{id}`
```json
{"id":"C-201","nome":"Compressor C-201","classe":"COMPRESSOR","fabricante":"Turbomaq","modelo":"TC-3600","instalacao_id":"ECOMP-SUL",
 "criticidade":"A","severidade":2,"risco":0.81,
 "componentes":[{"id":"C-201.MANCAL_LOA","nome":"Mancal radial LOA","posicao_3d":"mancal_loa","severidade":2,
   "tags":[{"tag_id":"ECOMP-SUL.C-201.VIB.MANCAL_LOA","grandeza":"Vibração","unidade":"mm/s","valor":6.8,
            "limite_alarme":6.0,"limite_trip":9.0,"severidade":2}]}],
 "ordens":[{"ordem_id":"4000123","tipo":"PM02","descricao":"Inspeção do selo seco","status":"ABER","data_planejada":"2026-11-07","atrasada":true}],
 "documentos":[{"documento_id":"DOC-C201-MAN","tipo":"Manual","titulo":"Manual do fabricante — TC-3600"}]}
```

### `GET /api/live/{equipamento_id}` (poll ~2 s)
`{"ts":"...","tags":{"<tag_id>":{"valor":6.83,"severidade":2}},"componentes":{"<componente_id>":2}}`

### `GET /api/tags/{tag_id}/trend?min=60`
`{"tag_id":"...","unidade":"mm/s","limite_alarme":6.0,"limite_trip":9.0,"pontos":[{"ts":"...","valor":5.9}]}`

### `GET /api/componentes/{componente_id}/contexto`
```json
{"ordens":[...],
 "materiais":[{"material_id":"100045","descricao":"Selo seco tandem 3600","estoque":[{"centro":"2100","centro_nome":"Base Norte","quantidade":0},
                                                                                    {"centro":"2300","centro_nome":"Base Macaé","quantidade":1}]}],
 "documentos":[{"titulo":"Manual TC-3600 — Cap. 7 Selo seco","trecho":"Vazamento primário acima de 3 Nm³/h exige inspeção..."}]}
```

### `GET /api/grafo?foco=C-201&hops=2`  e  `GET /api/grafo/cascata?origem=C-201`
```json
{"nodes":[{"id":"C-201","label":"Compressor C-201","classe":"Equipamento","dominio":"OT","severidade":2},
          {"id":"4000123","label":"OS 4000123 — Inspeção selo seco","classe":"OrdemServico","dominio":"IT"}],
 "links":[{"source":"C-201","target":"4000123","predicado":"possuiOrdem"}],
 "caminho":["ECOMP-SUL.C-201.VIB.MANCAL_LOA","C-201","4000123","100045","2300","UTE-ATL","TG-01","SE-BARRA","TR-07"]}
```
`caminho` só vem em `/cascata` (sequência de ids a destacar e animar). Classes previstas:
`Instalacao, Equipamento, Componente, Tag, Documento, OrdemServico, NotaManutencao, Material, Estoque, CentroLogistico, ContratoGas, Despacho, ClienteCritico`.

### Simulador (onda de calor)
`POST /api/simulador/iniciar` · `POST /api/simulador/parar` · `POST /api/simulador/reset` · `GET /api/simulador/status`
→ `{"ativo":true,"fase":"degradacao","t_seg":84,"taxa_msgs_s":180,"mensagens_enviadas":15230}`

### Agentes
`GET /api/agentes` → `[{"id":"saude","nome":"Saúde de Ativos","status":"analisando","ultimos":[...]},...]`
`POST /api/agentes/diagnostico {"equipamento_id":"TG-01"}` → `{"run_id":"...","passos":[{"agente":"despacho","texto":"..."}],"causa_raiz":"...",
 "acoes":[{"id":"A1","titulo":"Usar linepack e redistribuir gás","impacto_rs":412000,"risco":"baixo","requer_aprovacao":false}]}`
`POST /api/acoes/{id}/aprovar` → `{"ok":true,"ordem_sap":"4000188"}`

### Genie
`GET /api/genie/config` → `{"embed_url":"https://.../genie/rooms/<id>?embed=true"}`

## Frontend notes
Adições compatíveis (o backend pode ignorá-las; o frontend tem fallback para todas).

- **`GET /api/config`** → `{"ontobricks_url":"https://..."}` — URL do botão "Abrir no OntoBricks" na página do grafo. Ausente/`null` ⇒ botão desabilitado.
- **Sentido do alarme (sem campo novo):** se `limite_trip < limite_alarme`, o frontend trata a tag como alarme por **valor baixo** (ex.: `UTE-ATL.TG-01.PRES.GAS_ENTRADA` 23,0/19,5; `UTE-ATL.TG-01.POT.ATIVA` 190/160) e sombreia a zona abaixo do limite no gráfico. `limite_alarme`/`limite_trip` podem ser `null`.
- **Grafo / cascata:** nós podem trazer `"descricao"` (frase pt-BR do painel de narrativa; fallback = `label`). `/api/grafo/cascata` pode trazer `"ramos": [[...],[...]]` (sequências ligadas por arestas, animadas em ordem; fallback = `caminho` como um único ramo). Se um par consecutivo não tiver aresta em `links`, o frontend desenha uma aresta sintética de cascata. Se `/cascata?origem=<foco>` der 404, o frontend tenta `origem=C-201`.
- **Agentes:** `ultimos` aceita `string[]` **ou** `[{"ts":"18:39","texto":"...","severidade":2}]`. `passos[].agente` usa os ids `saude|despacho|rede` (outros valores são mapeados por similaridade). `acoes[]` aceita opcionais `"descricao"` e `"agente"`. Ações com `requer_aprovacao=true` pedem confirmação inline; as demais aparecem como "Executar" e chamam o mesmo `POST /api/acoes/{id}/aprovar`.
- **Genie (chat):** `POST /api/genie/perguntar` body `{"pergunta":"...","conversation_id":null|"..."}` → `{"conversation_id":"...","texto":"...","sql":"SELECT ..."|null,"colunas":[...],"linhas":[[...]],"sugestoes":["..."]}` (pode levar 5–20 s; a UI mostra "Entendendo a pergunta → Gerando SQL → Consultando dados"). Gráfico automático quando há exatamente 2 colunas e a 2ª é numérica (linha se a 1ª parece hora/data, barras caso contrário). `GET /api/genie/config` com `embed_url` não vazio habilita uma aba secundária "Espaço Genie" (iframe).
- **Erros:** respostas não-2xx podem trazer `{"detail":"mensagem pt-BR"}` — o texto é exibido ao usuário.
