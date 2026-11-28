import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { FileSystemRepository } from "../../src/storage/repository.js";
import { SCHEMA_VERSION } from "../../src/domain/types.js";

describe("FileSystemRepository", () => {
  let dir: string;
  let repo: FileSystemRepository;
  const originalDataDir = process.env.INCLUSAO_DATA_DIR;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-repo-"));
    repo = new FileSystemRepository(dir);
  });

  afterEach(async () => {
    if (originalDataDir === undefined) {
      delete process.env.INCLUSAO_DATA_DIR;
    } else {
      process.env.INCLUSAO_DATA_DIR = originalDataDir;
    }
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("resolves baseDir from argument, INCLUSAO_DATA_DIR env, or default home path and exposes exportacoesDir and backupsDir", () => {
    expect(repo.baseDir).toBe(dir);
    expect(repo.exportacoesDir).toBe(path.join(dir, "exportacoes"));
    expect(repo.backupsDir).toBe(path.join(dir, "backups"));

    process.env.INCLUSAO_DATA_DIR = path.join(dir, "custom-env");
    const envRepo = new FileSystemRepository();
    expect(envRepo.baseDir).toBe(path.join(dir, "custom-env"));

    delete process.env.INCLUSAO_DATA_DIR;
    const defaultRepo = new FileSystemRepository();
    expect(defaultRepo.baseDir).toBe(
      path.join(os.homedir(), "InclusaoPedagogica", "dados")
    );
  });

  it("treats empty or whitespace-only baseDir and INCLUSAO_DATA_DIR as unset", () => {
    const expectedDefault = path.join(os.homedir(), "InclusaoPedagogica", "dados");

    process.env.INCLUSAO_DATA_DIR = "";
    expect(new FileSystemRepository().baseDir).toBe(expectedDefault);

    process.env.INCLUSAO_DATA_DIR = "   \t\n  ";
    expect(new FileSystemRepository().baseDir).toBe(expectedDefault);
    expect(new FileSystemRepository("").baseDir).toBe(expectedDefault);
    expect(new FileSystemRepository("   ").baseDir).toBe(expectedDefault);

    process.env.INCLUSAO_DATA_DIR = path.join(dir, "env-fallback");
    expect(new FileSystemRepository("   ").baseDir).toBe(
      path.join(dir, "env-fallback")
    );
  });

  it("auto-creates expected subdirectories and returns default config when missing", async () => {
    const config = await repo.getConfig();
    expect(config).toEqual({
      schema_version: SCHEMA_VERSION,
      bau_padrao_id: null,
    });

    for (const sub of [
      "baus",
      "turmas",
      "perfis",
      "atividades",
      "registros",
      "exportacoes",
      "backups",
    ]) {
      const stat = await fs.stat(path.join(dir, sub));
      expect(stat.isDirectory()).toBe(true);
    }
  });

  it("saves, reads, lists, filters, and validates all entity types atomically", async () => {
    await repo.saveConfig({
      schema_version: SCHEMA_VERSION,
      bau_padrao_id: "unidade-a",
      preferencias_gerais: { tema: "claro" },
    });
    expect((await repo.getConfig()).bau_padrao_id).toBe("unidade-a");

    await repo.saveBau({
      schema_version: SCHEMA_VERSION,
      id_bau: "unidade-a",
      nome: "Unidade A",
      materiais: ["quadro", "lápis"],
      impressao: "apenas_pb",
      tecnologia: [],
      ta_srm: [],
      historico: [],
    });
    expect((await repo.getBau("unidade-a"))?.nome).toBe("Unidade A");
    expect(await repo.listBaus()).toHaveLength(1);

    await repo.saveTurma({
      schema_version: SCHEMA_VERSION,
      id_turma: "turma-7b",
      nome: "Turma 7B",
      etapa: "7º ano",
      id_bau: "unidade-a",
      perfis_ids: ["Estudante-7B-Sol"],
    });
    expect((await repo.getTurma("turma-7b"))?.id_bau).toBe("unidade-a");
    expect(await repo.listTurmas()).toHaveLength(1);

    await repo.savePerfil({
      schema_version: SCHEMA_VERSION,
      id_perfil: "Estudante-7B-Sol",
      etapa: "7º ano",
      potencialidades: ["boa memória visual"],
      barreiras: ["sobrecarga sonora"],
      comunicacao: ["verbal"],
      metas_pei: ["compreensão leitora"],
      acessibilidade: {
        tamanho_fonte: 16,
        entrelinha: 1.5,
        espaco_pictorico: true,
      },
    });
    expect((await repo.getPerfil("Estudante-7B-Sol"))?.etapa).toBe("7º ano");
    expect(await repo.listPerfis()).toHaveLength(1);

    await repo.saveAtividade({
      schema_version: SCHEMA_VERSION,
      id_atividade: "atv-1",
      id_perfil: "Estudante-7B-Sol",
      id_turma: "turma-7b",
      criado_em: "2026-11-27T20:00:00.000Z",
      titulo: "Leitura guiada com cartões",
      objetivo_essencial: "Identificar ideia central do texto",
      paradigmas: ["dua", "ensino_estruturado_teacch"],
      recursos_validados: ["lápis"],
      conteudo_atividade: "Atividade estruturada em três passos.",
      roteiro_aplicacao: {
        apresentacao: "Apresentar visualmente o roteiro.",
        mediacao_gradual: ["Modelar o primeiro cartão"],
        respostas_alternativas: ["Apontar cartão correspondente"],
        sinais_atencao: ["Pausa sensorial se houver agitação"],
      },
    });
    expect((await repo.getAtividade("atv-1"))?.titulo).toBe(
      "Leitura guiada com cartões"
    );
    expect(
      await repo.listAtividades({ id_perfil: "Estudante-7B-Sol" })
    ).toHaveLength(1);
    expect(await repo.listAtividades({ id_perfil: "outro" })).toHaveLength(0);

    await repo.saveRegistro({
      schema_version: SCHEMA_VERSION,
      id_registro: "reg-1",
      id_perfil: "Estudante-7B-Sol",
      id_atividade: "atv-1",
      data_registro: "2026-11-27T21:00:00.000Z",
      paradigmas_utilizados: ["dua"],
      recursos_utilizados: ["lápis"],
      autonomia: 4,
      engajamento: 5,
      alcance_objetivo: 4,
      barreiras_observadas: [],
    });
    expect((await repo.getRegistro("reg-1"))?.autonomia).toBe(4);
    expect(
      await repo.listRegistros({ id_atividade: "atv-1" })
    ).toHaveLength(1);
    expect(await repo.listRegistros({ id_atividade: "outra" })).toHaveLength(0);

    // Stray .tmp files must be ignored when listing
    await fs.writeFile(path.join(dir, "baus", "stale.json.tmp"), "{broken");
    expect(await repo.listBaus()).toHaveLength(1);
  });

  it("rejects invalid schemas, path traversal, and Windows-unsafe IDs", async () => {
    await expect(
      repo.getBau("../segredo")
    ).rejects.toThrow();

    const windowsUnsafeIds = [
      "bau<1",
      "bau>1",
      "bau:1",
      'bau"1',
      "bau|1",
      "bau?1",
      "bau*1",
      "bau\x01ctrl",
      "bau\x1fctrl",
      "bau.",
      "bau ",
      "bau\t",
      "CON",
      "con",
      "PRN",
      "aux",
      "NUL",
      "COM1",
      "com9",
      "LPT1",
      "lpt9",
      "CON.txt",
      "nul.json",
      "LPT2.bak",
    ];
    for (const badId of windowsUnsafeIds) {
      await expect(repo.getBau(badId)).rejects.toThrow(/inválido/i);
    }

    // Safe IDs with non-reserved prefixes or valid middle dots remain allowed
    await expect(repo.getBau("CONSOLE")).resolves.toBeNull();
    await expect(repo.getBau("COM0")).resolves.toBeNull();
    await expect(repo.getBau("COM10")).resolves.toBeNull();
    await expect(repo.getBau("unidade.v2")).resolves.toBeNull();

    await expect(
      repo.savePerfil({
        schema_version: SCHEMA_VERSION,
        id_perfil: "",
        etapa: "7º ano",
        potencialidades: [],
        barreiras: [],
        comunicacao: [],
        metas_pei: [],
        acessibilidade: {
          tamanho_fonte: 14,
          entrelinha: 1.5,
          espaco_pictorico: false,
        },
      })
    ).rejects.toThrow();
  });
});
