import { loadImpulse, packOrder, readImpulse } from "../../src/audio/ir.js";

const $ = (id) => document.getElementById(id);
const controls = [...document.querySelectorAll("input[type=range]:not(#velocity)")];
let strings = [64, 59, 55, 50, 45, 40];
const notes = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const label = (midi) => notes[midi % 12] + (Math.floor(midi / 12) - 1);
let selected = { string: 0, fret: 0 }, ctx, loading, module, node, analyser, source, reference;
let last = new Float64Array(strings.length).fill(-Infinity);

function select(string, fret) {
    selected = { string, fret };
    const midi = strings[string] + fret;
    $("note").textContent = `${label(midi)} · ${(440 * 2 ** ((midi - 69) / 12)).toFixed(1)} Hz · cuerda ${string + 1}`;
    document.querySelectorAll(".fret").forEach((el, i) => el.setAttribute("aria-pressed", String(i === string * 13 + fret)));
}

function message(text) {
    $("status").textContent = text;
}
function report(error) {
    message(error.message);
    console.error(error);
}

async function prepare() {
    ctx ??= new AudioContext({ latencyHint: "interactive" });
    await ctx.resume();
    loading ??= (async () => {
        const [compiled] = await Promise.all([WebAssembly.compileStreaming(fetch(resources.wasm)), ctx.audioWorklet.addModule(resources.worklet)]);
        module = compiled;
        node = new AudioWorkletNode(ctx, "tabula-audio", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { module, strings } });
        node.port.onmessage = ({ data }) => {
            if (data.kind !== "invalid-ir") {
                return;
            }
            impulse = null;
            $("cabinet").querySelector('[value="4"]')?.remove();
            $("cabinet").value = "0";
            $("irStatus").textContent = "La pantalla no admite esta IR.";
            sendRack();
        };
        sendRack(impulse);
        node.onprocessorerror = () => {
            message("Error de audio. Recarga la página.");
        };
        analyser = ctx.createAnalyser();
        analyser.fftSize = 4096;
        analyser.smoothingTimeConstant = 0.68;
        const level = ctx.createGain();
        level.gain.value = 0.46;
        node.connect(level).connect(analyser).connect(ctx.destination);
        draw();
        message(`${ctx.sampleRate / 1000} kHz · Rust`);
    })().catch((error) => {
        loading = null;
        throw error;
    });
    await loading;
}

function stop() {
    node?.port.postMessage({ kind: "stop" });
    source?.stop();
    source = null;
    last.fill(-Infinity);
}

const pedals = [...$("pedals").children];
let impulse, dragging;
function rack() {
    const order = [...$("pedals").children].map((pedal) => Number(pedal.dataset.id));
    const bypass = pedals.reduce((bits, pedal) => pedal.querySelector(".power").ariaPressed === "true" ? bits | 1 << Number(pedal.dataset.id) : bits, 0);
    return {
        values: [Number($("amp").value), ...["drive", "tone", "chorus", "delay"].map((k) => Number($(k).value) / 100)],
        board: [packOrder(order.filter((id) => id < 6)), bypass, Number($("cabinet").value), Number($("resonance").value) / 100],
        order: [packOrder(order.slice(0, 8)), packOrder(order.slice(8))],
        fx: [...["gate", "pedal", "bass", "mid", "treble", "flanger", "reverb"].map((key) => Number($(key).value) / 100), Number($("coil").value), Number($("blend").value) / 100],
    };
}
function sendRack(upload) {
    node?.port.postMessage({ kind: "rack", ...rack(), impulse: upload });
    const bypass = ["1", "6"].includes($("amp").value);
    $("drive").disabled = bypass;
    $("tone").disabled = $("amp").value === "1";
    for (const pedal of pedals) {
        pedal.querySelector(".up").disabled = !pedal.previousElementSibling;
        pedal.querySelector(".down").disabled = !pedal.nextElementSibling;
    }
}

function move(pedal, target) {
    if (!target || pedal === target) {
        return;
    }
    if (pedal.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) {
        target.after(pedal);
    } else target.before(pedal);
    sendRack();
}

