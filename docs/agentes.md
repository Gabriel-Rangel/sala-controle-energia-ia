# Agentes no Agent Runtime (opcional)

Por padrão, os três agentes (Saúde de Ativos, Produção & Despacho e Rede) rodam **dentro do app** da Sala de Controle: o app levanta os fatos com consultas SQL e pede a um modelo da Foundation Model API o raciocínio e o ranking das ações.

O projeto [`agentes/`](../agentes/) traz a mesma capacidade no formato que a Databricks recomenda para agentes customizados: **[Agent Bricks](https://docs.databricks.com/aws/en/agents/) + [Agent Runtime](https://docs.databricks.com/aws/en/agents/deploy/agent-runtime)**.

| | Agentes embutidos (padrão) | Agent Runtime (`agentes/`) |
|---|---|---|
| Onde rodam | No processo do app da Sala de Controle | App próprio (`agent-bricks-sala-agentes`), servido pelo [`DurableAgentServer`](https://docs.databricks.com/aws/en/agents/deploy/agent-server) |
| Arquitetura | 1 chamada ao modelo com fatos coletados em código | **Supervisor + 3 especialistas** (OpenAI Agents SDK) no mesmo deploy; o supervisor aciona os especialistas como ferramentas |
| Acesso aos dados | SQL fixo no backend | **Funções do Unity Catalog** como ferramentas (`alarmes_ativos`, `equipamentos_conectados`, `ordens_abertas`, `estoque_pecas`, `despacho_geracao`, `clientes_atendidos`), com permissão `EXECUTE` e linhagem no UC |
| Modelos | Endpoint configurado no bundle | Pelo [Unity Gateway](https://docs.databricks.com/aws/en/unity-gateway/) (`system.ai.*`): supervisor `claude-sonnet-5-5`, especialistas `claude-haiku-5-5` (`MODELO_ESPECIALISTAS`) |
| Observabilidade | Logs do app | [MLflow Tracing](https://docs.databricks.com/aws/en/mlflow3/genai/tracing/overview) de cada especialista e de cada ferramenta |
| Reuso | Só pelo app | Qualquer cliente que chame `/api/invocations` (outro app, Genie One, notebooks) |
| Tempo por diagnóstico | ~15–20 s | ~45–50 s (cada chamada de função do UC executa no SQL warehouse) |

O app usa o agente hospedado quando `agent_url` está definido. Se o agente falhar ou demorar mais de 5 min, o app volta para os agentes embutidos.

> O CLI do Agent Bricks é **experimental (Beta)**: comandos e APIs podem mudar. Veja o [quickstart](https://docs.databricks.com/aws/en/agents/quickstart).

## Pré-requisitos

- Tudo do README principal, com o job de setup já executado. A tarefa `funcoes_agentes` cria as funções do UC.
- `uv` e o CLI: `uv tool install databricks-agentbricks`, depois `agentbricks login --profile <perfil>`.

## Rodar localmente

```bash
./scripts/configurar_agentes.sh <catalogo> <schema> <perfil>   # preenche agentes/agent.toml e cria agentes/.env
cd agentes
agentbricks dev                                                 # chat em http://localhost:8000 e API em /api/invocations
```

Para ligar o app local da Sala de Controle a esse agente, rode o backend com `AGENT_URL=http://localhost:8000` (veja "Desenvolvimento local" no README).

Teste direto:

```bash
curl -X POST http://localhost:8000/api/invocations -H 'Content-Type: application/json' \
  -d "{\"id\":\"$(uuidgen)\",\"session_id\":\"$(uuidgen)\",\"input\":[{\"role\":\"user\",\"content\":\"SINTOMA: TG-01\"}]}"
```

## Publicar no Agent Runtime

```bash
./scripts/publicar_agentes.sh             # agentbricks deploy + CAN USE para o app da Sala de Controle; imprime o agent_url
```

O script cria o app `agent-bricks-sala-agentes` e o experimento de tracing, e mostra o `agent_url`. Coloque esse valor no `target.yml` da Sala de Controle e refaça o deploy (`./scripts/deploy.sh`):

```yaml
      agent_url: https://agent-bricks-sala-agentes-<workspace-id>.<...>.databricksapps.com
```

O primeiro deploy do agente leva ~4 min; os seguintes, menos de 1 min.

**Observações:**
- O `agentbricks deploy` envia só os arquivos que o git não ignora. Por isso o `agentes/agent.toml` é versionado com os marcadores `{CATALOGO}.{SCHEMA}`, e o `configurar_agentes.sh` os preenche antes do deploy. Não faça commit do arquivo preenchido.
- **Memória e sessões gerenciadas** são opcionais e exigem o preview *Agent Memory Sessions* (Settings → Feature Previews). Sem o preview, o deploy recusa um `agent.toml` com stores declarados. Depois de ligar o preview, use `agentbricks memory bind` e `agentbricks sessions bind` ([doc](https://docs.databricks.com/aws/en/agents/custom-agents/stateful-agents)).

**Permissões:**
- As ferramentas usam `auth = "user"`: cada função do UC roda com a identidade de **quem chama o agente**. Quando quem chama é o app da Sala de Controle, é o service principal dele. A tarefa `grants` do setup já concede `EXECUTE` e `SELECT` no schema a esse service principal.
- O app da Sala de Controle precisa de **CAN USE** no app `agent-bricks-sala-agentes`; o `publicar_agentes.sh` concede essa permissão. Veja [permissões de apps](https://docs.databricks.com/aws/en/dev-tools/databricks-apps/permissions).
