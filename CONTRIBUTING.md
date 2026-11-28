# Como Contribuir com o AcolhIA

Obrigado pelo interesse em contribuir com o **AcolhIA**! Este projeto existe para apoiar **professores de Educação Especial / AEE e da sala comum** com uma ferramenta gratuita, aberta, acessível e rigorosamente alinhada à **LGPD**, ao **ECA**, à **LBI**, à **PNEEI (2025/2026)** e à **Resolução CNE/CP nº 1/2026**.

Por lidar com um contexto escolar sensível, toda contribuição (código, skill, guia ou issue) precisa seguir padrões claros de **qualidade técnica, acessibilidade e conformidade ético-legal**.

---

## 1. Como abrir uma Issue

Antes de implementar mudanças grandes, abra uma **Issue** usando os modelos do repositório (`.github/ISSUE_TEMPLATE/`):

- **Relato de bug (`bug_report`):** descreva o sistema operacional, aplicativo de IA usado, passos para reproduzir e resultado esperado vs. obtido.
- **Proposta de melhoria (`feature_request`):** explique qual problema real do professor a mudança resolve e se impacta o Modo Local (MCP), o Modo Navegador (`pacote-web`) ou ambos.
- **Revisão / conflito de LGPD ou legislação (`lgpd_etico_legal`):** use este modelo sempre que identificar risco de privacidade, brecha na trava LGPD, texto desatualizado em relação a leis/portarias ou possível conflito ético-pedagógico.

> **Regra de ouro nas Issues e PRs:** **NUNCA** publique nome real de estudante, CPF, RG, telefone, e-mail, nome oficial de escola/município, laudo médico, código CID ou prints contendo dados reais. Use sempre dados 100% fictícios (ex.: `Estudante-7B-Sol`, `Unidade A - 7B`).

---

## 2. Regras de qualidade para Pull Requests (PRs)

### Fluxo técnico obrigatório

1. Faça fork do repositório e crie uma branch descritiva (`fix/...`, `feat/...`, `docs/...`).
2. **Respeite a fonte única da verdade (`content/`):**
   - Edite skills, regras e guias em `content/` (e scripts de empacotamento em `scripts/build-packages.mjs`).
   - **Nunca** edite manualmente arquivos gerados/espelhados (`skills/`, `rules/AGENTS.md`, `pacote-web/`, `plugin.json`, `.claude-plugin/`, `.mcp.json`) sem regenerá-los com `npm run pack:all`.
3. **Execute todas as verificações localmente antes de abrir o PR:**

```bash
npm install
npm run build
npm run pack:all
npx tsc --noEmit
npm test
```

4. **Escreva ou atualize testes em `tests/`:**
   - Correções de bug exigem teste de regressão que falhava antes da correção.
   - Novas funcionalidades ou ferramentas MCP exigem testes unitários e, quando aplicável, cobertura no E2E real (`tests/mcp/e2e-stdio.test.ts`).
5. **Requisitos arquiteturais inegociáveis:**
   - **Node.js `>= 20`**, TypeScript/ESM puro e **zero dependências nativas C/Rust** (o plugin precisa instalar e rodar em Windows, macOS e Linux sem exigir compiladores nativos).
   - **Protocolo MCP limpo:** nunca escreva logs ou debug em `stdout` dentro de `src/mcp/` (isso corrompe a comunicação JSON-RPC sobre `stdio`; use apenas `stderr` quando estritamente necessário).
   - **Annotations MCP obrigatórias:** toda nova tool em `src/mcp/server.ts` deve declarar explicitamente `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`).
   - **Portabilidade:** nunca commite caminhos absolutos da sua máquina em `.mcp.json`, manifestos ou fixtures.
   - **UX acessível para professores:** mensagens de erro, instaladores, guias e respostas voltadas ao docente devem estar em português claro, acolhedor e sem jargão técnico desnecessário.

---

## 3. Revisão obrigatória de conflito com LGPD e legislação educacional

**Todo PR** que tocar em entrada/armazenamento de dados, exportadores (`HTML`, `DOCX`, `ZIP`, `MEU-CADERNO-INCLUSAO.md`), backups, logs, skills, prompts ou regras pedagógicas **DEVE solicitar explicitamente revisão de conflito ético-legal/LGPD** na descrição do PR (usando o checklist do template de PR) e validar:

