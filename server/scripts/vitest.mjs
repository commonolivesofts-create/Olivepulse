/* global process */
/**
 * Starts Vitest with the drive letter of the working folder in upper case.
 *
 * On Windows, a terminal opened at "c:\..." (VS Code often does this) made Vitest load its own package under two
 * different paths, so every test file failed with "Vitest failed to find the current suite". Running from
 * "C:\..." works, so this launcher always does that. On macOS and Linux it changes nothing.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const cwd = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const vitestBin = path.join(
  path.dirname(createRequire(`${cwd}/package.json`).resolve('vitest/package.json')),
  'vitest.mjs',
);

const child = spawn(process.execPath, [vitestBin, ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
