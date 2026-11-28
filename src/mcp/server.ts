import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { ContentRegistry, type DocSlug } from "../content/registry.js";
import { validarLgpd } from "../domain/lgpd.js";
import {
  ParadigmaPedagogicoSchema,
  TipoImpressaoSchema,
  type AtividadeAdaptada,
  type PerfilEstudante,
  type ResultadoLgpd,
} from "../domain/types.js";
import {
  AccessibleDocExporter,
  type FormatoExportacao,
} from "../exporters/accessible-docs.js";
import { BackupWebExporter } from "../exporters/backup-web.js";
import {
  AtividadesMensuracaoService,
  type RegistrarAtividadeItemInput,
} from "../services/atividades-mensuracao.js";
import { BausService, KIT_MINIMO_PADRAO } from "../services/baus.js";
import { TurmasPerfisService } from "../services/turmas-perfis.js";
import { FileSystemRepository } from "../storage/repository.js";

export interface InclusaoServerOptions {
  dataDir?: string;
  contentDir?: string;
}

const SERVER_INFO = {
  name: "acolhia",
  version: "1.0.0",
} as const;

const FormatoExportacaoSchema = z.enum(["html_impressao", "docx", "ambos"]);
const DocSlugSchema = z.enum([
  "guia-etico-legal",
  "guia-backup-transporte",
  "base-pedagogica",
  "como-comecar",
]);

const RoteiroAplicacaoInputSchema = z.object({
  apresentacao: z.string().min(1),
  mediacao_gradual: z.array(z.string()).optional(),
  respostas_alternativas: z.array(z.string()).optional(),
  sinais_atencao: z.array(z.string()).optional(),
  ajustes_rapidos: z.array(z.string()).optional(),
});

const AtividadeItemInputSchema = z.object({
  id_atividade: z.string().optional(),
  id_perfil: z.string().min(1),
  id_turma: z.string().optional(),
  titulo: z.string().min(1),
  objetivo_essencial: z.string().min(1),
  paradigmas: z.array(ParadigmaPedagogicoSchema).min(1),
  recursos_validados: z.array(z.string()).optional(),
  conteudo_atividade: z.string().min(1),
  roteiro_aplicacao: RoteiroAplicacaoInputSchema,
  camada_dua_turma: z.string().optional(),
});

const GUIA_TITLES: Record<DocSlug, string> = {
  "guia-etico-legal":
    "Guia Ético-Legal de Educação Especial Inclusiva (Brasil — 2026)",
  "guia-backup-transporte":
    "Guia Acessível de Backup, Transporte Seguro e Troca de Computador ou IA",
  "base-pedagogica": "Base Pedagógica e Acessibilidade",
  "como-comecar": "Como Começar em 3 Passos Simples",
};

const DOC_RESOURCES: ReadonlyArray<{
  name: string;
  uri: string;
  slug: DocSlug;
  title: string;
  description: string;
}> = [
  {
    name: "guia-etico-legal",
    uri: "inclusao://guia-etico-legal",
    slug: "guia-etico-legal",
    title: "Guia Ético-Legal de Educação Especial Inclusiva (Brasil — 2026)",
    description:
      "Normas brasileiras verificadas e cartões 'Faça assim / Evite assim' em Leitura Fácil.",
  },
  {
    name: "guia-backup-transporte",
    uri: "inclusao://guia-backup-transporte",
    slug: "guia-backup-transporte",
    title: "Guia Acessível de Backup, Transporte Seguro e Troca de Computador ou IA",
    description:
      "Passo a passo simples para exportar, restaurar, trocar de IA e usar no Modo Navegador com LGPD.",
  },
  {
    name: "base-pedagogica",
    uri: "inclusao://base-pedagogica",
    slug: "base-pedagogica",
    title: "Base Pedagógica e Acessibilidade",
    description:
      "DUA, 8 paradigmas pedagógicos complementares e critérios de acessibilidade documental.",
  },
];

function okResult(summaryText: string, payload: unknown): CallToolResult {
  return {
    content: [
      { type: "text", text: summaryText },
      { type: "text", text: JSON.stringify(payload, null, 2) },
    ],
  };
}

function errorResult(
  message: string,
  details?: Record<string, unknown>
): CallToolResult {
  return {
    isError: true,
    content: [
      { type: "text", text: message },
      {
        type: "text",
        text: JSON.stringify({ ok: false, erro: message, ...details }, null, 2),
      },
    ],
  };
}

function lgpdBlockedResult(
  lgpd: ResultadoLgpd,
  extra?: Record<string, unknown>
): CallToolResult {
  return {
    isError: true,
    content: [
      { type: "text", text: lgpd.mensagemAmigavel },
      {
        type: "text",
        text: JSON.stringify({ ok: false, lgpd, ...extra }, null, 2),
      },
    ],
  };
}

function promptResult(description: string, text: string) {
  return {
    description,
    messages: [
      {
        role: "user" as const,
        content: {
          type: "text" as const,
          text,
        },
      },
    ],
  };
}

async function runTool(
  fn: () => Promise<CallToolResult>
): Promise<CallToolResult> {
  try {
    return await fn();
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erro inesperado ao processar solicitação pedagógica.";
    return errorResult(message);
  }
}

