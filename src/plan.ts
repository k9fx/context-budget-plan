export interface SectionInput {
  name: string;
  tokens: number;
  priority: number;
}

export interface Allocation {
  name: string;
  requested: number;
  priority: number;
  allocated: number;
  unused: number;
}

export interface PlanResult {
  window: number;
  requested: number;
  allocated: number;
  free: number;
  sections: Allocation[];
}

export class PlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlanError';
  }
}

type Draft = {
  name: string;
  values: Map<string, string>;
};

function parsePositiveInt(raw: string, label: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new PlanError(`${label} must be a positive integer`);
  }
  return value;
}

function finishSection(draft: Draft, sections: SectionInput[], seen: Set<string>): void {
  if (seen.has(draft.name)) {
    throw new PlanError(`duplicate section [${draft.name}]`);
  }
  seen.add(draft.name);
  const tokensRaw = draft.values.get('tokens');
  if (tokensRaw === undefined) {
    throw new PlanError(`[${draft.name}] is missing tokens`);
  }
  const tokens = parsePositiveInt(tokensRaw, `[${draft.name}] tokens`);
  const priorityRaw = draft.values.get('priority');
  const priority = priorityRaw === undefined ? 1 : parsePositiveInt(priorityRaw, `[${draft.name}] priority`);
  for (const key of draft.values.keys()) {
    if (key !== 'tokens' && key !== 'priority') {
      throw new PlanError(`[${draft.name}] has unknown key ${key}`);
    }
  }
  sections.push({ name: draft.name, tokens, priority });
}

export function parsePlan(text: string): SectionInput[] {
  const sections: SectionInput[] = [];
  const seen = new Set<string>();
  let draft: Draft | null = null;
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line.length === 0 || line.startsWith(';') || line.startsWith('#')) {
      continue;
    }
    const header = /^\[([A-Za-z0-9][A-Za-z0-9._-]*)\]$/.exec(line);
    if (header !== null) {
      if (draft !== null) {
        finishSection(draft, sections, seen);
      }
      draft = { name: header[1], values: new Map<string, string>() };
      continue;
    }
    if (draft === null) {
      throw new PlanError(`line ${index + 1}: expected a section header`);
    }
    const equals = line.indexOf('=');
    if (equals === -1) {
      throw new PlanError(`line ${index + 1}: expected key = value`);
    }
    const key = line.slice(0, equals).trim().toLowerCase();
    const value = line.slice(equals + 1).trim();
    if (key.length === 0 || value.length === 0) {
      throw new PlanError(`line ${index + 1}: empty key or value`);
    }
    if (draft.values.has(key)) {
      throw new PlanError(`[${draft.name}] repeats key ${key}`);
    }
    draft.values.set(key, value);
  }
  if (draft !== null) {
    finishSection(draft, sections, seen);
  }
  if (sections.length === 0) {
    throw new PlanError('plan has no sections');
  }
  return sections;
}

function totalRequested(sections: SectionInput[]): number {
  return sections.reduce((sum, section) => sum + section.tokens, 0);
}

function buildResult(sections: SectionInput[], window: number, allocated: number[]): PlanResult {
  const rows = sections.map((section, index) => ({
    name: section.name,
    requested: section.tokens,
    priority: section.priority,
    allocated: allocated[index],
    unused: section.tokens - allocated[index],
  }));
  const requested = totalRequested(sections);
  const used = rows.reduce((sum, row) => sum + row.allocated, 0);
  return { window, requested, allocated: used, free: window - used, sections: rows };
}

export function planBudget(sections: SectionInput[], window: number): PlanResult {
  if (!Number.isInteger(window) || window <= 0) {
    throw new PlanError('window must be a positive integer');
  }
  if (sections.length === 0) {
    throw new PlanError('plan has no sections');
  }
  const requested = totalRequested(sections);
  const allocated = new Array<number>(sections.length).fill(0);
  if (requested <= window) {
    for (let index = 0; index < sections.length; index += 1) {
      allocated[index] = sections[index].tokens;
    }
    return buildResult(sections, window, allocated);
  }
  let remaining = window;
  let active = sections.map((_section, index) => index);
  while (remaining > 0 && active.length > 0) {
    const weights = active.map((index) => sections[index].tokens * sections[index].priority);
    const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
    if (weightSum <= 0) {
      break;
    }
    let used = 0;
    const shares = active.map((index, position) => {
      const raw = (remaining * weights[position]) / weightSum;
      const floor = Math.floor(raw);
      const capacity = sections[index].tokens - allocated[index];
      const add = Math.min(floor, capacity);
      allocated[index] += add;
      used += add;
      return { index, fraction: raw - floor, capacity: capacity - add };
    });
    remaining -= used;
    if (remaining === 0) {
      break;
    }
    const candidates = shares
      .filter((share) => share.capacity > 0)
      .sort((left, right) => {
        if (right.fraction !== left.fraction) {
          return right.fraction - left.fraction;
        }
        const priorityDiff = sections[right.index].priority - sections[left.index].priority;
        if (priorityDiff !== 0) {
          return priorityDiff;
        }
        return sections[left.index].name.localeCompare(sections[right.index].name);
      });
    if (candidates.length === 0) {
      break;
    }
    if (used === 0) {
      allocated[candidates[0].index] += 1;
      remaining -= 1;
    } else {
      for (const candidate of candidates) {
        if (remaining === 0) {
          break;
        }
        allocated[candidate.index] += 1;
        remaining -= 1;
      }
    }
    active = active.filter((index) => allocated[index] < sections[index].tokens);
  }
  return buildResult(sections, window, allocated);
}
