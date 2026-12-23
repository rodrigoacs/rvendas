# Matriz CSD — RVendas

- **Data:** 17/12/2026
- **Base:** [SPEC.md](./SPEC.md) + [mapeamento-oportunidades.md](./mapeamento-oportunidades.md) + [roadmap-produto.md](./roadmap-produto.md) + validação do Rodrigo no Miro (16–17/12/2026)
- **Objetivo:** Separar claramente o que já é **Certeza**, o que ainda é **Suposição** (a testar) e o que é **Dúvida** (a responder com Jean, Rodrigo ou vendedores) antes de detalhar e construir a Fase 1.

---

## Visão Geral (C · S · D)

### Certezas (C) — O que já sabemos e está validado
1. **Base única e catálogo único** para as 3 lojas (não haverá extração de 3 bases legadas).
2. **Estoque único no sistema:** embora fisicamente lojas e galpão tenham mercadoria, o controle no RVendas será de **estoque único** (sem multi-depósito nesta fase).
3. **Gargalo real do galpão:** hoje as ligações do balcão para o galpão servem especificamente para confirmar disponibilidade de materiais que ficam no galpão.
4. **Venda com estoque negativo é permitida** na operação (não pode travar o atendimento no balcão).
5. **Fechamento de caixa enxuto:** basta o **somatório do dia por meio de pagamento**, consolidado **por loja** (sem abertura/troco inicial, sangria ou suprimento nesta etapa).
6. **Impacto complementar das prioridades:**
   - **Estoque confiável** = alívio imediato para a **gestão**.
   - **Fechamento de caixa** = alívio imediato para os **funcionários**.
7. **Boa aceitação no balcão:** as funcionárias gostaram do RVendas por ser **mais simples, direto e menos burocrático**.
8. **Situação de infraestrutura das 3 lojas:**
   - **Loja 1:** já tem PC e impressora (única rodando sistema hoje).
   - **Loja 2:** tem PC, **falta impressora** (hoje no papel).
   - **Loja 3:** **sem PC e sem impressora** (hoje no papel).
9. **Inventário no celular precisa de leitor de código de barras** direto pela câmera.
10. **Permissões atuais (`admin`/`operator`) são insuficientes:** Rodrigo pediu **pulverizar mais o sistema de permissões**.
11. **Velocidade de entrada/reposição:** Rodrigo conseguiu executar o fluxo atual de reposição em **15 segundos**.

---

### Suposições (S) — Hipóteses a testar na prática
1. **S1 · Estoque único + saldo em destaque reduzirá drasticamente as ligações ao galpão** assim que os itens do galpão estiverem com inventário inicial confiável.
   - *Como validar:* acompanhar contagem de ligações/dia após inventário dos itens do galpão na Loja 1.
2. **S2 · Os vendedores conseguirão lançar entradas/reposições na mesma agilidade (~15–30s)** que o Rodrigo conseguiu.
   - *Como validar:* testar o fluxo diretamente com os vendedores no balcão.
3. **S3 · A leitura de código de barras pela câmera do celular funcionará bem na rotina da loja/galpão** (iluminação, distância, embalagens poeirentas/avulsas).
   - *Como validar:* teste prático com celular real em um setor da loja e no galpão, mantendo busca rápida por nome/SKU como fallback para itens sem EAN.
4. **S4 · Liberar venda com estoque negativo com aviso visual discreto** evita travar o atendimento sem mascarar divergências de estoque para a gestão.
   - *Como validar:* revisar relatório de itens negativos com Jean após 1 semana de uso.
5. **S5 · O fechamento de caixa diário (somatório por loja e meio de pagamento)** será suficiente para eliminar planilhas/anotações em papel no fim do expediente.
   - *Como validar:* acompanhar 3 a 5 fechamentos reais na Loja 1.
6. **S6 · O rollout faseado (L1 → L2 → L3)** reduz risco de atrito operacional nas equipes que saem do papel.
   - *Como validar:* acompanhar a primeira semana de operação da Loja 2 antes de virar a Loja 3.

---

### Dúvidas (D) — Perguntas abertas para responder
1. **D1 · Filtros gerenciais do Jean:** quais filtros, alertas e visões de estoque o **Jean** realmente usa/precisa no dia a dia? *(Validar com Jean)*
2. **D2 · Mapa de permissões pulverizadas:** quais ações exatamente devem ser separadas em permissões (ex.: ajustar estoque, fechar inventário, cancelar venda, dar desconto acima do limite, vender com estoque negativo, ver custo/margem, editar preço)? *(Validar com Rodrigo / Jean)*
3. **D3 · Regra de estoque negativo no balcão:** qualquer vendedor pode finalizar venda com saldo negativo (apenas com alerta visual), ou isso exige permissão específica / registro de motivo? *(Impacta ajuste direto na regra `409` do `SPEC.md`)*
4. **D4 · Cobertura de código de barras (EAN):** qual percentual dos produtos da loja e do galpão realmente possui código de barras legível na embalagem (vs. itens a granel/metro/quilo)?
5. **D5 · Ordem de setores e janela do inventário inicial:** por qual setor/galpão começar a contagem física inicial e em qual horário para não atrapalhar a loja?
6. **D6 · Prazo de infraestrutura das Lojas 2 e 3:** há previsão de compra/instalação da impressora na Loja 2 e do PC + impressora na Loja 3? (E a Loja 2 pode começar a operar sem impressora ou precisa da notinha desde o dia 1?)
7. **D7 · Detalhes do fechamento diário:** o somatório do dia por loja precisa separar também **vendas canceladas**, **troco em dinheiro** ou **taxa de maquininha**, ou só o total líquido por meio de pagamento?

---

## Próximos Passos Sugeridos a partir da CSD

1. **Conversa rápida (15 min) com o Jean** → responder **D1** (filtros de estoque) e **D2/D3** (permissões e venda negativa).
2. **Teste prático rápido com vendedores** → validar **S2** (reposição em <30s) e **D4/D5** (EAN no galpão e setores do inventário).
3. **Detalhamento técnico da Fase 1** → começar pelo quick win de **Fechamento de Caixa Diário por Loja** + ajuste de **venda com estoque negativo** + **leitor de código de barras no inventário** + **permissões granulares**.
