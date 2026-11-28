import { validarLgpd } from "../domain/lgpd.js";
import {
  PerfilEstudanteSchema,
  PreferenciasAcessibilidadeSchema,
  SCHEMA_VERSION,
  TurmaSchema,
  type BauPedagogico,
  type PerfilEstudante,
  type PreferenciasAcessibilidade,
  type ResultadoLgpd,
  type Turma,
} from "../domain/types.js";
import {
  isSafeStorageId,
  type InclusaoRepository,
} from "../storage/repository.js";
import type { BausService } from "./baus.js";

export interface SalvarPerfilInput {
  id_perfil: string;
  etapa?: string;
  potencialidades?: string[];
  barreiras?: string[];
  comunicacao?: string[];
  metas_pei?: string[];
  acessibilidade?: Partial<PreferenciasAcessibilidade>;
  confirmar_sem_dados_pessoais?: boolean;
  confirmarSemDadosPessoais?: boolean;
}

export interface SalvarTurmaInput {
  id_turma?: string;
  nome?: string;
  etapa?: string;
  id_bau?: string;
  perfis_ids?: string[];
  observacoes?: string;
  confirmar_sem_dados_pessoais?: boolean;
  confirmarSemDadosPessoais?: boolean;
}

export interface PerfilResumo {
  id_perfil: string;
  etapa: string;
  turmas: string[];
  total_atividades: number;
  total_registros: number;
}

export interface PerfilDetalhado {
  perfil: PerfilEstudante;
  turmas: Array<{ id_turma: string; nome: string }>;
  total_registros: number;
}

export interface TurmaResumo {
  id_turma: string;
  nome: string;
  etapa: string;
  id_bau?: string;
  total_perfis: number;
  perfis: string[];
}

export interface TurmaCompleta {
  turma: Turma;
  bau: BauPedagogico;
  origem_bau: string;
  perfis: PerfilEstudante[];
  aviso?: string;
}

