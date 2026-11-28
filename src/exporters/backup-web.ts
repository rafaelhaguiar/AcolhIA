import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { z, type ZodType, type ZodTypeDef } from "zod";
import { validarLgpd } from "../domain/lgpd.js";
import {
  AtividadeAdaptadaSchema,
  BauPedagogicoSchema,
  ConfigSchema,
  PARADIGMAS_PEDAGOGICOS,
  PerfilEstudanteSchema,
  RegistroAplicacaoSchema,
  SCHEMA_VERSION,
  TurmaSchema,
  type AlertaLgpd,
  type AtividadeAdaptada,
  type BauPedagogico,
  type Config,
  type ParadigmaPedagogico,
  type PerfilEstudante,
  type RegistroAplicacao,
  type ResultadoLgpd,
  type Turma,
} from "../domain/types.js";
import {
  isSafeStorageId,
  type InclusaoRepository,
} from "../storage/repository.js";

export interface BackupResumo {
  baus: number;
  turmas: number;
  perfis: number;
  atividades: number;
  registros: number;
}

export interface ExportarBackupResultado {
  ok: boolean;
  arquivo_zip?: string;
  resumo: BackupResumo;
  aviso_lgpd: string;
  lgpd?: ResultadoLgpd;
  erro?: string;
}

export interface RestaurarBackupResultado {
  ok: boolean;
  backup_preventivo?: string;
  restaurado?: BackupResumo;
  erro?: string;
  lgpd?: ResultadoLgpd;
}

export interface ExportarPacoteWebResultado {
  ok: boolean;
  arquivo_md?: string;
  resumo: {
    baus: number;
    turmas: number;
    perfis: number;
    registros: number;
  };
  lgpd?: ResultadoLgpd;
  erro?: string;
}

interface DomainDataset {
  config: Config;
  baus: BauPedagogico[];
  turmas: Turma[];
  perfis: PerfilEstudante[];
  atividades: AtividadeAdaptada[];
  registros: RegistroAplicacao[];
}

type CollectionName =
  | "baus"
  | "turmas"
  | "perfis"
  | "atividades"
  | "registros";

const COLLECTION_NAMES: readonly CollectionName[] = [
  "baus",
  "turmas",
  "perfis",
  "atividades",
  "registros",
];

const ALLOWED_COLLECTIONS = new Set<string>(COLLECTION_NAMES);

const APP_ID = "inclusao-pedagogica" as const;

const AVISO_LGPD_BACKUP =
  "Lembrete LGPD: este backup contém registros pedagógicos pseudonimizados. " +
  "Não envie o arquivo em grupos de WhatsApp, e-mails compartilhados ou nuvens públicas; " +
  "guarde-o em uma pasta pessoal protegida por senha ou em um pendrive de uso exclusivo docente.";

const ManifestSchema = z.object({
  schema_version: z.literal(SCHEMA_VERSION),
  app: z.literal(APP_ID),
  criado_em: z.string().optional(),
});

const PARADIGMA_LABELS: Record<ParadigmaPedagogico, string> = {
  dua: "DUA (Desenho Universal para a Aprendizagem)",
  historico_cultural_vygotsky: "Histórico-Cultural (Vygotsky)",
  socioconstrutivismo_piaget: "Socioconstrutivismo (Piaget)",
  ensino_estruturado_teacch: "Ensino Estruturado (TEACCH)",
  montessori: "Montessori",
  pedagogia_critica_freire: "Pedagogia Crítica (Freire)",
  pedagogia_projetos_abp: "Pedagogia de Projetos (ABP)",
  caa_tecnologia_assistiva: "CAA e Tecnologia Assistiva",
  comportamental_neuroafirmativa: "Comportamental Neuroafirmativa",
};

const IMPRESSAO_LABELS: Record<BauPedagogico["impressao"], string> = {
  sem_impressora: "Sem impressora",
  apenas_pb: "Apenas P&B",
  colorida_limitada: "Colorida limitada",
  colorida: "Colorida",
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatTimestampForFilename(date: Date): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hour = pad2(date.getHours());
  const minute = pad2(date.getMinutes());
  const second = pad2(date.getSeconds());
  return `${year}-${month}-${day}-${hour}${minute}${second}`;
}

