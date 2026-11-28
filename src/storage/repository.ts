import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ZodTypeDef, ZodType } from "zod";
import {
  AtividadeAdaptadaSchema,
  BauPedagogicoSchema,
  ConfigSchema,
  PerfilEstudanteSchema,
  RegistroAplicacaoSchema,
  SCHEMA_VERSION,
  TurmaSchema,
  type AtividadeAdaptada,
  type BauPedagogico,
  type Config,
  type PerfilEstudante,
  type RegistroAplicacao,
  type Turma,
} from "../domain/types.js";

export interface AtividadesFilter {
  id_perfil?: string;
  id_turma?: string;
}

export interface RegistrosFilter {
  id_perfil?: string;
  id_atividade?: string;
}

export interface InclusaoRepository {
  readonly baseDir: string;
  readonly exportacoesDir: string;
  readonly backupsDir: string;

  ensureDirs(): Promise<void>;

  getConfig(): Promise<Config>;
  saveConfig(config: Config): Promise<void>;

  listBaus(): Promise<BauPedagogico[]>;
  getBau(id: string): Promise<BauPedagogico | null>;
  saveBau(bau: BauPedagogico): Promise<void>;
  deleteBau(id: string): Promise<boolean>;

  listTurmas(): Promise<Turma[]>;
  getTurma(id: string): Promise<Turma | null>;
  saveTurma(turma: Turma): Promise<void>;
  deleteTurma(id: string): Promise<boolean>;

  listPerfis(): Promise<PerfilEstudante[]>;
  getPerfil(id: string): Promise<PerfilEstudante | null>;
  savePerfil(perfil: PerfilEstudante): Promise<void>;
  deletePerfil(id: string): Promise<boolean>;

  listAtividades(filter?: AtividadesFilter): Promise<AtividadeAdaptada[]>;
  getAtividade(id: string): Promise<AtividadeAdaptada | null>;
  saveAtividade(atividade: AtividadeAdaptada): Promise<void>;
  deleteAtividade(id: string): Promise<boolean>;

  listRegistros(filter?: RegistrosFilter): Promise<RegistroAplicacao[]>;
  getRegistro(id: string): Promise<RegistroAplicacao | null>;
  saveRegistro(registro: RegistroAplicacao): Promise<void>;
  deleteRegistro(id: string): Promise<boolean>;
}

const SUBDIRS = [
  "baus",
  "turmas",
  "perfis",
  "atividades",
  "registros",
  "exportacoes",
  "backups",
] as const;

type CollectionName = "baus" | "turmas" | "perfis" | "atividades" | "registros";

function isEnoent(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as NodeJS.ErrnoException).code === "ENOENT"
  );
}

const UNSAFE_STORAGE_CHAR_REGEX = /[\x00-\x1f<>:"|?*]/;
const WINDOWS_RESERVED_NAME_REGEX =
  /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i;

/**
 * Returns true if an entity identifier is safe to use as a cross-platform
 * storage filename stem across POSIX and Windows filesystems.
 */
export function isSafeStorageId(id: string): boolean {
  if (!id || id.includes("/") || id.includes("\\") || id.includes("..")) {
    return false;
  }
  if (UNSAFE_STORAGE_CHAR_REGEX.test(id)) {
    return false;
  }
  if (/[.\s]$/.test(id)) {
    return false;
  }
  if (WINDOWS_RESERVED_NAME_REGEX.test(id)) {
    return false;
  }
  return true;
}

function assertSafeId(id: string): string {
  if (!isSafeStorageId(id)) {
    throw new Error(`Identificador inválido para armazenamento: "${id}"`);
  }
  return id;
}

async function writeJsonAtomic(filePath: string, payload: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const suffix = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  const tmpPath = `${filePath}.${suffix}.tmp`;
  const serialized = `${JSON.stringify(payload, null, 2)}\n`;

  try {
    await fs.writeFile(tmpPath, serialized, "utf8");
    await fs.rename(tmpPath, filePath);
  } catch (error) {
    await fs.unlink(tmpPath).catch(() => undefined);
    throw error;
  }
}

type SchemaOf<T> = ZodType<T, ZodTypeDef, unknown>;

async function readJsonValidated<T>(
  filePath: string,
  schema: SchemaOf<T>
): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(raw);
    return schema.parse(parsed);
  } catch (error) {
    if (isEnoent(error)) {
      return null;
    }
    throw error;
  }
}

/**
 * Persists pedagogical entities and configuration as validated, schema-versioned
 * JSON files using atomic `.tmp` + `rename` writes.
 */
export class FileSystemRepository implements InclusaoRepository {
  readonly baseDir: string;
  readonly exportacoesDir: string;
  readonly backupsDir: string;

  constructor(baseDir?: string) {
    const resolvedInputDir =
      baseDir?.trim() ||
      process.env.INCLUSAO_DATA_DIR?.trim() ||
      path.join(os.homedir(), "InclusaoPedagogica", "dados");
    this.baseDir = path.resolve(resolvedInputDir);
    this.exportacoesDir = path.join(this.baseDir, "exportacoes");
    this.backupsDir = path.join(this.baseDir, "backups");
  }

  async ensureDirs(): Promise<void> {
    await fs.mkdir(this.baseDir, { recursive: true });
    await Promise.all(
      SUBDIRS.map((sub) =>
        fs.mkdir(path.join(this.baseDir, sub), { recursive: true })
      )
    );
  }

  private get configPath(): string {
    return path.join(this.baseDir, "config.json");
  }

