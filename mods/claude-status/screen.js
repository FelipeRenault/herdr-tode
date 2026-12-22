// Pure readers for Claude Code's model picker (the one Alt+P opens) as `hc read`
// prints it, and for the model catalog Claude Code caches. No Herdr imports, so
// tests can load this file with plain Node.

export const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"];

// The models the picker lists as numbered rows (the catalog's "main" section; older
// ones hide under "More models"), each with its effort levels.
export function mainModels(catalog) {
  return (catalog?.catalog?.config?.models ?? [])
    .filter((m) => m.section === "main" && m.name)
    .map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description ?? "",
      levels: m.runtime?.effort_levels ?? [],
      defaultEffort: m.runtime?.default_effort ?? null,
    }));
}

// The effort a new session of `model` starts with: the level saved in Claude Code's
// settings.json, else the model's own. Claude Code ignores a saved "max".
export function startEffort(settings, model) {
  const saved = settings?.modelSettings?.[model?.id]?.effortLevel;
  return saved !== "max" && model?.levels.includes(saved) ? saved : model?.defaultEffort ?? null;
}

// The open picker, or null: its numbered rows (label without the ✔ of the session's
// model), the row under the cursor (❯) and the effort shown below the rows.
export function readPicker(screen) {
  const lines = (screen ?? "").split("\n");
  const start = lines.findLastIndex((l) => l.trim() === "Select model");
  if (start < 0) return null;
  const tail = lines.slice(start);
  if (!tail.some((l) => l.includes("s to use this session only"))) return null;
  const rows = [];
  let effort = null;
  for (const line of tail) {
    const row = line.match(/^\s*(❯)?\s*(\d+)\.\s+(.*)$/);
    if (row) {
      const label = row[3].split(/\s{2,}/)[0].trim();
      rows.push({ number: Number(row[2]), label: label.replace(/\s*✔$/, ""), current: label.endsWith("✔"), cursor: Boolean(row[1]) });
      continue;
    }
    // "◉ xHigh effort", or "◐ Medium effort (default)" on the model's default level.
    const level = line.match(/^\s*\S?\s*([A-Za-z]+) effort(\s.*)?$/);
    if (level) effort = level[1].toLowerCase();
  }
  const cursor = rows.findIndex((r) => r.cursor);
  return cursor < 0 ? null : { rows, cursor, effort };
}

// The question Claude Code asks before a switch that drops the prompt cache, with
// its default answer (Yes) under the cursor.
export function readConfirm(screen) {
  const lines = (screen ?? "").split("\n");
  const at = lines.findLastIndex((l) => /^\s*(Switch model\?|Change effort level\?)\s*$/.test(l));
  return at >= 0 && lines.slice(at).some((l) => /^\s*❯\s*1\.\s*Yes\b/.test(l));
}

const steps = (from, to, back, forward) => {
  if (from < 0 || to < 0) return null;
  return Array(Math.abs(to - from)).fill(to > from ? forward : back);
};

// Keys that put the picker's cursor on the row named `label`, or null without such a row.
export const modelKeys = (picker, label) => steps(picker.cursor, picker.rows.findIndex((r) => r.label === label), "up", "down");

// Keys that move the effort from `current` to `wanted` along `levels`, or null when
// either isn't a level of that model.
export const effortKeys = (current, wanted, levels) => steps(levels.indexOf(current), levels.indexOf(wanted), "left", "right");
