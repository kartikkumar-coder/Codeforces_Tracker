import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { inflateRawSync } from 'node:zlib';
import { cp, mkdir, readFile, rm, writeFile, chmod } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCK_PATH = path.join(ROOT, 'pylock.toml');
const VENDOR_PATH = path.join(ROOT, 'python_modules');
const OUTPUT_PATH = path.join(ROOT, '.wrangler', 'worker-build');
const SOURCE_PATH = path.join(ROOT, '.worker-source');

function parseLock(source) {
  const packages = [];
  for (const block of source.split('[[packages]]').slice(1)) {
    const name = block.match(/^name = "([^"]+)"/m)?.[1];
    const version = block.match(/^version = "([^"]+)"/m)?.[1];
    if (!name || !version) {
      throw new Error('pylock.toml contains a package without name or version');
    }

    const wheels = [...block.matchAll(/url = "([^"]+)"[\s\S]*?sha256 = "([a-f0-9]{64})"/g)]
      .map((match) => ({ url: match[1], sha256: match[2] }));
    if (wheels.length === 0) {
      throw new Error(`pylock.toml contains no hash-verifiable wheel for ${name}`);
    }
    packages.push({ name, version, wheels });
  }
  return packages;
}

function selectWheel(wheels) {
  return wheels.find(({ url }) => url.includes('pyemscripten'))
    ?? wheels.find(({ url }) => url.includes('py3-none-any'))
    ?? wheels[0];
}

async function downloadWheel(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

function findEndOfCentralDirectory(archive) {
  const minimumOffset = Math.max(0, archive.length - 65_557);
  for (let offset = archive.length - 22; offset >= minimumOffset; offset -= 1) {
    if (archive.readUInt32LE(offset) === 0x06054b50) {
      return offset;
    }
  }
  throw new Error('Wheel is not a valid ZIP archive');
}

async function extractWheel(archive, targetDirectory) {
  const endOffset = findEndOfCentralDirectory(archive);
  const entryCount = archive.readUInt16LE(endOffset + 10);
  let centralOffset = archive.readUInt32LE(endOffset + 16);

  for (let entryIndex = 0; entryIndex < entryCount; entryIndex += 1) {
    if (archive.readUInt32LE(centralOffset) !== 0x02014b50) {
      throw new Error('Wheel has an invalid central directory');
    }
    const compressionMethod = archive.readUInt16LE(centralOffset + 10);
    const compressedSize = archive.readUInt32LE(centralOffset + 20);
    const fileNameLength = archive.readUInt16LE(centralOffset + 28);
    const extraLength = archive.readUInt16LE(centralOffset + 30);
    const commentLength = archive.readUInt16LE(centralOffset + 32);
    const externalAttributes = archive.readUInt32LE(centralOffset + 38);
    const localOffset = archive.readUInt32LE(centralOffset + 42);
    const fileName = archive.subarray(centralOffset + 46, centralOffset + 46 + fileNameLength).toString('utf8');

    if (archive.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`Wheel entry ${fileName} has an invalid local header`);
    }
    const localNameLength = archive.readUInt16LE(localOffset + 26);
    const localExtraLength = archive.readUInt16LE(localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = archive.subarray(dataOffset, dataOffset + compressedSize);
    const contents = compressionMethod === 0
      ? compressed
      : compressionMethod === 8
        ? inflateRawSync(compressed)
        : null;
    if (contents === null) {
      throw new Error(`Wheel entry ${fileName} uses unsupported compression ${compressionMethod}`);
    }

    const destination = path.resolve(targetDirectory, fileName);
    const targetPrefix = `${path.resolve(targetDirectory)}${path.sep}`;
    if (!destination.startsWith(targetPrefix)) {
      throw new Error(`Wheel entry ${fileName} escapes the vendor directory`);
    }
    if (fileName.endsWith('/')) {
      await mkdir(destination, { recursive: true });
    } else {
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, contents);
      const mode = (externalAttributes >>> 16) & 0o777;
      if (mode !== 0) {
        await chmod(destination, mode);
      }
    }

    centralOffset += 46 + fileNameLength + extraLength + commentLength;
  }
}

async function stageApplication() {
  await rm(SOURCE_PATH, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
  await mkdir(SOURCE_PATH, { recursive: true });
  await cp(path.join(ROOT, 'main.py'), path.join(SOURCE_PATH, 'main.py'));
  await cp(path.join(ROOT, 'backend'), path.join(SOURCE_PATH, 'backend'), {
    recursive: true,
    filter: (source) => {
      const normalized = source.split(path.sep).join('/');
      return !normalized.includes('/__pycache__/')
        && !normalized.endsWith('/__pycache__')
        && !normalized.includes('/tests/')
        && !normalized.endsWith('/tests')
        && !normalized.endsWith('requirements.txt');
    },
  });
  await cp(path.join(ROOT, 'worker-crypto.js'), path.join(SOURCE_PATH, 'worker-crypto.js'));
}

async function vendorPackages() {
  const lock = await readFile(LOCK_PATH, 'utf8');
  const packages = parseLock(lock);
  await rm(VENDOR_PATH, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
  await mkdir(VENDOR_PATH, { recursive: true });

  for (const packageInfo of packages) {
    const wheel = selectWheel(packageInfo.wheels);
    const archive = await downloadWheel(wheel.url);
    const digest = createHash('sha256').update(archive).digest('hex');
    if (digest !== wheel.sha256) {
      throw new Error(`sha256 mismatch for ${packageInfo.name}==${packageInfo.version}`);
    }
    await extractWheel(archive, VENDOR_PATH);
    console.log(`vendored ${packageInfo.name}==${packageInfo.version}`);
  }
  console.log(`Vendored ${packages.length} locked packages into python_modules/`);
}

function buildWorkerBundle() {
  const wranglerCli = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const result = spawnSync(
    process.execPath,
    [wranglerCli, 'deploy', '--dry-run', '--outdir', OUTPUT_PATH],
    { cwd: ROOT, stdio: 'inherit' },
  );
  if (result.status !== 0) {
    throw new Error(`wrangler dry-run failed with exit code ${result.status}`);
  }
}

if (process.argv.includes('--stage') && process.argv.includes('--prepare-only')) {
  throw new Error('Choose either staging or isolated preparation.');
}

if (process.argv.includes('--stage')) {
  await stageApplication();
} else {
  if (process.argv.includes('--prepare-only')) {
    const marker = await readFile(path.join(ROOT, '.local-review-stage'), 'utf8').catch(() => '');
    if (!path.basename(ROOT).startsWith('cf-tracker-local-review-') || marker !== 'local-review-v1') {
      throw new Error('Preparation without a bundle is restricted to an isolated review directory.');
    }
  }
  await vendorPackages();
  await stageApplication();
  if (!process.argv.includes('--prepare-only')) {
    buildWorkerBundle();
  }
}
