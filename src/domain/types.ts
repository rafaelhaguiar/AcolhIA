import { z } from "zod";

export const SCHEMA_VERSION = "1.0.0" as const;

export const PARADIGMAS_PEDAGOGICOS = [
  "dua",
  "historico_cultural_vygotsky",
  "socioconstrutivismo_piaget",
  "ensino_estruturado_teacch",
  "montessori",
  "pedagogia_critica_freire",
  "pedagogia_projetos_abp",
  "caa_tecnologia_assistiva",
  "comportamental_neuroafirmativa",
] as const;

export const ParadigmaPedagogicoSchema = z.enum(PARADIGMAS_PEDAGOGICOS);
export type ParadigmaPedagogico = z.infer<typeof ParadigmaPedagogicoSchema>;

export const TipoImpressaoSchema = z.enum([
  "sem_impressora",
  "apenas_pb",
  "colorida_limitada",
  "colorida",
]);
export type TipoImpressao = z.infer<typeof TipoImpressaoSchema>;

export const ConfigSchema = z.object({
  schema_version: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  bau_padrao_id: z.string().nullable().default(null),
  preferencias_gerais: z.record(z.unknown()).optional(),
});
export type Config = z.infer<typeof ConfigSchema>;

export const BauPedagogicoSchema = z.object({
  schema_version: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  id_bau: z.string().min(1),
  nome: z.string().min(1),
  materiais: z.array(z.string()).default([]),
  impressao: TipoImpressaoSchema.default("sem_impressora"),
  tecnologia: z.array(z.string()).default([]),
  ta_srm: z.array(z.string()).default([]),
  historico: z.array(z.string()).default([]),
  atualizado_em: z.string().optional(),
});
export type BauPedagogico = z.infer<typeof BauPedagogicoSchema>;

export const PreferenciasAcessibilidadeSchema = z.object({
  tamanho_fonte: z.number().min(14).max(18).default(14),
  entrelinha: z.number().min(1.5).default(1.5),
  espaco_pictorico: z.boolean().default(false),
});
export type PreferenciasAcessibilidade = z.infer<
  typeof PreferenciasAcessibilidadeSchema
>;

export const PerfilEstudanteSchema = z.object({
  schema_version: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  id_perfil: z.string().min(1),
  etapa: z.string().min(1),
  potencialidades: z.array(z.string()).default([]),
  barreiras: z.array(z.string()).default([]),
  comunicacao: z.array(z.string()).default([]),
  metas_pei: z.array(z.string()).default([]),
  acessibilidade: PreferenciasAcessibilidadeSchema.default({
    tamanho_fonte: 14,
    entrelinha: 1.5,
    espaco_pictorico: false,
  }),
  atualizado_em: z.string().optional(),
});
export type PerfilEstudante = z.infer<typeof PerfilEstudanteSchema>;

export const TurmaSchema = z.object({
  schema_version: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  id_turma: z.string().min(1),
  nome: z.string().min(1),
  etapa: z.string().min(1),
  id_bau: z.string().optional(),
  perfis_ids: z.array(z.string()).default([]),
  atualizado_em: z.string().optional(),
});
export type Turma = z.infer<typeof TurmaSchema>;

export const RoteiroAplicacaoSchema = z.object({
  apresentacao: z.string().min(1),
  mediacao_gradual: z.array(z.string()).default([]),
  respostas_alternativas: z.array(z.string()).default([]),
  sinais_atencao: z.array(z.string()).default([]),
  ajustes_rapidos: z.array(z.string()).optional(),
});
export type RoteiroAplicacao = z.infer<typeof RoteiroAplicacaoSchema>;

export const AtividadeAdaptadaSchema = z.object({
  schema_version: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  id_atividade: z.string().min(1),
  id_perfil: z.string().min(1),
  id_turma: z.string().optional(),
  criado_em: z.string(),
  titulo: z.string().min(1),
  objetivo_essencial: z.string().min(1),
  paradigmas: z.array(ParadigmaPedagogicoSchema).min(1),
  recursos_validados: z.array(z.string()).default([]),
  conteudo_atividade: z.string().min(1),
  roteiro_aplicacao: RoteiroAplicacaoSchema,
  camada_dua_turma: z.string().optional(),
});
export type AtividadeAdaptada = z.infer<typeof AtividadeAdaptadaSchema>;

export const RegistroAplicacaoSchema = z.object({
  schema_version: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  id_registro: z.string().min(1),
  id_perfil: z.string().min(1),
  id_atividade: z.string().min(1),
  data_registro: z.string(),
  paradigmas_utilizados: z.array(ParadigmaPedagogicoSchema).default([]),
  recursos_utilizados: z.array(z.string()).default([]),
  autonomia: z.number().int().min(1).max(5),
  engajamento: z.number().int().min(1).max(5),
  alcance_objetivo: z.number().int().min(1).max(5),
  barreiras_observadas: z.array(z.string()).default([]),
  observacao: z.string().optional(),
});
export type RegistroAplicacao = z.infer<typeof RegistroAplicacaoSchema>;

export const AlertaLgpdSchema = z.object({
  campo: z.string(),
  categoria: z.string(),
  nivel: z.enum(["bloqueio", "confirmavel"]),
  trecho: z.string(),
  motivo: z.string(),
});
export type AlertaLgpd = z.infer<typeof AlertaLgpdSchema>;

export const ResultadoLgpdSchema = z.object({
  permitido: z.boolean(),
  bloqueios: z.array(AlertaLgpdSchema),
  alertasConfirmaveis: z.array(AlertaLgpdSchema),
  mensagemAmigavel: z.string(),
});
export type ResultadoLgpd = z.infer<typeof ResultadoLgpdSchema>;

export const TendenciaAutonomiaSchema = z.enum([
  "subindo",
  "estavel",
  "caindo",
  "insuficiente",
]);
export type TendenciaAutonomia = z.infer<typeof TendenciaAutonomiaSchema>;

export const AnaliseParadigmaSchema = z.object({
  paradigma: ParadigmaPedagogicoSchema,
  total_aplicacoes: z.number().int().min(0),
  evidencia_inicial: z.boolean(),
  media_autonomia: z.number(),
  media_engajamento: z.number(),
  media_alcance: z.number(),
  tendencia_autonomia: TendenciaAutonomiaSchema,
  barreiras_recorrentes: z.array(z.string()).optional(),
  recursos_mais_efetivos: z.array(z.string()).optional(),
});
export type AnaliseParadigma = z.infer<typeof AnaliseParadigmaSchema>;

export const AnaliseAbordagensSchema = z.object({
  id_perfil: z.string().min(1),
  total_registros: z.number().int().min(0),
  por_paradigma: z.array(AnaliseParadigmaSchema),
  barreiras_recorrentes: z.array(z.string()),
  recursos_mais_efetivos: z.array(z.string()),
  aviso_etico: z.string(),
});
export type AnaliseAbordagens = z.infer<typeof AnaliseAbordagensSchema>;