  private entityPath(collection: CollectionName, id: string): string {
    const safeId = assertSafeId(id);
    const dir = path.join(this.baseDir, collection);
    const target = path.join(dir, `${safeId}.json`);
    if (path.dirname(target) !== dir) {
      throw new Error(`Caminho inválido para identificador: "${id}"`);
    }
    return target;
  }

  private async listCollection<T>(
    collection: CollectionName,
    schema: SchemaOf<T>
  ): Promise<T[]> {
    await this.ensureDirs();
    const dir = path.join(this.baseDir, collection);
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const jsonFiles = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => entry.name)
      .sort();

    const items = await Promise.all(
      jsonFiles.map(async (fileName) => {
        const raw = await fs.readFile(path.join(dir, fileName), "utf8");
        return schema.parse(JSON.parse(raw));
      })
    );
    return items;
  }

  private async getEntity<T>(
    collection: CollectionName,
    id: string,
    schema: SchemaOf<T>
  ): Promise<T | null> {
    await this.ensureDirs();
    return readJsonValidated(this.entityPath(collection, id), schema);
  }

  private async saveEntity<T>(
    collection: CollectionName,
    id: string,
    entity: T,
    schema: SchemaOf<T>
  ): Promise<void> {
    await this.ensureDirs();
    const validated = schema.parse(entity);
    await writeJsonAtomic(this.entityPath(collection, id), validated);
  }

  private async deleteEntity(
    collection: CollectionName,
    id: string
  ): Promise<boolean> {
    await this.ensureDirs();
    try {
      await fs.unlink(this.entityPath(collection, id));
      return true;
    } catch (error) {
      if (isEnoent(error)) {
        return false;
      }
      throw error;
    }
  }

  async getConfig(): Promise<Config> {
    await this.ensureDirs();
    const existing = await readJsonValidated(this.configPath, ConfigSchema);
    if (existing) {
      return existing;
    }
    return ConfigSchema.parse({
      schema_version: SCHEMA_VERSION,
      bau_padrao_id: null,
    });
  }

  async saveConfig(config: Config): Promise<void> {
    await this.ensureDirs();
    const validated = ConfigSchema.parse(config);
    await writeJsonAtomic(this.configPath, validated);
  }

  listBaus(): Promise<BauPedagogico[]> {
    return this.listCollection("baus", BauPedagogicoSchema);
  }

  getBau(id: string): Promise<BauPedagogico | null> {
    return this.getEntity("baus", id, BauPedagogicoSchema);
  }

  saveBau(bau: BauPedagogico): Promise<void> {
    return this.saveEntity("baus", bau.id_bau, bau, BauPedagogicoSchema);
  }

  deleteBau(id: string): Promise<boolean> {
    return this.deleteEntity("baus", id);
  }

  listTurmas(): Promise<Turma[]> {
    return this.listCollection("turmas", TurmaSchema);
  }

  getTurma(id: string): Promise<Turma | null> {
    return this.getEntity("turmas", id, TurmaSchema);
  }

  saveTurma(turma: Turma): Promise<void> {
    return this.saveEntity("turmas", turma.id_turma, turma, TurmaSchema);
  }

  deleteTurma(id: string): Promise<boolean> {
    return this.deleteEntity("turmas", id);
  }

  listPerfis(): Promise<PerfilEstudante[]> {
    return this.listCollection("perfis", PerfilEstudanteSchema);
  }

  getPerfil(id: string): Promise<PerfilEstudante | null> {
    return this.getEntity("perfis", id, PerfilEstudanteSchema);
  }

  savePerfil(perfil: PerfilEstudante): Promise<void> {
    return this.saveEntity(
      "perfis",
      perfil.id_perfil,
      perfil,
      PerfilEstudanteSchema
    );
  }

  deletePerfil(id: string): Promise<boolean> {
    return this.deleteEntity("perfis", id);
  }

  async listAtividades(
    filter?: AtividadesFilter
  ): Promise<AtividadeAdaptada[]> {
    const all = await this.listCollection(
      "atividades",
      AtividadeAdaptadaSchema
    );
    if (!filter) return all;
    return all.filter((item) => {
      if (filter.id_perfil && item.id_perfil !== filter.id_perfil) {
        return false;
      }
      if (filter.id_turma && item.id_turma !== filter.id_turma) {
        return false;
      }
      return true;
    });
  }

  getAtividade(id: string): Promise<AtividadeAdaptada | null> {
    return this.getEntity("atividades", id, AtividadeAdaptadaSchema);
  }

  saveAtividade(atividade: AtividadeAdaptada): Promise<void> {
    return this.saveEntity(
      "atividades",
      atividade.id_atividade,
      atividade,
      AtividadeAdaptadaSchema
    );
  }

  deleteAtividade(id: string): Promise<boolean> {
    return this.deleteEntity("atividades", id);
  }

  async listRegistros(filter?: RegistrosFilter): Promise<RegistroAplicacao[]> {
    const all = await this.listCollection("registros", RegistroAplicacaoSchema);
    if (!filter) return all;
    return all.filter((item) => {
      if (filter.id_perfil && item.id_perfil !== filter.id_perfil) {
        return false;
      }
      if (filter.id_atividade && item.id_atividade !== filter.id_atividade) {
        return false;
      }
      return true;
    });
  }

  getRegistro(id: string): Promise<RegistroAplicacao | null> {
    return this.getEntity("registros", id, RegistroAplicacaoSchema);
  }

  saveRegistro(registro: RegistroAplicacao): Promise<void> {
    return this.saveEntity(
      "registros",
      registro.id_registro,
      registro,
      RegistroAplicacaoSchema
    );
  }

  deleteRegistro(id: string): Promise<boolean> {
    return this.deleteEntity("registros", id);
  }
}
