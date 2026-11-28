import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { FileSystemRepository } from "../../src/storage/repository.js";
import { BausService } from "../../src/services/baus.js";
import { TurmasPerfisService } from "../../src/services/turmas-perfis.js";
import { AtividadesMensuracaoService } from "../../src/services/atividades-mensuracao.js";
import { BackupWebExporter } from "../../src/exporters/backup-web.js";
import { SCHEMA_VERSION } from "../../src/domain/types.js";

describe("BackupWebExporter", () => {
  let dirA: string;
  let dirB: string;

  beforeEach(async () => {
    dirA = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-bk-a-"));
    dirB = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-bk-b-"));
  });

  it("exports dated backup ZIP, restores cleanly into another machine, and exports MEU-CADERNO-INCLUSAO.md with measurement records", async () => {
    const repoA = new FileSystemRepository(dirA);
    const bausA = new BausService(repoA);
    const tpA = new TurmasPerfisService(repoA, bausA);
    const amA = new AtividadesMensuracaoService(repoA);
    const expA = new BackupWebExporter(repoA);

    const bau = await bausA.atualizarBau({
      nome: "Unidade A",
      adicionar_materiais: ["massinha"],
    });
    await tpA.salvarPerfil({
      id_perfil: "Estudante-Sol",
      etapa: "5º ano",
      barreiras: ["leitura"],
    });
    const turma = await tpA.salvarTurma({
      nome: "Unidade A - 5A",
      etapa: "5º ano",
      id_bau: bau.bau!.id_bau,
    });
    await tpA.vincularPerfisTurma({
      id_turma: turma.turma!.id_turma,
      adicionar_perfis: ["Estudante-Sol"],
    });
    const at = await amA.registrarAtividades({
      itens: [
        {
          id_perfil: "Estudante-Sol",
          titulo: "A1",
          objetivo_essencial: "Obj",
          paradigmas: ["dua"],
          recursos_validados: ["massinha"],
          conteudo_atividade: "P1",
          roteiro_aplicacao: {
            apresentacao: "A",
            mediacao_gradual: ["M"],
            respostas_alternativas: ["R"],
            sinais_atencao: ["S"],
          },
        },
      ],
    });
    await amA.registrarRetorno({
      id_perfil: "Estudante-Sol",
      id_atividade: at.atividades![0].id_atividade,
      autonomia: 4,
      engajamento: 5,
      alcance_objetivo: 4,
      barreiras_observadas: [],
    });

    const bk = await expA.exportarBackup();
    expect(bk.ok).toBe(true);
    expect(bk.arquivo_zip).toMatch(/backup-inclusao-\d{4}-\d{2}-\d{2}.*\.zip$/);
    expect(bk.resumo).toEqual({
      baus: 1,
      turmas: 1,
      perfis: 1,
      atividades: 1,
      registros: 1,
    });
    expect(bk.aviso_lgpd.toLowerCase()).toContain("whatsapp");
    expect(bk.aviso_lgpd.toLowerCase()).toContain("pendrive");

    const zipBuf = await fs.readFile(bk.arquivo_zip!);
    const zip = await JSZip.loadAsync(zipBuf);
    const manifestRaw = await zip.file("manifest.json")?.async("string");
    expect(manifestRaw).toBeDefined();
    const manifest = JSON.parse(manifestRaw!);
    expect(manifest.schema_version).toBe(SCHEMA_VERSION);
    expect(manifest.app).toBe("inclusao-pedagogica");
    expect(typeof manifest.criado_em).toBe("string");

    const web = await expA.exportarPacoteWeb();
    expect(web.ok).toBe(true);
    expect(web.resumo).toEqual({
      baus: 1,
      turmas: 1,
      perfis: 1,
      registros: 1,
    });
    const md = await fs.readFile(web.arquivo_md!, "utf-8");
    expect(md).toContain("# MEU-CADERNO-INCLUSAO");
    expect(md).toContain("Meus Baús Pedagógicos");
    expect(md).toContain("Minhas Turmas");
    expect(md).toContain("Perfis de Estudantes");
    expect(md).toContain("Registros de Mensuração");
    expect(md).toContain("Unidade A");
    expect(md).toContain("Estudante-Sol");
    expect(md).toContain("Autonomia: 4/5");
    expect(md).toContain("Engajamento: 5/5");
    expect(md).toContain("Alcance: 4/5");

    const repoB = new FileSystemRepository(dirB);
    const expB = new BackupWebExporter(repoB);
    const rest = await expB.restaurarBackup(bk.arquivo_zip!);
    expect(rest.ok).toBe(true);
    expect(rest.backup_preventivo).toBeUndefined();
    expect(rest.restaurado).toEqual({
      baus: 1,
      turmas: 1,
      perfis: 1,
      atividades: 1,
      registros: 1,
    });
    expect(
      await new TurmasPerfisService(repoB, new BausService(repoB)).listarPerfis()
    ).toHaveLength(1);
  });

  it("rejects corrupted or PII-tainted backup ZIP without touching existing data", async () => {
    const repo = new FileSystemRepository(dirA);
    const baus = new BausService(repo);
    await baus.atualizarBau({
      nome: "Unidade Segura",
      adicionar_materiais: ["giz"],
    });
    const exp = new BackupWebExporter(repo);

    const badZipPath = path.join(dirB, "corrompido.zip");
    await fs.writeFile(badZipPath, "nao e um zip");
    expect((await exp.restaurarBackup(badZipPath)).ok).toBe(false);

    const piiZip = new JSZip();
    piiZip.file(
      "manifest.json",
      JSON.stringify({ schema_version: "1.0.0", app: "inclusao-pedagogica" })
    );
    piiZip.file(
      "perfis/p1.json",
      JSON.stringify({
        schema_version: "1.0.0",
        id_perfil: "Estudante-1",
        etapa: "5º ano",
        barreiras: ["CPF 123.456.789-00"],
      })
    );
    const piiZipPath = path.join(dirB, "pii.zip");
    await fs.writeFile(
      piiZipPath,
      await piiZip.generateAsync({ type: "nodebuffer" })
    );

    const rPii = await exp.restaurarBackup(piiZipPath);
    expect(rPii.ok).toBe(false);
    expect((await baus.listarBaus()).baus[0].nome).toBe("Unidade Segura");
    expect(await repo.listPerfis()).toHaveLength(0);
    expect(await fs.readdir(repo.backupsDir)).toHaveLength(0);
  });

  it("blocks exportarBackup and exportarPacoteWeb if stored data contains LGPD hard blocks", async () => {
    const repo = new FileSystemRepository(dirA);
    await repo.savePerfil({
      schema_version: SCHEMA_VERSION,
      id_perfil: "Estudante-Teste",
      etapa: "6º ano",
      potencialidades: [],
      barreiras: ["Contato: (11) 99999-8888"],
      comunicacao: [],
      metas_pei: [],
      acessibilidade: {
        tamanho_fonte: 14,
        entrelinha: 1.5,
        espaco_pictorico: false,
      },
    });
    const exp = new BackupWebExporter(repo);

    const bkRes = await exp.exportarBackup();
    expect(bkRes.ok).toBe(false);
    expect(bkRes.arquivo_zip).toBeUndefined();
    expect(await fs.readdir(repo.backupsDir)).toHaveLength(0);

    const webRes = await exp.exportarPacoteWeb();
    expect(webRes.ok).toBe(false);
    expect(webRes.arquivo_md).toBeUndefined();
    expect(await fs.readdir(repo.exportacoesDir)).toHaveLength(0);
  });

  it("allows confirmed pedagogical proper names during exportarBackup and exportarPacoteWeb", async () => {
    const repo = new FileSystemRepository(dirA);
    const tp = new TurmasPerfisService(repo, new BausService(repo));
    await tp.salvarPerfil({
      id_perfil: "Estudante-Lua",
      etapa: "7º ano",
      potencialidades: ["interessa-se por obras de Machado de Assis"],
      confirmar_sem_dados_pessoais: true,
    });

    const exp = new BackupWebExporter(repo);
    const bk = await exp.exportarBackup();
    expect(bk.ok).toBe(true);

    const web = await exp.exportarPacoteWeb();
    expect(web.ok).toBe(true);
    const md = await fs.readFile(web.arquivo_md!, "utf-8");
    expect(md).toContain("Machado de Assis");
  });

  it("rejects path traversal, backslashes, leading slash, unexpected dirs, invalid manifest, and invalid Zod schemas in memory", async () => {
    const repo = new FileSystemRepository(dirA);
    const baus = new BausService(repo);
    await baus.atualizarBau({
      nome: "Unidade Intacta",
      adicionar_materiais: ["caderno"],
    });
    const exp = new BackupWebExporter(repo);

    const buildZip = async (
      entries: Record<string, string>
    ): Promise<string> => {
      const zip = new JSZip();
      for (const [k, v] of Object.entries(entries)) {
        zip.file(k, v);
      }
      const p = path.join(dirB, `test-${Math.random().toString(36).slice(2)}.zip`);
      await fs.writeFile(p, await zip.generateAsync({ type: "nodebuffer" }));
      return p;
    };

    const validManifest = JSON.stringify({
      schema_version: SCHEMA_VERSION,
      app: "inclusao-pedagogica",
    });

    const traversalZip = await buildZip({
      "manifest.json": validManifest,
      "../fora.json": "{}",
    });
    expect((await exp.restaurarBackup(traversalZip)).ok).toBe(false);

    const backslashZip = await buildZip({
      "manifest.json": validManifest,
      "baus\\b1.json": "{}",
    });
    expect((await exp.restaurarBackup(backslashZip)).ok).toBe(false);

    const absZip = await buildZip({
      "manifest.json": validManifest,
      "/baus/b1.json": "{}",
    });
    expect((await exp.restaurarBackup(absZip)).ok).toBe(false);

    const unexpectedDirZip = await buildZip({
      "manifest.json": validManifest,
      "outro/arquivo.json": "{}",
    });
    expect((await exp.restaurarBackup(unexpectedDirZip)).ok).toBe(false);

    const wrongManifestZip = await buildZip({
      "manifest.json": JSON.stringify({
        schema_version: "99.0.0",
        app: "outro-app",
      }),
    });
    expect((await exp.restaurarBackup(wrongManifestZip)).ok).toBe(false);

    const badSchemaZip = await buildZip({
      "manifest.json": validManifest,
      "perfis/p1.json": JSON.stringify({
        schema_version: SCHEMA_VERSION,
        id_perfil: "",
      }),
    });
    expect((await exp.restaurarBackup(badSchemaZip)).ok).toBe(false);

    expect((await baus.listarBaus()).baus).toHaveLength(1);
    expect((await baus.listarBaus()).baus[0].nome).toBe("Unidade Intacta");
    expect(await fs.readdir(repo.backupsDir)).toHaveLength(0);
  });

  it("rejects Windows-unsafe IDs in memory during restore before clearing local files", async () => {
    const repo = new FileSystemRepository(dirA);
    const baus = new BausService(repo);
    await baus.atualizarBau({
      nome: "Unidade Local Preservada",
      adicionar_materiais: ["caderno"],
    });
    const exp = new BackupWebExporter(repo);

    const validManifest = JSON.stringify({
      schema_version: SCHEMA_VERSION,
      app: "inclusao-pedagogica",
    });

    const unsafeIds = [
      "bau:invalido",
      "bau*curinga",
      "bau\x07ctrl",
      "bau.",
      "bau ",
      "CON",
      "con.txt",
      "LPT1",
      "com9.json",
    ];

    for (const unsafeId of unsafeIds) {
      const zip = new JSZip();
      zip.file("manifest.json", validManifest);
      zip.file(
        "baus/item.json",
        JSON.stringify({
          schema_version: SCHEMA_VERSION,
          id_bau: unsafeId,
          nome: "Unidade Externa",
          materiais: [],
          impressao: "sem_impressora",
          tecnologia: [],
          ta_srm: [],
          historico: [],
        })
      );
      const zipPath = path.join(dirB, `unsafe-${Math.random().toString(36).slice(2)}.zip`);
      await fs.writeFile(zipPath, await zip.generateAsync({ type: "nodebuffer" }));

      const res = await exp.restaurarBackup(zipPath);
      expect(res.ok).toBe(false);
      expect(res.erro).toBeTruthy();
    }

    const listed = await baus.listarBaus();
    expect(listed.baus).toHaveLength(1);
    expect(listed.baus[0].nome).toBe("Unidade Local Preservada");
    expect(await fs.readdir(repo.backupsDir)).toHaveLength(0);
  });

  it("creates preventive backup of existing data and removes stale files on restore", async () => {
    const repoA = new FileSystemRepository(dirA);
    const bausA = new BausService(repoA);
    await bausA.atualizarBau({
      nome: "Unidade Backup",
      adicionar_materiais: ["lousa"],
    });
    const expA = new BackupWebExporter(repoA);
    const bk = await expA.exportarBackup();
    expect(bk.ok).toBe(true);

    const repoB = new FileSystemRepository(dirB);
    const bausB = new BausService(repoB);
    const tpB = new TurmasPerfisService(repoB, bausB);
    await bausB.atualizarBau({
      nome: "Unidade Antiga",
      adicionar_materiais: ["giz"],
    });
    await tpB.salvarPerfil({
      id_perfil: "Estudante-Stale",
      etapa: "3º ano",
    });

    const expB = new BackupWebExporter(repoB);
    const rest = await expB.restaurarBackup(bk.arquivo_zip!);
    expect(rest.ok).toBe(true);
    expect(rest.backup_preventivo).toBeDefined();
    expect(rest.backup_preventivo).toMatch(/\.zip$/);

    const prevStat = await fs.stat(rest.backup_preventivo!);
    expect(prevStat.isFile()).toBe(true);

    const bausRestored = await bausB.listarBaus();
    expect(bausRestored.baus).toHaveLength(1);
    expect(bausRestored.baus[0].nome).toBe("Unidade Backup");
    expect(await repoB.listPerfis()).toHaveLength(0);
  });
});
