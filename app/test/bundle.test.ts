// The pm-AMM SDK and Anchor (~230 KB of JS) must not be in the static import graph of the root layout and the header,
// or every page (even /terms) ships them. Pages that read the chain load them lazily (useLazyPmAmm) or import them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const HEAVY = /^@pm-amm\/sdk|^@anchor-lang\//;

/** Static imports and re-exports of a file (not `import type`, not dynamic `import()`). */
function staticImports(file: string): string[] {
  const src = readFileSync(file, 'utf8');
  const out: string[] = [];
  for (const m of src.matchAll(/^\s*(import|export)\s+(type\s+)?([^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gm)) {
    if (m[2]) continue; // type-only
    out.push(m[4]);
  }
  return out;
}

function resolveLocal(from: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null;
  const base = join(dirname(from), spec);
  for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) if (existsSync(base + ext) && !base.endsWith('.css')) { const f = base + ext; if (/\.tsx?$/.test(f)) return f; }
  return null;
}

/** Every package reached from `entry` through local static imports, with the path that reached it. */
function reach(entry: string): Map<string, string[]> {
  const pkgs = new Map<string, string[]>();
  const seen = new Set<string>();
  const walk = (file: string, trail: string[]) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const spec of staticImports(file)) {
      const local = resolveLocal(file, spec);
      if (local) walk(local, [...trail, local.slice(ROOT.length + 1)]);
      else if (!spec.startsWith('.') && !pkgs.has(spec)) pkgs.set(spec, trail);
    }
  };
  walk(entry, [entry.slice(ROOT.length + 1)]);
  return pkgs;
}

for (const entry of ['app/layout.tsx', 'app/(shell)/layout.tsx', 'app/(shell)/page.tsx', 'app/(shell)/terms/page.tsx', 'app/(shell)/battles/[id]/page.tsx']) {
  test(`${entry} doesn't statically import the pm-AMM SDK or Anchor`, () => {
    const heavy = [...reach(join(ROOT, entry))].filter(([p]) => HEAVY.test(p));
    assert.deepEqual(heavy.map(([p, trail]) => `${p} via ${trail.join(' → ')}`), []);
  });
}

test('the walker does see the SDK where it is imported (My picks)', () => {
  assert.ok([...reach(join(ROOT, 'app/(shell)/portfolio/page.tsx')).keys()].some((p) => HEAVY.test(p)));
});
