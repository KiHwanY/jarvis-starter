import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

// 진짜 Docker 없이 백업 파일을 다루는 규칙만 본다. prod.sh 는 $HOME/.docker/bin 의 명령을 먼저 쓴다.
const FAKE_DOCKER = `#!/bin/bash
echo "$*" >>"$HOME/docker.log"
case "$*" in
  "ps "*) echo container ;;
  "inspect "*) echo "app:abc123" ;;
  *pg_dump*) [ ! -e "$HOME/fail-dump" ] && echo dump ;;
  *pg_restore*) cat >/dev/null ;;
esac
`;

// 등록 여부를 파일 하나로 흉내 낸다. fail-bootstrap 이 있으면 등록에 실패한다.
const FAKE_LAUNCHCTL = `#!/bin/bash
echo "$*" >>"$HOME/launchctl.log"
case "$1" in
  bootstrap) [ ! -e "$HOME/fail-bootstrap" ] && touch "$HOME/registered" ;;
  bootout) rm -f "$HOME/registered" ;;
  print) [ -e "$HOME/registered" ] ;;
esac
`;

let home: string;
let backups: string;

function command(name: string, body: string): void {
  writeFileSync(join(home, ".docker/bin", name), body, { mode: 0o755 });
}

function run(args: string[], input = "") {
  const script = join(import.meta.dirname, "prod.sh");
  const result = spawnSync("/bin/bash", [script, ...args], {
    input,
    encoding: "utf8",
    env: {
      HOME: home,
      PATH: "/usr/bin:/bin",
      JARVIS_PROJECT: "jarvis-test",
      JARVIS_PORT: "1",
      JARVIS_HOME: join(home, "J home"),
    },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

function addBackups(kind: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const name = `${kind}-202601${String(i + 1).padStart(2, "0")}-000000.dump`;
    writeFileSync(join(backups, name), "dump");
    return name;
  });
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "jarvis-prod-"));
  backups = join(home, "J home/backups");
  mkdirSync(join(home, ".docker/bin"), { recursive: true });
  mkdirSync(backups, { recursive: true });
  mkdirSync(join(home, "J home/releases/abc123"), { recursive: true });
  command("docker", FAKE_DOCKER);
  command("curl", "#!/bin/bash\nprintf 200\n");
  const env =
    "DATABASE_URL LLM_PROVIDER ANTHROPIC_API_KEY WEB_SEARCH_PROVIDER TAVILY_API_KEY STT_PROVIDER TTS_PROVIDER APP_ORIGIN APP_ALLOWED_LOGIN"
      .split(" ")
      .map((key) =>
        key === "APP_ORIGIN"
          ? `${key}=https://jarvis.example.ts.net\n`
          : `${key}=x\n`,
      )
      .join("");
  writeFileSync(join(home, "J home/prod.env"), env, { mode: 0o600 });
  writeFileSync(join(home, "J home/db.env"), "", { mode: 0o600 });
  writeFileSync(join(home, "J home/current"), "abc123\n");
});

afterEach(() => rmSync(home, { recursive: true, force: true }));

it("restores the oldest deploy backup without deleting any deploy backup", () => {
  const files = addBackups("deploy", 5);
  const oldest = join(backups, files[0] ?? "");
  const result = run(["restore", oldest], "jarvis-test\n");
  expect(result.output).toContain("복원했습니다");
  expect(result.status).toBe(0);
  expect(readdirSync(backups)).toEqual(expect.arrayContaining(files));
  expect(readdirSync(backups).filter((f) => /^restore-/.test(f))).toHaveLength(
    1,
  );
});

it("does nothing when the confirmation text is wrong", () => {
  const [file = ""] = addBackups("daily", 1);
  const result = run(["restore", join(backups, file)], "yes\n");
  expect(result.status).toBe(1);
  expect(readdirSync(backups)).toEqual([file]);
});

it("keeps 14 daily backups and leaves other kinds alone", () => {
  addBackups("daily", 14);
  const deploys = addBackups("deploy", 7);
  expect(run(["backup"]).status).toBe(0);
  const left = readdirSync(backups);
  expect(left.filter((f) => f.startsWith("daily-"))).toHaveLength(14);
  expect(left).not.toContain("daily-20260101-000000.dump");
  expect(left).toEqual(expect.arrayContaining(deploys));
});

it("keeps old backups when a new one fails", () => {
  const files = addBackups("daily", 14);
  writeFileSync(join(home, "fail-dump"), "");
  expect(run(["backup"]).status).toBe(1);
  expect(readdirSync(backups)).toEqual(files);
  expect(existsSync(join(home, "J home/lock"))).toBe(false);
});

it("waits its turn while another run is alive, and takes over a dead one", () => {
  const lock = join(home, "J home/lock");
  writeFileSync(lock, `${process.pid}\n`);
  expect(run(["stop"]).output).toContain("실행 중입니다");
  expect(existsSync(lock)).toBe(true);
  writeFileSync(lock, "999999\n");
  expect(run(["stop"]).status).toBe(0);
  expect(existsSync(lock)).toBe(false);
}, 20_000);

it("registers and removes the daily backup job", () => {
  command("launchctl", FAKE_LAUNCHCTL);
  const plist = join(home, "Library/LaunchAgents/com.jarvis-test.backup.plist");
  expect(run(["schedule", "on"]).status).toBe(0);
  const json = spawnSync("plutil", ["-convert", "json", "-o", "-", plist], {
    encoding: "utf8",
  }).stdout;
  expect(JSON.parse(json)).toMatchObject({
    Label: "com.jarvis-test.backup",
    ProgramArguments: [
      "/bin/bash",
      join(import.meta.dirname, "prod.sh"),
      "backup",
    ],
    EnvironmentVariables: { JARVIS_HOME: join(home, "J home") },
    StartCalendarInterval: { Hour: 13, Minute: 0 },
  });
  const registered = join(home, "registered");
  expect(existsSync(registered)).toBe(true);
  expect(readFileSync(join(home, "launchctl.log"), "utf8")).toContain(
    `bootstrap gui/${process.getuid?.()} ${plist}`,
  );
  expect(run(["schedule", "off"]).status).toBe(0);
  expect(existsSync(registered)).toBe(false);
  expect(existsSync(plist)).toBe(false);

  writeFileSync(join(home, "fail-bootstrap"), "");
  expect(run(["schedule", "on"]).status).toBe(1);
  expect(existsSync(plist)).toBe(false);
});

it("refuses a malformed address before touching the running app", () => {
  const file = join(home, "J home/prod.env");
  const env = readFileSync(file, "utf8").replace(".ts.net", ".ts.net/");
  writeFileSync(file, env);
  const result = run(["start"]);
  expect(result.status).toBe(1);
  expect(result.output).toContain("APP_ORIGIN");
  const log = readFileSync(join(home, "docker.log"), "utf8");
  expect(log).not.toContain("compose");
});
