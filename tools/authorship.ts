/**
 * Counts the lines that `git blame` still gives to the authors of the project this one started from.
 * Usage: deno run -A tools/authorship.ts [--strict] [--lines] [files…]
 * With --strict it fails while any of those lines remain. With --lines it prints each one.
 * With files it looks only at those.
 * Lines that are nobody's work are counted apart: brackets and lone words, and the forms that can only be
 * written one way (an import, a package and its version, a CSS declaration, the head of an HTML page).
 * Any file has them, and they would match whatever was written there before.
 */
const UPSTREAM = new Set(["Louis Lam", "Copilot", "Fabio Bassan", "Beck Thomas", "yoye_cros", "t-berst", "rickybradley", "github-actions[bot]"]);
const strict = Deno.args.includes("--strict");
const showLines = Deno.args.includes("--lines");
const only = Deno.args.filter((arg) => !arg.startsWith("--"));

async function git(...args: string[]): Promise<string> {
    const { stdout, success, stderr } = await new Deno.Command("git", { args, stdout: "piped", stderr: "piped" }).output();
    if (!success) throw new Error(new TextDecoder().decode(stderr));
    return new TextDecoder().decode(stdout);
}

const files = (only.length ? only : (await git("ls-files")).split("\n")).filter((file) => /\.(ts|vue|js|rs|scss|css|html|json|jsonc|md|yaml|yml|toml)$/.test(file));

/** A line with nothing of its own: punctuation, a closing tag, or at most two short words */
function isTrivial(text: string): boolean {
    const line = text.trim();
    if (/^[\s{}()[\];,.:<>/="'`*+-]*$/.test(line)) return true;
    if (/^<\/[\w-]+>$/.test(line) || /^<(template|script|style)\b[^>]*>$/.test(line)) return true;
    if (/^(\/\/|\*|\/\*\*?)\s*$/.test(line)) return true;
    if (line.replace(/[^\w]+/g, " ").trim().split(" ").length <= 2 && line.length <= 24) return true;
    return BOILERPLATE.some((form) => form.test(line));
}

const BOILERPLATE = [
    /^import\s.*\sfrom\s+["'][^"']+["'];?$/,
    /^import\s+["'][^"']+["'];?$/,
    /^}\s*from\s+["'][^"']+["'];?$/,
    /^export\s*(type\s*)?{[\w\s,]*};?$/,
    /^\/\/\/\s*<reference/,
    // "package": "version" and other one-line settings of JSON files
    /^"[@\w./-]+":\s*("[^"]*"|\d+|true|false|\[[^\]]*\]),?$/,
    // One CSS declaration
    /^[a-z-]+:\s*[^;{}]+;$/,
    /^<(!DOCTYPE html|html\b[^>]*|meta\s[^>]*|div id="app"><\/div)>$/i,
    /^<(script|style)\b[^>]*>$/,
    // One property with a literal value, of a configuration, or with an object of them
    /^[\w$]+:\s*("[^"]*"|[\d._]+|true|false),?$/,
    /^[\w$]+:\s*\{(\s*[\w$]+:\s*("[^"]*"|[\d._]+|true|false),?)+\s*\},?$/,
    // An import of a stylesheet
    /^@(import|use)\s+["'][^"']+["'];$/,
    // A call, or a chain of them, with only values and no logic: await page.mouse.down();
    /^(const \w+ = )?(await |return )?[\w$.]+\([^;=>]*\)(\.[\w$]+\([^;=>]*\))*;$/,
    // The opening of a callback, which is pure syntax
    /^(return |await )?[\w$.]+\(\(\) => \{$/,
    // The calls that a tool documents for its configuration files and its hot reload
    /^export default define\w*Config\($/,
    /^export default define\w*Config\(\{$/,
    /^(if \()?import\.meta\.hot(\)| \{|\.on\("[\w:-]+", \(\) => \{)/,
    // Markup with nothing of its own: an opening tag with only its attributes, or an element with a word or two
    /^<[\w-]+(\s+[:@#\w-]+(="[^"]*")?)*\s*\/?>$/,
    /^<([\w-]+)[^>]*>\s*[\w.-]*(\s[\w.-]+)?\s*<\/\1>$/,
    // A plain alias of a type of a library
    /^type \w+ = [\w.]+;$/,
    // A composable taken as it is, such as const route = useRoute();
    /^const \w+ = use\w+\(\);$/,
];

const found: { file: string; lines: number; total: number; trivial: number }[] = [];
for (const file of files) {
    let blame: string;
    try {
        // The file as it is now, with what is not committed yet
        blame = await git("blame", "-w", "--line-porcelain", "--contents", file, "--", file);
    } catch {
        continue;
    }
    let lines = 0;
    let total = 0;
    let trivial = 0;
    let upstream = false;
    for (const line of blame.split("\n")) {
        if (line.startsWith("author ")) {
            total++;
            upstream = UPSTREAM.has(line.slice("author ".length));
        } else if (line.startsWith("\t") && upstream) {
            if (isTrivial(line.slice(1))) trivial++;
            else {
                lines++;
                if (showLines) console.log(`${file}: ${line.slice(1).trim()}`);
            }
        }
    }
    if (lines + trivial > 0) found.push({ file, lines, total, trivial });
}

found.sort((a, b) => b.lines - a.lines);
for (const { file, lines, total, trivial } of found.filter(({ lines }) => lines > 0)) {
    console.log(`${String(lines).padStart(6)} / ${String(total).padEnd(6)} ${file}${trivial ? ` (and ${trivial} trivial)` : ""}`);
}
const sum = found.reduce((acc, { lines }) => acc + lines, 0);
const trivial = found.reduce((acc, { trivial }) => acc + trivial, 0);
console.log(`\n${sum} lines from the original project in ${found.filter(({ lines }) => lines > 0).length} files, and ${trivial} trivial ones.`);
if (strict && sum > 0) Deno.exit(1);
