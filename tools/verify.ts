// Runs every test as fast as this computer allows: `deno task verify`.
// With names it runs only the browser tests of those files: `deno task verify mixer tracks`.
//
// The app is built and the fixture songs written, then come the unit tests. One static server
// serves the build to every browser worker: each test seeds its own library in its own browser.
// Tests that measure time go last, with less load.

const WORKERS = 4;
const TIMING_WORKERS = 2;

const started = performance.now();
const seconds = () => `${Math.round((performance.now() - started) / 1000)} s`;

const files = [...Deno.readDirSync("tests/e2e")].map(({ name }) => name).filter((name) => name.endsWith(".spec.ts"));
const filters = Deno.args;
for (const filter of filters) {
    if (!files.some((name) => name.includes(filter))) {
        console.error(`No browser test file matches "${filter}". There are: ${files.map((name) => name.replace(".spec.ts", "")).join(", ")}`);
        Deno.exit(1);
    }
}

function deno(args: string[], options: Deno.CommandOptions = {}): Deno.Command {
    return new Deno.Command(Deno.execPath(), { args, ...options });
}

/** Run quietly. The output is only shown if it fails. */
async function step(name: string, command: Deno.Command): Promise<boolean> {
    const { success, stdout, stderr } = await command.output();
    if (!success) {
        await Deno.stdout.write(stdout);
        await Deno.stderr.write(stderr);
    }
    console.log(`${success ? "ok    " : "FAILED"} ${name} (${seconds()})`);
    return success;
}

function freePort(): number {
    const listener = Deno.listen({ hostname: "127.0.0.1", port: 0 });
    const { port } = listener.addr as Deno.NetAddr;
    listener.close();
    return port;
}

if (!await step("build", deno(["task", "build"])) || !await step("fixtures", deno(["run", "-A", "tests/e2e/fixtures/make.ts"]))) {
    Deno.exit(1);
}
const unitOk = filters.length > 0 || await step("unit tests", deno(["task", "test"]));

const port = String(freePort());
const env = { E2E_PORT: port, E2E_SERVED: "1" };

/** The build, as a CDN would serve it. Resolves once it answers. */
async function serve(): Promise<Deno.ChildProcess> {
    const server = deno(["run", "-A", "npm:vite", "preview", "--strictPort", "--host", "127.0.0.1", "--port", port], { stdout: "null", stderr: "null" }).spawn();
    for (let tries = 0; tries < 200; tries++) {
        const answer = await fetch(`http://127.0.0.1:${port}/`).catch(() => null);
        if (answer?.ok) {
            await answer.body?.cancel();
            return server;
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    server.kill();
    throw new Error(`The build was not served on port ${port}`);
}

async function browserTests(name: string, args: string[]): Promise<boolean> {
    console.log(`\n${name} (${seconds()})`);
    const { success } = await deno(
        ["run", "-A", "npm:@playwright/test", "test", "--project=chromium", "--fully-parallel", "--max-failures=0", "--pass-with-no-tests", ...args, ...filters],
        { env: { ...Deno.env.toObject(), ...env }, stdout: "inherit", stderr: "inherit" },
    ).spawn().status;
    return success;
}

let ok = false;
const server = await serve();
try {
    console.log(`ok     server on ${port} (${seconds()})`);
    // All of it runs, so one run shows everything that is wrong
    const main = await browserTests("Browser tests", ["--grep-invert=@timing", `--workers=${WORKERS}`]);
    const timing = await browserTests("Timing tests", ["--grep=@timing", `--workers=${TIMING_WORKERS}`]);
    ok = unitOk && main && timing;
} finally {
    try {
        server.kill();
    } catch {
        // Already stopped
    }
    await server.status;
}
console.log(`\n${ok ? "Everything passed" : "FAILED"} (${seconds()})`);
Deno.exit(ok ? 0 : 1);
