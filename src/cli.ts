import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parsePlan, planBudget, PlanError, type PlanResult } from './plan.ts';

interface CliOptions {
  file: string;
  window: number;
  json: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let file = '';
  let window = 8192;
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--json') {
      json = true;
      continue;
    }
    if (arg === '--window') {
      const raw = argv[index + 1];
      if (raw === undefined) {
        throw new PlanError('--window needs a value');
      }
      window = Number(raw);
      index += 1;
      continue;
    }
    if (arg.startsWith('--')) {
      throw new PlanError(`unknown flag ${arg}`);
    }
    if (file.length > 0) {
      throw new PlanError(`unexpected argument ${arg}`);
    }
    file = arg;
  }
  if (file.length === 0) {
    throw new PlanError('usage: budget <plan.ini> [--window N] [--json]');
  }
  if (!Number.isInteger(window) || window <= 0) {
    throw new PlanError('--window must be a positive integer');
  }
  return { file, window, json };
}

function pad(value: string | number, width: number): string {
  return String(value).padEnd(width);
}

function printTable(result: PlanResult, file: string): void {
  console.log(`plan: ${basename(file)}`);
  console.log(`window: ${result.window} tokens`);
  console.log('');
  console.log(`${pad('section', 24)}${pad('priority', 10)}${pad('requested', 11)}${pad('allocated', 11)}unused`);
  for (const row of result.sections) {
    console.log(`${pad(row.name, 24)}${pad(row.priority, 10)}${pad(row.requested, 11)}${pad(row.allocated, 11)}${row.unused}`);
  }
  console.log('');
  console.log(`requested ${result.requested}; allocated ${result.allocated}; free ${result.free}`);
}

export async function main(argv: string[]): Promise<number> {
  try {
    const options = parseArgs(argv);
    const text = await readFile(options.file, 'utf8');
    const sections = parsePlan(text);
    const result = planBudget(sections, options.window);
    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      printTable(result, options.file);
    }
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    return 2;
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
