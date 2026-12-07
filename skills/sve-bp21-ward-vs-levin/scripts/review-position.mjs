import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [simulator, recording, count, label = 'L3'] = process.argv.slice(2);
if (!simulator || !recording || !/^\d+$/.test(count ?? '')) {
  throw new Error('用法：node scripts/review-position.mjs <SVE NEXT 源码目录> <原生录像> <已回放输入数> [版本名]');
}

const configs = JSON.parse(readFileSync(new URL('proposals.json', import.meta.url), 'utf8'));
const candidate = [...configs.levin, ...configs.mirror].find(item => item.label === label);
if (!candidate) throw new Error(`找不到策略 ${label}`);

const replay = JSON.parse(readFileSync(recording, 'utf8').replace(/^\uFEFF/, ''));
const prefix = Number(count);
if (replay?.format !== 'sve-replay' || replay.version !== 1 || !Array.isArray(replay.inputs) ||
    !Number.isSafeInteger(prefix) || prefix > replay.inputs.length) {
  throw new Error('请提供 SVE NEXT 原生录像，并指定录像范围内的已回放输入数');
}

const simulatorRoot = resolve(simulator);
const require = createRequire(join(simulatorRoot, 'package.json'));
const { buildSync, stop } = require('esbuild');
const folder = mkdtempSync(join(tmpdir(), 'sve-ward-review-'));
const runtime = join(folder, 'runtime.cjs');

try {
  buildSync({
    stdin: {
      contents: `
        export { createEngine, validateAnswer } from './packages/core/src/index.ts';
        export { ALL_CARDS, ALL_SCRIPTS } from './packages/core/src/sets/index.ts';
        export * from './packages/bot/src/index.ts';
        export { configOf } from './packages/gui/src/engine/game-host.ts';
      `,
      resolveDir: simulatorRoot,
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: runtime,
  });

  const rt = require(runtime);
  const engine = rt.createEngine({ cards: rt.ALL_CARDS, scripts: rt.ALL_SCRIPTS });
  const { reviewWardPosition } = await import(new URL(candidate.policy ?? 'ward-evaluator.mjs', import.meta.url));
  const result = reviewWardPosition({ rt, engine, replay, prefix, ...candidate.settings });
  console.log(JSON.stringify({ policy: label, ...result }, null, 2));
} finally {
  stop();
  if (existsSync(runtime)) unlinkSync(runtime);
  rmdirSync(folder);
}
