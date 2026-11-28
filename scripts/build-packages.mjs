import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import JSZip from "jszip";

const PACOTE_WEB_FILENAMES = [
  "INSTRUCOES-PARA-COLAR.md",
  "GUIA-O-QUE-FAZER-E-NAO-FAZER.md",
  "BASE-PEDAGOGICA-E-PARADIGMAS.md",
  "MEU-CADERNO-INCLUSAO.md",
  "COMO-COMECAR-EM-3-PASSOS.md",
];

const PLAYER_NAMES = ["antigravity", "claude", "codex", "copilot", "gemini"];
const NONCOMMERCIAL_LICENSE_ID = "PolyForm-Noncommercial-1.0.0 AND CC-BY-NC-SA-4.0";

function parseSkillFrontmatterTitleDesc(rawMarkdown) {
  const normalized = rawMarkdown.replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(normalized);
  if (!match) {
    return { name: "skill", description: "", body: normalized.trim() };
  }
  const yaml = match[1];
  const body = match[2].trim();
  const nameMatch = /^name:\s*(.+)$/m.exec(yaml);
  const descMatch = /^description:\s*(.+)$/m.exec(yaml);
  return {
    name: (nameMatch?.[1] ?? "skill").trim().replace(/^['"]|['"]$/g, ""),
    description: (descMatch?.[1] ?? "").trim().replace(/^['"]|['"]$/g, ""),
    body,
  };
}

async function copySkillsInto(skillsSourceDir, targetSkillsDir) {
  await fs.rm(targetSkillsDir, { recursive: true, force: true });
  await fs.mkdir(targetSkillsDir, { recursive: true });
  const entries = await fs.readdir(skillsSourceDir, { withFileTypes: true });
  const copied = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const srcSkillFile = path.join(skillsSourceDir, entry.name, "SKILL.md");
    try {
      const content = await fs.readFile(srcSkillFile, "utf8");
      const destSkillDir = path.join(targetSkillsDir, entry.name);
      await fs.mkdir(destSkillDir, { recursive: true });
      await fs.writeFile(path.join(destSkillDir, "SKILL.md"), content, "utf8");
      copied.push({
        slug: entry.name,
        raw: content,
        ...parseSkillFrontmatterTitleDesc(content),
      });
    } catch {
      // Skip directories without SKILL.md
    }
  }

  return copied.sort((a, b) => a.slug.localeCompare(b.slug, "pt-BR"));
}

async function writeJson(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

async function copyFileIfExists(srcPath, destPath) {
  try {
    await fs.access(srcPath);
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.copyFile(srcPath, destPath);
    return true;
  } catch {
    return false;
  }
}

function buildPlayerReadme({ playerLabel, mcpFileHint, skillsLocationHint, webFallbackHint }) {
  return `# AcolhIA — Plugin para ${playerLabel}

Bem-vindo(a) ao **AcolhIA**! Este pacote reúne o plugin completo — habilidades pedagógicas, regras ético-legais (LGPD/ECA/PNEEI/CNE) e configuração do servidor MCP local **AcolhIA** (apoio gratuito e não comercial à Educação Especial Inclusiva).

> **Aviso essencial:** O **AcolhIA** é uma ferramenta de auxílio e **não substitui, em hipótese alguma, a revisão e a validação por parte de um profissional de educação inclusiva qualificado**.

## Como instalar sem complicação

- **Jeito mais fácil:** na pasta principal do projeto, abra o instalador guiado (**\`instalar.bat\`** no Windows, **\`instalar.command\`** no Mac ou **\`instalar.sh\`** no Linux).
- **Se preferir conferir os arquivos deste pacote:**
  - Configuração MCP: \`${mcpFileHint}\`
  - Habilidades (Skills): \`${skillsLocationHint}\`

## Primeira frase para testar

Depois de conectar, abra uma conversa e digite:

> **Quero fazer o tutorial guiado**

${webFallbackHint}

---

**Regra de Ouro (LGPD):** use sempre apelidos fictícios para estudantes e escolas (ex.: \`Estudante-7B-Sol\`, \`Unidade A - 7B\`). Nunca envie nome completo, CPF, RG, telefone, e-mail, nome oficial da escola ou laudo médico/CID.
`;
}

function buildInstrucoesParaColar(globalRules, skills) {
  const skillSections = skills
    .map(
      (s) =>
        `### Habilidade: ${s.name}\n_${s.description}_\n\n${s.body}`
    )
    .join("\n\n---\n\n");

  return `# INSTRUÇÕES DO ASSISTENTE — ACOLHIA (MODO NAVEGADOR)

> **Aviso essencial:** O **AcolhIA** é uma ferramenta de auxílio ao planejamento docente e **não substitui, em hipótese alguma, a revisão e a validação por parte de um profissional de educação inclusiva qualificado**.
> **Como usar este arquivo:** Anexe este arquivo ou cole todo o conteúdo abaixo na primeira mensagem do **ChatGPT**, **Gemini** ou **Claude** (ou salve nas instruções de um **Projeto** no ChatGPT/Claude ou em um **Gem** no Gerenciador de Gems do Gemini Web, quando disponível na sua conta).
> No início de cada conversa na escola ou em casa, anexe também o arquivo **\`MEU-CADERNO-INCLUSAO.md\`** para que eu lembre dos seus Baús Pedagógicos, Turmas, Perfis e Mensurações sem usar servidor local.

---

${globalRules.trim()}

---

## Como trabalhar sem servidor MCP (lendo e atualizando o \`MEU-CADERNO-INCLUSAO.md\`)

1. **Ao iniciar a conversa:** procure o arquivo \`MEU-CADERNO-INCLUSAO.md\` anexado. Se o professor ainda não tiver um, comece pelo **Kit Mínimo Padrão** (\`quadro, giz/pincel, caderno, lápis grafite, borracha\`) e pergunte em 1 linha o que há de extra na sala.
2. **Privacidade antes de tudo:** recuse com gentileza gravar ou repetir nomes reais, documentos, escolas oficiais ou códigos CID. Troque sempre por apelidos fictícios.
3. **Validação obrigatória no Baú:** antes de sugerir qualquer atividade, confira a lista de materiais e o tipo de impressão no bloco \`## Meus Baús Pedagógicos\` do caderno. Substitua imediatamente qualquer recurso indisponível.
4. **Entrega em 2 blocos inseparáveis:** sempre entregue **Bloco A — Atividade Adaptada para o Estudante** + **Bloco B — Roteiro de Aplicação (para o Professor)** (e, no Modo Turma, comece com a **Camada DUA compartilhada**).
5. **Ao final da sessão:** sempre entregue em bloco único de Markdown os trechos atualizados do \`MEU-CADERNO-INCLUSAO.md\` para o professor copiar e salvar em pendrive ou Drive pessoal protegido por senha (nunca em grupos de WhatsApp).

---

## Fluxos e Habilidades Integradas

${skillSections}
`;
}

function buildStarterMeuCaderno() {
  return `# MEU-CADERNO-INCLUSAO

> **Modo Navegador / Portátil (LGPD):** este caderno guarda apenas referências com **apelidos fictícios** para uso em sessões web de IA (ChatGPT, Gemini, Claude).
> **Nunca escreva aqui:** nome real do estudante, CPF, RG, telefone, e-mail, nome oficial da escola/município ou códigos CID/laudos médicos.
> **Transporte seguro:** guarde este arquivo no seu **pendrive docente** ou **Drive pessoal protegido por senha**. Nunca envie em grupos de WhatsApp.

- **Baú padrão configurado:** Nenhum definido (usando Kit Mínimo Padrão até você cadastrar seus recursos)

---

## Meus Baús Pedagógicos

_Exemplo de como registrar (pode pedir para a IA preencher para você):_
<!--
### Unidade A - Sala de Recursos (\`unidade-a-srm\`) — Padrão
- **Impressão:** Apenas P&B
- **Materiais:** caderno, lápis grafite, tampinhas, massinha, tesoura
- **Tecnologia:** celular do professor (sem internet para o aluno)
- **TA / SRM:** prancha CAA, letras móveis, engrossador de lápis
-->

---

## Minhas Turmas

_Nenhuma turma cadastrada até o momento._

---

## Perfis de Estudantes

_Nenhum perfil cadastrado até o momento. Diga no chat: "Quero fazer o tutorial guiado" para criar seu primeiro perfil de exemplo em 1 minuto._

---

## Registros de Mensuração

_Nenhum registro de mensuração cadastrado até o momento._

---

_Nota ética (Resolução CNE/CP nº 1/2026): os indicadores deste caderno avaliam exclusivamente a efetividade das mediações, recursos e abordagens pedagógicas, nunca o estudante._
`;
}

/**
 * Generates multi-player plugin bundles (Antigravity, Claude, Codex, Copilot, Gemini),
 * root-level Agent Plugin discovery manifests (`plugin.json`, `.claude-plugin/`, `.mcp.json`,
 * `skills/`, `rules/AGENTS.md`), and the standalone Browser Mode package
 * (`pacote-web/`, `dist/pacote-web/`, and `dist/pacote-web.zip`) from `content/`.
 */
export async function buildAllPackages(rootDir = process.cwd()) {
  const resolvedRoot = path.resolve(rootDir);
  const contentDir = path.join(resolvedRoot, "content");
  const distDir = path.join(resolvedRoot, "dist");
  const playersDir = path.join(distDir, "players");
  const pacoteWebDir = path.join(distDir, "pacote-web");
  const pacoteWebZip = path.join(distDir, "pacote-web.zip");
  const stdioEntrypoint = path.join(distDir, "mcp", "stdio.js");
  const logoSrcPath = path.join(resolvedRoot, "assets", "logo.svg");

  const stdioExists = await fs
    .access(stdioEntrypoint)
    .then(() => true)
    .catch(() => false);

  const [globalRules, guiaEticoLegal, guiaBackup, basePedagogica, comoComecar] =
    await Promise.all([
      fs.readFile(path.join(contentDir, "rules", "AGENTS.md"), "utf8"),
      fs.readFile(path.join(contentDir, "docs", "guia-etico-legal.md"), "utf8"),
      fs.readFile(path.join(contentDir, "docs", "guia-backup-transporte.md"), "utf8"),
      fs.readFile(path.join(contentDir, "docs", "base-pedagogica.md"), "utf8"),
      fs.readFile(path.join(contentDir, "docs", "como-comecar.md"), "utf8"),
    ]);

  const mcpServerEntry = {
    command: "node",
    args: [stdioEntrypoint],
  };

  const stdMcpServersPayload = {
    mcpServers: {
      acolhia: mcpServerEntry,
    },
  };

  const portableRootMcpPayload = {
    mcpServers: {
      acolhia: {
        command: "node",
        args: ["${CLAUDE_PLUGIN_ROOT}/dist/mcp/stdio.js"],
      },
    },
  };

  const antigravityManifest = {
    name: "acolhia",
    displayName: "AcolhIA — Educação Especial Inclusiva",
    version: "1.0.0",
    description:
      "AcolhIA: plugin aberto e não comercial para assistentes de IA de apoio ao planejamento docente na Educação Especial Inclusiva (Baús Pedagógicos, perfis sem laudo, DUA + 8 paradigmas). Não substitui revisão por profissional qualificado.",
    logo: "assets/logo.svg",
    author: "Rafael H. Aguiar",
    homepage: "https://github.com/rafaelhaguiar/AcolhIA",
    repository: "https://github.com/rafaelhaguiar/AcolhIA",
    suggestedPrompts: [
      "Quero fazer o tutorial guiado",
      "Adapta uma atividade para a minha turma validando no meu Baú Pedagógico",
      "Quero registrar o retorno de 1 minuto da aula de hoje e ver o que está funcionando",
    ],
  };

  const claudePluginManifest = {
    name: "acolhia",
    version: "1.0.0",
    description:
      "AcolhIA: plugin aberto e não comercial para assistentes de IA de apoio docente na Educação Especial Inclusiva (Baús, Turmas, Perfis, DUA + 8 paradigmas, HTML/DOCX e Backup LGPD). Não substitui revisão por profissional qualificado.",
    author: {
      name: "Rafael H. Aguiar",
      url: "https://www.linkedin.com/in/rafael-h-aguiar/",
    },
    homepage: "https://github.com/rafaelhaguiar/AcolhIA",
    repository: "https://github.com/rafaelhaguiar/AcolhIA",
    license: NONCOMMERCIAL_LICENSE_ID,
  };

  const claudeMarketplaceManifest = {
    name: "acolhia-marketplace",
    owner: {
      name: "Rafael H. Aguiar",
      url: "https://www.linkedin.com/in/rafael-h-aguiar/",
    },
    metadata: {
      description:
        "Catálogo oficial do AcolhIA — Plugin aberto e não comercial para assistentes de IA de apoio à Educação Especial Inclusiva.",
    },
    plugins: [
      {
        name: "acolhia",
        source: "./",
        version: "1.0.0",
        description:
          "AcolhIA: plugin aberto e não comercial para assistentes de IA de apoio docente na Educação Especial Inclusiva (6 habilidades, regras ético-legais e servidor MCP local). Não substitui revisão por profissional qualificado.",
        license: NONCOMMERCIAL_LICENSE_ID,
        homepage: "https://github.com/rafaelhaguiar/AcolhIA",
      },
    ],
  };

  const skillsSrc = path.join(contentDir, "skills");

  // Clean previous player & pacote-web outputs before rebuilding
  await fs.rm(playersDir, { recursive: true, force: true });
  await fs.rm(pacoteWebDir, { recursive: true, force: true });

  // 0. Root-level standard Agent Plugin discovery manifests & mirrored skills/rules
  await copySkillsInto(skillsSrc, path.join(resolvedRoot, "skills"));
  await fs.mkdir(path.join(resolvedRoot, "rules"), { recursive: true });
  await fs.writeFile(path.join(resolvedRoot, "rules", "AGENTS.md"), globalRules, "utf8");
  await writeJson(path.join(resolvedRoot, "plugin.json"), antigravityManifest);
  await writeJson(
    path.join(resolvedRoot, ".claude-plugin", "plugin.json"),
    claudePluginManifest
  );
  await writeJson(
    path.join(resolvedRoot, ".claude-plugin", "marketplace.json"),
    claudeMarketplaceManifest
  );
  await writeJson(path.join(resolvedRoot, ".mcp.json"), portableRootMcpPayload);

  // 1. Antigravity
  const agyDir = path.join(playersDir, "antigravity");
  const agySkills = await copySkillsInto(skillsSrc, path.join(agyDir, "skills"));
  await fs.mkdir(path.join(agyDir, "rules"), { recursive: true });
  await fs.writeFile(path.join(agyDir, "rules", "AGENTS.md"), globalRules, "utf8");
  await copyFileIfExists(logoSrcPath, path.join(agyDir, "assets", "logo.svg"));
  await writeJson(path.join(agyDir, "plugin.json"), antigravityManifest);
  await writeJson(path.join(agyDir, "mcp_config.json"), stdMcpServersPayload);
  await fs.writeFile(
    path.join(agyDir, "README.md"),
    buildPlayerReadme({
      playerLabel: "Antigravity",
      mcpFileHint: "mcp_config.json",
      skillsLocationHint: "skills/<habilidade>/SKILL.md + rules/AGENTS.md",
      webFallbackHint:
        "Para uso no navegador em computador bloqueado, utilize o arquivo `dist/pacote-web.zip`.",
    }),
    "utf8"
  );

  // 2. Claude Desktop / Claude Code
  const claudeDir = path.join(playersDir, "claude");
  await copySkillsInto(skillsSrc, path.join(claudeDir, "skills"));
  await writeJson(
    path.join(claudeDir, ".claude-plugin", "plugin.json"),
    claudePluginManifest
  );
  await writeJson(path.join(claudeDir, ".mcp.json"), stdMcpServersPayload);
  await fs.writeFile(
    path.join(claudeDir, "README.md"),
    buildPlayerReadme({
      playerLabel: "Claude Desktop e Claude Code",
      mcpFileHint: ".mcp.json (ou claude_desktop_config.json via instalador)",
      skillsLocationHint:
        "skills/<habilidade>/SKILL.md (e MCP Prompts/Resources nativos no Claude Desktop)",
      webFallbackHint:
        "Se usar o **Claude Web (Projects)** no navegador da escola, use os arquivos de `dist/pacote-web.zip`.",
    }),
    "utf8"
  );

  // 3. OpenAI Codex CLI / local agents
  const codexDir = path.join(playersDir, "codex");
  await copySkillsInto(skillsSrc, path.join(codexDir, "skills"));
  await writeJson(path.join(codexDir, "plugin.json"), {
    name: "acolhia",
    version: "1.0.0",
    description:
      "AcolhIA: plugin aberto e não comercial para assistentes de IA de apoio multi-paradigma ao planejamento docente na Educação Especial Inclusiva. Não substitui revisão por profissional qualificado.",
  });
  await writeJson(path.join(codexDir, "mcp.json"), stdMcpServersPayload);
  await fs.writeFile(
    path.join(codexDir, "README.md"),
    buildPlayerReadme({
      playerLabel: "OpenAI Codex / Agentes Locais",
      mcpFileHint: "mcp.json",
      skillsLocationHint: "skills/<habilidade>/SKILL.md",
      webFallbackHint:
        "Para **ChatGPT Web (Projetos ou GPTs)** no navegador, use o pacote leve `dist/pacote-web.zip`.",
    }),
    "utf8"
  );

  // 4. GitHub Copilot / VS Code
  const copilotDir = path.join(playersDir, "copilot");
  await copySkillsInto(skillsSrc, path.join(copilotDir, ".github", "skills"));
  await writeJson(path.join(copilotDir, "mcp.json"), {
    servers: {
      acolhia: {
        type: "stdio",
        ...mcpServerEntry,
      },
    },
  });
  await fs.writeFile(
    path.join(copilotDir, "README.md"),
    buildPlayerReadme({
      playerLabel: "GitHub Copilot / VS Code",
      mcpFileHint: "mcp.json (chave `servers` para VS Code)",
      skillsLocationHint: ".github/skills/<habilidade>/SKILL.md",
      webFallbackHint:
        "Em computadores sem VS Code instalado, utilize `dist/pacote-web.zip` direto no navegador.",
    }),
    "utf8"
  );

  // 5. Gemini CLI / Google ecosystem
  const geminiDir = path.join(playersDir, "gemini");
  await copySkillsInto(skillsSrc, path.join(geminiDir, "skills"));
  await writeJson(path.join(geminiDir, "plugin.json"), {
    name: "acolhia",
    version: "1.0.0",
    description:
      "AcolhIA: plugin aberto e não comercial para assistentes de IA de apoio à Educação Especial Inclusiva (LGPD, Baús, Turmas, DUA + 8 paradigmas). Não substitui revisão por profissional qualificado.",
  });
  await writeJson(path.join(geminiDir, "mcp.json"), stdMcpServersPayload);
  await fs.writeFile(
    path.join(geminiDir, "README.md"),
    buildPlayerReadme({
      playerLabel: "Gemini CLI",
      mcpFileHint: "mcp.json (ou ~/.gemini/settings.json via instalador)",
      skillsLocationHint: "skills/<habilidade>/SKILL.md",
      webFallbackHint:
        "Para **Gemini Web (Gems)** em computadores escolares bloqueados, use `dist/pacote-web.zip`.",
    }),
    "utf8"
  );

  // 6. Pacote Web (5 files in root pacote-web/, dist/pacote-web/, and dist/pacote-web.zip)
  const rootPacoteWebDir = path.join(resolvedRoot, "pacote-web");
  await fs.rm(rootPacoteWebDir, { recursive: true, force: true });
  await fs.mkdir(rootPacoteWebDir, { recursive: true });
  await fs.mkdir(pacoteWebDir, { recursive: true });
  const pacoteContents = new Map([
    ["INSTRUCOES-PARA-COLAR.md", buildInstrucoesParaColar(globalRules, agySkills)],
    [
      "GUIA-O-QUE-FAZER-E-NAO-FAZER.md",
      `${guiaEticoLegal.trim()}\n\n---\n\n${guiaBackup.trim()}\n`,
    ],
    ["BASE-PEDAGOGICA-E-PARADIGMAS.md", basePedagogica],
    ["MEU-CADERNO-INCLUSAO.md", buildStarterMeuCaderno()],
    ["COMO-COMECAR-EM-3-PASSOS.md", comoComecar],
  ]);

  const zip = new JSZip();
  const writtenPacoteFiles = [];
  for (const fileName of PACOTE_WEB_FILENAMES) {
    const body = pacoteContents.get(fileName) ?? "";
    const outPath = path.join(pacoteWebDir, fileName);
    await fs.writeFile(outPath, body, "utf8");
    await fs.writeFile(path.join(rootPacoteWebDir, fileName), body, "utf8");
    zip.file(fileName, body);
    writtenPacoteFiles.push(outPath);
  }

  const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });
  await fs.writeFile(pacoteWebZip, zipBuffer);

  return {
    rootDir: resolvedRoot,
    distDir,
    players: [...PLAYER_NAMES],
    playerDirs: {
      antigravity: agyDir,
      claude: claudeDir,
      codex: codexDir,
      copilot: copilotDir,
      gemini: geminiDir,
    },
    pacoteWebDir,
    pacoteWebZip,
    pacoteWebFiles: writtenPacoteFiles,
    skillsCount: agySkills.length,
    stdioEntrypoint,
    stdioExists,
  };
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const summary = await buildAllPackages(process.cwd());
  process.stdout.write(
    `[pack:all] Pacotes gerados com sucesso para: ${summary.players.join(", ")}\n`
  );
  process.stdout.write(
    `[pack:all] Pacote Web pronto em: ${summary.pacoteWebZip}\n`
  );
  if (!summary.stdioExists) {
    process.stderr.write(
      `[pack:all] Aviso: "${summary.stdioEntrypoint}" ainda não existe. Execute "npm run build" para compilar o servidor MCP.\n`
    );
  }
}