export { isSafeStorageId };

function collectListFields(
  target: Record<string, string | undefined>,
  prefix: string,
  values?: string[]
): void {
  values?.forEach((item, index) => {
    target[`${prefix}_${index}`] = item;
  });
}

function collectUnknownStrings(
  target: Record<string, string | undefined>,
  prefix: string,
  value: unknown
): void {
  if (typeof value === "string") {
    target[prefix] = value;
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      collectUnknownStrings(target, `${prefix}_${index}`, item);
    });
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const [key, nested] of Object.entries(value)) {
      collectUnknownStrings(target, `${prefix}_${key}`, nested);
    }
  }
}

function mergeLgpdFailures(results: ResultadoLgpd[]): ResultadoLgpd {
  const bloqueios: AlertaLgpd[] = [];
  const alertasConfirmaveis: AlertaLgpd[] = [];
  let hardBlockMsg: string | null = null;
  let softMsg: string | null = null;

  for (const res of results) {
    bloqueios.push(...res.bloqueios);
    alertasConfirmaveis.push(...res.alertasConfirmaveis);
    if (!res.permitido) {
      if (res.bloqueios.length > 0) {
        hardBlockMsg ??= res.mensagemAmigavel;
      } else {
        softMsg ??= res.mensagemAmigavel;
      }
    }
  }

  return {
    permitido: false,
    bloqueios,
    alertasConfirmaveis,
    mensagemAmigavel:
      hardBlockMsg ??
      softMsg ??
      "Conteúdo bloqueado pela verificação de privacidade (LGPD).",
  };
}

