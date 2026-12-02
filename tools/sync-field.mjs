// Rebuild the vendored browser demo from a read-only FIELD checkout.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = '/home/jasman/projects/fieldpublic-1202';
const target = fileURLToPath(new URL('../static/field', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'field-build-'));

try {
  // Copy only the tracked browser build inputs, taking their current worktree contents.
  const inputs = execFileSync('git', ['ls-files', '-z', '--',
    'package.json', 'tsconfig.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
    'scripts/build-web.ts', 'scripts/web-schema.ts', 'scripts/web-benchmarks.ts',
    'bench/results.md', 'bench/results-10m.md', 'bench/cores.md', 'bench/backlog.md',
    'docs/mockups/r3/index.html', 'docs/mockups/r3/admin.html',
    'docs/mockups/erp/_src/pallet-receipts.json', 'src', 'web',
  ], { cwd: source, encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const input of inputs) {
    const dest = join(scratch, input);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(source, input), dest);
  }
  symlinkSync(join(source, 'node_modules'), join(scratch, 'node_modules'), 'dir');

  execFileSync('npm', ['run', 'build:web'], {
    cwd: scratch,
    env: {
      ...process.env,
      npm_config_cache: join(scratch, '.npm'),
      npm_config_globalconfig: join(scratch, 'global.npmrc'),
      npm_config_offline: 'true',
      npm_config_update_notifier: 'false',
      npm_config_userconfig: join(scratch, 'user.npmrc'),
      TSX_DISABLE_CACHE: '1',
    },
    stdio: 'inherit',
  });

  rmSync(target, { recursive: true, force: true });
  cpSync(join(scratch, 'web', 'dist'), target, { recursive: true });
  console.log('Synced static/field/ from the FIELD browser build.');
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