function slugifyId(valor: string, fallback = "turma"): string {
  const slug = valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

function dedupeStrings(items: string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function collectListFields(
  target: Record<string, string | undefined>,
  prefix: string,
  values?: string[]
): void {
  values?.forEach((item, index) => {
    target[`${prefix}_${index}`] = item;
  });
}

function resolveConfirmacao(input: {
  confirmarSemDadosPessoais?: boolean;
  confirmar_sem_dados_pessoais?: boolean;
}): boolean | undefined {
  return input.confirmarSemDadosPessoais ?? input.confirmar_sem_dados_pessoais;
}

/**
 * Manages pseudonymized student profiles, Turmas, profile-to-Turma linking,
 * LGPD privacy checks, and full batch context resolution with graceful degradation.
 */
export class TurmasPerfisService {
  constructor(
    private readonly repo: InclusaoRepository,
    private readonly baus: BausService
  ) {}

  private async findPerfilById(idPerfil: string): Promise<PerfilEstudante | null> {
    const trimmed = idPerfil.trim();
    if (!trimmed) return null;

    if (isSafeStorageId(trimmed)) {
      const exact = await this.repo.getPerfil(trimmed);
      if (exact) return exact;
    }

    const targetSlug = slugifyId(trimmed, "");
    if (!targetSlug) return null;

    const all = await this.repo.listPerfis();
    return (
      all.find(
        (p) =>
          p.id_perfil.toLowerCase() === trimmed.toLowerCase() ||
          slugifyId(p.id_perfil, "") === targetSlug
      ) ?? null
    );
  }

  private async findTurmaByIdOrSlug(idTurma: string): Promise<Turma | null> {
    const trimmed = idTurma.trim();
    if (!trimmed) return null;

    const slug = slugifyId(trimmed);
    if (slug !== trimmed) {
      const bySlug = await this.repo.getTurma(slug);
      if (bySlug) return bySlug;
    }

    if (isSafeStorageId(trimmed)) {
      return this.repo.getTurma(trimmed);
    }

    return null;
  }

  private async resolveUniqueTurmaId(nome: string): Promise<string> {
    const base = slugifyId(nome);
    let candidate = base;
    let suffix = 2;
    while (await this.repo.getTurma(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  async salvarPerfil(
    params: SalvarPerfilInput
  ): Promise<{ ok: boolean; perfil?: PerfilEstudante; lgpd?: ResultadoLgpd }> {
    const trimmedId = params.id_perfil.trim();
    const camposLivres: Record<string, string | undefined> = {};
    collectListFields(camposLivres, "potencialidades", params.potencialidades);
    collectListFields(camposLivres, "barreiras", params.barreiras);
    collectListFields(camposLivres, "comunicacao", params.comunicacao);
    collectListFields(camposLivres, "metas_pei", params.metas_pei);

    const lgpd = validarLgpd({
      camposIdentificadores: {
        id_perfil: trimmedId,
        etapa: params.etapa,
      },
      camposLivres,
      confirmarSemDadosPessoais: resolveConfirmacao(params),
    });

    if (!lgpd.permitido) {
      return { ok: false, lgpd };
    }

    if (!trimmedId) {
      throw new Error("Informe um identificador fictício (id_perfil) para o estudante.");
    }

    const existing = await this.findPerfilById(trimmedId);
    const etapa = params.etapa?.trim() || existing?.etapa;
    if (!etapa) {
      throw new Error(`Informe a etapa escolar para o perfil "${trimmedId}".`);
    }

    const acessibilidade = PreferenciasAcessibilidadeSchema.parse({
      ...(existing?.acessibilidade ?? {}),
      ...(params.acessibilidade ?? {}),
    });

    const perfil = PerfilEstudanteSchema.parse({
      schema_version: SCHEMA_VERSION,
      id_perfil: existing?.id_perfil ?? trimmedId,
      etapa,
      potencialidades:
        params.potencialidades !== undefined
          ? dedupeStrings(params.potencialidades)
          : (existing?.potencialidades ?? []),
      barreiras:
        params.barreiras !== undefined
          ? dedupeStrings(params.barreiras)
          : (existing?.barreiras ?? []),
      comunicacao:
        params.comunicacao !== undefined
          ? dedupeStrings(params.comunicacao)
          : (existing?.comunicacao ?? []),
      metas_pei:
        params.metas_pei !== undefined
          ? dedupeStrings(params.metas_pei)
          : (existing?.metas_pei ?? []),
      acessibilidade,
      atualizado_em: new Date().toISOString(),
    });

    await this.repo.savePerfil(perfil);
    return { ok: true, perfil, lgpd };
  }

  async listarPerfis(): Promise<PerfilResumo[]> {
    const [perfis, turmas, atividades, registros] = await Promise.all([
      this.repo.listPerfis(),
      this.repo.listTurmas(),
      this.repo.listAtividades(),
      this.repo.listRegistros(),
    ]);

    return perfis.map((perfil) => ({
      id_perfil: perfil.id_perfil,
      etapa: perfil.etapa,
      turmas: turmas
        .filter((t) => t.perfis_ids.includes(perfil.id_perfil))
        .map((t) => t.id_turma),
      total_atividades: atividades.filter(
        (a) => a.id_perfil === perfil.id_perfil
      ).length,
      total_registros: registros.filter(
        (r) => r.id_perfil === perfil.id_perfil
      ).length,
    }));
  }

  async obterPerfil(id_perfil: string): Promise<PerfilDetalhado | null> {
    const perfil = await this.findPerfilById(id_perfil);
    if (!perfil) return null;

    const [turmas, registros] = await Promise.all([
      this.repo.listTurmas(),
      this.repo.listRegistros({ id_perfil: perfil.id_perfil }),
    ]);

    return {
      perfil,
      turmas: turmas
        .filter((t) => t.perfis_ids.includes(perfil.id_perfil))
        .map((t) => ({ id_turma: t.id_turma, nome: t.nome })),
      total_registros: registros.length,
    };
  }

  private async resolvePerfisIds(
    rawIds: string[]
  ): Promise<{ ids: string[]; inexistentes: string[] }> {
    const ids: string[] = [];
    const inexistentes: string[] = [];

    for (const rawId of rawIds) {
      const trimmed = rawId.trim();
      if (!trimmed) continue;
      const perfil = await this.findPerfilById(trimmed);
      if (!perfil) {
        inexistentes.push(trimmed);
      } else {
        ids.push(perfil.id_perfil);
      }
    }

    return { ids: dedupeStrings(ids), inexistentes };
  }

  private validatePerfisIdsLgpd(perfisIds?: string[]): ResultadoLgpd | null {
    if (!perfisIds || perfisIds.length === 0) return null;

    const bloqueios = [];
    let firstMessage: string | null = null;

    for (const rawId of perfisIds) {
      const check = validarLgpd({
        camposIdentificadores: { id_perfil: rawId },
      });
      if (!check.permitido) {
        bloqueios.push(...check.bloqueios);
        firstMessage ??= check.mensagemAmigavel;
      }
    }

    if (bloqueios.length === 0) return null;

    return {
      permitido: false,
      bloqueios,
      alertasConfirmaveis: [],
      mensagemAmigavel: firstMessage!,
    };
  }

  async salvarTurma(
    params: SalvarTurmaInput
  ): Promise<{ ok: boolean; turma?: Turma; lgpd?: ResultadoLgpd; erro?: string }> {
    const lgpd = validarLgpd({
      camposIdentificadores: {
        id_turma: params.id_turma,
        nome: params.nome,
        etapa: params.etapa,
        id_bau: params.id_bau,
      },
      camposLivres: params.observacoes
        ? { observacoes: params.observacoes }
        : undefined,
      confirmarSemDadosPessoais: resolveConfirmacao(params),
    });

    const perfisLgpd = this.validatePerfisIdsLgpd(params.perfis_ids);
    if (!lgpd.permitido || perfisLgpd) {
      const combinedBloqueios = [
        ...lgpd.bloqueios,
        ...(perfisLgpd?.bloqueios ?? []),
      ];
      return {
        ok: false,
        lgpd: {
          permitido: false,
          bloqueios: combinedBloqueios,
          alertasConfirmaveis: lgpd.alertasConfirmaveis,
          mensagemAmigavel:
            lgpd.bloqueios.length > 0
              ? lgpd.mensagemAmigavel
              : (perfisLgpd?.mensagemAmigavel ?? lgpd.mensagemAmigavel),
        },
      };
    }

    const existing = params.id_turma
      ? await this.findTurmaByIdOrSlug(params.id_turma)
      : null;

    const nome = params.nome?.trim() || existing?.nome;
    const etapa = params.etapa?.trim() || existing?.etapa;

    if (!existing && (!nome || !etapa)) {
      throw new Error(
        params.id_turma
          ? `Turma "${params.id_turma}" não encontrada; informe nome e etapa para criá-la.`
          : "Informe nome e etapa escolar para criar uma nova turma."
      );
    }

    let perfisIds = existing?.perfis_ids ?? [];
    if (params.perfis_ids !== undefined) {
      const resolvedPerfis = await this.resolvePerfisIds(params.perfis_ids);
      if (resolvedPerfis.inexistentes.length > 0) {
        return {
          ok: false,
          erro: `Perfil(is) não encontrado(s): ${resolvedPerfis.inexistentes.join(", ")}. Cadastre o perfil antes de vincular à turma.`,
        };
      }
      perfisIds = resolvedPerfis.ids;
    }

    const idTurma =
      existing?.id_turma ??
      (params.id_turma
        ? slugifyId(params.id_turma)
        : await this.resolveUniqueTurmaId(nome!));

    let idBau = existing?.id_bau;
    if (params.id_bau !== undefined) {
      const trimmedBau = params.id_bau.trim();
      if (!trimmedBau) {
        idBau = undefined;
      } else {
        const resolved = await this.baus.obterBau({ id_bau: trimmedBau });
        idBau = resolved.origem === "cadastrado" ? resolved.bau.id_bau : trimmedBau;
      }
    }

    const turma = TurmaSchema.parse({
      schema_version: SCHEMA_VERSION,
      id_turma: idTurma,
      nome: nome!,
      etapa: etapa!,
      ...(idBau ? { id_bau: idBau } : {}),
      perfis_ids: perfisIds,
      atualizado_em: new Date().toISOString(),
    });

    await this.repo.saveTurma(turma);
    return { ok: true, turma, lgpd };
  }

  async listarTurmas(): Promise<TurmaResumo[]> {
    const turmas = await this.repo.listTurmas();
    return turmas.map((turma) => ({
      id_turma: turma.id_turma,
      nome: turma.nome,
      etapa: turma.etapa,
      ...(turma.id_bau ? { id_bau: turma.id_bau } : {}),
      total_perfis: turma.perfis_ids.length,
      perfis: [...turma.perfis_ids],
    }));
  }

  async vincularPerfisTurma(params: {
    id_turma: string;
    adicionar_perfis?: string[];
    remover_perfis?: string[];
  }): Promise<{ ok: boolean; turma?: Turma; erro?: string }> {
    const turma = await this.findTurmaByIdOrSlug(params.id_turma);
    if (!turma) {
      return {
        ok: false,
        erro: `Turma "${params.id_turma}" não encontrada.`,
      };
    }

    const { ids: adicionarIds, inexistentes } = await this.resolvePerfisIds(
      params.adicionar_perfis ?? []
    );

    if (inexistentes.length > 0) {
      return {
        ok: false,
        erro: `Perfil(is) não encontrado(s): ${inexistentes.join(", ")}. Cadastre o perfil antes de vincular à turma.`,
      };
    }

    const removeSet = new Set<string>();
    for (const rawId of params.remover_perfis ?? []) {
      const trimmed = rawId.trim();
      if (!trimmed) continue;
      removeSet.add(trimmed.toLowerCase());
      const perfil = await this.findPerfilById(trimmed);
      if (perfil) {
        removeSet.add(perfil.id_perfil.toLowerCase());
      }
    }

    const nextPerfis: string[] = [];
    const seen = new Set<string>();

    for (const id of [...turma.perfis_ids, ...adicionarIds]) {
      if (removeSet.has(id.toLowerCase()) || seen.has(id)) continue;
      seen.add(id);
      nextPerfis.push(id);
    }

    const turmaAtualizada = TurmaSchema.parse({
      ...turma,
      perfis_ids: nextPerfis,
      atualizado_em: new Date().toISOString(),
    });

    await this.repo.saveTurma(turmaAtualizada);
    return { ok: true, turma: turmaAtualizada };
  }

  async obterTurmaCompleta(id_turma: string): Promise<TurmaCompleta | null> {
    const turma = await this.findTurmaByIdOrSlug(id_turma);
    if (!turma) return null;

    const [bauRes, loadedPerfis] = await Promise.all([
      turma.id_bau
        ? this.baus.obterBau({ id_bau: turma.id_bau })
        : this.baus.obterBau(),
      Promise.all(turma.perfis_ids.map((id) => this.findPerfilById(id))),
    ]);

    const perfis = loadedPerfis.filter(
      (perfil): perfil is PerfilEstudante => perfil !== null
    );

    const avisos: string[] = [];
    if (bauRes.aviso) {
      avisos.push(bauRes.aviso);
    }
    if (perfis.length === 0) {
      avisos.push("Nenhum perfil de estudante vinculado a esta turma ainda.");
    } else if (perfis.length < turma.perfis_ids.length) {
      avisos.push(
        "Alguns perfis vinculados a esta turma não foram encontrados e foram ignorados."
      );
    }

    return {
      turma,
      bau: bauRes.bau,
      origem_bau: bauRes.origem,
      perfis,
      ...(avisos.length > 0 ? { aviso: avisos.join(" ") } : {}),
    };
  }
}
