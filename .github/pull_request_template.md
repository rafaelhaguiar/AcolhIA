## Resumo da mudança

<!-- Explique de forma objetiva o que este PR faz e qual problema resolve. -->

- Issue relacionada (se houver): `#`

## Tipo de mudança

- [ ] Correção de bug (`fix`)
- [ ] Nova funcionalidade (`feat`)
- [ ] Melhoria pedagógica / documentação (`docs`)
- [ ] Ajuste de conformidade ético-legal / LGPD (`compliance`)
- [ ] Refatoração / testes / CI (`chore` / `test`)

## Verificação técnica obrigatória

- [ ] `npm run build` passou sem erros
- [ ] `npm run pack:all` executado (arquivos em `skills/`, `rules/`, `pacote-web/`, `plugin.json` e `.claude-plugin/` sincronizados a partir de `content/`)
- [ ] `npx tsc --noEmit` passou sem erros
- [ ] `npm test` passou com todos os testes (incluindo novos testes para esta mudança)
- [ ] Nenhuma dependência nativa C/Rust foi adicionada
- [ ] Nenhum log foi escrito em `stdout` em `src/mcp/`
- [ ] Novas tools MCP (se houver) declaram `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`)

## Revisão obrigatória de conflito com LGPD e legislação educacional

- [ ] **Solicito revisão específica de conflito com LGPD / ECA / PNEEI / CNE** *(marque se o PR altera dados, armazenamento, exportação, backup, logs, skills ou regras pedagógicas)*
- [ ] Confirmo que a trava `validarLgpd` não foi removida nem enfraquecida
- [ ] Confirmo que não há coleta/envio externo de dados de estudantes ou escolas (zero telemetria)
- [ ] Confirmo que não há atribuição automatizada de notas, ranqueamento, diagnóstico clínico, inferência emocional ou exigência de laudo médico
- [ ] Confirmo que o aviso de revisão obrigatória por profissional de educação inclusiva qualificado foi preservado
- [ ] Confirmo que todos os exemplos, testes e capturas de tela usam **apenas dados fictícios**

## Notas para revisores (incluindo dúvidas sobre LGPD ou acessibilidade)

<!-- Descreva qualquer ponto sensível ou dúvida onde deseja revisão cuidadosa. -->
