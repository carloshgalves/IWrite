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
  "marketing-campaign"
]);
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
      const target = ".agents/skills/" + skill + "/SKILL.md";
      if (!data.includes(target)) errors.push("Claude bridge missing canonical target: " + skill);
      if (!data.includes("AGENTS.md")) errors.push("Claude bridge missing root instructions: " + skill);
      if (data.length > 1600) errors.push("Claude bridge is not thin (<1600 chars): " + skill);
    }
  }
}

if (errors.length) {
  for (const message of errors) console.error("[skill-validator] FAIL " + message);
  process.exitCode = 1;
} else {
  console.log("[skill-validator] PASS " + originals.length + " canonical skills / " + bridges.length + " Claude bridges; original 16 + 8 ECC adaptations preserved");
}
