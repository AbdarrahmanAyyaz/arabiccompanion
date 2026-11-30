import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reportPushProject } from "./push-project-report.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const flags = new Set(process.argv.slice(2));

function run(command, args, { capture = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(" ")} failed.`);
  return capture ? result.stdout : "";
}

const git = (...args) => run("git", args, { capture: true });

function requireCleanCommit(expected) {
  if (
    git("rev-parse", "HEAD").trim() !== expected ||
    git("status", "--porcelain").length
  ) {
    throw new Error(
      "The checkout must be clean and match the commit to push. Check the branch and working changes, then retry.",
    );
  }
}

function checkGit() {
  const branch = git("branch", "--show-current").trim();
  const head = git("rev-parse", "HEAD").trim();
  const committed = flags.has("--committed");
  console.log(
    `Checking ${committed ? "commit" : "working tree"} ${head.slice(0, 7)} on ${branch || "detached HEAD"}.`,
  );
  if (committed)
    requireCleanCommit(process.env.ARABIC_COMPANION_PUSH_HEAD || head);

  const refs = git(
    "for-each-ref",
    "--format=%(refname)",
    "refs/remotes/origin/main",
    "refs/heads/main",
  )
    .trim()
    .split("\n");
  const baseRef = refs.includes("refs/remotes/origin/main")
    ? "refs/remotes/origin/main"
    : refs[0];
  const base = baseRef ? git("merge-base", "HEAD", baseRef).trim() : "HEAD";
  run("git", ["diff", "--check", base, ...(committed ? ["HEAD"] : [])]);
  run("git", ["diff", "--cached", "--check"]);

  const ignored = git(
    "ls-files",
    "--cached",
    "--ignored",
    "--exclude-from=.gitignore",
    "-z",
  )
    .split("\0")
    .filter(Boolean);
  if (ignored.length) {
    throw new Error(
      `Git tracks paths excluded by this project’s .gitignore:\n${ignored.join("\n")}`,
    );
  }
  console.log("Git diff and ignored-file checks passed.");

  const remote = process.env.ARABIC_COMPANION_PUSH_BASE;
  const remoteBase =
    committed &&
    remote?.length === head.length &&
    /^[a-f0-9]+$/u.test(remote) &&
    spawnSync("git", ["merge-base", "--is-ancestor", remote, head], {
      cwd: root,
      stdio: "ignore",
    }).status === 0
      ? remote
      : null;
  const changedPaths = git(
    "diff",
    "--name-only",
    "--no-renames",
    "-z",
    remoteBase ?? base,
    ...(committed ? [head] : []),
  );
  const untracked = committed
    ? ""
    : git("ls-files", "--others", "--exclude-standard", "-z");
  return {
    head,
    changedPaths: new Set(
      (changedPaths + untracked).split("\0").filter(Boolean),
    ),
    changeScope: remoteBase ? "in this push" : "since the branch point",
  };
}

function buildApp(mode) {
  const vite = path.join(root, "node_modules/vite/bin/vite.js");
  if (!existsSync(vite))
    throw new Error(
      "Install dependencies with pnpm install --frozen-lockfile before checking the build.",
    );
  const output = mkdtempSync(path.join(tmpdir(), "arabic-companion-build-"));
  try {
    run(process.execPath, [
      vite,
      "build",
      "--mode",
      mode,
      "--outDir",
      output,
      "--emptyOutDir",
      "--logLevel",
      "warn",
    ]);
    console.log(
      mode === "student" ? "Student build passed." : "Production build passed.",
    );
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
}

function checkTests() {
  const directory = path.join(root, "tests");
  const files = readdirSync(directory)
    .filter((file) => file.endsWith(".test.mjs"))
    .sort()
    .map((file) => path.join(directory, file));
  run(process.execPath, ["--test", ...files]);
}

try {
  if ([...flags].some((flag) => !["--committed", "--tests"].includes(flag))) {
    throw new Error(
      "Usage: node scripts/push-readiness.mjs [--committed] [--tests]",
    );
  }
  const { head, changedPaths, changeScope } = checkGit();
  await reportPushProject(root, changedPaths, changeScope);
  buildApp("production");
  buildApp("student");
  if (flags.has("--tests")) checkTests();
  if (flags.has("--committed")) requireCleanCommit(head);
  console.log("Push readiness checks passed.");
} catch (error) {
  console.error(`Push readiness: ${error.message}`);
  process.exitCode = 1;
}
