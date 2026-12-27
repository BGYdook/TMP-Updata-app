import type { TmpApiResponse, TmpFile } from "../types";

export const DEFAULT_API_BASE = "https://tmplistoss.bgydook.cn";
export const BACKUP_API_BASE = "https://tmplistoss.lvyevtc.cn";
export const HMP_API_BASE = "https://hmplistoss.bgydook.cn";
export const TLMP_API_BASE = "https://tlmplistoss.bgydook.cn";

export type ApiSource = "tmp" | "hmp" | "tlmp";

export const API_SOURCES = {
  tmp: {
    baseUrl: DEFAULT_API_BASE,
    baseUrls: [DEFAULT_API_BASE, BACKUP_API_BASE],
    clientName: "TruckersMP",
    label: "TMP（TruckersMP）",
    eyebrow: "TRUCKERSMP CLIENT",
  },
  hmp: {
    baseUrl: HMP_API_BASE,
    baseUrls: [HMP_API_BASE],
    clientName: "HaulMP",
    label: "HMP（HaulMP）",
    eyebrow: "HAULMP PLUGINS",
  },
  tlmp: {
    baseUrl: TLMP_API_BASE,
    baseUrls: [TLMP_API_BASE],
    clientName: "TrucklineMP",
    label: "TLMP（TrucklineMP）",
    eyebrow: "TRUCKLINEMP CLIENT",
  },
};

export function manifestPath(baseUrl: string): string {
  const hostname = new URL(`${normalizeBaseUrl(baseUrl)}/`).hostname.toLowerCase();
  if (hostname === "tlmplistoss.bgydook.cn") return "/api/tlmp/files";
  return hostname === "hmplistoss.bgydook.cn" ? "/api/hmp/files" : "/api/tmp/files";
}

export function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

export async function fetchFiles(
  baseUrl: string,
  signal?: AbortSignal,
): Promise<TmpFile[]> {
  const base = normalizeBaseUrl(baseUrl);
  if (!/^https?:\/\//i.test(base)) {
    throw new Error("接口地址必须以 http:// 或 https:// 开头");
  }

  const response = await fetch(`${base}${manifestPath(base)}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
      : AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error("请求过于频繁，请稍后再试");
    }
    if (response.status === 403) {
      throw new Error("当前 IP 受到访问限制");
    }
    throw new Error(`文件清单请求失败（HTTP ${response.status}）`);
  }

  const payload = (await response.json()) as TmpApiResponse;
  if (payload.code !== 200 || !Array.isArray(payload.data)) {
    throw new Error(payload.msg || "接口返回了无效的文件清单");
  }

  return deduplicateFiles(payload.data);
}

export async function selectFastestTmpBaseUrl(
  baseUrls: string[] = [DEFAULT_API_BASE, BACKUP_API_BASE],
): Promise<{ baseUrl: string; sourceName: string; latencyMs: number }> {
  const controllers = baseUrls.map(() => new AbortController());
  try {
    return await Promise.any(
      baseUrls.map(async (baseUrl, index) => {
        const startedAt = performance.now();
        const files = await fetchFiles(baseUrl, controllers[index].signal);
        if (!files.length) throw new Error("文件清单为空");
        return {
          baseUrl: normalizeBaseUrl(baseUrl),
          sourceName: index === 0 ? "主源" : "备用源",
          latencyMs: Math.round(performance.now() - startedAt),
        };
      }),
    );
  } finally {
    controllers.forEach((controller) => controller.abort());
  }
}

export const fetchTmpFiles = fetchFiles;
export const selectFastestBaseUrl = selectFastestTmpBaseUrl;

function deduplicateFiles(files: TmpFile[]): TmpFile[] {
  const unique = new Map<string, TmpFile>();
  for (const file of files) {
    if (
      file &&
      typeof file.filePath === "string" &&
      /^[a-f0-9]{32}(?:[a-f0-9]{32})?$/i.test(String(file.md5 || "")) &&
      Number.isFinite(file.fileSize)
    ) {
      unique.set(normalizeRemotePath(file.filePath), file);
    }
  }
  return [...unique.values()].sort((a, b) =>
    a.filePath.localeCompare(b.filePath),
  );
}

export function normalizeRemotePath(filePath: string): string {
  const parts = filePath.replaceAll("\\", "/").split("/").filter(Boolean);
  if (parts.some((part) => part === "." || part === "..")) {
    throw new Error(`不安全的文件路径：${filePath}`);
  }
  return parts.join("/");
}

export function localFilePath(baseUrl: string, filePath: string): string {
  const parts = normalizeRemotePath(filePath).split("/");
  if (manifestPath(baseUrl) === "/api/tlmp/files" && parts[0].toLowerCase() === "trucklinemp") {
    parts.shift();
  }
  return `/${parts.join("/")}`;
}

export function buildDownloadUrl(baseUrl: string, file: TmpFile): string {
  const base = normalizeBaseUrl(baseUrl);
  let url: URL;

  if (file.downloadUrl?.trim()) {
    url = new URL(file.downloadUrl, `${base}/`);
  } else {
    const encodedPath = normalizeRemotePath(file.filePath)
      .split("/")
      .map(encodeURIComponent)
      .join("/");
    url = new URL(`/files/${encodedPath}`, `${base}/`);
  }

  // Mirror services use the manifest checksum as the cache-busting version parameter.
  if (!url.searchParams.get("v")) {
    url.searchParams.set("v", file.md5);
  }
  return url.toString();
}