function scanDatasetLgpd(dataset: DomainDataset): ResultadoLgpd {
  const checks: ResultadoLgpd[] = [];

  const configLivres: Record<string, string | undefined> = {};
  if (dataset.config.preferencias_gerais) {
    collectUnknownStrings(
      configLivres,
      "config_preferencias_gerais",
      dataset.config.preferencias_gerais
    );
  }
  checks.push(
    validarLgpd({
      camposIdentificadores: {
        bau_padrao_id: dataset.config.bau_padrao_id ?? undefined,
      },
      camposLivres: configLivres,
      confirmarSemDadosPessoais: true,
    })
  );

  for (const bau of dataset.baus) {
    const camposLivres: Record<string, string | undefined> = {};
    collectListFields(camposLivres, "materiais", bau.materiais);
    collectListFields(camposLivres, "tecnologia", bau.tecnologia);
    collectListFields(camposLivres, "ta_srm", bau.ta_srm);
    collectListFields(camposLivres, "historico", bau.historico);
    checks.push(
      validarLgpd({
        camposIdentificadores: {
          id_bau: bau.id_bau,
          nome: bau.nome,
        },
        camposLivres,
        confirmarSemDadosPessoais: true,
      })
    );
  }

  for (const turma of dataset.turmas) {
    checks.push(
      validarLgpd({
        camposIdentificadores: {
          id_turma: turma.id_turma,
          nome: turma.nome,
          etapa: turma.etapa,
          id_bau: turma.id_bau,
        },
        confirmarSemDadosPessoais: true,
      })
    );
    for (const idPerfil of turma.perfis_ids) {
      checks.push(
        validarLgpd({
          camposIdentificadores: { id_perfil: idPerfil },
          confirmarSemDadosPessoais: true,
        })
      );
    }
  }

  for (const perfil of dataset.perfis) {
    const camposLivres: Record<string, string | undefined> = {};
    collectListFields(camposLivres, "potencialidades", perfil.potencialidades);
    collectListFields(camposLivres, "barreiras", perfil.barreiras);
    collectListFields(camposLivres, "comunicacao", perfil.comunicacao);
    collectListFields(camposLivres, "metas_pei", perfil.metas_pei);
    checks.push(
      validarLgpd({
        camposIdentificadores: {
          id_perfil: perfil.id_perfil,
          etapa: perfil.etapa,
        },
        camposLivres,
        confirmarSemDadosPessoais: true,
      })
    );
  }

  for (const atividade of dataset.atividades) {
    const camposLivres: Record<string, string | undefined> = {
      titulo: atividade.titulo,
      objetivo_essencial: atividade.objetivo_essencial,
      conteudo_atividade: atividade.conteudo_atividade,
      camada_dua_turma: atividade.camada_dua_turma,
      apresentacao: atividade.roteiro_aplicacao.apresentacao,
    };
    collectListFields(
      camposLivres,
      "recursos_validados",
      atividade.recursos_validados
    );
    collectListFields(
      camposLivres,
      "mediacao_gradual",
      atividade.roteiro_aplicacao.mediacao_gradual
    );
    collectListFields(
      camposLivres,
      "respostas_alternativas",
      atividade.roteiro_aplicacao.respostas_alternativas
    );
    collectListFields(
      camposLivres,
      "sinais_atencao",
      atividade.roteiro_aplicacao.sinais_atencao
    );
    collectListFields(
      camposLivres,
      "ajustes_rapidos",
      atividade.roteiro_aplicacao.ajustes_rapidos
    );
    checks.push(
      validarLgpd({
        camposIdentificadores: {
          id_atividade: atividade.id_atividade,
          id_perfil: atividade.id_perfil,
          id_turma: atividade.id_turma,
        },
        camposLivres,
        confirmarSemDadosPessoais: true,
      })
    );
  }

  for (const registro of dataset.registros) {
    const camposLivres: Record<string, string | undefined> = {
      observacao: registro.observacao,
    };
    collectListFields(
      camposLivres,
      "recursos_utilizados",
      registro.recursos_utilizados
    );
    collectListFields(
      camposLivres,
      "barreiras_observadas",
      registro.barreiras_observadas
    );
    checks.push(
      validarLgpd({
        camposIdentificadores: {
          id_registro: registro.id_registro,
          id_perfil: registro.id_perfil,
          id_atividade: registro.id_atividade,
        },
        camposLivres,
        confirmarSemDadosPessoais: true,
      })
    );
  }

  const failures = checks.filter((res) => !res.permitido);
  if (failures.length > 0) {
    return mergeLgpdFailures(failures);
  }

  return {
    permitido: true,
    bloqueios: [],
    alertasConfirmaveis: [],
    mensagemAmigavel:
      "Tudo certo com a privacidade: nenhum dado pessoal sensível foi identificado.",
  };
}

