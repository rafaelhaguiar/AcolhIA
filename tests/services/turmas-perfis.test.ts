import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { FileSystemRepository } from "../../src/storage/repository.js";
import { BausService } from "../../src/services/baus.js";
import { TurmasPerfisService } from "../../src/services/turmas-perfis.js";
import { SCHEMA_VERSION } from "../../src/domain/types.js";

describe("TurmasPerfisService", () => {
  let dir: string;
  let repo: FileSystemRepository;
  let baus: BausService;
  let service: TurmasPerfisService;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-tp-"));
    repo = new FileSystemRepository(dir);
    baus = new BausService(repo);
    service = new TurmasPerfisService(repo, baus);
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("creates pseudonymized profiles, links them to a Turma with its Bau, and returns full batch context", async () => {
    const bau = await baus.atualizarBau({
      nome: "Unidade B - Sala Comum",
      adicionar_materiais: ["giz", "tampinhas"],
    });
    const p1 = await service.salvarPerfil({
      id_perfil: "Estudante-7B-Sol",
      etapa: "7º ano",
      potencialidades: ["musica"],
      barreiras: ["leitura longa"],
    });
    const p2 = await service.salvarPerfil({
      id_perfil: "Estudante-7B-Lua",
      etapa: "7º ano",
      potencialidades: ["desenho"],
      barreiras: ["ruido"],
    });
    expect(p1.ok && p2.ok).toBe(true);

    const t = await service.salvarTurma({
      nome: "Unidade B - 7B",
      etapa: "7º ano",
      id_bau: bau.bau!.id_bau,
    });
    expect(t.ok).toBe(true);
    const vinc = await service.vincularPerfisTurma({
      id_turma: t.turma!.id_turma,
      adicionar_perfis: ["Estudante-7B-Sol", "Estudante-7B-Lua"],
    });
    expect(vinc.ok).toBe(true);

    const ctx = await service.obterTurmaCompleta(t.turma!.id_turma);
    expect(ctx?.perfis).toHaveLength(2);
    expect(ctx?.bau.id_bau).toBe(bau.bau!.id_bau);
    expect(ctx?.origem_bau).toBe("cadastrado");
    expect(ctx?.aviso).toBeUndefined();
  });

  it("degrades gracefully when Turma has zero profiles or references an orphaned/deleted Bau", async () => {
    const t = await service.salvarTurma({
      nome: "Unidade A - 6A",
      etapa: "6º ano",
      id_bau: "bau-inexistente",
    });
    const ctx = await service.obterTurmaCompleta(t.turma!.id_turma);
    expect(ctx).not.toBeNull();
    expect(ctx!.perfis).toHaveLength(0);
    expect(ctx!.origem_bau).toBe("kit_minimo");
    expect(ctx!.aviso).toMatch(/nenhum perfil/i);

    // Also verifies fallback to default Baú and ignoring deleted linked profile refs
    const bauPadrao = await baus.atualizarBau({
      nome: "Unidade Sede",
      adicionar_materiais: ["cartolina"],
    });
    await service.salvarPerfil({
      id_perfil: "Estudante-6A-Rio",
      etapa: "6º ano",
    });
    await service.vincularPerfisTurma({
      id_turma: t.turma!.id_turma,
      adicionar_perfis: ["Estudante-6A-Rio"],
    });
    await repo.deletePerfil("Estudante-6A-Rio");

    const ctxAfterDelete = await service.obterTurmaCompleta(t.turma!.id_turma);
    expect(ctxAfterDelete!.perfis).toHaveLength(0);
    expect(ctxAfterDelete!.origem_bau).toBe("padrao");
    expect(ctxAfterDelete!.bau.id_bau).toBe(bauPadrao.bau!.id_bau);
    expect(ctxAfterDelete!.aviso).toMatch(/nenhum perfil/i);
  });

  it("rejects full names or CID in profile creation via LGPD guardrail", async () => {
    const res = await service.salvarPerfil({
      id_perfil: "Pedro Henrique Costa",
      etapa: "5º ano",
      barreiras: ["CID F84.0"],
    });
    expect(res.ok).toBe(false);
    expect(res.lgpd?.bloqueios.length).toBeGreaterThan(0);

    const turmaEscola = await service.salvarTurma({
      nome: "EMEF Castro Alves - 5A",
      etapa: "5º ano",
    });
    expect(turmaEscola.ok).toBe(false);
    expect(turmaEscola.lgpd?.bloqueios.length).toBeGreaterThan(0);
  });

  it("accepts confirmar_sem_dados_pessoais and confirmarSemDadosPessoais for free-text soft warnings", async () => {
    const blockedSoft = await service.salvarPerfil({
      id_perfil: "Estudante-8A-Luz",
      etapa: "8º ano",
      potencialidades: ["gosta de ler obras de Monteiro Lobato"],
    });
    expect(blockedSoft.ok).toBe(false);
    expect(blockedSoft.lgpd?.alertasConfirmaveis.length).toBeGreaterThan(0);

    const confirmedSnake = await service.salvarPerfil({
      id_perfil: "Estudante-8A-Luz",
      etapa: "8º ano",
      potencialidades: ["gosta de ler obras de Monteiro Lobato"],
      confirmar_sem_dados_pessoais: true,
    });
    expect(confirmedSnake.ok).toBe(true);

    const confirmedCamel = await service.salvarPerfil({
      id_perfil: "Estudante-8A-Mar",
      etapa: "8º ano",
      metas_pei: ["interpretar textos de Paulo Freire"],
      confirmarSemDadosPessoais: true,
    });
    expect(confirmedCamel.ok).toBe(true);

    const turmaSoft = await service.salvarTurma({
      nome: "Unidade C - 8A",
      etapa: "8º ano",
      observacoes: "projeto sobre Machado de Assis",
    });
    expect(turmaSoft.ok).toBe(false);
    expect(turmaSoft.lgpd?.alertasConfirmaveis.length).toBeGreaterThan(0);

    const turmaConfirmed = await service.salvarTurma({
      nome: "Unidade C - 8A",
      etapa: "8º ano",
      observacoes: "projeto sobre Machado de Assis",
      confirmar_sem_dados_pessoais: true,
    });
    expect(turmaConfirmed.ok).toBe(true);
  });

  it("handles un-slugified id_turma lookups consistently across save, link, and get without losing perfis_ids", async () => {
    await service.salvarPerfil({
      id_perfil: "Estudante-9A-Vento",
      etapa: "9º ano",
    });

    const created = await service.salvarTurma({
      id_turma: "Unidade Norte 9A",
      nome: "Unidade Norte 9A",
      etapa: "9º ano",
    });
    expect(created.ok).toBe(true);
    expect(created.turma!.id_turma).toBe("unidade-norte-9a");

    const linked = await service.vincularPerfisTurma({
      id_turma: "Unidade Norte 9A",
      adicionar_perfis: ["Estudante-9A-Vento"],
    });
    expect(linked.ok).toBe(true);
    expect(linked.turma!.perfis_ids).toEqual(["Estudante-9A-Vento"]);

    const updated = await service.salvarTurma({
      id_turma: "Unidade Norte 9A",
      nome: "Unidade Norte 9A - Manhã",
      etapa: "9º ano",
    });
    expect(updated.ok).toBe(true);
    expect(updated.turma!.id_turma).toBe("unidade-norte-9a");
    expect(updated.turma!.nome).toBe("Unidade Norte 9A - Manhã");
    expect(updated.turma!.perfis_ids).toEqual(["Estudante-9A-Vento"]);

    const fetched = await service.obterTurmaCompleta("Unidade Norte 9A");
    expect(fetched).not.toBeNull();
    expect(fetched!.turma.id_turma).toBe("unidade-norte-9a");
    expect(fetched!.perfis).toHaveLength(1);
  });

  it("deduplicates linked profiles, rejects unknown profile IDs, supports removal, and reports summaries", async () => {
    await service.salvarPerfil({
      id_perfil: "Estudante-4B-Estrela",
      etapa: "4º ano",
      comunicacao: ["CAA prancha"],
    });
    await service.salvarPerfil({
      id_perfil: "Estudante-4B-Nuvem",
      etapa: "4º ano",
    });

    const t = await service.salvarTurma({
      nome: "Unidade Sul - 4B",
      etapa: "4º ano",
    });

    const badLink = await service.vincularPerfisTurma({
      id_turma: t.turma!.id_turma,
      adicionar_perfis: ["Estudante-4B-Estrela", "Estudante-Inexistente"],
    });
    expect(badLink.ok).toBe(false);
    expect(badLink.erro).toMatch(/Estudante-Inexistente/);

    const missingTurma = await service.vincularPerfisTurma({
      id_turma: "turma-nao-existe",
      adicionar_perfis: ["Estudante-4B-Estrela"],
    });
    expect(missingTurma.ok).toBe(false);
    expect(missingTurma.erro).toBeTruthy();

    await service.vincularPerfisTurma({
      id_turma: t.turma!.id_turma,
      adicionar_perfis: [
        "Estudante-4B-Estrela",
        "Estudante-4B-Estrela",
        "Estudante-4B-Nuvem",
      ],
    });

    const removed = await service.vincularPerfisTurma({
      id_turma: t.turma!.id_turma,
      remover_perfis: ["Estudante-4B-Nuvem"],
    });
    expect(removed.ok).toBe(true);
    expect(removed.turma!.perfis_ids).toEqual(["Estudante-4B-Estrela"]);

    await repo.saveAtividade({
      schema_version: SCHEMA_VERSION,
      id_atividade: "ativ-1",
      id_perfil: "Estudante-4B-Estrela",
      id_turma: t.turma!.id_turma,
      criado_em: new Date().toISOString(),
      titulo: "Leitura compartilhada",
      objetivo_essencial: "Identificar personagens",
      paradigmas: ["dua"],
      recursos_validados: ["quadro"],
      conteudo_atividade: "Atividade adaptada",
      roteiro_aplicacao: {
        apresentacao: "Apresentar com cartões visuais.",
        mediacao_gradual: [],
        respostas_alternativas: [],
        sinais_atencao: [],
      },
    });
    await repo.saveRegistro({
      schema_version: SCHEMA_VERSION,
      id_registro: "reg-1",
      id_perfil: "Estudante-4B-Estrela",
      id_atividade: "ativ-1",
      data_registro: new Date().toISOString(),
      paradigmas_utilizados: ["dua"],
      recursos_utilizados: ["quadro"],
      autonomia: 4,
      engajamento: 5,
      alcance_objetivo: 4,
      barreiras_observadas: [],
    });

    const perfis = await service.listarPerfis();
    const estrela = perfis.find((p) => p.id_perfil === "Estudante-4B-Estrela");
    expect(estrela).toEqual({
      id_perfil: "Estudante-4B-Estrela",
      etapa: "4º ano",
      turmas: [t.turma!.id_turma],
      total_atividades: 1,
      total_registros: 1,
    });

    const detalhe = await service.obterPerfil("Estudante-4B-Estrela");
    expect(detalhe).not.toBeNull();
    expect(detalhe!.turmas).toEqual([
      { id_turma: t.turma!.id_turma, nome: "Unidade Sul - 4B" },
    ]);
    expect(detalhe!.total_registros).toBe(1);

    const turmas = await service.listarTurmas();
    expect(turmas).toHaveLength(1);
    expect(turmas[0]).toMatchObject({
      id_turma: t.turma!.id_turma,
      nome: "Unidade Sul - 4B",
      etapa: "4º ano",
      total_perfis: 1,
      perfis: ["Estudante-4B-Estrela"],
    });

    expect(await service.obterPerfil("nao-existe")).toBeNull();
    expect(await service.obterTurmaCompleta("nao-existe")).toBeNull();
  });

  it("validates perfis_ids in salvarTurma through LGPD and profile existence checks", async () => {
    await service.salvarPerfil({
      id_perfil: "Estudante-5A-Sol",
      etapa: "5º ano",
    });

    const lgpdBlocked = await service.salvarTurma({
      nome: "Unidade Leste - 5A",
      etapa: "5º ano",
      perfis_ids: ["Pedro Henrique Costa"],
    });
    expect(lgpdBlocked.ok).toBe(false);
    expect(lgpdBlocked.lgpd?.bloqueios.length).toBeGreaterThan(0);
    expect(await service.listarTurmas()).toHaveLength(0);

    const unknownProfile = await service.salvarTurma({
      nome: "Unidade Leste - 5A",
      etapa: "5º ano",
      perfis_ids: ["Estudante-5A-Sol", "Estudante-Inexistente"],
    });
    expect(unknownProfile.ok).toBe(false);
    expect(unknownProfile.erro).toMatch(/Estudante-Inexistente/);
    expect(await service.listarTurmas()).toHaveLength(0);

    const validCanonical = await service.salvarTurma({
      nome: "Unidade Leste - 5A",
      etapa: "5º ano",
      perfis_ids: ["estudante-5a-sol", "Estudante-5A-Sol"],
    });
    expect(validCanonical.ok).toBe(true);
    expect(validCanonical.turma!.perfis_ids).toEqual(["Estudante-5A-Sol"]);
  });

  it("prioritizes hard-block mensagemAmigavel from perfis_ids over soft-warning prompt in observacoes", async () => {
    const res = await service.salvarTurma({
      nome: "Unidade Leste - 7A",
      etapa: "7º ano",
      observacoes: "projeto sobre Machado de Assis",
      perfis_ids: ["Pedro Henrique Costa"],
    });

    expect(res.ok).toBe(false);
    expect(res.lgpd?.bloqueios.length).toBeGreaterThan(0);
    expect(res.lgpd?.alertasConfirmaveis.length).toBeGreaterThan(0);
    expect(res.lgpd?.mensagemAmigavel).toMatch(/LGPD|privacidade|apelidos/i);
    expect(res.lgpd?.mensagemAmigavel).not.toMatch(/pode confirmar/i);
  });
});