for (const pedal of pedals) {
    const header = pedal.querySelector(".row");
    const name = header.textContent;
    header.insertAdjacentHTML("afterbegin", '<span class="handle" draggable="true" aria-hidden="true">⠿</span>');
    header.insertAdjacentHTML(
        "beforeend",
        `<button class="power" aria-label="Omitir ${name}" aria-pressed="false">Activo</button>
        <button class="up" aria-label="Subir ${name}">↑</button><button class="down" aria-label="Bajar ${name}">↓</button>`,
    );
    const power = header.querySelector(".power");
    power.onclick = () => {
        const bypass = power.ariaPressed !== "true";
        power.ariaPressed = String(bypass);
        power.textContent = bypass ? "Omitido" : "Activo";
        sendRack();
    };
    header.querySelector(".up").onclick = () => move(pedal, pedal.previousElementSibling);
    header.querySelector(".down").onclick = () => move(pedal, pedal.nextElementSibling);
    header.querySelector(".handle").ondragstart = (event) => {
        event.dataTransfer.setData("text/plain", name);
        dragging = pedal;
        pedal.classList.add("dragging");
    };
    pedal.ondragend = () => {
        dragging = null;
        pedal.classList.remove("dragging");
    };
    pedal.ondragover = (e) => {
        if (dragging) {
            e.preventDefault();
        }
    };
    pedal.ondrop = (e) => {
        e.preventDefault();
        if (dragging) {
            move(dragging, pedal);
        }
    };
}
$("amp").onchange = $("cabinet").onchange = $("coil").onchange = () => sendRack();
$("ir").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) {
        return;
    }
    e.target.value = "";
    e.target.disabled = true;
    try {
        impulse = await readImpulse(file);
        const option = $("cabinet").querySelector('[value="4"]') ?? $("cabinet").appendChild(new Option("", "4"));
        option.textContent = file.name;
        $("cabinet").value = "4";
        const power = $("cabinet").closest(".pedal").querySelector(".power");
        power.ariaPressed = "false";
        power.textContent = "Activo";
        $("irStatus").textContent = "Solo esta sesión";
        sendRack(impulse);
    } catch {
        $("irStatus").textContent = "Usa un WAV de hasta 1 MB con señal audible.";
    } finally {
        e.target.disabled = false;
    }
};
function params() {
    const program = $("profile").value === "" ? null : Number($("profile").value);
    const hz = 440 * 2 ** ((strings[selected.string] + selected.fret - 69) / 12);
    return { ...selected, program, hz, ...Object.fromEntries(controls.map((el) => [el.id, Number(el.value) / 100])) };
}

async function play(force = false) {
    const data = params();
    const mode = $("gesture").value;
    await prepare();
    source?.stop();
    source = null;
    if (!force && mode !== "pick" && ctx.currentTime - last[data.string] < 3) {
        node.port.postMessage({ ...data, kind: "slide", duration: mode === "slide" ? 0.18 : 0.003 });
    } else {
        last[data.string] = ctx.currentTime;
        node.port.postMessage({ ...data, kind: "pick" });
    }
    message(`${ctx.sampleRate / 1000} kHz · Rust`);
}

// Compare isolated notes through the same mono output. Use a separate instance
// to measure the current DI without changing the state of the live strings.
function renderDI() {
    const api = new WebAssembly.Instance(module).exports;
    const ptr = api.init(ctx.sampleRate, strings.length);
    strings.forEach((midi, i) => api.set_open(i, 440 * 2 ** ((midi - 69) / 12)));
    api.prepare_racks(1);
    strings.forEach((_, i) => api.set_string_rack(i, 0, 0));
    const { values, board, fx, order } = rack();
    if (impulse && !loadImpulse(api, 0, impulse)) {
        throw Error("La pantalla no admite esta IR.");
    }
    api.set_rack(0, ...values);
    api.set_board(0, ...board);
    api.set_order(0, ...order);
    api.set_fx(0, ...fx);
    const block = new Float32Array(api.memory.buffer, ptr, 128);
    const p = params();
    const seed = 19423 + p.string * 503;
    if (p.program === null) {
        api.pluck(p.string, p.fret, p.position, p.pickup, p.strength, p.palm, seed);
    } else api.attack(p.string, p.hz, p.fret, p.position, p.pickup, p.strength, p.palm, seed, p.program);
    const buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    for (let i = 0; i < buf.length; i += 128) {
        api.render(128);
        api.process_rack(0, 128);
        buf.copyToChannel(block, 0, i);
    }
    return buf;
}

