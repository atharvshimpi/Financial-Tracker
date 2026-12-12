import Constants from "expo-constants";
import * as Updates from "expo-updates";

const DEFAULT_RELEASE_REPO = "atharvshimpi/Financial-Tracker";
const CHECK_TIMEOUT_MS = 8_000;

function getConfiguredRepo(): string {
  const configured = Constants.expoConfig?.extra?.releaseRepo;
  return typeof configured === "string" &&
    /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(configured.trim())
    ? configured.trim()
    : DEFAULT_RELEASE_REPO;
}

function getLatestReleaseUrl(): string {
  return `https://api.github.com/repos/${getConfiguredRepo()}/releases/latest`;
}

export function getReleasesPageUrl(): string {
  return `https://github.com/${getConfiguredRepo()}/releases`;
}

export type AppBuildInfo = {
  appName: string;
  version: string;
  buildNumber: string | null;
  runtimeVersion: string;
  channel: string | null;
  updateSource: "ota" | "embedded" | "dev";
  updateIdShort: string | null;
  updatedAt: Date | null;
};

export function getAppBuildInfo(): AppBuildInfo {
  const version = Constants.expoConfig?.version ?? "1.0.0";
  const versionCode = Constants.expoConfig?.android?.versionCode;
  const updateSource: AppBuildInfo["updateSource"] =
    __DEV__ || !Updates.isEnabled
      ? "dev"
      : Updates.isEmbeddedLaunch
        ? "embedded"
        : "ota";

  return {
    appName: Constants.expoConfig?.name ?? "Financial Tracker",
    version,
    buildNumber: versionCode != null ? String(versionCode) : null,
    runtimeVersion: Updates.runtimeVersion ?? version,
    channel: Updates.channel ?? null,
    updateSource,
    updateIdShort: Updates.updateId ? Updates.updateId.slice(0, 8) : null,
    updatedAt: Updates.createdAt ?? null,
  };
}

export type AppUpdateInfo =
  | { kind: "ota" }
  | {
      kind: "native";
      latestVersion: string;
      releaseNotes: string;
      downloadUrl: string;
    };

export function isNewerVersion(latest: string, current: string): boolean {
  const parse = (v: string): number[] => {
    const clean = v.trim().replace(/^v/i, "").split("-")[0];
    const parts = clean.split(".").slice(0, 3).map((p) => Number(p) || 0);
    while (parts.length < 3) parts.push(0);
    return parts;
  };

  const a = parse(latest);
  const b = parse(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

function isSafeDownloadUrl(url: string): boolean {
  return (
    url.startsWith("https://github.com/") ||
    url.startsWith("https://objects.githubusercontent.com/")
  );
}

type GitHubReleaseResponse = {
  tag_name?: unknown;
  body?: unknown;
  html_url?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: {
    name?: unknown;
    browser_download_url?: unknown;
  }[];
};

async function checkGitHubRelease(): Promise<AppUpdateInfo | null> {
  const releaseUrl = getLatestReleaseUrl();
  if (!releaseUrl) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);

  try {
    const res = await fetch(releaseUrl, {
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const data = (await res.json()) as GitHubReleaseResponse;
    if (data.draft || data.prerelease || typeof data.tag_name !== "string") {
      return null;
    }

    const currentVersion = Constants.expoConfig?.version ?? "1.0.0";
    if (!isNewerVersion(data.tag_name, currentVersion)) {
      return null;
    }

    const apkAsset = Array.isArray(data.assets)
      ? data.assets.find(
          (a) =>
            typeof a.name === "string" &&
            a.name.toLowerCase().endsWith(".apk") &&
            typeof a.browser_download_url === "string" &&
            isSafeDownloadUrl(a.browser_download_url)
        )
      : undefined;

    const downloadUrl =
      typeof apkAsset?.browser_download_url === "string"
        ? apkAsset.browser_download_url
        : typeof data.html_url === "string" && isSafeDownloadUrl(data.html_url)
          ? data.html_url
          : null;

    if (!downloadUrl) return null;

    const latestVersion = data.tag_name.trim().replace(/^v/i, "");
    const rawBody = typeof data.body === "string" ? data.body.trim() : "";
    const releaseNotes =
      rawBody.length > 400 ? `${rawBody.slice(0, 397)}...` : rawBody;

    return {
      kind: "native",
      latestVersion,
      releaseNotes,
      downloadUrl,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function checkOtaUpdate(): Promise<AppUpdateInfo | null> {
  if (__DEV__ || !Updates.isEnabled) return null;
  try {
    const result = await Updates.checkForUpdateAsync();
    return result.isAvailable ? { kind: "ota" } : null;
  } catch {
    return null;
  }
}

export async function checkForAppUpdate(): Promise<AppUpdateInfo | null> {
  const nativeUpdate = await checkGitHubRelease();
  if (nativeUpdate) return nativeUpdate;
  return checkOtaUpdate();
}

export async function applyOtaUpdate(): Promise<void> {
  await Updates.fetchUpdateAsync();
  await Updates.reloadAsync();
}
