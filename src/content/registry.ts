import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type DocSlug =
  | "guia-etico-legal"
  | "guia-backup-transporte"
  | "base-pedagogica"
  | "como-comecar";

export interface SkillMeta {
  name: string;
  description: string;
}

export interface SkillDefinition {
  meta: SkillMeta;
  body: string;
}

const VALID_DOC_SLUGS: ReadonlySet<string> = new Set<DocSlug>([
  "guia-etico-legal",
  "guia-backup-transporte",
  "base-pedagogica",
  "como-comecar",
]);

function isSafeSegment(value: string): boolean {
  return (
    Boolean(value) &&
    !value.includes("/") &&
    !value.includes("\\") &&
    !value.includes("..") &&
    !value.includes("\0")
  );
}

function resolveDefaultContentDir(): string {
  const startDir = path.dirname(fileURLToPath(import.meta.url));
  let currentDir = startDir;

  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = path.join(currentDir, "content");
    if (fs.existsSync(path.join(candidate, "rules", "AGENTS.md"))) {
      return candidate;
    }
    const parent = path.dirname(currentDir);
    if (parent === currentDir) break;
    currentDir = parent;
  }

  const cwdCandidate = path.resolve(process.cwd(), "content");
  if (fs.existsSync(path.join(cwdCandidate, "rules", "AGENTS.md"))) {
    return cwdCandidate;
  }

  throw new Error(
    `Não foi possível localizar o diretório de conteúdo ("content/rules/AGENTS.md") a partir de "${startDir}".`
  );
}

function unquoteYamlScalar(rawValue: string): string {
  const trimmed = rawValue.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\n/g, "\n")
      .replace(/\\\\/g, "\\");
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function parseFrontmatter(
  rawMarkdown: string,
  filePath: string
): SkillDefinition {
  const normalized = rawMarkdown.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    throw new Error(
      `Frontmatter YAML ausente no início da skill "${filePath}".`
    );
  }

  const closingIndex = normalized.indexOf("\n---\n", 4);
  const closingAtEnd =
    closingIndex === -1 && normalized.endsWith("\n---")
      ? normalized.length - 4
      : closingIndex;

  if (closingAtEnd === -1) {
    throw new Error(
      `Frontmatter YAML não fechado corretamente na skill "${filePath}".`
    );
  }

  const yamlBlock = normalized.slice(4, closingAtEnd);
  const body = normalized.slice(closingAtEnd + 5).trim();
  const fields: Record<string, string> = {};
  const lines = yamlBlock.split("\n");

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith("#")) continue;

    const match = /^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) {
      throw new Error(
        `Linha YAML inválida na skill "${filePath}": "${line}".`
      );
    }

    const key = match[1];
    const rest = match[2].trim();

    if (rest === "|" || rest === ">") {
      const multiline: string[] = [];
      let j = i + 1;
      while (j < lines.length && (/^\s+/.test(lines[j]) || lines[j] === "")) {
        multiline.push(lines[j].replace(/^\s{1,2}/, ""));
        j += 1;
      }
      fields[key] =
        rest === ">"
          ? multiline.map((l) => l.trim()).filter(Boolean).join(" ")
          : multiline.join("\n").trim();
      i = j - 1;
    } else {
      fields[key] = unquoteYamlScalar(rest);
    }
  }

  const name = fields.name?.trim();
  const description = fields.description?.trim();

  if (!name || !description) {
    throw new Error(
      `Os campos obrigatórios "name" e "description" devem estar presentes no frontmatter de "${filePath}".`
    );
  }

  return {
    meta: { name, description },
    body,
  };
}

/**
 * Loads verified pedagogical/legal guides, global agent rules, and Agent Skills
 * from the single-source-of-truth `content/` directory.
 */
export class ContentRegistry {
  private readonly contentDir: string;

  constructor(contentDir?: string) {
    this.contentDir = contentDir
      ? path.resolve(contentDir)
      : resolveDefaultContentDir();
  }

  getContentDir(): string {
    return this.contentDir;
  }

  getGlobalRules(): string {
    const rulesPath = path.join(this.contentDir, "rules", "AGENTS.md");
    if (!fs.existsSync(rulesPath)) {
      throw new Error(`Arquivo de regras globais não encontrado: "${rulesPath}".`);
    }
    return fs.readFileSync(rulesPath, "utf8");
  }

  getDoc(slug: DocSlug): string {
    if (!VALID_DOC_SLUGS.has(slug) || !isSafeSegment(slug)) {
      throw new Error(`Documento desconhecido: "${String(slug)}".`);
    }
    const docPath = path.join(this.contentDir, "docs", `${slug}.md`);
    if (!fs.existsSync(docPath)) {
      throw new Error(`Arquivo de documentação não encontrado: "${docPath}".`);
    }
    return fs.readFileSync(docPath, "utf8");
  }

  listSkills(): SkillMeta[] {
    const skillsRoot = path.join(this.contentDir, "skills");
    if (!fs.existsSync(skillsRoot)) {
      throw new Error(`Diretório de skills não encontrado: "${skillsRoot}".`);
    }

    const entries = fs.readdirSync(skillsRoot, { withFileTypes: true });
    const skills: SkillMeta[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const skillPath = path.join(skillsRoot, entry.name, "SKILL.md");
      if (!fs.existsSync(skillPath)) continue;
      const parsed = parseFrontmatter(
        fs.readFileSync(skillPath, "utf8"),
        skillPath
      );
      skills.push(parsed.meta);
    }

    return skills.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }

  getSkill(name: string): SkillDefinition {
    const trimmed = name.trim();
    if (!isSafeSegment(trimmed)) {
      throw new Error(`Nome de skill inválido: "${name}".`);
    }

    const directPath = path.join(this.contentDir, "skills", trimmed, "SKILL.md");
    if (fs.existsSync(directPath)) {
      const parsed = parseFrontmatter(
        fs.readFileSync(directPath, "utf8"),
        directPath
      );
      if (parsed.meta.name === trimmed) {
        return parsed;
      }
    }

    const skillsRoot = path.join(this.contentDir, "skills");
    if (fs.existsSync(skillsRoot)) {
      for (const entry of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const candidatePath = path.join(skillsRoot, entry.name, "SKILL.md");
        if (!fs.existsSync(candidatePath)) continue;
        const parsed = parseFrontmatter(
          fs.readFileSync(candidatePath, "utf8"),
          candidatePath
        );
        if (parsed.meta.name === trimmed) {
          return parsed;
        }
      }
    }

    throw new Error(`Skill "${name}" não encontrada em "${skillsRoot}".`);
  }
}
