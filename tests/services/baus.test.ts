import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { FileSystemRepository } from "../../src/storage/repository.js";
import { BausService, KIT_MINIMO_PADRAO } from "../../src/services/baus.js";
import { SCHEMA_VERSION } from "../../src/domain/types.js";

describe("BausService", () => {
  let dir: string;
  let repo: FileSystemRepository;
  let service: BausService;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-bau-"));
    repo = new FileSystemRepository(dir);
    service = new BausService(repo);
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("returns Kit Minimo Padrao when no Bau exists yet", async () => {
    const res = await service.obterBau();
    expect(res.origem).toBe("kit_minimo");
    expect(res.bau.materiais).toContain("quadro");
    expect(res.bau.materiais).toContain("lápis grafite");
    expect(res.bau.impressao).toBe(KIT_MINIMO_PADRAO.impressao);
  });

  it("supports multiple named Baus (multi-school) with automatic default and add/remove updates", async () => {
    const b1 = await service.atualizarBau({
      nome: "Unidade A - SRM",
      adicionar_materiais: ["massinha", "lápis de cor"],
      adicionar_ta_srm: ["sorobã", "lupa"],
      impressao: "apenas_pb",
    });
    expect(b1.ok).toBe(true);
    const b2 = await service.atualizarBau({
      nome: "Unidade B - Sala Comum",
      adicionar_materiais: ["giz", "tampinhas"],
      impressao: "sem_impressora",
    });
    expect(b2.ok).toBe(true);

    await service.atualizarBau({
      id_bau: b1.bau!.id_bau,
      remover_materiais: ["massinha"],
    });
    const lista = await service.listarBaus();
    expect(lista.baus).toHaveLength(2);
    expect(lista.bau_padrao_id).toBe(b1.bau!.id_bau);

    const b1Atualizado = await service.obterBau({ id_bau: b1.bau!.id_bau });
    expect(b1Atualizado.origem).toBe("cadastrado");
    expect(b1Atualizado.bau.materiais).not.toContain("massinha");
    expect(b1Atualizado.bau.materiais).toContain("lápis de cor");
  });

  it("normalizes accents/case when validating resources and flags print restrictions", async () => {
    const b = await service.atualizarBau({
      nome: "Unidade A",
      adicionar_materiais: ["lápis de cor", "tesoura"],
      impressao: "apenas_pb",
    });
    const val = await service.validarRecursos({
      id_bau: b.bau!.id_bau,
      recursos: ["Lapis de Cor", "impressao colorida", "massinha"],
    });
    expect(val.disponiveis).toContain("Lapis de Cor");
    expect(val.faltantes).toEqual(
      expect.arrayContaining(["impressao colorida", "massinha"])
    );
    expect(
      val.restricoes.some((r) => r.toLowerCase().includes("preto e branco"))
    ).toBe(true);
  });

  it("blocks official school names in Bau name via LGPD guardrail", async () => {
    const res = await service.atualizarBau({
      nome: "EMEF Professor Carlos Gomes",
    });
    expect(res.ok).toBe(false);
    expect(res.lgpd?.bloqueios.length).toBeGreaterThan(0);
  });

  it("resolves Bau via id_turma and falls back gracefully with aviso when id_bau is missing", async () => {
    const bPadrao = await service.atualizarBau({
      nome: "Unidade Sede",
      adicionar_materiais: ["caderno", "tesoura"],
    });
    const bTurma = await service.atualizarBau({
      nome: "Unidade Anexo",
      adicionar_materiais: ["cartões de CAA"],
      impressao: "colorida",
    });

    await repo.saveTurma({
      schema_version: SCHEMA_VERSION,
      id_turma: "turma-5a",
      nome: "Turma 5A",
      etapa: "5º ano",
      id_bau: bTurma.bau!.id_bau,
      perfis_ids: [],
    });

    const viaTurma = await service.obterBau({ id_turma: "turma-5a" });
    expect(viaTurma.origem).toBe("cadastrado");
    expect(viaTurma.bau.id_bau).toBe(bTurma.bau!.id_bau);

    const missing = await service.obterBau({ id_bau: "bau-inexistente" });
    expect(missing.origem).toBe("padrao");
    expect(missing.bau.id_bau).toBe(bPadrao.bau!.id_bau);
    expect(missing.aviso).toBeTruthy();
    expect(missing.aviso).toContain("bau-inexistente");
  });

  it("resolves slugified Turma IDs and Turma id_bau in obterBau and validarRecursos", async () => {
    await service.atualizarBau({
      nome: "Unidade Sede",
      adicionar_materiais: ["quadro"],
      impressao: "sem_impressora",
    });
    const bTurma = await service.atualizarBau({
      nome: "Unidade B - Sala Comum",
      adicionar_materiais: ["tampinhas", "giz"],
      impressao: "apenas_pb",
    });

    await repo.saveTurma({
      schema_version: SCHEMA_VERSION,
      id_turma: "unidade-b-7b",
      nome: "Unidade B - 7B",
      etapa: "7º ano",
      id_bau: bTurma.bau!.id_bau,
      perfis_ids: [],
    });

    const obtained = await service.obterBau({ id_turma: "Unidade B - 7B" });
    expect(obtained.origem).toBe("cadastrado");
    expect(obtained.bau.id_bau).toBe("unidade-b-sala-comum");
    expect(obtained.aviso).toBeUndefined();

    const validated = await service.validarRecursos({
      id_turma: "Unidade B - 7B",
      recursos: ["tampinhas", "impressão colorida"],
    });
    expect(validated.bau_utilizado).toBe("unidade-b-sala-comum");
    expect(validated.disponiveis).toEqual(["tampinhas"]);
    expect(validated.faltantes).toEqual(["impressão colorida"]);

    // Also resolves un-slugified turma.id_bau via findBauByIdOrSlug
    await repo.saveTurma({
      schema_version: SCHEMA_VERSION,
      id_turma: "unidade-b-8a",
      nome: "Unidade B - 8A",
      etapa: "8º ano",
      id_bau: "Unidade B - Sala Comum",
      perfis_ids: [],
    });
    const viaUnSluggedBau = await service.obterBau({ id_turma: "Unidade B - 8A" });
    expect(viaUnSluggedBau.origem).toBe("cadastrado");
    expect(viaUnSluggedBau.bau.id_bau).toBe("unidade-b-sala-comum");
  });

  it("normalizes Portuguese singular/plural variations and flags tech and sem_impressora restrictions", async () => {
    const b = await service.atualizarBau({
      nome: "Unidade Rural",
      adicionar_materiais: ["tampinha", "cartão visual", "computador"],
      impressao: "sem_impressora",
    });

    const val = await service.validarRecursos({
      id_bau: b.bau!.id_bau,
      recursos: [
        "tampinhas",
        "cartões visuais",
        "impressão P&B",
        "internet",
        "tablet",
        "computadores",
      ],
    });

    expect(val.disponiveis).toEqual(
      expect.arrayContaining(["tampinhas", "cartões visuais", "computadores"])
    );
    expect(val.faltantes).toEqual(
      expect.arrayContaining(["impressão P&B", "internet", "tablet"])
    );
    expect(
      val.restricoes.some((r) => r.includes("sem_impressora"))
    ).toBe(true);
    expect(
      val.restricoes.some((r) => r.toLowerCase().includes("internet"))
    ).toBe(true);
    expect(
      val.restricoes.some((r) => r.toLowerCase().includes("tablet"))
    ).toBe(true);
    expect(val.sugestoes_substituicao.length).toBeGreaterThan(0);
  });

  it("resolves un-slugified id_bau consistently across create and update without wiping inventory or history", async () => {
    const created = await service.atualizarBau({
      id_bau: "Unidade Sul",
      nome: "Unidade Sul",
      adicionar_materiais: ["lápis de cor"],
      impressao: "apenas_pb",
    });
    expect(created.ok).toBe(true);
    expect(created.bau!.id_bau).toBe("unidade-sul");

    const updatedWithoutNome = await service.atualizarBau({
      id_bau: "Unidade Sul",
      adicionar_materiais: ["borracha"],
    });
    expect(updatedWithoutNome.ok).toBe(true);
    expect(updatedWithoutNome.bau!.id_bau).toBe("unidade-sul");
    expect(updatedWithoutNome.bau!.materiais).toEqual([
      "lápis de cor",
      "borracha",
    ]);
    expect(updatedWithoutNome.bau!.historico).toHaveLength(2);

    const updatedWithNome = await service.atualizarBau({
      id_bau: "Unidade Sul",
      nome: "Unidade Sul - Atualizada",
      adicionar_ta_srm: ["lupa"],
    });
    expect(updatedWithNome.ok).toBe(true);
    expect(updatedWithNome.bau!.nome).toBe("Unidade Sul - Atualizada");
    expect(updatedWithNome.bau!.materiais).toEqual([
      "lápis de cor",
      "borracha",
    ]);
    expect(updatedWithNome.bau!.ta_srm).toEqual(["lupa"]);
    expect(updatedWithNome.bau!.historico).toHaveLength(3);

    const fetched = await service.obterBau({ id_bau: "Unidade Sul" });
    expect(fetched.origem).toBe("cadastrado");
    expect(fetched.bau.id_bau).toBe("unidade-sul");
  });

  it("evaluates all tech rules in combined requirements and avoids substring false positives for short aliases", async () => {
    const b = await service.atualizarBau({
      nome: "Unidade Conectada Parcial",
      adicionar_materiais: ["jogo de npc"],
      adicionar_tecnologia: ["internet"],
    });

    const val = await service.validarRecursos({
      id_bau: b.bau!.id_bau,
      recursos: ["computador com internet", "jogo de npc"],
    });

    expect(val.disponiveis).toEqual(["jogo de npc"]);
    expect(val.faltantes).toEqual(["computador com internet"]);
    expect(
      val.restricoes.some((r) => r.toLowerCase().includes("computador"))
    ).toBe(true);
    expect(
      val.restricoes.some((r) => r.toLowerCase().includes("internet"))
    ).toBe(false);
  });
});