function measure(buffer) {
    const x = buffer.getChannelData(0);
    let sum = 0, peak = 0;
    for (let i = 0; i < x.length; i++) {
        if (i < ctx.sampleRate) {
            sum += x[i] * x[i];
        }
        peak = Math.max(peak, Math.abs(x[i]));
    }
    return { rms: Math.sqrt(sum / ctx.sampleRate), peak };
}

async function compare(useReference) {
    await prepare();
    stop();
    const di = renderDI();
    const a = measure(di), b = reference ? measure(reference) : a;
    if (Math.min(a.rms, b.rms) < 1e-5) {
        throw Error("Falta señal al inicio");
    }
    const target = Math.min(0.042, 0.8 * a.rms / a.peak, 0.8 * b.rms / b.peak);
    const gain = ctx.createGain();
    gain.gain.value = target / (useReference ? b.rms : a.rms);
    source = ctx.createBufferSource();
    source.buffer = useReference ? reference : di;
    source.connect(gain).connect(analyser);
    source.start();
    message(useReference ? "B · Referencia" : "A · Guitarra");
}

$("ref").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) {
        return;
    }
    reference = null;
    $("b").disabled = true;
    $("filename").textContent = file.name;
    try {
        if (file.size > 16 * 1024 * 1024) {
            throw Error("Máximo 16 MB");
        }
        await prepare();
        const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
        const length = Math.min(decoded.length, ctx.sampleRate * 3);
        const mono = ctx.createBuffer(1, length, ctx.sampleRate);
        mono.copyToChannel(decoded.getChannelData(0).subarray(0, length), 0);
        if (measure(mono).rms < 1e-5) {
            throw Error("Sin señal en el primer segundo");
        }
        reference = mono;
        $("b").disabled = false;
        message("Referencia lista");
    } catch {
        message("Usa una nota de hasta 16 MB sin silencio inicial");
    }
};

const canvas = document.querySelector("canvas");
const g = canvas.getContext("2d");
const bins = new Float32Array(2048);
function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = globalThis.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const x = (hz) => 10 + (w - 20) * Math.log(hz / 40) / Math.log(12000 / 40);
    g.font = "11px monospace";
    for (const f of [60, 150, 400, 1000, 3000, 8000]) {
        g.fillStyle = "#2b3637";
        g.fillRect(x(f), 8, 1, h - 32);
        g.fillStyle = "#9eadac";
        g.fillText(f >= 1000 ? f / 1000 + "k" : String(f), x(f) - 7, h - 8);
    }
    g.strokeStyle = "#99e3be";
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(0, h - 25);
    if (analyser) {
        analyser.getFloatFrequencyData(bins);
        for (let i = 1; i < bins.length; i++) {
            const freq = i * ctx.sampleRate / analyser.fftSize;
            if (freq > 12000) {
                break;
            }
            if (freq >= 40) {
                g.lineTo(x(freq), h - 25 - (h - 34) * Math.min(1, Math.max(0, (bins[i] + 100) / 90)));
            }
        }
    }
    g.lineTo(w, h - 25);
    g.stroke();
    if (analyser) {
        requestAnimationFrame(draw);
    }
}

