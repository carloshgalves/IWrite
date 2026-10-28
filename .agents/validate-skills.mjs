// Dependency-free structural checks for IWrite's canonical agent skills and Claude bridges.
// Run: node .agents/validate-skills.mjs
// This does not execute any skill text, hooks, external commands or network requests.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const canonicalRoot = join(root, ".agents", "skills");
const bridgeRoot = join(root, ".claude", "skills");
const required = new Set([
  "codebase-design",
  "diagnosing-bugs",
  "domain-modeling",
  "grill-with-docs",
  "handoff",
  "implement",
  "iwrite-migration",
  "iwrite-review",
  "prototype",
  "regression-audit",
  "research",
  "tdd",
  "to-spec",
  "to-tickets",
  "triage",
  "wayfinder",
  "product-lens",
  "market-research",
  "change-impact",
  "browser-qa",
  "production-audit",
  "canary-watch",
  "frontend-a11y",
  "marketing-campaign",
  "orchestrate"
]);
// Preserve manual invocation for the seven pre-existing workflow skills that can
// create or mutate durable project state. This is a policy invariant, not just
// a mirror of current frontmatter.
const manuallyInvoked = new Set(["grill-with-docs","handoff","implement","to-spec","to-tickets","triage","wayfinder","orchestrate"]);
const errors = [];

const namesIn = (directory) => {
  if (!existsSync(directory)) {
    errors.push("Missing skill directory: " + directory);
    return [];
  }
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
};
const originals = namesIn(canonicalRoot);
const bridges = namesIn(bridgeRoot);

for (const skill of required) {
  if (!originals.includes(skill)) errors.push("Required canonical skill missing: " + skill);
  if (!bridges.includes(skill)) errors.push("Required Claude bridge missing: " + skill);
}
for (const skill of new Set([...originals, ...bridges])) {
  if (!originals.includes(skill) || !bridges.includes(skill)) {
    errors.push("Skill/bridge mismatch: " + skill);
    continue;
  }
  const canonPath = join(canonicalRoot, skill, "SKILL.md");
  const bridgePath = join(bridgeRoot, skill, "SKILL.md");
  for (const [kind, path] of [["canonical", canonPath], ["bridge", bridgePath]]) {
    if (!existsSync(path)) {
      errors.push("Missing " + kind + " SKILL.md: " + skill);
      continue;
    }
    const data = readFileSync(path, "utf8");
    const front = data.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    if (!front) {
      errors.push("Missing YAML frontmatter: " + kind + "/" + skill);
      continue;
    }
    const foundName = front[1].match(/^name:\s*([^\r\n]+)\s*$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, "");
    if (foundName !== skill) errors.push("Frontmatter name mismatch: " + kind + "/" + skill);
    if (!/^description:\s*\S/m.test(front[1])) errors.push("Missing description: " + kind + "/" + skill);
    if (kind === "bridge") {
      // A substring check can be satisfied by a misleading comment; enforce
      // the exact executable-free template for each project bridge instead.
      const canonicalMeta = readFileSync(canonPath, "utf8")
        .match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/)?.[1] || "";
      const manualOnly = /^disable-model-invocation:\s*true\s*$/m.test(canonicalMeta);
      if (manuallyInvoked.has(skill) && !manualOnly) {
        errors.push("Missing manual-only policy in canonical skill: " + skill);
      }
      const expected = [
        "---",
        "name: " + skill,
        "description: Claude Code bridge to the canonical IWrite " + skill + " skill.",
        ...(manualOnly ? ["disable-model-invocation: true"] : []),
        "---",
        "",
        "# IWrite skill bridge",
        "",
        "This file exists only so Claude Code can discover the project skill.",
        "",
        "1. Read `AGENTS.md`.",
        "2. Read `.agents/skills/" + skill + "/SKILL.md` in full.",
        "3. Follow that canonical skill for this invocation.",
        "",
        "Do not duplicate or override the procedure here. If this bridge and the canonical skill ever differ, `.agents/skills/" + skill + "/SKILL.md` wins.",
        ""
      ].join("\n");
      if (data.replace(/\r\n/g, "\n") !== expected) {
        errors.push("Claude bridge differs from the canonical-only template: " + skill);
      }
    }
  }
}

if (errors.length) {
  for (const message of errors) console.error("[skill-validator] FAIL " + message);
  process.exitCode = 1;
} else {
  console.log("[skill-validator] PASS " + originals.length + " canonical skills / " + bridges.length + " Claude bridges; all 25 required names and exact bridge templates present");
}
