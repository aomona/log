import { spawn } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  watch,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const mirroredDirs = ["build", "pages", "public", "src"];
const mirroredRootFiles = new Set([
  "package.json",
  "tsconfig.json",
  "vite.config.ts",
  "void.config.ts",
]);

function readStat(target) {
  try {
    return lstatSync(target);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

function filesEqual(first, second) {
  const firstStat = readStat(first);
  const secondStat = readStat(second);
  if (!firstStat?.isFile() || !secondStat?.isFile()) return false;
  if (firstStat.size !== secondStat.size) return false;
  return readFileSync(first).equals(readFileSync(second));
}

function copyIfChanged(source, destination) {
  if (filesEqual(source, destination)) return;
  mkdirSync(path.dirname(destination), { recursive: true });
  copyFileSync(source, destination);
}

function syncPath(source, destination, { onRemoved, preservedEntries } = {}) {
  const sourceStat = readStat(source);
  if (!sourceStat) {
    rmSync(destination, { recursive: true, force: true });
    onRemoved?.();
    return;
  }

  if (sourceStat.isDirectory()) {
    mkdirSync(destination, { recursive: true });
    const sourceEntries = new Set(readdirSync(source).filter((entry) => entry !== ".DS_Store"));
    for (const existing of readdirSync(destination)) {
      if (!sourceEntries.has(existing) && !preservedEntries?.has(existing)) {
        rmSync(path.join(destination, existing), { recursive: true, force: true });
      }
    }
    for (const entry of sourceEntries) {
      syncPath(path.join(source, entry), path.join(destination, entry));
    }
    return;
  }

  if (sourceStat.isFile()) {
    const destStat = readStat(destination);
    if (destStat?.isDirectory()) rmSync(destination, { recursive: true, force: true });
    copyIfChanged(source, destination);
  }
}

function isFixtureArticle(relativePath) {
  return (
    relativePath.endsWith(".dev.md") &&
    !relativePath.includes(path.sep) &&
    !relativePath.includes("/")
  );
}

export function createFixtureWorkspace(project, fixtureProject) {
  for (const dir of mirroredDirs) {
    const source = path.join(project, dir);
    if (existsSync(source)) {
      cpSync(source, path.join(fixtureProject, dir), { recursive: true });
    }
  }

  for (const file of mirroredRootFiles) {
    const source = path.join(project, file);
    if (existsSync(source)) {
      copyFileSync(source, path.join(fixtureProject, file));
    }
  }

  const nodeModules = existsSync(path.join(project, "node_modules"))
    ? path.join(project, "node_modules")
    : path.resolve(project, "../../node_modules");
  if (existsSync(nodeModules)) {
    symlinkSync(nodeModules, path.join(fixtureProject, "node_modules"), "dir");
  }

  const fixturesDir = path.join(project, "fixtures/articles");
  if (!existsSync(fixturesDir)) return;

  const targetArticlesDir = path.join(fixtureProject, "pages/articles");
  mkdirSync(targetArticlesDir, { recursive: true });

  for (const entry of readdirSync(fixturesDir)) {
    if (!isFixtureArticle(entry)) continue;
    const destination = path.join(targetArticlesDir, entry);
    if (existsSync(destination)) {
      throw new Error(`Fixture would overwrite a page: fixtures/articles/${entry}`);
    }
    copyFileSync(path.join(fixturesDir, entry), destination);
  }
}

export function watchFixtureWorkspace(project, fixtureProject, { debounceMs = 20 } = {}) {
  const watchers = [];
  const pending = new Map();

  function schedule(key, action) {
    const existing = pending.get(key);
    if (existing) clearTimeout(existing);
    pending.set(
      key,
      setTimeout(() => {
        pending.delete(key);
        action();
      }, debounceMs),
    );
  }

  function fixtureEntries() {
    const fixturesDir = path.join(project, "fixtures/articles");
    if (!existsSync(fixturesDir)) return new Set();
    return new Set(readdirSync(fixturesDir).filter(isFixtureArticle));
  }

  function syncMirrored(relativePath) {
    const source = path.join(project, relativePath);
    const destination = path.join(fixtureProject, relativePath);
    const articlesDir = path.join("pages", "articles");
    const fixturePrefix = `${articlesDir}${path.sep}`;
    syncPath(source, destination, {
      preservedEntries: relativePath === articlesDir ? fixtureEntries() : undefined,
      onRemoved: () => {
        if (!relativePath.startsWith(fixturePrefix)) return;
        const article = relativePath.slice(fixturePrefix.length);
        if (!isFixtureArticle(article)) return;
        const fixtureSource = path.join(project, "fixtures/articles", article);
        if (existsSync(fixtureSource)) copyIfChanged(fixtureSource, destination);
      },
    });
  }

  function syncFixture(article) {
    if (!isFixtureArticle(article)) return;
    const realPage = path.join(project, "pages/articles", article);
    if (existsSync(realPage)) {
      console.error(`Fixture would overwrite a page: fixtures/articles/${article}`);
      return;
    }
    const source = path.join(project, "fixtures/articles", article);
    const destination = path.join(fixtureProject, "pages/articles", article);
    syncPath(source, destination);
  }

  for (const dir of mirroredDirs) {
    const dirPath = path.join(project, dir);
    if (!existsSync(dirPath)) continue;
    watchers.push(
      watch(dirPath, { recursive: true }, (_eventType, filename) => {
        if (!filename) return;
        const name = String(filename);
        if (path.basename(name) === ".DS_Store") return;
        const relativePath = path.join(dir, name);
        schedule(relativePath, () => syncMirrored(relativePath));
      }),
    );
  }

  watchers.push(
    watch(project, (_eventType, filename) => {
      if (!filename) return;
      const name = String(filename);
      if (!mirroredRootFiles.has(name)) return;
      schedule(name, () => syncMirrored(name));
    }),
  );

  const fixturesDir = path.join(project, "fixtures/articles");
  if (existsSync(fixturesDir)) {
    watchers.push(
      watch(fixturesDir, (_eventType, filename) => {
        if (!filename) return;
        const name = String(filename);
        if (!isFixtureArticle(name)) return;
        schedule(`fixture:${name}`, () => syncFixture(name));
      }),
    );
  }

  return () => {
    for (const timer of pending.values()) clearTimeout(timer);
    pending.clear();
    for (const watcher of watchers) watcher.close();
  };
}

function main() {
  const project = realpathSync(process.cwd());
  const fixtureProject = mkdtempSync(path.join(tmpdir(), "log-fixtures."));
  let stopWatching = () => {};
  let cleanedUp = false;

  function cleanup() {
    if (cleanedUp) return;
    cleanedUp = true;
    stopWatching();
    rmSync(fixtureProject, { recursive: true, force: true });
  }

  try {
    createFixtureWorkspace(project, fixtureProject);
    stopWatching = watchFixtureWorkspace(project, fixtureProject);
  } catch (error) {
    cleanup();
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  const vpBin = existsSync(path.join(project, "node_modules/.bin/vp"))
    ? path.join(project, "node_modules/.bin/vp")
    : path.resolve(project, "../../node_modules/.bin/vp");
  const child = spawn(vpBin, ["dev", ...process.argv.slice(2)], {
    cwd: fixtureProject,
    stdio: "inherit",
  });

  const forwardSignal = (signal) => {
    if (!child.killed) child.kill(signal);
  };
  process.on("SIGINT", forwardSignal);
  process.on("SIGTERM", forwardSignal);

  child.on("error", (error) => {
    cleanup();
    console.error(error);
    process.exit(1);
  });

  child.on("exit", (code, signal) => {
    process.off("SIGINT", forwardSignal);
    process.off("SIGTERM", forwardSignal);
    cleanup();
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 0);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main();
}
