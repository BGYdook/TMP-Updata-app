import assert from "node:assert/strict";
import crypto from "node:crypto";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(new URL("../electron/main.cjs", import.meta.url));
const { TmpUpdateManager } = require("../electron/tmp-update.cjs");
const baseUrl = "https://tlmplistoss.bgydook.cn";
const root = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), "tlmp-smoke-")));
const installPath = path.join(root, "TrucklineMP");
const content = new Map([
  ["/TrucklineMP/trucklineets.dll", Buffer.from("updated client")],
  ["/TrucklineMP/data/皮肤包.bin", Buffer.from("updated skin")],
]);
const files = [...content].map(([filePath, bytes], index) => ({
  type: 2,
  typeName: "欧卡",
  filePath,
  fileSize: bytes.length,
  md5: crypto.createHash(index === 0 ? "md5" : "sha256").update(bytes).digest("hex"),
  downloadUrl: index === 0 ? `${baseUrl}/files${filePath}` : "",
  updateTime: "2026-12-12 12:00:00",
}));
const requests = [];
const fetcher = async (input) => {
  const url = new URL(input);
  assert.equal(url.origin, baseUrl);
  requests.push(url.toString());
  if (url.pathname === "/api/tlmp/files") {
    return new Response(JSON.stringify({ code: 200, msg: "ok", data: files }));
  }
  const filePath = decodeURIComponent(url.pathname.replace(/^\/files/, ""));
  const file = files.find((entry) => entry.filePath === filePath);
  assert.ok(file, `Unexpected download request ${input}`);
  assert.equal(url.searchParams.get("v"), file.md5);
  return new Response(content.get(filePath));
};

