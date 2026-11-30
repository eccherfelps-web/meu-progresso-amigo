# Projeto Garou 2.0 — escopo recuperado das conversas

Atualizado em 29/11/2026.

## Origem e estado

Este documento consolida as reformulações propostas e autorizadas na conversa **“Explicar toda a explicação”**, de 29/11/2026, e a solicitação posterior de recuperar esse histórico no repositório.

Repositório: [eccherfelps-web/meu-progresso-amigo](https://github.com/eccherfelps-web/meu-progresso-amigo).

O usuário confirmou que este é o seu site de treino e pediu: “faça todas as reformulações que voce recomendou” e “ok faça”. A resposta anterior informou expressamente que as reformulações ainda não haviam sido implementadas nem testadas.

**Estado atualizado:** implementação local dos módulos concluída na branch Garou 2.0; testes e build documentados em [Ativação e validação](ATIVACAO-GAROU-2.0.md). Ativação da nuvem, teste entre aparelhos e publicação ainda dependem da migração administrativa. O texto abaixo preserva o escopo originalmente recuperado.

A análise original do vídeo foi baseada em legendas, sem transcrição integral do áudio. Os parâmetros abaixo registram a proposta discutida; não são uma transcrição literal nem uma validação clínica do vídeo. Dados pessoais, fotos e medidas do usuário não são reproduzidos neste documento público.

## Direção acordada

Evoluir o aplicativo existente para a plataforma do Projeto Garou, com a identidade “Performance • Estética • Saúde”.

- Preservar a versão atual e todos os registros existentes.
- Desenvolver em branch independente: `codex/garou-2-0`.
- Aproveitar a estrutura existente, sem reconstruir o site do zero.
- Validar o código e os fluxos antes de incorporar as alterações à versão principal.
- Manter acesso pelo computador e pelo celular, com armazenamento local e sincronização.
- Não declarar uma funcionalidade concluída apenas por estar descrita no plano.

## 1. Nutrição — primeira prioridade

Reformular a aba de Nutrição e unificar os cálculos do aplicativo e da integração MCP.

### Proposta recuperada

- Manutenção calórica ajustável, com estimativa inicial e comparação das médias semanais de peso durante uma a duas semanas.
- Objetivos de manutenção, redução de gordura, ganho de massa e recomposição corporal.
- Ajuste percentual em torno da manutenção: redução de 5%, manutenção sem ajuste e aumento de 5%, conforme o método discutido.
- Proteína configurável, tendo a faixa discutida de 1,6 a 2,0 g/kg como referência.
- Gordura configurável, tendo 1 g/kg como referência discutida.
- Carboidratos calculados a partir das calorias restantes após proteínas e gorduras.
- Distribuição de proteínas por refeições, com quatro refeições como exemplo flexível, sem obrigatoriedade.
- Acompanhamento de refeições, fibras e qualidade alimentar, além dos macronutrientes.
- Não substituir metas pessoais salvas por números fixos apresentados no protótipo da conversa.

### Divergências confirmadas no código em 29/11/2026

| Regra | Aplicativo | Ferramenta MCP |
| --- | --- | --- |
| Proteína | 2,2 g/kg | 2,0 g/kg |
| Gordura | `fat_daily_limit_g` do perfil | Menor entre 50 g e 25% das calorias |
| Redução calórica | −400 kcal | −500 kcal |
| Ganho calórico | +300 kcal; sem aumento no descanso | +300 kcal |
| Atividade `very_active` | 1,725 | 1,9 |
| Sexo na fórmula basal | Constante +5 | +5 ou −161 conforme entrada |

Arquivos verificados: [calc.ts](../src/lib/hlt/calc.ts) e [calculate-macros.ts](../src/lib/mcp/tools/calculate-macros.ts).

A divergência de atividade e sexo foi identificada nesta conferência adicional. Sua resolução precisa ser compatível com os perfis antigos, sem presumir valores pessoais ausentes.

### Critérios de validação propostos

- Entradas equivalentes produzem os mesmos resultados no aplicativo e no MCP.
- Valores inválidos ou combinações de macros incompatíveis com a meta recebem tratamento explícito.
- Perfil antigo continua legível; registros de refeições e metas anteriores permanecem disponíveis.
- Alterações nas configurações são persistidas e refletidas no painel.
- Cálculos e arredondamentos possuem testes relevantes.

## 2. Dashboard geral

- Resumo diário de alimentação, treino, hidratação, sono, peso e metas.
- Interface modernizada, responsiva e legível.
- Indicadores derivados dos registros reais; estados vazios quando não houver dados.
- Mostrar evolução e facilitar o acesso aos registros do dia.

Pontos iniciais: `src/routes/index.tsx`, `src/routes/analytics.tsx`, `src/routes/peso.tsx` e `src/routes/perfil.tsx`.

Os números de calorias mostrados na conversa eram exemplos de protótipo, não requisitos fixos.

## 3. Musculação, hipertrofia e calistenia

- Aproveitar o planejamento de treinos, a sessão ativa e o histórico existentes.
- Acompanhar volume semanal por músculo e frequência de treinamento.
- Aprimorar progressão de carga e acompanhamento da recuperação.
- Incorporar RIR (repetições em reserva) e RPE (percepção de esforço).
- Integrar calistenia ao planejamento e à evolução.

A conversa apresentou frequência de duas a três sessões por grupo muscular e aproximadamente cinco a doze séries como referências do vídeo. Não transformar esses exemplos em imposições automáticas ou em metas universais.

Pontos iniciais: `src/routes/treino.index.tsx`, `src/routes/treino.ativo.tsx`, componentes `WorkoutHistory.tsx` e `WorkoutPlans.tsx`, e `src/lib/hlt/progression.ts`.

## 4. Corrida

- Registrar distância e tempo.
- Calcular ritmo e mostrar evolução.
- Integrar planejamento semanal com musculação, calistenia e descanso.
- Preservar histórico e permitir consulta dos registros.

O calendário semanal apresentado na conversa era ilustrativo, não uma agenda obrigatória.

## 5. Sono e recuperação

- Registrar horas dormidas e qualidade do sono.
- Acompanhar fadiga e disposição para treinar.
- Exibir esses dados no resumo diário e no acompanhamento do progresso.
- Distinguir ausência de registro de um valor efetivamente informado.

## 6. Inteligência artificial — etapa futura no plano original

- Analisar o progresso a partir dos dados registrados.
- Produzir relatórios semanais.
- Sugerir ajustes na rotina.
- Usar as mesmas regras de cálculo da interface.
- Inspecionar e aproveitar a integração MCP existente.

A conversa não definiu provedor, modelo, custos nem arquitetura final. Uma análise por regras não deve ser apresentada como integração de IA já concluída. Esses detalhes permanecem por definir durante a implementação.

## 7. Segurança, sincronização e armazenamento

- Verificar o funcionamento real da sincronização Supabase e do armazenamento IndexedDB.
- Verificar backup e restauração, inclusive após alterações no formato dos dados.
- Preservar registros existentes e evitar sobrescrita silenciosa.
- Inspecionar arquivos duplicados na raiz e em `src` antes de reorganizar.
- Conferir a natureza das variáveis em `.env`; sua presença, isoladamente, não comprova exposição de um segredo.
- Não registrar credenciais ou dados pessoais em documentação pública.

Pontos iniciais: `src/lib/hlt/db.ts`, `storage.ts`, `sync.ts`, `supabase.ts`, `autoBackup.ts`, `photos.ts` e `supabase/schema.sql` (os nomes abreviados referem-se a `src/lib/hlt/`).

Conferência adicional: o `README.md` da raiz contém código TypeScript de armazenamento, idêntico ao conteúdo de `src/lib/hlt/db.ts` no momento da leitura. Antes de corrigir a documentação da raiz, conferir os arquivos de configuração e a estrutura efetivamente usada pelo build.

## Sequência de execução recuperada

1. Inspecionar estrutura, dependências, armazenamento e situação do build.
2. Reformular nutrição e unificar cálculos.
3. Modernizar o dashboard.
4. Aprimorar musculação e integrar calistenia e corrida.
5. Implementar sono e recuperação.
6. Desenvolver acompanhamento e relatórios; definir a integração real de IA.
7. Validar sincronização, backup, compatibilidade dos dados e segurança ao longo das etapas.
8. Testar os fluxos alterados e integrar a branch somente com os resultados documentados.

## Acompanhamento

- [x] Localizar a conversa que definiu Garou 2.0.
- [x] Confirmar o repositório correto.
- [x] Conferir as duas calculadoras no GitHub.
- [x] Criar branch independente e registrar o escopo.
- [x] Preparar e validar o ambiente de execução.
- [x] Implementar e testar nutrição unificada.
- [x] Implementar e testar dashboard atualizado.
- [x] Implementar e testar melhorias de treinos e calistenia.
- [x] Implementar e testar corrida.
- [x] Implementar e testar sono e recuperação.
- [x] Integrar relatório à IA via MCP e cópia de resumo (sem chamadas automáticas a modelo).
- [ ] Validar persistência, sincronização e restauração.
- [ ] Concluir revisão e integração à versão principal.

Atualizar esta lista apenas com evidências de implementação e teste.
