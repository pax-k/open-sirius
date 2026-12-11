/**
 * Regenerates the dependency graph in ROADMAP.md from its entry tables.
 *
 *   bun run roadmap:graph          # rewrite the graph between the markers
 *   bun run roadmap:graph --check  # exit 1 if the graph is out of date (for CI)
 *
 * Each entry row looks like `| R1.7 | Feature | Intent | Scope | R0.2, R0.6 | planned | — |`.
 * The script also fails on unknown dependency IDs and on cycles.
 */
const PATH = new URL("../ROADMAP.md", import.meta.url).pathname;
const START = "<!-- roadmap-graph:start -->";
const END = "<!-- roadmap-graph:end -->";

type Entry = { id: string; name: string; deps: string[]; status: string };

const text = await Bun.file(PATH).text();
const rowPattern = /^\| (R\d+\.\d+) \| ([^|]+) \|.*\| ([^|]*) \| (planned|in-progress|done) \| [^|]* \|$/gm;

const entries: Entry[] = [...text.matchAll(rowPattern)].map((m) => ({
  id: m[1]!,
  name: m[2]!.trim(),
  deps: m[3]!.split(",").map((d) => d.trim()).filter((d) => /^R\d+\.\d+$/.test(d)),
  status: m[4]!,
}));

const byId = new Map(entries.map((e) => [e.id, e]));
const errors: string[] = [];
for (const e of entries) {
  for (const d of e.deps) if (!byId.has(d)) errors.push(`${e.id} depends on unknown ${d}`);
}

// Cycle check (depth-first search with an on-stack set).
const state = new Map<string, "visiting" | "done">();
function visit(id: string, path: string[]): void {
  if (state.get(id) === "done") return;
  if (state.get(id) === "visiting") {
    errors.push(`cycle: ${[...path, id].join(" → ")}`);
    return;
  }
  state.set(id, "visiting");
  for (const d of byId.get(id)?.deps ?? []) visit(d, [...path, id]);
  state.set(id, "done");
}
for (const e of entries) visit(e.id, []);

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

const node = (id: string) => id.replace(".", "_");
const groups = new Map<string, Entry[]>();
for (const e of entries) {
  const group = e.id.split(".")[0]!;
  groups.set(group, [...(groups.get(group) ?? []), e]);
}
const titles: Record<string, string> = {
  R0: "R0 Foundations",
  R1: "M1 Direct-sold loop",
  R2: "M2 Delivery control",
  R3: "M3 Programmatic",
  R4: "M4 Audio delivery",
  R5: "M5 Onboarding with AI",
  R6: "M6 Forecasting and guaranteed sales",
  R7: "M7 Podcast monetization",
  R8: "M8 Formats and creative",
  R9: "M9 Data, identity and measurement",
  R10: "M10 Publisher reach",
  R11: "M11 Yield, money and enterprise",
};

const lines = ["```mermaid", "flowchart LR"];
for (const [group, list] of groups) {
  lines.push(`  subgraph ${group}["${titles[group] ?? group}"]`, "    direction TB");
  for (const e of list) lines.push(`    ${node(e.id)}["${e.id} ${e.name.replace(/"/g, "'")}"]:::${e.status.replace("-", "")}`);
  lines.push("  end");
}
for (const e of entries) for (const d of e.deps) lines.push(`  ${node(d)} --> ${node(e.id)}`);
lines.push(
  "  classDef planned fill:#f4f4f5,stroke:#a1a1aa,color:#18181b",
  "  classDef inprogress fill:#fef3c7,stroke:#d97706,color:#18181b",
  "  classDef done fill:#dcfce7,stroke:#16a34a,color:#18181b",
  "```",
);
const graph = `${START}\n${lines.join("\n")}\n${END}`;

const startAt = text.indexOf(START);
const endAt = text.indexOf(END);
if (startAt < 0 || endAt < startAt) {
  console.error(`ROADMAP.md is missing the ${START} … ${END} markers`);
  process.exit(1);
}
const next = text.slice(0, startAt) + graph + text.slice(endAt + END.length);

if (process.argv.includes("--check")) {
  if (next !== text) {
    console.error("ROADMAP.md dependency graph is out of date: run `bun run roadmap:graph`");
    process.exit(1);
  }
  console.log(`ROADMAP.md graph is up to date (${entries.length} entries)`);
} else {
  await Bun.write(PATH, next);
  console.log(`ROADMAP.md graph regenerated (${entries.length} entries)`);
}
