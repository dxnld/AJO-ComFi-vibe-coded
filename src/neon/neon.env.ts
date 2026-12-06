import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

let loaded = false;

function parseDotEnvLine(line: string): [string, string] | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const eq = trimmed.indexOf('=');
  if (eq <= 0) return null;
  const key = trimmed.slice(0, eq).trim();
  let val = trimmed.slice(eq + 1).trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1);
  }
  return [key, val];
}

function isLocalhostDatabaseUrl(url?: string): boolean {
  if (!url) return true;
  try {
    const host = new URL(url).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

export function loadNeonEnvFiles(): void {
  if (loaded) return;
  loaded = true;

  for (const filename of ['.env.local', '.env']) {
    const fullPath = join(process.cwd(), filename);
    if (!existsSync(fullPath)) continue;
    try {
      const content = readFileSync(fullPath, 'utf8');
      for (const line of content.split(/\r?\n/)) {
        const parsed = parseDotEnvLine(line);
        if (!parsed) continue;
        const [key, val] = parsed;
        const existing = process.env[key];
        if (
          existing === undefined ||
          existing === '' ||
          key === 'KYC_TEST_MODE' ||
          key === 'LENDING_ENABLED' ||
          key === 'PAYSTACK_SECRET_KEY' ||
          (key === 'DATABASE_URL' &&
            isLocalhostDatabaseUrl(existing) &&
            !isLocalhostDatabaseUrl(val))
        ) {
          process.env[key] = val;
        }
      }
    } catch {
      // Ignore malformed optional env file
    }
  }
}

loadNeonEnvFiles();