try {
  await fsp.mkdir(installPath);
  await fsp.writeFile(path.join(installPath, "trucklineets.dll"), "old client");
  const emptyDirectory = path.join(root, "empty");
  await fsp.mkdir(emptyDirectory);
  const missingDirectory = path.join(root, "missing");
  const manager = new TmpUpdateManager({
    configPaths: [],
    tlmpInstallPaths: [missingDirectory, emptyDirectory, installPath],
    fetcher,
    backupRoot: path.join(root, "backups"),
  });

  const handlers = new Map();
  const sender = {
    isDestroyed: () => false,
    send() {},
    mainFrame: { url: "http://127.0.0.1:5173/" },
  };
  const event = { sender, senderFrame: sender.mainFrame };
  const electron = {
    app: {
      requestSingleInstanceLock: () => false,
      quit() {},
      on() {},
      getPath: () => root,
    },
    protocol: { registerSchemesAsPrivileged() {} },
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {
      async showOpenDialog(_window, options) {
        assert.match(options.title, /TrucklineMP/);
        return { canceled: false, filePaths: [installPath] };
      },
    },
  };
  const context = vm.createContext({
    require: (name) => name === "electron" ? electron : require(name),
    process, Buffer, URL, Response, console,
    testSender: sender,
    testManager: manager,
  });
  vm.runInContext(await fsp.readFile(new URL("../electron/main.cjs", import.meta.url), "utf8"), context);
  vm.runInContext(`
    mainWindow = { isDestroyed: () => false, isVisible: () => true, webContents: testSender };
    tmpUpdate = testManager;
  `, context);

  let bridge;
  let lastOptions;
  vm.runInNewContext(await fsp.readFile(new URL("../electron/preload.cjs", import.meta.url), "utf8"), {
    require: () => ({
      contextBridge: { exposeInMainWorld: (_name, api) => { bridge = api; } },
      ipcRenderer: {
        invoke(channel, options) {
          lastOptions = options;
          return handlers.get(channel)(event, options);
        },
      },
    }),
  });

  const detection = await bridge.detectInstallPath({ source: "tlmp" });
  assert.equal(detection.ok, true);
  assert.equal(detection.installPath, installPath);
  const missing = await new TmpUpdateManager({ tlmpInstallPaths: [missingDirectory, emptyDirectory] }).detectInstallPath("tlmp");
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.checked, [missingDirectory, emptyDirectory]);
  assert.equal(await fsp.stat(missingDirectory).catch(() => null), null);
  await fsp.mkdir(path.join(emptyDirectory, "data", "ui"), { recursive: true });
  const partial = await new TmpUpdateManager({ tlmpInstallPaths: [emptyDirectory] }).detectInstallPath("tlmp");
  assert.equal(partial.ok, true);
  assert.equal(partial.installPath, emptyDirectory);
  assert.match(detection.message, /TrucklineMP/);
  const chosen = await bridge.chooseInstallPath({ source: "tlmp" });
  assert.equal(chosen.ok, true, chosen.message);
  const scan = await bridge.scan({ source: "tlmp", installPath });
  assert.equal(scan.ok, true, scan.message);
  assert.equal(scan.files.find((file) => file.filePath === files[0].filePath).state, "outdated");
  assert.equal(scan.files.find((file) => file.filePath === files[1].filePath).state, "missing");

  const update = await bridge.update({ source: "tlmp", installPath, paths: files.map((file) => file.filePath) });
  assert.equal(update.ok, true, update.message);
  assert.equal(update.updated, 2);
  for (const file of files) {
    assert.deepEqual(await fsp.readFile(path.join(installPath, file.filePath.replace(/^\/TrucklineMP\//, ""))), content.get(file.filePath));
  }
  assert.equal(await fsp.stat(path.join(installPath, "TrucklineMP")).catch(() => null), null);
  assert.equal((await bridge.scan({ source: "tlmp", installPath })).files.every((file) => file.state === "current"), true);

  const largeSelection = await bridge.update({
    source: "tlmp",
    installPath,
    paths: Array.from({ length: 501 }, (_, index) => `/absent-${index}.bin`),
  });
  assert.equal(lastOptions.paths.length, 501);
  assert.equal(largeSelection.ok, true, largeSelection.message);

  const downloadCount = requests.filter((url) => new URL(url).pathname.startsWith("/files/")).length;
  const repaired = await bridge.update({ source: "tlmp", installPath, paths: [files[1].filePath], forceRepair: true });
  assert.equal(repaired.updated, 1, repaired.message);
  assert.equal(requests.filter((url) => new URL(url).pathname.startsWith("/files/")).length, downloadCount + 1);

  const backups = await bridge.listBackups(installPath);
  const backup = backups.backups.find((entry) => entry.filePath === files[0].filePath);
  assert.ok(backup);
  const restored = await bridge.restoreBackup({ source: "tlmp", installPath, id: backup.id });
  assert.equal(restored.ok, true, restored.message);
  assert.equal(await fsp.readFile(path.join(installPath, "trucklineets.dll"), "utf8"), "old client");
  assert.equal(await fsp.stat(path.join(installPath, "TrucklineMP")).catch(() => null), null);
  assert.equal((await bridge.diagnoseNetwork({ source: "tlmp" })).ok, true);

  const apiModule = { exports: {} };
  vm.runInNewContext(ts.transpileModule(
    await fsp.readFile(new URL("../src/lib/api.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText, {
    module: apiModule,
    exports: apiModule.exports,
    fetch: fetcher,
    URL, AbortSignal, AbortController, performance,
  });
  const api = apiModule.exports;
  assert.equal(api.manifestPath(baseUrl), "/api/tlmp/files");
  assert.equal(api.manifestPath(api.DEFAULT_API_BASE), "/api/tmp/files");
  assert.equal(api.manifestPath(api.HMP_API_BASE), "/api/hmp/files");
  assert.equal(api.localFilePath(baseUrl, files[1].filePath), "/data/皮肤包.bin");
  assert.equal(api.localFilePath(baseUrl, "/legacy.bin"), "/legacy.bin");
  assert.equal(api.localFilePath(api.DEFAULT_API_BASE, files[0].filePath), files[0].filePath);
  assert.throws(() => api.localFilePath(baseUrl, "/TrucklineMP/../outside.bin"), /不安全/);
  assert.equal((await api.fetchFiles(baseUrl)).length, 2);
  assert.equal((await api.selectFastestBaseUrl([baseUrl])).baseUrl, baseUrl);
  assert.equal(new URL(api.buildDownloadUrl(baseUrl, files[1])).searchParams.get("v"), files[1].md5);

  console.log("PASS: TLMP automatic detection, missing/partial installs, renderer API, preload/main IPC, directory selection, prefixed-path scan/download/repair/restore, MD5/SHA-256 verification, 501 selected paths and network diagnosis using isolated fixtures");
} finally {
  await fsp.rm(root, { recursive: true, force: true });
}
