import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { rootCertificates } from "node:tls";

const env = { ...process.env };
const hasSystemCa =
  Boolean(env.SSL_CERT_FILE && existsSync(env.SSL_CERT_FILE)) ||
  existsSync("/etc/ssl/certs/ca-certificates.crt") ||
  existsSync("/etc/pki/tls/certs/ca-bundle.crt") ||
  existsSync("/etc/ssl/cert.pem");

if (!hasSystemCa) {
  const caFile = path.join(tmpdir(), "log-web-root-ca.pem");
  writeFileSync(caFile, `${rootCertificates.join("\n")}\n`, "utf8");
  env.SSL_CERT_FILE = caFile;
  env.NODE_EXTRA_CA_CERTS = caFile;
}

const vpBin = existsSync(path.resolve("node_modules/.bin/vp"))
  ? path.resolve("node_modules/.bin/vp")
  : path.resolve("../../node_modules/.bin/vp");

const result = spawnSync(vpBin, ["build"], {
  stdio: "inherit",
  env,
});

process.exit(result.status ?? 1);
