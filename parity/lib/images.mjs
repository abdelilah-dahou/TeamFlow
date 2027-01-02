// The two images of the Python version. Both are reused when they exist and built when they do not.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, run } from './shell.mjs';

/** The last commit in which the gateway still worked with the Django database. */
export const OLD_GATEWAY = process.env.PARITY_OLD_GATEWAY_REF || '8e5285c';

const exists = (image) => run('docker', ['image', 'inspect', image], { allowFailure: true }).status === 0;

/** The images of the one-version stack are the same code. Without them, build our own, under another name. */
const choose = (wanted, existing, own) => wanted || (exists(existing) ? existing : own);

export function backendImage() {
  const image = choose(process.env.PARITY_BACKEND_IMAGE, 'teamflow-one-backend', 'teamflow-reference-backend');
  if (!exists(image)) {
    console.log(`Building ${image} from backend/ ...`);
    run('docker', ['build', '-q', '-t', image, join(ROOT, 'backend')]);
  }
  return image;
}

export function gatewayImage() {
  const image = choose(process.env.PARITY_GATEWAY_IMAGE, 'teamflow-one-backend_nest', 'teamflow-reference-gateway');
  if (exists(image)) return image;
  if (run('git', ['cat-file', '-e', `${OLD_GATEWAY}^{commit}`], { allowFailure: true }).status !== 0) {
    throw new Error(`Commit ${OLD_GATEWAY} (the old gateway) is not in this clone. Fetch the full history, or set PARITY_OLD_GATEWAY_REF.`);
  }
  console.log(`Building ${image} from commit ${OLD_GATEWAY} ...`);
  const folder = mkdtempSync(join(tmpdir(), 'teamflow-old-gateway-'));
  try {
    run('git', ['archive', '-o', join(folder, 'source.tar'), `${OLD_GATEWAY}:backend-nest`]);
    run('docker', ['build', '-q', '-t', image, '-'], { stdinFile: join(folder, 'source.tar') });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  return image;
}
