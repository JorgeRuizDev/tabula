/**
 * Fails when a source file is longer than the limit (1000 lines).
 * Usage: deno run -A tools/check-size.ts [--limit=1000] [dirs...]
 */
import { extname, join } from "node:path";

const limitArg = Deno.args.find((arg) => arg.startsWith("--limit="));
const LIMIT = limitArg ? Number(limitArg.slice("--limit=".length)) : 1000;
const roots = Deno.args.filter((arg) => !arg.startsWith("--"));
const dirs = roots.length > 0 ? roots : ["src", "tests", "tools", "crates"];

const CODE = new Set([".ts", ".vue", ".js", ".rs", ".scss", ".css", ".html"]);
/** Generated or vendored: nobody edits them by hand. */
const SKIP = [/[\\/]ir\.js$/, /[\\/]target[\\/]/, /[\\/]node_modules[\\/]/, /[\\/]wasm[\\/].*\.js$/];

function* walk(dir: string): Generator<string> {
    let entries: Iterable<Deno.DirEntry>;
    try {
        entries = Deno.readDirSync(dir);
    } catch {
        return;
    }
    for (const entry of entries) {
        const path = join(dir, entry.name);
        if (entry.isDirectory) yield* walk(path);
        else if (CODE.has(extname(entry.name)) && !SKIP.some((pattern) => pattern.test(path))) yield path;
    }
}

const over: { path: string; lines: number }[] = [];
for (const dir of dirs) {
    for (const path of walk(dir)) {
        const lines = Deno.readTextFileSync(path).split("\n").length;
        if (lines > LIMIT) over.push({ path, lines });
    }
}

if (over.length > 0) {
    over.sort((a, b) => b.lines - a.lines);
    console.error(`Files over ${LIMIT} lines:`);
    for (const { path, lines } of over) console.error(`  ${String(lines).padStart(6)}  ${path}`);
    Deno.exit(1);
}
console.log(`Every source file is within ${LIMIT} lines.`);