/**
 * Creates the complete Model Context Protocol server exposing all 19 tools,
 * 6 prompts, 5 resources, and global pedagogical/LGPD instructions.
 */
export function createInclusaoMcpServer(
  options?: InclusaoServerOptions
): McpServer {
  const repo = new FileSystemRepository(options?.dataDir);
  const baus = new BausService(repo);
  const turmasPerfis = new TurmasPerfisService(repo, baus);
  const atividadesMensuracao = new AtividadesMensuracaoService(repo);
  const docExporter = new AccessibleDocExporter(repo);
  const backupWeb = new BackupWebExporter(repo);
  const registry = new ContentRegistry(options?.contentDir);

  const server = new McpServer(SERVER_INFO, {
    instructions: registry.getGlobalRules(),
  });

  // ---------------------------------------------------------------------------
  // 19 MCP Tools (with safety annotations for host permission UX)
  // ---------------------------------------------------------------------------
  const READ_ONLY_ANNOTATIONS = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  } as const;
  const WRITE_ANNOTATIONS = {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
  } as const;
  const DESTRUCTIVE_ANNOTATIONS = {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  } as const;

  server.registerTool(
    "bau_listar",
    {
      title: "Listar Baús Pedagógicos",
      description:
        "Lista todos os Baús Pedagógicos cadastrados, indicando qual é o padrão, a impressão e as turmas vinculadas.",
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () =>
      runTool(async () => {
        const [resumo, turmas] = await Promise.all([
          baus.listarBaus(),
          repo.listTurmas(),
        ]);
        const bausComTurmas = resumo.baus.map((bau) => ({
          ...bau,
          turmas_vinculadas: turmas
            .filter((t) => t.id_bau === bau.id_bau)
            .map((t) => ({ id_turma: t.id_turma, nome: t.nome })),
        }));
        const msg =
          bausComTurmas.length === 0
            ? "Nenhum Baú Pedagógico personalizado foi cadastrado ainda; será usado o Kit Mínimo Padrão até que você cadastre seus recursos."
            : `${bausComTurmas.length} Baú(s) Pedagógico(s) encontrado(s).`;
        return okResult(msg, {
          ok: true,
          bau_padrao_id: resumo.bau_padrao_id,
          baus: bausComTurmas,
        });
      })
  );

  server.registerTool(
    "bau_obter",
    {
      title: "Obter Baú Pedagógico",
      description:
        "Retorna os recursos de um Baú específico (por id_bau ou id_turma), ou o Baú Padrão / Kit Mínimo Padrão.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        id_bau: z.string().optional().describe("ID ou nome do Baú Pedagógico"),
        id_turma: z
          .string()
          .optional()
          .describe("ID da Turma para resolver o Baú vinculado"),
      },
    },
    async (args) =>
      runTool(async () => {
        const res = await baus.obterBau({
          id_bau: args.id_bau,
          id_turma: args.id_turma,
        });
        const msg = res.aviso
          ? `Baú carregado (${res.bau.nome}). Aviso: ${res.aviso}`
          : `Baú "${res.bau.nome}" carregado (origem: ${res.origem}).`;
        return okResult(msg, { ok: true, ...res });
      })
  );

  server.registerTool(
    "bau_atualizar",
    {
      title: "Criar ou Atualizar Baú Pedagógico",
      description:
        "Cria, renomeia ou atualiza materiais, impressão, tecnologia e TA/SRM de um Baú Pedagógico (com trava LGPD).",
      annotations: WRITE_ANNOTATIONS,
      inputSchema: {
        id_bau: z.string().optional(),
        nome: z
          .string()
          .optional()
          .describe("Nome genérico da unidade/sala (ex.: Unidade A - Sala Comum)"),
        impressao: TipoImpressaoSchema.optional(),
        adicionar_materiais: z.array(z.string()).optional(),
        remover_materiais: z.array(z.string()).optional(),
        adicionar_tecnologia: z.array(z.string()).optional(),
        remover_tecnologia: z.array(z.string()).optional(),
        adicionar_ta_srm: z.array(z.string()).optional(),
        remover_ta_srm: z.array(z.string()).optional(),
        definir_como_padrao: z.boolean().optional(),
        confirmar_sem_dados_pessoais: z.boolean().optional(),
      },
    },
    async (args) =>
      runTool(async () => {
        const res = await baus.atualizarBau({
          id_bau: args.id_bau,
          nome: args.nome,
          impressao: args.impressao,
          adicionar_materiais: args.adicionar_materiais,
          remover_materiais: args.remover_materiais,
          adicionar_tecnologia: args.adicionar_tecnologia,
          remover_tecnologia: args.remover_tecnologia,
          adicionar_ta_srm: args.adicionar_ta_srm,
          remover_ta_srm: args.remover_ta_srm,
          definir_como_padrao: args.definir_como_padrao,
          confirmarSemDadosPessoais: args.confirmar_sem_dados_pessoais,
        });
        if (!res.ok && res.lgpd) {
          return lgpdBlockedResult(res.lgpd);
        }
        return okResult(
          `Baú "${res.bau!.nome}" (${res.bau!.id_bau}) salvo com sucesso.`,
          { ok: true, bau: res.bau, lgpd: res.lgpd }
        );
      })
  );

  server.registerTool(
    "bau_validar_recursos",
    {
      title: "Validar Recursos no Baú",
      description:
        "Valida os recursos pretendidos para uma atividade contra o Baú da unidade ou turma antes de propor a adaptação.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        recursos: z
          .array(z.string())
          .min(1)
          .describe("Lista de materiais, impressões ou tecnologias desejadas"),
        id_bau: z.string().optional(),
        id_turma: z.string().optional(),
      },
    },
    async (args) =>
      runTool(async () => {
        const res = await baus.validarRecursos({
          recursos: args.recursos,
          id_bau: args.id_bau,
          id_turma: args.id_turma,
        });
        const msg =
          res.faltantes.length === 0 && res.restricoes.length === 0
            ? `Todos os ${res.disponiveis.length} recurso(s) validados estão disponíveis no baú "${res.bau_utilizado}".`
            : `Validação no baú "${res.bau_utilizado}": ${res.disponiveis.length} disponível(is), ${res.faltantes.length} faltante(s). Confira restrições e sugestões de substituição.`;
        return okResult(msg, { ok: true, ...res });
      })
  );

  server.registerTool(
    "turma_salvar",
    {
      title: "Criar ou Atualizar Turma",
      description:
        "Cria ou atualiza uma Turma com nome genérico, etapa escolar e vínculo opcional a um Baú Pedagógico (com trava LGPD).",
      annotations: WRITE_ANNOTATIONS,
      inputSchema: {
        id_turma: z.string().optional(),
        nome: z
          .string()
          .optional()
          .describe("Nome genérico da turma (ex.: Unidade A - 7B)"),
        etapa: z.string().optional(),
        id_bau: z.string().optional(),
        perfis_ids: z.array(z.string()).optional(),
        observacoes: z.string().optional(),
        confirmar_sem_dados_pessoais: z.boolean().optional(),
      },
    },
    async (args) =>
      runTool(async () => {
        const res = await turmasPerfis.salvarTurma({
          id_turma: args.id_turma,
          nome: args.nome,
          etapa: args.etapa,
          id_bau: args.id_bau,
          perfis_ids: args.perfis_ids,
          observacoes: args.observacoes,
          confirmarSemDadosPessoais: args.confirmar_sem_dados_pessoais,
        });
        if (!res.ok) {
          if (res.lgpd) return lgpdBlockedResult(res.lgpd);
          return errorResult(res.erro ?? "Não foi possível salvar a turma.");
        }
        return okResult(
          `Turma "${res.turma!.nome}" (${res.turma!.id_turma}) salva com sucesso.`,
          { ok: true, turma: res.turma, lgpd: res.lgpd }
        );
      })
  );

  server.registerTool(
    "turma_listar",
    {
      title: "Listar Turmas",
      description:
        "Lista todas as turmas cadastradas com Baú vinculado e perfis associados.",
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () =>
      runTool(async () => {
        const turmas = await turmasPerfis.listarTurmas();
        const msg =
          turmas.length === 0
            ? "Nenhuma turma cadastrada até o momento."
            : `${turmas.length} turma(s) encontrada(s).`;
        return okResult(msg, { ok: true, turmas });
      })
  );

  server.registerTool(
    "turma_obter",
    {
      title: "Obter Pacote Completo da Turma",
      description:
        "Retorna a turma com todos os perfis vinculados, resumos de mensuração e o Baú associado para adaptação em lote (Modo Turma).",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        id_turma: z.string().min(1),
      },
    },
    async (args) =>
      runTool(async () => {
        const completa = await turmasPerfis.obterTurmaCompleta(args.id_turma);
        if (!completa) {
          return errorResult(`Turma "${args.id_turma}" não encontrada.`);
        }
        const analises = await Promise.all(
          completa.perfis.map((p) =>
            atividadesMensuracao.analisarAbordagens(p.id_perfil)
          )
        );
        const msg = `Turma "${completa.turma.nome}" carregada com ${completa.perfis.length} perfil(is) e baú "${completa.bau.nome}".`;
        return okResult(msg, {
          ok: true,
          ...completa,
          resumos_mensuracao: analises,
        });
      })
  );

  server.registerTool(
    "turma_vincular_perfis",
    {
      title: "Vincular ou Desvincular Perfis em Turma",
      description:
        "Adiciona ou remove perfis de estudantes já cadastrados em uma turma existente.",
      annotations: WRITE_ANNOTATIONS,
      inputSchema: {
        id_turma: z.string().min(1),
        adicionar_perfis: z.array(z.string()).optional(),
        remover_perfis: z.array(z.string()).optional(),
      },
    },
    async (args) =>
      runTool(async () => {
        for (const idPerfil of args.adicionar_perfis ?? []) {
          const check = validarLgpd({
            camposIdentificadores: { id_perfil: idPerfil },
          });
          if (!check.permitido) {
            return lgpdBlockedResult(check);
          }
        }
        const res = await turmasPerfis.vincularPerfisTurma({
          id_turma: args.id_turma,
          adicionar_perfis: args.adicionar_perfis,
          remover_perfis: args.remover_perfis,
        });
        if (!res.ok) {
          return errorResult(
            res.erro ?? "Não foi possível atualizar os vínculos da turma."
          );
        }
        return okResult(
          `Perfis da turma "${res.turma!.nome}" atualizados (${res.turma!.perfis_ids.length} vinculado(s)).`,
          { ok: true, turma: res.turma }
        );
      })
  );

  server.registerTool(
    "perfil_salvar",
    {
      title: "Criar ou Atualizar Perfil Pedagógico",
      description:
        "Cria ou atualiza um perfil pedagógico pseudonimizado (sem laudo e sem dados pessoais identificáveis).",
      annotations: WRITE_ANNOTATIONS,
      inputSchema: {
        id_perfil: z
          .string()
          .min(1)
          .describe("Apelido ou código fictício (ex.: Estudante-7B-Sol)"),
        etapa: z.string().optional(),
        potencialidades: z.array(z.string()).optional(),
        barreiras: z.array(z.string()).optional(),
        comunicacao: z.array(z.string()).optional(),
        metas_pei: z.array(z.string()).optional(),
        acessibilidade: z
          .object({
            tamanho_fonte: z.number().min(14).max(18).optional(),
            entrelinha: z.number().min(1.5).optional(),
            espaco_pictorico: z.boolean().optional(),
          })
          .optional(),
        confirmar_sem_dados_pessoais: z.boolean().optional(),
      },
    },
    async (args) =>
      runTool(async () => {
        const res = await turmasPerfis.salvarPerfil({
          id_perfil: args.id_perfil,
          etapa: args.etapa,
          potencialidades: args.potencialidades,
          barreiras: args.barreiras,
          comunicacao: args.comunicacao,
          metas_pei: args.metas_pei,
          acessibilidade: args.acessibilidade,
          confirmarSemDadosPessoais: args.confirmar_sem_dados_pessoais,
        });
        if (!res.ok && res.lgpd) {
          return lgpdBlockedResult(res.lgpd);
        }
        return okResult(
          `Perfil "${res.perfil!.id_perfil}" (${res.perfil!.etapa}) salvo com sucesso.`,
          { ok: true, perfil: res.perfil, lgpd: res.lgpd }
        );
      })
  );

  server.registerTool(
    "perfil_listar",
    {
      title: "Listar Perfis de Estudantes",
      description:
        "Lista todos os perfis pedagógicos pseudonimizados, suas etapas, turmas vinculadas e totais de atividades e registros.",
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () =>
      runTool(async () => {
        const perfis = await turmasPerfis.listarPerfis();
        const msg =
          perfis.length === 0
            ? "Nenhum perfil cadastrado até o momento."
            : `${perfis.length} perfil(is) pseudonimizado(s) encontrado(s).`;
        return okResult(msg, { ok: true, perfis });
      })
  );

  server.registerTool(
    "perfil_obter",
    {
      title: "Obter Perfil Pedagógico Completo",
      description:
        "Retorna o perfil completo de um estudante, turmas vinculadas e resumo recente das abordagens pedagógicas.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        id_perfil: z.string().min(1),
      },
    },
    async (args) =>
      runTool(async () => {
        const detalhado = await turmasPerfis.obterPerfil(args.id_perfil);
        if (!detalhado) {
          return errorResult(`Perfil "${args.id_perfil}" não encontrado.`);
        }
        const analise = await atividadesMensuracao.analisarAbordagens(
          detalhado.perfil.id_perfil
        );
        return okResult(
          `Perfil "${detalhado.perfil.id_perfil}" (${detalhado.perfil.etapa}) carregado.`,
          {
            ok: true,
            ...detalhado,
            analise_mensuracao: analise,
          }
        );
      })
  );

  server.registerTool(
    "atividade_registrar",
    {
      title: "Registrar Atividade Adaptada",
      description:
        "Salva localmente o conteúdo completo de uma atividade adaptada + roteiro de aplicação (individual ou lote em Modo Turma).",
      annotations: WRITE_ANNOTATIONS,
      inputSchema: {
        itens: z.array(AtividadeItemInputSchema).min(1).optional(),
        id_atividade: z.string().optional(),
        id_perfil: z.string().optional(),
        id_turma: z.string().optional(),
        titulo: z.string().optional(),
        objetivo_essencial: z.string().optional(),
        paradigmas: z.array(ParadigmaPedagogicoSchema).optional(),
        recursos_validados: z.array(z.string()).optional(),
        conteudo_atividade: z.string().optional(),
        roteiro_aplicacao: RoteiroAplicacaoInputSchema.optional(),
        camada_dua_turma: z.string().optional(),
        confirmar_sem_dados_pessoais: z.boolean().optional(),
      },
    },
    async (args) =>
      runTool(async () => {
        const confirm = args.confirmar_sem_dados_pessoais;
        let res;
        if (args.itens && args.itens.length > 0) {
          res = await atividadesMensuracao.registrarAtividades({
            itens: args.itens,
            confirmarSemDadosPessoais: confirm,
          });
        } else {
          if (
            !args.id_perfil ||
            !args.titulo ||
            !args.objetivo_essencial ||
            !args.paradigmas ||
            args.paradigmas.length === 0 ||
            !args.conteudo_atividade ||
            !args.roteiro_aplicacao
          ) {
            return errorResult(
              "Informe 'itens' (lote) ou todos os campos obrigatórios de uma atividade: id_perfil, titulo, objetivo_essencial, paradigmas, conteudo_atividade e roteiro_aplicacao."
            );
          }
          const singleItem: RegistrarAtividadeItemInput = {
            id_atividade: args.id_atividade,
            id_perfil: args.id_perfil,
            id_turma: args.id_turma,
            titulo: args.titulo,
            objetivo_essencial: args.objetivo_essencial,
            paradigmas: args.paradigmas,
            recursos_validados: args.recursos_validados,
            conteudo_atividade: args.conteudo_atividade,
            roteiro_aplicacao: args.roteiro_aplicacao,
            camada_dua_turma: args.camada_dua_turma,
          };
          res = await atividadesMensuracao.registrarAtividades({
            ...singleItem,
            confirmarSemDadosPessoais: confirm,
          });
        }

        if (!res.ok) {
          if (res.lgpd) return lgpdBlockedResult(res.lgpd);
          return errorResult(res.erro ?? "Não foi possível registrar a atividade.");
        }
        const ids = (res.atividades ?? []).map((a) => a.id_atividade).join(", ");
        return okResult(
          `${res.atividades?.length ?? 0} atividade(s) adaptada(s) registrada(s): ${ids}.`,
          { ok: true, atividades: res.atividades, lgpd: res.lgpd }
        );
      })
  );

  server.registerTool(
    "atividade_obter",
    {
      title: "Obter Atividade Adaptada",
      description:
        "Recupera uma atividade adaptada salva anteriormente (junto com seu roteiro de aplicação) para revisão ou re-exportação.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        id_perfil: z.string().min(1),
        id_atividade: z.string().min(1),
      },
    },
    async (args) =>
      runTool(async () => {
        const atividade = await atividadesMensuracao.obterAtividade(
          args.id_perfil,
          args.id_atividade
        );
        if (!atividade) {
          return errorResult(
            `Atividade "${args.id_atividade}" não encontrada para o perfil "${args.id_perfil}".`
          );
        }
        return okResult(
          `Atividade "${atividade.titulo}" (${atividade.id_atividade}) recuperada.`,
          { ok: true, atividade }
        );
      })
  );

  server.registerTool(
    "aplicacao_registrar_retorno",
    {
      title: "Registrar Retorno Pós-Aplicação",
      description:
        "Registra em 1 minuto o retorno da aula (autonomia, engajamento, alcance do objetivo, barreiras e observação com trava LGPD).",
      annotations: WRITE_ANNOTATIONS,
      inputSchema: {
        id_perfil: z.string().min(1),
        id_atividade: z.string().min(1),
        autonomia: z
          .number()
          .int()
          .min(1)
          .max(5)
          .describe("1 (Apoio total) a 5 (Independente)"),
        engajamento: z
          .number()
          .int()
          .min(1)
          .max(5)
          .describe("1 (Recusa/sobrecarga) a 5 (Alto interesse)"),
        alcance_objetivo: z
          .number()
          .int()
          .min(1)
          .max(5)
          .describe("1 (Não acessado) a 5 (Consolidado)"),
        barreiras_observadas: z.array(z.string()).optional(),
        observacao: z.string().optional(),
        paradigmas: z.array(ParadigmaPedagogicoSchema).optional(),
        recursos_utilizados: z.array(z.string()).optional(),
        data_registro: z.string().optional(),
        confirmar_sem_dados_pessoais: z.boolean().optional(),
      },
    },
    async (args) =>
      runTool(async () => {
        const res = await atividadesMensuracao.registrarRetorno({
          id_perfil: args.id_perfil,
          id_atividade: args.id_atividade,
          autonomia: args.autonomia,
          engajamento: args.engajamento,
          alcance_objetivo: args.alcance_objetivo,
          barreiras_observadas: args.barreiras_observadas,
          observacao: args.observacao,
          paradigmas: args.paradigmas,
          recursos_utilizados: args.recursos_utilizados,
          data_registro: args.data_registro,
          confirmarSemDadosPessoais: args.confirmar_sem_dados_pessoais,
        });
        if (!res.ok && res.lgpd) {
          return lgpdBlockedResult(res.lgpd);
        }
        return okResult(
          `Retorno "${res.registro!.id_registro}" registrado para "${args.id_perfil}" (Autonomia ${args.autonomia}/5, Engajamento ${args.engajamento}/5, Alcance ${args.alcance_objetivo}/5).`,
          { ok: true, registro: res.registro, lgpd: res.lgpd }
        );
      })
  );

  server.registerTool(
    "mensuracao_analisar",
    {
      title: "Analisar Efetividade de Abordagens",
      description:
        "Calcula comparativo determinístico das abordagens pedagógicas de um perfil (médias, tendência, barreiras e recursos mais efetivos; nunca gera notas).",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        id_perfil: z.string().min(1),
      },
    },
    async (args) =>
      runTool(async () => {
        const analise = await atividadesMensuracao.analisarAbordagens(
          args.id_perfil
        );
        const msg =
          analise.total_registros === 0
            ? `Ainda não há registros pós-aplicação para "${analise.id_perfil}".`
            : `Análise calculada sobre ${analise.total_registros} registro(s) de "${analise.id_perfil}" em ${analise.por_paradigma.length} abordagem(ns).`;
        return okResult(msg, { ok: true, ...analise });
      })
  );

  server.registerTool(
    "documento_exportar",
    {
      title: "Exportar Documento Acessível (HTML / DOCX)",
      description:
        "Gera arquivo acessível pronto para imprimir (HTML) e/ou editar (DOCX) para atividades (individual ou Caderno da Turma), relatório PEI/PAEE ou guias do plugin.",
      annotations: WRITE_ANNOTATIONS,
      inputSchema: {
        tipo: z.enum(["atividade", "relatorio_pei", "relatorio", "guia"]),
        formato: FormatoExportacaoSchema.default("ambos"),
        nome_base: z.string().optional(),
        ids_atividades: z.array(z.string().min(1)).optional(),
        id_atividade: z.string().optional(),
        itens: z
          .array(
            z.object({
              id_perfil: z.string().min(1),
              id_atividade: z.string().min(1),
            })
          )
          .optional(),
        id_perfil: z.string().optional(),
        camada_dua_turma: z.string().optional(),
        periodo: z.string().optional(),
        observacoes_docente: z.string().optional(),
        guia: DocSlugSchema.optional(),
        confirmar_sem_dados_pessoais: z.boolean().optional(),
      },
    },
    async (args) =>
      runTool(async () => {
        const formato: FormatoExportacao = args.formato ?? "ambos";
        const confirm = args.confirmar_sem_dados_pessoais;

        if (args.tipo === "atividade") {
          const atividades: AtividadeAdaptada[] = [];

          if (args.itens && args.itens.length > 0) {
            for (const item of args.itens) {
              const found = await atividadesMensuracao.obterAtividade(
                item.id_perfil,
                item.id_atividade
              );
              if (!found) {
                return errorResult(
                  `Atividade "${item.id_atividade}" não encontrada para o perfil "${item.id_perfil}".`
                );
              }
              atividades.push(found);
            }
          } else {
            const ids = [
              ...(args.ids_atividades ?? []),
              ...(args.id_atividade ? [args.id_atividade] : []),
            ];
            if (ids.length === 0) {
              return errorResult(
                "Para exportar atividade, informe 'ids_atividades', 'id_atividade' ou 'itens'."
              );
            }
            for (const idAtiv of ids) {
              const trimmedId = idAtiv.trim();
              const found = args.id_perfil
                ? await atividadesMensuracao.obterAtividade(args.id_perfil, trimmedId)
                : await repo.getAtividade(trimmedId);
              if (!found) {
                return errorResult(
                  `Atividade "${idAtiv}" não encontrada no armazenamento local.`
                );
              }
              atividades.push(found);
            }
          }

          const perfisPorId: Record<string, PerfilEstudante> = {};
          for (const ativ of atividades) {
            if (!perfisPorId[ativ.id_perfil]) {
              const detalhado = await turmasPerfis.obterPerfil(ativ.id_perfil);
              if (detalhado?.perfil) {
                perfisPorId[ativ.id_perfil] = detalhado.perfil;
              }
            }
          }

          const camadaDua =
            args.camada_dua_turma ??
            atividades.find((a) => Boolean(a.camada_dua_turma))?.camada_dua_turma;

          const res = await docExporter.exportarAtividades({
            atividades,
            perfisPorId,
            camada_dua_turma: camadaDua,
            formato,
            nome_base: args.nome_base,
            confirmarSemDadosPessoais: confirm,
          });
          if (!res.ok && res.lgpd) {
            return lgpdBlockedResult(res.lgpd);
          }
          return okResult(
            `Documento acessível exportado (${res.arquivos?.length ?? 0} arquivo(s)): ${res.arquivos?.join(", ")}.`,
            res
          );
        }

        if (args.tipo === "relatorio_pei" || args.tipo === "relatorio") {
          if (!args.id_perfil || !args.periodo) {
            return errorResult(
              "Para exportar relatório PEI/PAEE, informe 'id_perfil' e 'periodo'."
            );
          }
          const detalhado = await turmasPerfis.obterPerfil(args.id_perfil);
          if (!detalhado) {
            return errorResult(`Perfil "${args.id_perfil}" não encontrado.`);
          }
          const analise = await atividadesMensuracao.analisarAbordagens(
            detalhado.perfil.id_perfil
          );
          const res = await docExporter.exportarRelatorioAcompanhamento({
            perfil: detalhado.perfil,
            analise,
            periodo: args.periodo,
            observacoes_docente: args.observacoes_docente,
            formato,
            nome_base: args.nome_base,
            confirmarSemDadosPessoais: confirm,
          });
          if (!res.ok && res.lgpd) {
            return lgpdBlockedResult(res.lgpd);
          }
          return okResult(
            `Rascunho de relatório PEI/PAEE exportado (lembrete: revisão docente obrigatória): ${res.arquivos?.join(", ")}.`,
            res
          );
        }

        // tipo === "guia"
        const slug: DocSlug = args.guia ?? "guia-etico-legal";
        const titulo = GUIA_TITLES[slug];
        const res = await docExporter.exportarGuiaSistema({
          slug,
          titulo,
          formato,
          nome_base: args.nome_base ?? slug,
          registry,
          confirmarSemDadosPessoais: confirm,
        });
        if (!res.ok && res.lgpd) {
          return lgpdBlockedResult(res.lgpd);
        }
        return okResult(
          `Guia "${titulo}" exportado com sucesso: ${res.arquivos?.join(", ")}.`,
          res
        );
      })
  );

  server.registerTool(
    "backup_exportar",
    {
      title: "Exportar Cópia de Segurança (Backup ZIP)",
      description:
        "Gera um arquivo .zip datado com todos os Baús, Turmas, Perfis, Atividades e Registros após verificação LGPD.",
      annotations: WRITE_ANNOTATIONS,
    },
    async () =>
      runTool(async () => {
        const res = await backupWeb.exportarBackup();
        if (!res.ok) {
          if (res.lgpd) {
            return lgpdBlockedResult(res.lgpd, {
              resumo: res.resumo,
              aviso_lgpd: res.aviso_lgpd,
            });
          }
          return errorResult(res.erro ?? "Não foi possível gerar o backup.");
        }
        return okResult(
          `Backup salvo em "${res.arquivo_zip}" (${res.resumo.baus} baús, ${res.resumo.turmas} turmas, ${res.resumo.perfis} perfis, ${res.resumo.atividades} atividades, ${res.resumo.registros} registros). ${res.aviso_lgpd}`,
          res
        );
      })
  );

  server.registerTool(
    "backup_restaurar",
    {
      title: "Restaurar Backup ZIP",
      description:
        "Valida integridade e LGPD de um arquivo .zip de backup, cria cópia preventiva dos dados atuais e restaura os dados.",
      annotations: DESTRUCTIVE_ANNOTATIONS,
      inputSchema: {
        caminho_zip: z.string().min(1),
      },
    },
    async (args) =>
      runTool(async () => {
        const res = await backupWeb.restaurarBackup(args.caminho_zip);
        if (!res.ok) {
          if (res.lgpd) return lgpdBlockedResult(res.lgpd);
          return errorResult(res.erro ?? "Falha ao restaurar o backup.");
        }
        const prevNote = res.backup_preventivo
          ? ` Backup preventivo criado em "${res.backup_preventivo}".`
          : "";
        return okResult(
          `Backup restaurado com sucesso (${res.restaurado?.perfis ?? 0} perfis, ${res.restaurado?.turmas ?? 0} turmas, ${res.restaurado?.baus ?? 0} baús).${prevNote}`,
          res
        );
      })
  );

  server.registerTool(
    "pacote_web_exportar",
    {
      title: "Exportar Caderno para Modo Navegador",
      description:
        "Gera o arquivo MEU-CADERNO-INCLUSAO.md atualizado (Baús, Turmas, Perfis e Mensurações) para usar em ChatGPT/Gemini/Claude no navegador.",
      annotations: WRITE_ANNOTATIONS,
    },
    async () =>
      runTool(async () => {
        const res = await backupWeb.exportarPacoteWeb();
        if (!res.ok) {
          if (res.lgpd) return lgpdBlockedResult(res.lgpd, { resumo: res.resumo });
          return errorResult(
            res.erro ?? "Não foi possível exportar o caderno para navegador."
          );
        }
        return okResult(
          `Arquivo "${res.arquivo_md}" gerado com sucesso. Anexe-o no início da conversa no navegador e guarde em local seguro (sem grupos de WhatsApp).`,
          res
        );
      })
  );

  // ---------------------------------------------------------------------------
  // 6 MCP Prompts
  // ---------------------------------------------------------------------------

  server.registerPrompt(
    "tutorial_guiado",
    {
      title: "Tutorial Guiado (~5 min)",
      description:
        "Passeio interativo de 5 microetapas para aprender a usar o plugin com privacidade, Baú, perfil, adaptação e retorno.",
      argsSchema: {
        etapa: z
          .string()
          .optional()
          .describe("Etapa inicial opcional (1 a 5)"),
      },
    },
    async (args) => {
      const skill = registry.getSkill("tutorial-guiado");
      const extra = args.etapa
        ? `\n\nO professor pediu para começar ou retomar pela etapa: ${args.etapa}.`
        : "";
      return promptResult(
        skill.meta.description,
        `${skill.body}${extra}\n\nInicie agora com acolhimento, apresentando apenas a primeira microetapa aplicável.`
      );
    }
  );

  server.registerPrompt(
    "adaptar_atividade_individual",
    {
      title: "Adaptar Atividade Individual",
      description:
        "Adapta uma atividade regular para um perfil pseudonimizado validando no Baú Pedagógico e entregando Atividade + Roteiro.",
      argsSchema: {
        id_perfil: z.string().optional(),
        id_bau: z.string().optional(),
        atividade: z.string().optional(),
      },
    },
    async (args) => {
      const skill = registry.getSkill("adaptar-atividade");
      const contextLines = [
        args.id_perfil ? `- Perfil informado: ${args.id_perfil}` : "",
        args.id_bau ? `- Baú informado: ${args.id_bau}` : "",
        args.atividade ? `- Atividade / tema:\n${args.atividade}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return promptResult(
        "Fluxo de adaptação individual validada no Baú Pedagógico",
        `${skill.body}${contextLines ? `\n\nContexto inicial informado:\n${contextLines}` : ""}`
      );
    }
  );

  server.registerPrompt(
    "adaptar_atividade_turma",
    {
      title: "Adaptar Atividade para Turma (Modo Turma)",
      description:
        "Carrega toda a Turma (perfis vinculados + Baú da turma), cria Camada DUA compartilhada e adaptações + roteiros individuais em lote.",
      argsSchema: {
        id_turma: z.string().optional(),
        atividade: z.string().optional(),
      },
    },
    async (args) => {
      const skill = registry.getSkill("adaptar-atividade");
      const contextLines = [
        args.id_turma ? `- Turma informada: ${args.id_turma}` : "",
        args.atividade ? `- Atividade / tema da turma:\n${args.atividade}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return promptResult(
        "Modo Turma: Camada DUA compartilhada + adaptações e roteiros em lote",
        `${skill.body}\n\nFoque agora no **Modo Turma** (usando \`turma_obter\`, \`bau_validar_recursos\`, \`atividade_registrar\` em lote e oferecendo exportação do **Caderno da Turma**).${contextLines ? `\n\nContexto inicial informado:\n${contextLines}` : ""}`
      );
    }
  );

  server.registerPrompt(
    "registrar_retorno",
    {
      title: "Registrar Retorno de 1 Minuto",
      description:
        "Coleta os 4 sinais pós-aplicação em conversa simples e compara abordagens sem atribuir notas ao estudante.",
      argsSchema: {
        id_perfil: z.string().optional(),
        id_atividade: z.string().optional(),
        relato: z.string().optional(),
      },
    },
    async (args) => {
      const skill = registry.getSkill("mensurar-abordagens");
      const contextLines = [
        args.id_perfil ? `- Perfil: ${args.id_perfil}` : "",
        args.id_atividade ? `- Atividade: ${args.id_atividade}` : "",
        args.relato ? `- Relato do professor: ${args.relato}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return promptResult(
        skill.meta.description,
        `${skill.body}${contextLines ? `\n\nContexto inicial informado:\n${contextLines}` : ""}`
      );
    }
  );

  server.registerPrompt(
    "consultar_guia_legal",
    {
      title: "Consultar Guia Ético-Legal (O que fazer / Não fazer)",
      description:
        "Responde dúvidas sobre LGPD, dispensa de laudo, limites do profissional de apoio e IA na escola em Leitura Fácil.",
      argsSchema: {
        duvida: z.string().optional(),
      },
    },
    async (args) => {
      const skill = registry.getSkill("guia-etico-legal");
      const guia = registry.getDoc("guia-etico-legal");
      const duvida = args.duvida
        ? `\n\nDúvida do professor:\n${args.duvida}`
        : "";
      return promptResult(
        skill.meta.description,
        `${skill.body}\n\n---\n\n${guia}${duvida}`
      );
    }
  );

  server.registerPrompt(
    "fazer_backup_ou_restaurar",
    {
      title: "Fazer Backup, Restaurar ou Ir para Modo Navegador",
      description:
        "Ajuda o professor a fazer cópia de segurança (.zip), restaurar dados em outro PC ou exportar MEU-CADERNO-INCLUSAO.md.",
      argsSchema: {
        acao: z
          .string()
          .optional()
          .describe("Ex.: exportar, restaurar, pacote_web"),
        caminho_zip: z.string().optional(),
      },
    },
    async (args) => {
      const skill = registry.getSkill("guia-etico-legal");
      const guiaBackup = registry.getDoc("guia-backup-transporte");
      const extra = [
        args.acao ? `- Ação desejada: ${args.acao}` : "",
        args.caminho_zip ? `- Arquivo informado: ${args.caminho_zip}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return promptResult(
        "Backup seguro, restauração e Modo Navegador",
        `${skill.body}\n\n---\n\n${guiaBackup}${extra ? `\n\nContexto informado:\n${extra}` : ""}`
      );
    }
  );

  // ---------------------------------------------------------------------------
  // 5 MCP Resources
  // ---------------------------------------------------------------------------

  for (const doc of DOC_RESOURCES) {
    server.registerResource(
      doc.name,
      doc.uri,
      {
        title: doc.title,
        description: doc.description,
        mimeType: "text/markdown",
      },
      async (uri) => ({
        contents: [
          {
            uri: uri.toString(),
            mimeType: "text/markdown",
            text: registry.getDoc(doc.slug),
          },
        ],
      })
    );
  }

  server.registerResource(
    "baus-pedagogicos",
    "inclusao://baus",
    {
      title: "Baús Pedagógicos Cadastrados",
      description:
        "Inventário atual de Baús Pedagógicos locais e o Kit Mínimo Padrão de referência.",
      mimeType: "application/json",
    },
    async (uri) => {
      const [resumo, todos] = await Promise.all([
        baus.listarBaus(),
        repo.listBaus(),
      ]);
      return {
        contents: [
          {
            uri: uri.toString(),
            mimeType: "application/json",
            text: JSON.stringify(
              {
                bau_padrao_id: resumo.bau_padrao_id,
                baus: todos,
                kit_minimo_padrao: KIT_MINIMO_PADRAO,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.registerResource(
    "turmas-cadastradas",
    "inclusao://turmas",
    {
      title: "Turmas e Perfis Cadastrados",
      description:
        "Lista atual de Turmas e resumo dos perfis pedagógicos pseudonimizados vinculados.",
      mimeType: "application/json",
    },
    async (uri) => {
      const [turmas, perfis] = await Promise.all([
        turmasPerfis.listarTurmas(),
        turmasPerfis.listarPerfis(),
      ]);
      return {
        contents: [
          {
            uri: uri.toString(),
            mimeType: "application/json",
            text: JSON.stringify({ turmas, perfis }, null, 2),
          },
        ],
      };
    }
  );

  return server;
}
