import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const posix = path.posix;

export function localTarget(source, specifier) {
  if (specifier.startsWith('@/')) return posix.normalize('src/' + specifier.slice(2).split('?')[0]);
  if (specifier.startsWith('./') || specifier.startsWith('../'))
    return posix.normalize(posix.join(posix.dirname(source), specifier.split('?')[0]));
  return null;
}

export function boundaryViolation(source, target) {
  if (!target) return null;
  if (source.startsWith('src/shared/') && /^src\/(app|features)\//.test(target))
    return 'Shared code must not depend on the app or a feature.';
  if (/^src\/features\/[^/]+\/(model|study)\//.test(source) &&
      (/^src\/app\//.test(target) || /\/components\//.test(target) || /\.tsx$/.test(target)))
    return 'Feature models and study content must not depend on UI or app composition.';
  return null;
}

function filesIn(directory) {
  const result = [];
  for (const entry of readdirSync(path.join(root, directory), { withFileTypes: true })) {
    const file = posix.join(directory, entry.name);
    if (entry.isDirectory() && entry.name !== '__tests__') result.push(...filesIn(file));
    else if (entry.isFile() && /\.tsx?$/.test(file) && !/\.(test|spec)\.tsx?$/.test(file)) result.push(file);
  }
  return result;
}

function resolveTarget(target) {
  if (!target) return null;
  for (const candidate of [target, target + '.ts', target + '.tsx', target + '/index.ts', target + '/index.tsx']) {
    try {
      if (statSync(path.join(root, candidate)).isFile()) return candidate;
    } catch { /* The next module candidate may exist. */ }
  }
  return target;
}

export function checkArchitecture() {
  const errors = [];
  for (const file of filesIn('src')) {
    const source = ts.createSourceFile(file, readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true);
    function check(node) {
      if (!node || !ts.isStringLiteralLike(node)) return;
      const target = resolveTarget(localTarget(file, node.text));
      const violation = boundaryViolation(file, target);
      if (violation) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        errors.push(file + ':' + line + ' -> ' + node.text + ' — ' + violation);
      }
    }
    function visit(node) {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) check(node.moduleSpecifier);
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) check(node.argument.literal);
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) check(node.arguments[0]);
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = checkArchitecture();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('Frontend dependency boundaries verified.');
  }
}
