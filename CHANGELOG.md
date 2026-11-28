# Changelog — AcolhIA

Todas as mudanças relevantes do plugin **AcolhIA** são documentadas neste arquivo.

Este projeto segue o formato [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

---

## [1.0.0] — 2026-11-28

### Lançamento Inicial

Primeira versão pública, aberta e não comercial do **AcolhIA** — **Plugin para Assistentes de IA (Agent Plugin)** de apoio ao planejamento docente na Educação Especial Inclusiva.

#### Habilidades pedagógicas e regras ético-legais (`content/` e raiz do plugin)
- **6 habilidades (Agent Skills):** `tutorial-guiado`, `bau-pedagogico`, `perfis-estudantes`, `adaptar-atividade`, `mensurar-abordagens` e `guia-etico-legal`.
- **Regras globais (`AGENTS.md`):** trava de privacidade LGPD/ECA (apenas apelidos fictícios, bloqueio de dados pessoais, escola oficial e CID/laudos), não exigência de laudo médico (Decretos nº 12.686 e nº 12.773/2025; Portarias MEC nº 421 e nº 550/2026) e conformidade com a Resolução CNE/CP nº 1/2026 (proibição de notas automatizadas, ranqueamento ou inferência emocional).
- **Base pedagógica multi-paradigma:** Desenho Universal para a Aprendizagem (DUA) combinado a 8 paradigmas pedagógicos (TEACCH, Ensino Explícito, ABA/EIBI ético, Montessori, Sociointeracionismo/Vygotsky, Aprendizagem Baseada em Projetos, CAA/Comunicação Alternativa e Educação Bilíngue/Multimodal).
- **Aviso essencial de uso:** reforço explícito em todas as superfícies de que o AcolhIA é ferramenta de auxílio e nunca substitui a revisão por profissional de educação inclusiva qualificado.

#### Servidor MCP local e armazenamento seguro (`src/`)
- **19 ferramentas MCP** tipadas com Zod e `annotations` de segurança (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), além de **6 MCP Prompts** e **5 MCP Resources**.
- **Baús Pedagógicos por escola/sala:** cadastro de materiais, impressão, tecnologia e TA/SRM, com validação automática antes de propor atividades e fallback seguro para o Kit Mínimo Padrão.
- **Turmas e Perfis pseudonimizados:** gestão multi-escola, vínculo turma–baú–perfis, busca flexível (*case-insensitive*) por `id_perfil` e adaptação individual ou em lote (*Modo Turma*).
- **Retorno pós-aula de 1 minuto e mensuração determinística:** comparativo de abordagens pedagógicas por autonomia, engajamento e alcance do objetivo (nunca avaliando ou rotulando o estudante).
- **Exportação de documentos acessíveis:** geração local de HTML pronto para impressão e DOCX editável (fonte sem serifa `14pt–18pt`, entrelinha ampla, alinhamento à esquerda, alto contraste e espaços para figuras), além de rascunhos de relatório PEI/PAEE e guias ético-legais.
- **Backup e restauração portáteis:** exportação e restauração de `.zip` datado com validação de integridade, verificação LGPD e backup preventivo automático antes de sobrescrever dados locais, além de geração do caderno portátil `MEU-CADERNO-INCLUSAO.md`.

#### Distribuição multi-IA, acessibilidade e governança
- **Manifestos padrão na raiz:** `plugin.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.mcp.json` portátil (`${CLAUDE_PLUGIN_ROOT}`), `skills/` e `rules/AGENTS.md`.
- **Empacotamento para 5 ecossistemas + Modo Navegador:** Antigravity, Claude Desktop/Code, OpenAI Codex, GitHub Copilot/VS Code, Gemini CLI e `pacote-web` (`dist/pacote-web.zip`) para uso sem instalação em computadores escolares bloqueados.
- **Instaladores de dois cliques:** `instalar.bat` (Windows), `instalar.command` (macOS) e `instalar.sh` (Linux) com verificação de Node.js `>= 20`, detecção automática de aplicativos e backup `.bak` antes de editar configurações.
- **Documentação acessível e vídeo demonstrativo:** `README.md` com índice, vídeo passo a passo de 4 minutos, capa clicável (`assets/capa-video.png`), logo vetorial (`assets/logo.svg`) e opção de apoio ao projeto.
- **Licença dupla não comercial (`LICENSE`):** PolyForm Noncommercial License 1.0.0 (código) + CC BY-NC-SA 4.0 (conteúdo pedagógico), proibindo expressamente a venda ou exploração comercial.
- **Qualidade e CI/CD:** suíte completa de testes unitários e E2E real sobre `dist/mcp/stdio.js` + GitHub Actions (`.github/workflows/ci.yml` e `.github/workflows/release.yml`).
