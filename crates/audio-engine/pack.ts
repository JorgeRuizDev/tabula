// Bundle the lab for file:// so playing it needs neither a server nor Rust.
const read = (file: string) => Deno.readTextFile(new URL(file, import.meta.url));
const wasm = await Deno.readFile(new URL("../../src/audio/wasm/tabula_audio.wasm", import.meta.url));
const base64 = (bytes: Uint8Array) => {
    let data = "";
    for (let i = 0; i < bytes.length; i += 8192) {
        data += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    return btoa(data);
};
const shared = await read("../../src/audio/ir.js");
const matrix = await read("../../specs/10b-matriz-instrumentos.md");
const instruments = [...matrix.matchAll(/^\| ([GKP])(\d{3}) \| (?:\d+ \| )?([^|]+) \|/gm)].map(([, family, id, name]) => ({ family, id: Number(id), name: name.trim() }));
if (instruments.length !== 128 + 4 + 61) {
    throw Error("Incomplete instrument matrix");
}
const script = async (file: string) => (await read(file)).replace(/^import .* from "(\.\.\/)+src\/audio\/ir\.js";$/m, () => shared);
const resources = {
    instruments,
    wasm: "data:application/wasm;base64," + base64(wasm),
    worklet: "data:text/javascript;base64," + base64(new TextEncoder().encode(await script("worklet.js"))),
};
const body = "const resources = " + JSON.stringify(resources).replaceAll("<", "\\u003c") + ";\n" + await script("lab.js");
const html = (await read("index.html")).replace(/<script type="module" src="lab.js"><\/script>/, () => '<script type="module">' + body + "</script>");
if (!html.includes(body)) {
    throw Error("Missing script tag in template");
}
await Deno.writeTextFile(new URL("laboratorio.html", import.meta.url), html);
