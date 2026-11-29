# Projeto Garou 2.0

Aplicativo pessoal de treinos, alimentação, corrida, sono e evolução. React, TypeScript, TanStack Start, IndexedDB e Supabase.

## Desenvolvimento

Use Node.js 22.12+ e npm. Dependências reproduzíveis em `package-lock.json`.

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
```

O build padrão mantém o destino Cloudflare do projeto. O MCP é exposto em `/mcp`; os endpoints internos antigos `/.mcp/list-tools` e `/.mcp/invoke-tool` foram substituídos pelo protocolo MCP durante a atualização de segurança do SDK.

## Dados e ativação

A versão 2 mantém o banco local `hlt-db`, as chaves existentes e os históricos. Ao primeiro acesso preserva uma cópia local de recuperação. O plano nutricional novo só é ativado quando salvo em Nutrição; perfis sem `nutrition.version = 2` mantêm suas metas legadas.

A nova sincronização usa login, isolamento por usuário e controle de revisão. Antes de publicar a versão 2, siga [o procedimento de migração](docs/ATIVACAO-GAROU-2.0.md). Não existe migração automática de propriedade dos registros antigos.

## Recursos

- Nutrição compartilhada entre interface e MCP, manutenção ajustável, macros, recomposição, refeições e fibras opcionais.
- Dashboard com recuperação e corrida; página Evolução com registros, histórico, ritmo, planejamento semanal e relatório de sete dias.
- RIR opcional nas séries, RPE existente, séries diretas e frequência por músculo.
- Resumo exportável para análise por IA e ferramenta MCP `analyze_progress`; não há chamada automática a um modelo.
- Backup JSON com fotos, importação validada e snapshot antes da restauração.

[Escopo original](docs/PROJETO-GAROU-2.0.md) · [Validação e limites](docs/ATIVACAO-GAROU-2.0.md)