async function writeFileAtomic(
  filePath: string,
  content: string | Buffer
): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const suffix = `${process.pid}.${Date.now()}.${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const tmpPath = `${filePath}.${suffix}.tmp`;
  try {
    await fs.writeFile(tmpPath, content);
    await fs.rename(tmpPath, filePath);
  } catch (error) {
    await fs.unlink(tmpPath).catch(() => undefined);
    throw error;
  }
}

async function resolveUniqueZipPath(
  dir: string,
  stemPrefix: string
): Promise<string> {
  const stamp = formatTimestampForFilename(new Date());
  const baseName = `${stemPrefix}-${stamp}`;
  let candidate = path.join(dir, `${baseName}.zip`);
  let counter = 1;
  while (true) {
    try {
      await fs.access(candidate);
      candidate = path.join(dir, `${baseName}-${counter}.zip`);
      counter += 1;
    } catch {
      return candidate;
    }
  }
}

async function buildDatasetZipBuffer(dataset: DomainDataset): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "manifest.json",
    `${JSON.stringify(
      {
        schema_version: SCHEMA_VERSION,
        app: APP_ID,
        criado_em: new Date().toISOString(),
      },
      null,
      2
    )}\n`
  );
  zip.file("config.json", `${JSON.stringify(dataset.config, null, 2)}\n`);

  for (const bau of dataset.baus) {
    zip.file(`baus/${bau.id_bau}.json`, `${JSON.stringify(bau, null, 2)}\n`);
  }
  for (const turma of dataset.turmas) {
    zip.file(
      `turmas/${turma.id_turma}.json`,
      `${JSON.stringify(turma, null, 2)}\n`
    );
  }
  for (const perfil of dataset.perfis) {
    zip.file(
      `perfis/${perfil.id_perfil}.json`,
      `${JSON.stringify(perfil, null, 2)}\n`
    );
  }
  for (const atividade of dataset.atividades) {
    zip.file(
      `atividades/${atividade.id_atividade}.json`,
      `${JSON.stringify(atividade, null, 2)}\n`
    );
  }
  for (const registro of dataset.registros) {
    zip.file(
      `registros/${registro.id_registro}.json`,
      `${JSON.stringify(registro, null, 2)}\n`
    );
  }

  return zip.generateAsync({ type: "nodebuffer" });
}

type SchemaOf<T> = ZodType<T, ZodTypeDef, unknown>;

interface ParsedZipEntries {
  configRaw?: string;
  collections: Record<CollectionName, Array<{ name: string; raw: string }>>;
  manifestRaw?: string;
}

function validateZipEntryPath(
  rawName: string,
  isDir: boolean
):
  | { ok: true; kind: "dir" | "manifest" | "config" | CollectionName }
  | { ok: false; erro: string } {
  if (
    !rawName ||
    rawName.includes("\0") ||
    rawName.includes("\\") ||
    rawName.includes("..") ||
    rawName.startsWith("/")
  ) {
    return {
      ok: false,
      erro: `Entrada insegura no arquivo ZIP: "${rawName}".`,
    };
  }

  const normalized = rawName.endsWith("/") ? rawName.slice(0, -1) : rawName;
  const segments = normalized.split("/");
  if (segments.some((seg) => seg === "" || seg === "." || seg === "..")) {
    return {
      ok: false,
      erro: `Caminho inválido ou travessia de diretório detectada no ZIP: "${rawName}".`,
    };
  }

  if (isDir) {
    if (segments.length === 1 && ALLOWED_COLLECTIONS.has(segments[0])) {
      return { ok: true, kind: "dir" };
    }
    return {
      ok: false,
      erro: `Diretório inesperado no arquivo ZIP: "${rawName}".`,
    };
  }

  if (segments.length === 1) {
    if (segments[0] === "manifest.json") return { ok: true, kind: "manifest" };
    if (segments[0] === "config.json") return { ok: true, kind: "config" };
    return {
      ok: false,
      erro: `Arquivo inesperado na raiz do ZIP: "${rawName}".`,
    };
  }

  if (
    segments.length === 2 &&
    ALLOWED_COLLECTIONS.has(segments[0]) &&
    segments[1].endsWith(".json") &&
    segments[1].length > ".json".length
  ) {
    return { ok: true, kind: segments[0] as CollectionName };
  }

  return {
    ok: false,
    erro: `Entrada inesperada no arquivo ZIP: "${rawName}".`,
  };
}

function parseJsonStrict<T>(
  raw: string,
  schema: SchemaOf<T>,
  label: string
): { ok: true; data: T } | { ok: false; erro: string } {
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = schema.safeParse(parsed);
    if (!result.success) {
      const issue = result.error.issues[0];
      return {
        ok: false,
        erro: `Esquema inválido em "${label}": ${issue?.message ?? "dados incompatíveis"}.`,
      };
    }
    return { ok: true, data: result.data };
  } catch {
    return {
      ok: false,
      erro: `JSON malformado em "${label}".`,
    };
  }
}

function parseCollectionItems<T>(
  entries: Array<{ name: string; raw: string }>,
  schema: SchemaOf<T>,
  getId: (item: T) => string
): { ok: true; items: T[] } | { ok: false; erro: string } {
  const items: T[] = [];
  const seenIds = new Set<string>();

  for (const entry of entries) {
    const parsed = parseJsonStrict(entry.raw, schema, entry.name);
    if (!parsed.ok) return parsed;
    const id = getId(parsed.data);
    if (!isSafeStorageId(id)) {
      return {
        ok: false,
        erro: `Identificador inválido em "${entry.name}": "${id}".`,
      };
    }
    if (seenIds.has(id)) {
      return {
        ok: false,
        erro: `Identificador duplicado no backup (${entry.name}): "${id}".`,
      };
    }
    seenIds.add(id);
    items.push(parsed.data);
  }

  return { ok: true, items };
}

async function parseAndValidateBackupZip(
  zipBuffer: Buffer
): Promise<
  | { ok: true; dataset: DomainDataset }
  | { ok: false; erro: string; lgpd?: ResultadoLgpd }
> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBuffer);
  } catch {
    return {
      ok: false,
      erro: "O arquivo informado não é um ZIP válido ou está corrompido.",
    };
  }

  const collected: ParsedZipEntries = {
    collections: {
      baus: [],
      turmas: [],
      perfis: [],
      atividades: [],
      registros: [],
    },
  };

  for (const [entryName, zipEntry] of Object.entries(zip.files)) {
    const check = validateZipEntryPath(entryName, zipEntry.dir);
    if (!check.ok) {
      return { ok: false, erro: check.erro };
    }
    if (check.kind === "dir") continue;

    const raw = await zipEntry.async("string");
    if (check.kind === "manifest") {
      collected.manifestRaw = raw;
    } else if (check.kind === "config") {
      collected.configRaw = raw;
    } else {
      collected.collections[check.kind].push({ name: entryName, raw });
    }
  }

  if (!collected.manifestRaw) {
    return {
      ok: false,
      erro: 'Arquivo de manifesto obrigatório ("manifest.json") não encontrado no backup.',
    };
  }

  const manifestResult = parseJsonStrict(
    collected.manifestRaw,
    ManifestSchema,
    "manifest.json"
  );
  if (!manifestResult.ok) {
    return {
      ok: false,
      erro: `Manifesto inválido ou incompatível: ${manifestResult.erro}`,
    };
  }

  const configResult = collected.configRaw
    ? parseJsonStrict(collected.configRaw, ConfigSchema, "config.json")
    : {
        ok: true as const,
        data: ConfigSchema.parse({
          schema_version: SCHEMA_VERSION,
          bau_padrao_id: null,
        }),
      };
  if (!configResult.ok) return configResult;

  const bausRes = parseCollectionItems(
    collected.collections.baus,
    BauPedagogicoSchema,
    (b) => b.id_bau
  );
  if (!bausRes.ok) return bausRes;

  const turmasRes = parseCollectionItems(
    collected.collections.turmas,
    TurmaSchema,
    (t) => t.id_turma
  );
  if (!turmasRes.ok) return turmasRes;

  const perfisRes = parseCollectionItems(
    collected.collections.perfis,
    PerfilEstudanteSchema,
    (p) => p.id_perfil
  );
  if (!perfisRes.ok) return perfisRes;

  const atividadesRes = parseCollectionItems(
    collected.collections.atividades,
    AtividadeAdaptadaSchema,
    (a) => a.id_atividade
  );
  if (!atividadesRes.ok) return atividadesRes;

  const registrosRes = parseCollectionItems(
    collected.collections.registros,
    RegistroAplicacaoSchema,
    (r) => r.id_registro
  );
  if (!registrosRes.ok) return registrosRes;

  const dataset: DomainDataset = {
    config: configResult.data,
    baus: bausRes.items,
    turmas: turmasRes.items,
    perfis: perfisRes.items,
    atividades: atividadesRes.items,
    registros: registrosRes.items,
  };

  const lgpd = scanDatasetLgpd(dataset);
  if (!lgpd.permitido) {
    return {
      ok: false,
      erro: lgpd.mensagemAmigavel,
      lgpd,
    };
  }

  return { ok: true, dataset };
}

function formatListOrEmpty(items: string[], fallback = "Nenhum cadastrado"): string {
  return items.length > 0 ? items.join(", ") : fallback;
}

function formatParadigmas(paradigmas: ParadigmaPedagogico[]): string {
  if (paradigmas.length === 0) return "Não informado";
  return paradigmas.map((p) => PARADIGMA_LABELS[p] ?? p).join("; ");
}

function renderPacoteWebMarkdown(dataset: DomainDataset): string {
  const lines: string[] = [];
  const generatedAt = new Date().toISOString();
  const atividadesById = new Map(
    dataset.atividades.map((a) => [a.id_atividade, a])
  );

  lines.push("# MEU-CADERNO-INCLUSAO");
  lines.push("");
  lines.push(
    "> **Modo Navegador / Portátil (LGPD):** este caderno consolida apenas referências pseudonimizadas para apoio pedagógico em sessões web de IA. Não inclua nomes completos, documentos, contatos ou informações clínicas."
  );
  lines.push("");
  lines.push(`- **Atualizado em:** ${generatedAt}`);
  lines.push(
    `- **Baú padrão configurado:** ${dataset.config.bau_padrao_id ?? "Nenhum definido"}`
  );
  lines.push("");

  lines.push("## Meus Baús Pedagógicos");
  lines.push("");
  if (dataset.baus.length === 0) {
    lines.push("_Nenhum baú pedagógico cadastrado até o momento._");
    lines.push("");
  } else {
    for (const bau of dataset.baus) {
      const isPadrao = dataset.config.bau_padrao_id === bau.id_bau;
      lines.push(
        `### ${bau.nome} (\`${bau.id_bau}\`)${isPadrao ? " — Padrão" : ""}`
      );
      lines.push(`- **Impressão:** ${IMPRESSAO_LABELS[bau.impressao]}`);
      lines.push(`- **Materiais:** ${formatListOrEmpty(bau.materiais)}`);
      lines.push(`- **Tecnologia:** ${formatListOrEmpty(bau.tecnologia)}`);
      lines.push(`- **TA / SRM:** ${formatListOrEmpty(bau.ta_srm)}`);
      lines.push("");
    }
  }

  lines.push("## Minhas Turmas");
  lines.push("");
  if (dataset.turmas.length === 0) {
    lines.push("_Nenhuma turma cadastrada até o momento._");
    lines.push("");
  } else {
    for (const turma of dataset.turmas) {
      lines.push(`### ${turma.nome} (\`${turma.id_turma}\`)`);
      lines.push(`- **Etapa:** ${turma.etapa}`);
      lines.push(
        `- **Baú vinculado:** ${turma.id_bau ?? "Usar padrão / Kit Mínimo"}`
      );
      lines.push(
        `- **Perfis vinculados:** ${formatListOrEmpty(turma.perfis_ids)}`
      );
      lines.push("");
    }
  }

  lines.push("## Perfis de Estudantes");
  lines.push("");
  if (dataset.perfis.length === 0) {
    lines.push("_Nenhum perfil pseudonimizado cadastrado até o momento._");
    lines.push("");
  } else {
    for (const perfil of dataset.perfis) {
      lines.push(`### ${perfil.id_perfil}`);
      lines.push(`- **Etapa:** ${perfil.etapa}`);
      lines.push(
        `- **Potencialidades:** ${formatListOrEmpty(perfil.potencialidades)}`
      );
      lines.push(`- **Barreiras:** ${formatListOrEmpty(perfil.barreiras)}`);
      lines.push(
        `- **Comunicação:** ${formatListOrEmpty(perfil.comunicacao)}`
      );
      lines.push(`- **Metas PEI/PAEE:** ${formatListOrEmpty(perfil.metas_pei)}`);
      lines.push(
        `- **Acessibilidade:** Fonte ${perfil.acessibilidade.tamanho_fonte}pt | Entrelinha ${perfil.acessibilidade.entrelinha} | Espaço pictórico: ${perfil.acessibilidade.espaco_pictorico ? "Sim" : "Não"}`
      );
      lines.push("");
    }
  }

  lines.push("## Registros de Mensuração");
  lines.push("");
  if (dataset.registros.length === 0) {
    lines.push("_Nenhum registro de mensuração cadastrado até o momento._");
    lines.push("");
  } else {
    for (const reg of dataset.registros) {
      const atividade = atividadesById.get(reg.id_atividade);
      const atividadeTitulo = atividade
        ? `${atividade.titulo} (\`${reg.id_atividade}\`)`
        : `\`${reg.id_atividade}\``;
      lines.push(`### Registro \`${reg.id_registro}\` — ${reg.id_perfil}`);
      lines.push(`- **Atividade:** ${atividadeTitulo}`);
      lines.push(`- **Data:** ${reg.data_registro}`);
      lines.push(
        `- **Paradigmas utilizados:** ${formatParadigmas(reg.paradigmas_utilizados)}`
      );
      lines.push(
        `- **Recursos utilizados:** ${formatListOrEmpty(reg.recursos_utilizados)}`
      );
      lines.push(
        `- **Indicadores:** Autonomia: ${reg.autonomia}/5 | Engajamento: ${reg.engajamento}/5 | Alcance: ${reg.alcance_objetivo}/5`
      );
      lines.push(
        `- **Barreiras observadas:** ${formatListOrEmpty(reg.barreiras_observadas, "Nenhuma")}`
      );
      if (reg.observacao) {
        lines.push(`- **Observação:** ${reg.observacao}`);
      }
      lines.push("");
    }
  }

  lines.push("---");
  lines.push(
    `_Nota ética (Resolução CNE/CP nº 1/2026): os indicadores acima avaliam a efetividade das mediações, recursos e abordagens (${PARADIGMAS_PEDAGOGICOS.length} paradigmas suportados), nunca o estudante._`
  );
  lines.push("");

  return lines.join("\n");
}

