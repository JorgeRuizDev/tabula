/**
 * Moves files with `git mv` and rewrites every relative import that points at them, or from them.
 * Usage: deno run -A tools/move.ts moves.json [--dry]
 * moves.json: { "old/path.ts": "new/path.ts", ... } (paths from the repository root, forward slashes).
 *
 * It understands `from "..."`, `import "..."`, `import("...")`, `new URL("...", import.meta.url)`,
 * `@import "..."` in SCSS and `src="..."` in HTML, and keeps query suffixes like `?url` or `?worker`.
 */
import { dirname, extname, join, normalize, relative } from "node:path";

const [mapFile] = Deno.args.filter((arg) => !arg.startsWith("--"));
const dry = Deno.args.includes("--dry");
const moves: Record<string, string> = JSON.parse(Deno.readTextFileSync(mapFile));

const posix = (path: string) => normalize(path).replaceAll("\\", "/");
const map = new Map(Object.entries(moves).map(([from, to]) => [posix(from), posix(to)]));

async function git(...args: string[]) {
    const { success, stderr, stdout } = await new Deno.Command("git", { args, stdout: "piped", stderr: "piped" }).output();
    if (!success) throw new Error(`git ${args.join(" ")}: ${new TextDecoder().decode(stderr)}`);
    return new TextDecoder().decode(stdout);
}

const tracked = new Set((await git("ls-files")).split("\n").filter(Boolean).map(posix));
// Files written in this session but not added yet also count
for (const file of (await git("ls-files", "--others", "--exclude-standard")).split("\n").filter(Boolean)) tracked.add(posix(file));

for (const from of map.keys()) {
    if (!tracked.has(from)) throw new Error(`Not in the repository: ${from}`);
}

const SOURCE = /\.(ts|vue|js|mjs|scss|html|jsonc?)$/;
const sources = [...tracked].filter((file) => SOURCE.test(file) && !file.startsWith(".claude/") && !file.includes("node_modules/"));

/** Where a relative specifier written in `file` lands, as a tracked path, or null. */
function resolveTarget(file: string, spec: string): string | null {
    const base = posix(join(dirname(file), spec));
    const candidates = [base, base.replace(/\.js$/, ".ts"), base + ".ts", base + ".vue", base + "/index.ts"];
    return candidates.find((candidate) => tracked.has(candidate)) ?? null;
}

function rewriteSpec(file: string, newFile: string, spec: string): string {
    const [path, query] = spec.split(/(?=\?)/);
    if (!path.startsWith(".")) return spec;
    const target = resolveTarget(file, path);
    if (!target) return spec;
    const newTarget = map.get(target) ?? target;
    if (newTarget === target && newFile === file) return spec;
    // Keep the way it was written: .js for a .ts file, or no extension at all
    let written = newTarget;
    if (extname(path) === ".js" && target.endsWith(".ts")) written = newTarget.replace(/\.ts$/, ".js");
    else if (extname(path) === "" && extname(target) !== "") written = newTarget.slice(0, -extname(newTarget).length);
    let rel = posix(relative(dirname(newFile), written));
    if (!rel.startsWith(".")) rel = "./" + rel;
    return rel + (query ?? "");
}

const PATTERNS = [
    /(\bfrom\s*)(["'])([^"']+)\2/g,
    /(\bimport\s*)(["'])([^"']+)\2/g,
    /(\bimport\(\s*)(["'])([^"']+)\2/g,
    /(\bnew URL\(\s*)(["'])([^"']+)\2(?=\s*,\s*import\.meta\.url)/g,
    /(@(?:import|use|forward)\s+)(["'])([^"']+)\2/g,
    /(\bsrc=)(["'])([^"']+)\2/g,
    /(\bvi\.mock\(\s*|\bjest\.mock\(\s*)(["'])([^"']+)\2/g,
];

const writes = new Map<string, string>();
for (const file of sources) {
    const newFile = map.get(file) ?? file;
    const before = Deno.readTextFileSync(file);
    let after = before;
    for (const pattern of PATTERNS) {
        after = after.replace(pattern, (whole, lead, quote, spec) => {
            // SCSS partials are written without the underscore
            if (file.endsWith(".scss") && lead.startsWith("@")) {
                const scssSpec = spec.startsWith(".") ? spec : "./" + spec;
                const dir = dirname(scssSpec);
                const name = scssSpec.slice(dir.length + 1);
                const candidates = [scssSpec, scssSpec + ".scss", `${dir}/_${name}.scss`, `${dir}/_${name}`];
                for (const candidate of candidates) {
                    const target = resolveTarget(file, candidate);
                    if (!target) continue;
                    const newTarget = map.get(target) ?? target;
                    if (newTarget === target && newFile === file) return whole;
                    let rel = posix(relative(dirname(newFile), newTarget)).replace(/\.scss$/, "");
                    rel = rel.replace(/(^|\/)_([^/]+)$/, "$1$2");
                    return `${lead}${quote}${rel}${quote}`;
                }
                return whole;
            }
            return `${lead}${quote}${rewriteSpec(file, newFile, spec)}${quote}`;
        });
    }
    if (after !== before || newFile !== file) writes.set(newFile, after);
    if (after !== before && dry) console.log(`rewrite ${file}`);
}

if (dry) {
    for (const [from, to] of map) console.log(`move ${from} -> ${to}`);
    Deno.exit(0);
}

for (const [from, to] of map) {
    Deno.mkdirSync(dirname(to), { recursive: true });
    await git("mv", from, to);
}
for (const [file, text] of writes) Deno.writeTextFileSync(file, text);
console.log(`Moved ${map.size} files, rewrote imports in ${[...writes.keys()].length} files.`);
