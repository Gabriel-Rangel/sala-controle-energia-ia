# Ontologia com OntoBricks (opcional)

O app funciona sem este passo: o grafo OT·ET·IT e a cascata de impacto são montados a partir das **chaves primárias e estrangeiras** e dos comentários das tabelas no Unity Catalog.

O [OntoBricks](https://github.com/databrickslabs/ontobricks) é um projeto do Databricks Labs. Ele permite modelar a mesma ontologia de forma explícita (OWL + mapeamentos R2RML), materializá-la como grafo de conhecimento e expô-la por API/MCP para agentes. Ele roda como um Databricks App separado e não faz parte deste bundle. É um projeto de laboratório, sem suporte oficial; veja o README dele.

## 1. Instalar o OntoBricks

Siga o README do repositório [databrickslabs/ontobricks](https://github.com/databrickslabs/ontobricks) para fazer o deploy no mesmo workspace. Anote a URL do app.

## 2. Montar o domínio a partir das tabelas do acelerador (≈10 min)

1. **Settings:** escolha o SQL warehouse e clique em **Test Connection**.
2. Crie um domínio, por exemplo `sala_controle`.
   - Em **Domain → Information → AI**, escolha um endpoint de chat (por exemplo `databricks-claude-sonnet-5-5`).
3. **Domain → Data Assets → Add Data Asset:** selecione `<catálogo>.<schema>` e marque **todas as tabelas, exceto `leitura_minuto`** (histórico de telemetria, grande demais para o grafo).
4. **Import Metadata:** traz colunas, comentários e PK/FK do Unity Catalog.
5. **Ontology → Wizard → Generate:** revise as entidades. Os nomes sugeridos são `Instalacao, Equipamento, Componente, Tag, Documento, OrdemServico, NotaManutencao, Material, Estoque, CentroLogistico, ContratoGas, ProducaoDiaria, Despacho, ClienteCritico`.
   - Depois clique em **Complete** para gerar as relações e os atributos.
   - Instrução útil para a IA: "classes em PascalCase sem acentos; relações em camelCase (alimentaGas, componenteDe, possuiOrdem, usaMaterial, estoqueEm, mede, documenta, atende)".
6. **Mapping → Auto-Map:** confira se as URIs usam as chaves de negócio (`equipamento_id`, `componente_id`, `tag_id`, `ordem_id`, `material_id`, `centro`, `cliente_id`).
7. **Knowledge Graph → Synchronize:** materializa as triplas e cria uma view no Unity Catalog.
8. **Registry:** marque a versão como **Active** e, se quiser expor aos agentes, ligue **API / MCP**.

## 3. Ligar ao app da Sala de Controle

No `target.yml`:

```yaml
    variables:
      ontobricks_url: https://<app-ontobricks>.databricksapps.com
      ontobricks_triplestore: <catalogo>.<schema_ontobricks>.<view_de_triplas>   # opcional
```

Refaça o deploy com `databricks bundle deploy`.
- `ontobricks_url` mostra o botão **Abrir no OntoBricks** na aba do grafo.
- `ontobricks_triplestore` faz o app ler o grafo direto das triplas do OntoBricks, em vez das PK/FK. O service principal do app precisa de `SELECT` nessa view.