/**
 * Handles LGPD-checked portable ZIP backup/restore and Browser Mode Markdown
 * notebook exports (`MEU-CADERNO-INCLUSAO.md`).
 */
export class BackupWebExporter {
  constructor(private readonly repo: InclusaoRepository) {}

  private async loadDataset(): Promise<DomainDataset> {
    await this.repo.ensureDirs();
    const [config, baus, turmas, perfis, atividades, registros] =
      await Promise.all([
        this.repo.getConfig(),
        this.repo.listBaus(),
        this.repo.listTurmas(),
        this.repo.listPerfis(),
        this.repo.listAtividades(),
        this.repo.listRegistros(),
      ]);
    return { config, baus, turmas, perfis, atividades, registros };
  }

  private async clearCollectionFiles(existing: DomainDataset): Promise<void> {
    await Promise.all([
      ...existing.baus.map((b) => this.repo.deleteBau(b.id_bau)),
      ...existing.turmas.map((t) => this.repo.deleteTurma(t.id_turma)),
      ...existing.perfis.map((p) => this.repo.deletePerfil(p.id_perfil)),
      ...existing.atividades.map((a) =>
        this.repo.deleteAtividade(a.id_atividade)
      ),
      ...existing.registros.map((r) => this.repo.deleteRegistro(r.id_registro)),
    ]);

    for (const collection of COLLECTION_NAMES) {
      const dir = path.join(this.repo.baseDir, collection);
      try {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        await Promise.all(
          entries
            .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
            .map((entry) => fs.unlink(path.join(dir, entry.name)))
        );
      } catch {
        // Ignore if directory is unavailable
      }
    }
  }

