import { describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { buildAllPackages } from "../../scripts/build-packages.mjs";
import {
  detectInstalledPlayers,
  ensureBuilt,
  installForPlayer,
  mergeMcpConfig,
} from "../../scripts/installer.mjs";

const VALID_ANTIGRAVITY_FIELDS = new Set([
  "name",
  "displayName",
  "version",
  "description",
  "logo",
  "suggestedPrompts",
  "author",
  "homepage",
  "repository",
  "disabled",
]);

describe("Packaging & Installer", () => {
  it("builds manifests for all 5 players plus pacote-web.zip", async () => {
    const rootDir = process.cwd();
    const summary = await buildAllPackages(rootDir);
    expect(summary.players).toEqual(
      expect.arrayContaining(["antigravity", "claude", "codex", "copilot", "gemini"])
    );

    const pacoteWebFiles = [
      "INSTRUCOES-PARA-COLAR.md",
      "GUIA-O-QUE-FAZER-E-NAO-FAZER.md",
      "BASE-PEDAGOGICA-E-PARADIGMAS.md",
      "MEU-CADERNO-INCLUSAO.md",
      "COMO-COMECAR-EM-3-PASSOS.md",
    ];
    for (const fileName of pacoteWebFiles) {
      await expect(
        fs.access(path.join(rootDir, "dist/pacote-web", fileName))
      ).resolves.toBeUndefined();
    }

    const zipPath = path.join(rootDir, "dist/pacote-web.zip");
    const zipBuffer = await fs.readFile(zipPath);
    const zip = await JSZip.loadAsync(zipBuffer);
    for (const fileName of pacoteWebFiles) {
      expect(zip.file(fileName)).not.toBeNull();
    }

    const instrucoes = await fs.readFile(
      path.join(rootDir, "dist/pacote-web/INSTRUCOES-PARA-COLAR.md"),
      "utf8"
    );
    expect(instrucoes).toContain("AcolhIA");
    expect(instrucoes).toMatch(/não substitui, em hipótese alguma/i);
    expect(instrucoes).toContain("MEU-CADERNO-INCLUSAO.md");
    expect(instrucoes).toContain("tutorial-guiado");
    expect(instrucoes).toContain("adaptar-atividade");

    // Antigravity manifest uses only valid top-level fields and exactly 3 suggestedPrompts
    const agyManifestPath = path.join(rootDir, "dist/players/antigravity/plugin.json");
    const agyManifest = JSON.parse(await fs.readFile(agyManifestPath, "utf-8")) as Record<
      string,
      unknown
    >;
    expect(agyManifest.name).toBe("acolhia");
    expect(String(agyManifest.displayName)).toContain("AcolhIA");
    for (const key of Object.keys(agyManifest)) {
      expect(VALID_ANTIGRAVITY_FIELDS.has(key)).toBe(true);
    }
    expect(Array.isArray(agyManifest.suggestedPrompts)).toBe(true);
    expect(agyManifest.suggestedPrompts).toHaveLength(3);
    await expect(
      fs.access(path.join(rootDir, "dist/players/antigravity/mcp_config.json"))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(rootDir, "dist/players/antigravity/rules/AGENTS.md"))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(rootDir, "dist/players/antigravity/skills/tutorial-guiado/SKILL.md"))
    ).resolves.toBeUndefined();

    // Claude, Codex, Copilot, Gemini outputs
    const claudeManifest = JSON.parse(
      await fs.readFile(path.join(rootDir, "dist/players/claude/.claude-plugin/plugin.json"), "utf-8")
    ) as Record<string, unknown>;
    expect(String(claudeManifest.license)).toMatch(/Noncommercial/i);
    expect(String(claudeManifest.license)).toMatch(/NC/);
    expect(String(claudeManifest.license)).not.toBe("MIT");
    await expect(
      fs.access(path.join(rootDir, "dist/players/antigravity/assets/logo.svg"))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(rootDir, "dist/players/claude/.mcp.json"))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(rootDir, "dist/players/codex/plugin.json"))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(rootDir, "dist/players/codex/mcp.json"))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(rootDir, "dist/players/copilot/mcp.json"))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(rootDir, "dist/players/copilot/.github/skills/adaptar-atividade/SKILL.md"))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(rootDir, "dist/players/gemini/plugin.json"))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(rootDir, "dist/players/gemini/mcp.json"))
    ).resolves.toBeUndefined();

    // Root-level standard Agent Plugin discovery manifests & portable .mcp.json
    const rootPlugin = JSON.parse(
      await fs.readFile(path.join(rootDir, "plugin.json"), "utf-8")
    ) as Record<string, unknown>;
    expect(rootPlugin.name).toBe("acolhia");
    expect(rootPlugin.logo).toBe("assets/logo.svg");
    for (const key of Object.keys(rootPlugin)) {
      expect(VALID_ANTIGRAVITY_FIELDS.has(key)).toBe(true);
    }

    const rootClaudePlugin = JSON.parse(
      await fs.readFile(path.join(rootDir, ".claude-plugin/plugin.json"), "utf-8")
    ) as Record<string, unknown>;
    expect(rootClaudePlugin.name).toBe("acolhia");
    expect(String(rootClaudePlugin.license)).toMatch(/Noncommercial/i);

    const rootMarketplace = JSON.parse(
      await fs.readFile(path.join(rootDir, ".claude-plugin/marketplace.json"), "utf-8")
    ) as { plugins: Array<{ name: string; source: string }> };
    expect(rootMarketplace.plugins[0]).toMatchObject({ name: "acolhia", source: "./" });

    const rootMcpRaw = await fs.readFile(path.join(rootDir, ".mcp.json"), "utf-8");
    expect(rootMcpRaw).toContain("${CLAUDE_PLUGIN_ROOT}/dist/mcp/stdio.js");
    expect(rootMcpRaw).not.toContain(rootDir);

    await expect(
      fs.access(path.join(rootDir, "skills/tutorial-guiado/SKILL.md"))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(rootDir, "rules/AGENTS.md"))
    ).resolves.toBeUndefined();
  });

  it("merges MCP config safely with .bak backup and aborts cleanly on malformed JSON", async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-inst-"));
    const cfg = path.join(tmp, "mcp_config.json");
    await fs.writeFile(
      cfg,
      JSON.stringify(
        {
          theme: "dark",
          mcpServers: { existing: { command: "echo" } },
        },
        null,
        2
      )
    );

    const res = await mergeMcpConfig(cfg, { command: "node", args: ["/abs/stdio.js"] });
    expect(res.changed).toBe(true);
    expect(res.backupPath).toMatch(/\.bak$/);
    const backupExists = await fs
      .access(res.backupPath!)
      .then(() => true)
      .catch(() => false);
    expect(backupExists).toBe(true);

    const parsed = JSON.parse(await fs.readFile(cfg, "utf-8"));
    expect(parsed.theme).toBe("dark");
    expect(parsed.mcpServers.existing).toEqual({ command: "echo" });
    expect(parsed.mcpServers.acolhia).toEqual({
      command: "node",
      args: ["/abs/stdio.js"],
    });

    // Creates parent directories cleanly when config does not exist yet
    const freshCfg = path.join(tmp, "nested", "dir", "mcp_config.json");
    const freshRes = await mergeMcpConfig(freshCfg, {
      command: "node",
      args: ["/abs/stdio.js"],
    });
    expect(freshRes.changed).toBe(true);
    expect(freshRes.backupPath).toBeUndefined();

    // Handles 0-byte / whitespace-only config files (e.g., Antigravity fresh install)
    const emptyCfg = path.join(tmp, "empty_mcp_config.json");
    await fs.writeFile(emptyCfg, "");
    const emptyRes = await mergeMcpConfig(emptyCfg, {
      command: "node",
      args: ["/abs/stdio.js"],
    });
    expect(emptyRes.changed).toBe(true);
    expect(emptyRes.backupPath).toMatch(/\.bak$/);
    const emptyParsed = JSON.parse(await fs.readFile(emptyCfg, "utf-8"));
    expect(emptyParsed.mcpServers.acolhia).toEqual({
      command: "node",
      args: ["/abs/stdio.js"],
    });

    const whitespaceCfg = path.join(tmp, "ws_mcp_config.json");
    await fs.writeFile(whitespaceCfg, "   \n\t  ");
    const wsRes = await mergeMcpConfig(whitespaceCfg, {
      command: "node",
      args: ["/abs/stdio.js"],
    });
    expect(wsRes.changed).toBe(true);
    expect(wsRes.backupPath).toMatch(/\.bak$/);

    // Aborts cleanly on malformed JSON without modifying the broken file or creating .bak
    const broken = path.join(tmp, "broken.json");
    await fs.writeFile(broken, "{ invalid json");
    await expect(mergeMcpConfig(broken, { command: "node", args: [] })).rejects.toThrow(
      /JSON/i
    );
    expect(await fs.readFile(broken, "utf-8")).toBe("{ invalid json");
    const tmpEntries = await fs.readdir(tmp);
    expect(tmpEntries.some((name) => name.startsWith("broken.json."))).toBe(false);
  });

  it("ships double-click installers and accessible Portuguese README", async () => {
    const rootDir = process.cwd();
    await expect(fs.access(path.join(rootDir, "instalar.bat"))).resolves.toBeUndefined();
    await expect(fs.access(path.join(rootDir, "instalar.command"))).resolves.toBeUndefined();
    await expect(fs.access(path.join(rootDir, "instalar.sh"))).resolves.toBeUndefined();
    await expect(fs.access(path.join(rootDir, "README.md"))).resolves.toBeUndefined();
    await expect(fs.access(path.join(rootDir, "CHANGELOG.md"))).resolves.toBeUndefined();
    await expect(fs.access(path.join(rootDir, "CONTRIBUTING.md"))).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(rootDir, ".github/pull_request_template.md"))
    ).resolves.toBeUndefined();
    await expect(fs.access(path.join(rootDir, "LICENSE"))).resolves.toBeUndefined();
    await expect(fs.access(path.join(rootDir, "assets/logo.svg"))).resolves.toBeUndefined();
    await expect(fs.access(path.join(rootDir, "assets/capa-video.png"))).resolves.toBeUndefined();

    const changelog = await fs.readFile(path.join(rootDir, "CHANGELOG.md"), "utf-8");
    expect(changelog).toContain("[1.0.0]");

    const contributing = await fs.readFile(path.join(rootDir, "CONTRIBUTING.md"), "utf-8");
    expect(contributing).toMatch(/LGPD/);
    expect(contributing).toMatch(/NÃO será aceito/i);

    const license = await fs.readFile(path.join(rootDir, "LICENSE"), "utf-8");
    expect(license).toMatch(/PolyForm Noncommercial/i);
    expect(license).toMatch(/CC BY-NC-SA 4\.0/i);
    expect(license).toMatch(/venda/i);

    const readme = await fs.readFile(path.join(rootDir, "README.md"), "utf-8");
    expect(readme).toContain("AcolhIA");
    expect(readme).toContain("v1.0.0");
    expect(readme).toContain("CHANGELOG.md");
    expect(readme).toContain("CONTRIBUTING.md");
    expect(readme).toContain("## Como contribuir");
    expect(readme).toContain("## Índice");
    expect(readme).toContain("https://youtu.be/rmwW-SHw1s4");
    expect(readme).toContain("assets/capa-video.png");
    expect(readme).toContain("https://buymeacoffee.com/rafaelhaguiar");
    expect(readme).toMatch(/não substitui, em hipótese alguma/i);
    expect(readme).toMatch(/profissional de educação inclusiva qualificado/i);
    expect(readme).toMatch(/plugin/i);

    const bat = await fs.readFile(path.join(rootDir, "instalar.bat"), "utf-8");
    const cmd = await fs.readFile(path.join(rootDir, "instalar.command"), "utf-8");
    const sh = await fs.readFile(path.join(rootDir, "instalar.sh"), "utf-8");
    expect(bat).toContain("LSS 20");
    expect(cmd).toContain("-lt 20");
    expect(sh).toContain("-lt 20");

    const shStat = await fs.stat(path.join(rootDir, "instalar.sh"));
    const cmdStat = await fs.stat(path.join(rootDir, "instalar.command"));
    expect(shStat.mode & 0o111).toBeGreaterThan(0);
    expect(cmdStat.mode & 0o111).toBeGreaterThan(0);
  });

  it("detects installed players across Linux, macOS, and Windows paths", async () => {
    const fakeHome = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-detect-"));
    await fs.mkdir(path.join(fakeHome, ".gemini", "config"), { recursive: true });
    await fs.writeFile(path.join(fakeHome, ".gemini", "settings.json"), "{}");
    await fs.mkdir(path.join(fakeHome, ".config", "Claude"), { recursive: true });
    await fs.mkdir(path.join(fakeHome, ".config", "Code", "User"), { recursive: true });

    const linuxPlayers = await detectInstalledPlayers({
      homeDir: fakeHome,
      env: {},
      platform: "linux",
    });
    expect(linuxPlayers.find((p) => p.id === "antigravity")?.detected).toBe(true);
    expect(linuxPlayers.find((p) => p.id === "claude-desktop")?.detected).toBe(true);
    expect(linuxPlayers.find((p) => p.id === "copilot")?.detected).toBe(true);
    expect(linuxPlayers.find((p) => p.id === "gemini-cli")?.detected).toBe(true);

    const winPlayers = await detectInstalledPlayers({
      homeDir: fakeHome,
      env: { APPDATA: path.join(fakeHome, "AppData", "Roaming") },
      platform: "win32",
    });
    expect(winPlayers.find((p) => p.id === "claude-desktop")?.configPath).toContain(
      path.join("Claude", "claude_desktop_config.json")
    );
  });

  it("writes process.execPath as MCP command in installForPlayer for GUI host portability", async () => {
    const rootDir = process.cwd();
    await buildAllPackages(rootDir);

    const fakeHome = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-install-execpath-"));
    const players = await detectInstalledPlayers({
      homeDir: fakeHome,
      env: {},
      platform: "darwin",
    });

    const claudeDesktop = players.find((p) => p.id === "claude-desktop")!;
    const antigravity = players.find((p) => p.id === "antigravity")!;
    const copilot = players.find((p) => p.id === "copilot")!;

    await installForPlayer(claudeDesktop, rootDir, fakeHome);
    await installForPlayer(antigravity, rootDir, fakeHome);
    await installForPlayer(copilot, rootDir, fakeHome);

    const expectedStdio = path.resolve(rootDir, "dist", "mcp", "stdio.js");

    const claudeCfg = JSON.parse(await fs.readFile(claudeDesktop.configPath, "utf8"));
    expect(claudeCfg.mcpServers.acolhia).toEqual({
      command: process.execPath,
      args: [expectedStdio],
    });

    const agyCfg = JSON.parse(await fs.readFile(antigravity.configPath, "utf8"));
    expect(agyCfg.mcpServers.acolhia).toEqual({
      command: process.execPath,
      args: [expectedStdio],
    });

    const copilotCfg = JSON.parse(await fs.readFile(copilot.configPath, "utf8"));
    expect(copilotCfg.servers.acolhia).toEqual({
      type: "stdio",
      command: process.execPath,
      args: [expectedStdio],
    });
  });

  it("invokes npm.cmd with shell: true on win32 and npm with shell: false on POSIX when building missing artifacts", async () => {
    const fakeRoot = await fs.mkdtemp(path.join(os.tmpdir(), "inclusao-win-cmd-"));
    const winCalls: Array<{ cmd: string; args: string[]; opts: Record<string, unknown> }> = [];

    await ensureBuilt(fakeRoot, {
      platform: "win32",
      execFileSyncFn: (cmd: string, args: string[], opts: Record<string, unknown>) => {
        winCalls.push({ cmd, args, opts });
      },
    });

    expect(winCalls).toHaveLength(2);
    expect(winCalls[0].cmd).toBe("npm.cmd");
    expect(winCalls[0].args).toEqual(["run", "build"]);
    expect(winCalls[0].opts.shell).toBe(true);
    expect(winCalls[1].cmd).toBe("npm.cmd");
    expect(winCalls[1].args).toEqual(["run", "pack:all"]);
    expect(winCalls[1].opts.shell).toBe(true);

    const posixCalls: Array<{ cmd: string; args: string[]; opts: Record<string, unknown> }> = [];
    await ensureBuilt(fakeRoot, {
      platform: "linux",
      execFileSyncFn: (cmd: string, args: string[], opts: Record<string, unknown>) => {
        posixCalls.push({ cmd, args, opts });
      },
    });

    expect(posixCalls).toHaveLength(2);
    expect(posixCalls[0].cmd).toBe("npm");
    expect(posixCalls[0].opts.shell).toBe(false);
  });
});