function board() {
    $("frets").replaceChildren();
    $("count").textContent = strings.length + " cuerdas";
    last = new Float64Array(strings.length).fill(-Infinity);
    for (let i = 0; i <= 12; i++) {
        const cell = document.createElement("div");
        cell.className = "numbers";
        cell.textContent = i;
        $("frets").append(cell);
    }
    strings.forEach((midi, string) => {
        for (let fret = 0; fret <= 12; fret++) {
            const button = document.createElement("button");
            button.className = "fret" + (!fret ? " open" : [3, 5, 7, 9, 12].includes(fret) ? " mark" : "");
            button.style.setProperty("--weight", 1 + Math.min(3, Math.floor(string / 2)) + "px");
            button.setAttribute("aria-label", `Cuerda ${string + 1}, traste ${fret}, ${label(midi + fret)}`);
            button.innerHTML = "<span>" + notes[(midi + fret) % 12] + "</span>";
            button.onclick = () => {
                select(string, fret);
                play().catch(report);
            };
            $("frets").append(button);
        }
    });
    select(strings.length - 1, 0);
}
$("preset").onchange = () => {
    if (!$("preset").value) {
        $("tuning").focus();
        return;
    }
    $("tuning").value = $("preset").value;
    $("layout").requestSubmit();
};
$("tuning").oninput = () => {
    $("preset").value = "";
};
$("layout").onsubmit = (e) => {
    e.preventDefault();
    const values = $("tuning").value.trim().split(/[ ,]+/).map(Number);
    if (!values.length || values.length > 8192 || values.some((m) => !Number.isInteger(m) || m < 1 || m > 126)) {
        message("Usa notas MIDI de 1 a 126");
        return;
    }
    stop();
    strings = values;
    node?.port.postMessage({ kind: "layout", strings });
    board();
    sendRack(impulse);
    message("Afinación aplicada");
};
for (const el of controls) {
    el.oninput = () => {
        sendRack();
        el.previousElementSibling.value = el.value + " %";
    };
    el.oninput();
}
$("reset").onclick = () => {
    $("amp").value = "1";
    $("profile").value = "";
    $("coil").value = "0";
    $("cabinet").value = "0";
    $("pedals").append(...pedals);
    for (const pedal of pedals) {
        const power = pedal.querySelector(".power");
        power.ariaPressed = "false";
        power.textContent = "Activo";
    }
    controls.forEach((el) => {
        el.value = el.defaultValue;
        el.previousElementSibling.value = el.value + " %";
    });
    sendRack();
};
$("gesture").onchange = () => {
    $("tip").textContent = $("gesture").value === "pick" ? "Cada cuerda puede sonar por separado." : "Pulsa dos trastes de la misma cuerda en menos de 3 s.";
};
$("pick").onclick = () => play(true).catch(report);
for (const { family, id, name } of resources.instruments) {
    const selector = family === "K" ? "kit" : family === "P" ? "drum" : id >= 24 && id <= 37 ? "profile" : "instrument";
    if (family === "G" && id >= 120) {
        continue;
    }
    $(selector).append(new Option(`${family}${String(id).padStart(3, "0")} · ${name}`, String(id)));
}
$("kit").value = "0";
$("drum").value = "36";
$("instrument").value = "0";
$("instrument").onchange = () => {
    const drums = $("instrument").value === "drums";
    $("kit").hidden = $("drum").hidden = !drums;
    $("pitch").hidden = drums;
};
$("instrument").onchange();
$("profile").onchange = () => {
    const program = $("profile").value;
    $("amp").value = program === "" ? "1" : [24, 25, 32].includes(Number(program)) ? "6" : program >= 33 ? "5" : program === "30" ? "4" : program === "29" ? "3" : "2";
    sendRack();
};
$("velocity").oninput = () => $("velocity").previousElementSibling.value = $("velocity").value;
$("velocity").oninput();
async function audition() {
    const drum = $("instrument").value === "drums";
    const program = Number($(drum ? "kit" : "instrument").value);
    const key = Number($(drum ? "drum" : "key").value);
    if (!drum && !$("key").reportValidity()) {
        return;
    }
    await prepare();
    node.port.postMessage({ kind: "ensemble", program, key, drum: Number(drum), velocity: Number($("velocity").value) / 127 });
    message(drum ? $("drum").selectedOptions[0].textContent : `${label(key)} · ${$("instrument").selectedOptions[0].textContent}`);
}
$("audition").onclick = () => audition().catch(report);
$("stopEnsemble").onclick = () => node?.port.postMessage({ kind: "stop-ensemble" });
$("stop").onclick = stop;
$("a").onclick = () => compare(false).catch(report);
$("b").onclick = () => compare(true).catch(report);
globalThis.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
        stop();
    }
    if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && /^[1-9]$/.test(e.key) && Number(e.key) <= strings.length && !e.target.closest("input,select")) {
        select(Number(e.key) - 1, 0);
        play(true).catch(report);
    }
});
board();
draw();