  private async hasExistingConfigFile(): Promise<boolean> {
    try {
      await fs.access(path.join(this.repo.baseDir, "config.json"));
      return true;
    } catch {
      return false;
    }
  }

  async exportarBackup(): Promise<ExportarBackupResultado> {
    const dataset = await this.loadDataset();
    const resumo: BackupResumo = {
      baus: dataset.baus.length,
      turmas: dataset.turmas.length,
      perfis: dataset.perfis.length,
      atividades: dataset.atividades.length,
      registros: dataset.registros.length,
    };

    const lgpd = scanDatasetLgpd(dataset);
    if (!lgpd.permitido) {
      return {
        ok: false,
        resumo,
        aviso_lgpd: AVISO_LGPD_BACKUP,
        lgpd,
        erro: lgpd.mensagemAmigavel,
      };
    }

    const zipBuffer = await buildDatasetZipBuffer(dataset);
    const arquivoZip = await resolveUniqueZipPath(
      this.repo.backupsDir,
      "backup-inclusao"
    );
    await writeFileAtomic(arquivoZip, zipBuffer);

    return {
      ok: true,
      arquivo_zip: arquivoZip,
      resumo,
      aviso_lgpd: AVISO_LGPD_BACKUP,
    };
  }

  async restaurarBackup(caminho_zip: string): Promise<RestaurarBackupResultado> {
    let zipBuffer: Buffer;
    try {
      zipBuffer = await fs.readFile(caminho_zip);
    } catch {
      return {
        ok: false,
        erro: `Não foi possível ler o arquivo de backup em "${caminho_zip}".`,
      };
    }

    const validation = await parseAndValidateBackupZip(zipBuffer);
    if (!validation.ok) {
      return {
        ok: false,
        erro: validation.erro,
        ...(validation.lgpd ? { lgpd: validation.lgpd } : {}),
      };
    }

    const existing = await this.loadDataset();
    const hasEntities =
      existing.baus.length > 0 ||
      existing.turmas.length > 0 ||
      existing.perfis.length > 0 ||
      existing.atividades.length > 0 ||
      existing.registros.length > 0;
    const hasConfigData =
      existing.config.bau_padrao_id !== null ||
      (existing.config.preferencias_gerais !== undefined &&
        Object.keys(existing.config.preferencias_gerais).length > 0) ||
      (await this.hasExistingConfigFile());

    let backupPreventivo: string | undefined;
    if (hasEntities || hasConfigData) {
      const prevBuffer = await buildDatasetZipBuffer(existing);
      backupPreventivo = await resolveUniqueZipPath(
        this.repo.backupsDir,
        "backup-preventivo"
      );
      await writeFileAtomic(backupPreventivo, prevBuffer);
    }

    await this.clearCollectionFiles(existing);

    const { dataset } = validation;
    await this.repo.saveConfig(dataset.config);
    await Promise.all([
      ...dataset.baus.map((b) => this.repo.saveBau(b)),
      ...dataset.turmas.map((t) => this.repo.saveTurma(t)),
      ...dataset.perfis.map((p) => this.repo.savePerfil(p)),
      ...dataset.atividades.map((a) => this.repo.saveAtividade(a)),
      ...dataset.registros.map((r) => this.repo.saveRegistro(r)),
    ]);

    return {
      ok: true,
      ...(backupPreventivo ? { backup_preventivo: backupPreventivo } : {}),
      restaurado: {
        baus: dataset.baus.length,
        turmas: dataset.turmas.length,
        perfis: dataset.perfis.length,
        atividades: dataset.atividades.length,
        registros: dataset.registros.length,
      },
    };
  }

  async exportarPacoteWeb(): Promise<ExportarPacoteWebResultado> {
    const dataset = await this.loadDataset();
    const resumo = {
      baus: dataset.baus.length,
      turmas: dataset.turmas.length,
      perfis: dataset.perfis.length,
      registros: dataset.registros.length,
    };

    const lgpd = scanDatasetLgpd(dataset);
    if (!lgpd.permitido) {
      return {
        ok: false,
        resumo,
        lgpd,
        erro: lgpd.mensagemAmigavel,
      };
    }

    const markdown = renderPacoteWebMarkdown(dataset);
    const arquivoMd = path.join(
      this.repo.exportacoesDir,
      "MEU-CADERNO-INCLUSAO.md"
    );
    await writeFileAtomic(arquivoMd, markdown);

    return {
      ok: true,
      arquivo_md: arquivoMd,
      resumo,
    };
  }
}
