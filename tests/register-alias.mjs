import { existsSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function resolveTarget(specifier) {
  let target = path.join(root, 'src', specifier.slice(2));
  if (path.extname(target)) return target;
  if (existsSync(`${target}.js`)) return `${target}.js`;
  if (statSync(target).isDirectory() && existsSync(path.join(target, 'index.js'))) {
    return path.join(target, 'index.js');
  }
  return `${target}.js`;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      return nextResolve(pathToFileURL(resolveTarget(specifier)).href, context);
    }
    if (specifier === 'next/server') {
      return nextResolve(pathToFileURL(path.join(root, 'node_modules/next/server.js')).href, context);
    }
    return nextResolve(specifier, context);
  },
});
