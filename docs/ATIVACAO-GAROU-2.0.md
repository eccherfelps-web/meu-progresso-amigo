# Ativação e validação — Garou 2.0

## Estado

Implementação na branch `codex/garou-2-0`. Não houve alteração do banco Supabase em produção nem dos registros pessoais. A versão principal permanece separada até a revisão da implantação.

## Antes da publicação

1. Na versão atual, exportar os dados de cada aparelho que tenha registros e guardar o JSON. O backup v2 inclui fotos; o backup antigo pode não incluí-las.
2. Fazer um backup administrativo de `kv_store` e dos buckets atuais no Supabase.
3. Habilitar acesso por email no Supabase Auth e permitir o endereço publicado em Redirect URLs. Usar apenas chave pública no frontend; nunca uma chave `service_role`.
4. Executar `supabase/garou-v2.sql` como administrador. Cria tabela por usuário, função de gravação com revisão, RLS e bucket privado. Também revoga o acesso anônimo à tabela antiga, preservando suas linhas. Coordenar com a publicação: versões antigas deixarão de sincronizar, mas seus dados locais continuam disponíveis.
5. Identificar o UUID da conta proprietária em Auth > Users. Se houver dados apenas na nuvem antiga, substituir o UUID de exemplo em `supabase/migrate-legacy-owner.sql` e executar como administrador. Copia registros do namespace antigo sem substituir linhas v2. Nunca permitir que um cliente escolha livremente a propriedade de dados legados.
6. Publicar o código no endereço existente para preservar a origem do IndexedDB. Uma origem diferente não acessa automaticamente o banco local anterior; nesse caso importar o backup exportado.
7. No Perfil, entrar na conta e escolher Vincular dados locais e sincronizar. Usar a mesma conta em cada aparelho. Havendo conflito, comparar as versões e escolher explicitamente. Cada resolução preserva um snapshot.
8. Validar gravação e leitura entre dois aparelhos, bloqueio entre contas distintas, backup privado e restauração. Esses testes de produção dependem de acesso administrativo e contas reais; não foram executados nesta implementação.

## Preservação e recuperação

- Mantém o banco `hlt-db` e todas as chaves antigas. Migração adicional importa chaves antes esquecidas apenas quando não existem no IndexedDB.
- Preserva cópia antes da atualização, importação, vinculação e aplicação de dados remotos.
- Perfil permite baixar a última cópia de recuperação. O JSON pode ser importado pelo próprio aplicativo. As cópias ficam no mesmo navegador e não substituem um backup externo.
- Exportação v2 inclui a tabela de fotos. Importação suporta JSON antigo plano e backups encapsulados em `data`; valida antes de escrever e grava em uma transação.
- Escritas aguardam o carregamento e são serializadas. Confirmação de envio só limpa o registro se ele ainda for igual ao que foi enviado.
- Conflitos entre dispositivos não são unidos automaticamente; o usuário escolhe a versão da chave, com cópia anterior disponível. Fotos são incluídas no backup e restauração, não sincronizadas individualmente.
- A versão 2 não escreve no namespace compartilhado antigo. Sem login/vinculação, continua local. Não apaga backups históricos na nuvem.

## Nutrição e treinamento

As metas legadas são preservadas até salvar um plano Garou. A nova configuração usa o motor compartilhado da interface e MCP, aceita manutenção observada e ajustes percentuais. O cálculo é uma estimativa configurável, não uma avaliação clínica. Recomposição é um objetivo de acompanhamento, não garantia de resultado.

Fibras ausentes ficam como não informadas. Não são inventados valores para o catálogo antigo. RIR é registrado separadamente de RPE, sem deduzir um do outro. Volume semanal conta séries diretas válidas e dias distintos. Dados antigos sem músculo usam o cadastro atual ou mostram o grupo original.

## Integração de IA

A ferramenta MCP `analyze_progress` recebe um resumo fornecido pelo usuário e prepara contexto para a IA conectada. A interface oferece cópia do relatório agregado. O relatório numérico é calculado localmente; não há geração automática por modelo, assinatura adicional nem envio silencioso de dados. Nenhum ajuste é aplicado automaticamente.

## Validação

- Testes automatizados: metas legadas e novas, validação de entradas, paridade MCP/interface, médias de peso, datas futuras, ritmo, volume e frequência; IndexedDB simulado com migração, escrita concorrente, edição durante sincronização, exportação com fotos, importação de backup antigo e snapshot de recuperação.
- TypeScript e build de produção executados.
- Inspeção de dashboard, nutrição e evolução no navegador, incluindo viewport de 390 px; sem erros de console observados.
- O teste de salvar valores de exemplo pelo navegador foi bloqueado pela revisão automática, por tratar os valores como alteração do perfil. Não foi repetido. A persistência foi exercitada com dados sintéticos nos testes automatizados.
- Dependências atualizadas para resolver a auditoria, com lockfile npm; consultar o resultado de `npm audit` no momento da implantação.

Referências de implementação: [login por email](https://supabase.com/docs/reference/javascript/auth-signinwithotp), [validação de usuário](https://supabase.com/docs/reference/javascript/auth-getuser), [proteção por usuário](https://supabase.com/docs/guides/auth/managing-user-data).