- [ ] **Trava LGPD preservada:** todos os campos novos de texto livre e identificadores continuam validados por `validarLgpd` (`src/domain/lgpd.ts`), sem bypass silencioso de bloqueios duros (CPF, RG, telefone, e-mail, escola oficial, CID/laudo, nome completo).
- [ ] **Zero coleta ou envio externo oculto:** nenhum dado de estudante, turma, baú ou atividade é enviado para APIs externas, analytics ou telemetria.
- [ ] **Sem exigência de laudo médico:** o fluxo respeita os Decretos nº 12.686 e nº 12.773/2025 e Portaria MEC nº 421/2026 (foco em barreiras, potencialidades e recursos pedagógicos).
- [ ] **Conformidade com a Resolução CNE/CP nº 1/2026:** nenhuma funcionalidade atribui notas/conceitos automatizados, ranqueia/rotula estudantes, infere estados emocionais ou incentiva uso autônomo por crianças pequenas sem mediação docente.
- [ ] **Aviso essencial mantido:** continua claro que o AcolhIA é ferramenta de auxílio e não substitui revisão por profissional de educação inclusiva qualificado.
- [ ] **Dados de teste 100% fictícios:** fixtures, exemplos e capturas de tela não contêm nenhum dado pessoal real.

> **Dúvida se a sua ideia conflita com a LGPD ou com normas do MEC/CNE?** Abra primeiro uma Issue com o template **Revisão / Conflito LGPD e Ético-Legal** antes de codificar, ou marque claramente no PR **"Solicito revisão de conflito com LGPD/legislação"**.

---

## 4. O que NÃO será aceito

Pull Requests e Issues que se enquadrem em qualquer um dos pontos abaixo serão **recusados ou fechados**:

1. **Enfraquecimento de privacidade ou violação de LGPD/ECA:**
   - Campos para nome completo do aluno, CPF, RG, data de nascimento, endereço, telefone, nome oficial da escola, CID ou anexo de laudos médicos.
   - Remoção, contorno ou flexibilização dos bloqueios duros de `validarLgpd`.
   - Telemetria, rastreamento de uso, analytics ou envio de dados pedagógicos para servidores de terceiros.
2. **Violação de limites ético-pedagógicos (LBI, PNEEI, CNE/CP nº 1/2026):**
   - Geração automática de notas, médias escolares, aprovação/reprovação, rankings ou escores comportamentais de estudantes.
   - Diagnóstico clínico, sugestões terapêuticas/medicamentosas ou inferência emocional/psicológica.
   - Infantilização de adolescentes/jovens ou redução indevida do objetivo curricular da turma.
   - Remoção ou atenuação do aviso de que o AcolhIA não substitui um profissional de educação inclusiva qualificado.
3. **Incompatibilidade com a licença não comercial (`LICENSE`):**
   - Paywalls, travas comerciais, chaves de licença pagas, anúncios, patrocínios embutidos no fluxo docente ou código sob licença incompatível com o modelo não comercial do projeto.
4. **Regressão de acessibilidade ou portabilidade:**
   - Dependências nativas que exijam compilação C/C++/Rust/Python no computador do professor.
   - Quebra das diretrizes de acessibilidade nos exports (fonte abaixo de `14pt`, alinhamento justificado, remoção de alto contraste ou quebras de página no Caderno da Turma).
   - Escrita em `stdout` no servidor MCP, caminhos locais absolutos em arquivos versionados ou arquivos temporários/rascunhos internos (`/docs/`, `dist/`, `.env`).
5. **PRs sem rigor mínimo de qualidade:**
   - Falhas em `npm run build`, `npm run pack:all`, `npx tsc --noEmit` ou `npm test`.
   - PRs gigantes que misturam assuntos não relacionados sem discussão prévia.
   - Código gerado automaticamente por IA sem revisão humana, sem testes ou com referências legais inventadas/não verificadas.

---

## 5. Licenciamento das contribuições

Ao enviar um Pull Request para o **AcolhIA**, você declara que tem o direito de submeter o material e concorda que suas contribuições serão distribuídas sob a mesma licença dupla não comercial definida em [LICENSE](LICENSE) (**PolyForm Noncommercial License 1.0.0** para código e **Creative Commons CC BY-NC-SA 4.0** para conteúdo pedagógico e documentação).
