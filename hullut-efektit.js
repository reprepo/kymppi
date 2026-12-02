// =====================================================================
// Hienon napin lisäefektit:
//   - 20 välkkyvää efektiä EPILEPSIATILAAN (epilepsiaturvallisuus POIS)
//   - 20 sekoilevaa efektiä VAARALLISEEN TILAAN
// Jokaisella efektillä on oma syntetisoitu äänensä (Web Audio, ei tarvitse nettiä).
//
// Tämä tiedosto ladataan index.html:n pääskriptin JÄLKEEN, joten sen apuvälineet
// (syna, aaniKone, verho, kohina, oskillaattori, peite, partikkeli, huuto, tarise,
//  ajasta, siivoukset, elementit, nappi, strobo, hulluEfektit ...) ovat käytössä.
//
// Vaarallisen tilan efektit EIVÄT välky nopeasti (korkeintaan yksi välähdys),
// joten niitä voi ajaa myös epilepsiaturvallisuuden ollessa päällä.
// =====================================================================

const leveys = () => window.innerWidth;
const korkeus = () => window.innerHeight;

// Hiiren viimeisin sijainti (kursoriarmeija ja karkaava nappi tarvitsevat sitä)
const hiiri = { x: leveys() / 2, y: korkeus() / 2 };
document.addEventListener("mousemove", e => { hiiri.x = e.clientX; hiiri.y = e.clientY; });

// ================= Apuvälineet =================

// Koko ruudun kokoinen kerros. Luokka "partikkeli" => pysaytaKaikki() poistaa sen.
function kerros(css = "") {
    const d = document.createElement("div");
    d.className = "partikkeli";
    d.style.cssText = "position:fixed; inset:0; pointer-events:none; z-index:9998;" + css;
    document.body.appendChild(d);
    return d;
}

// Piirtoalusta koko ruudulle. tarkkuus < 1 tekee isoja pikseleitä.
function kangas(tarkkuus = 1) {
    const c = document.createElement("canvas");
    c.className = "partikkeli";
    c.width = Math.ceil(leveys() * tarkkuus);
    c.height = Math.ceil(korkeus() * tarkkuus);
    c.style.cssText = `position:fixed; inset:0; width:100%; height:100%; pointer-events:none; z-index:9998;
        image-rendering:pixelated;`;
    document.body.appendChild(c);
    return c;
}

// Toistuva piirto joka ruudunpäivityksellä kesto millisekunnin ajan.
// ruutu(osuus 0..1, kulunut ms, dt sekunteina). Pysähtyy myös, kun pysaytaKaikki() ajetaan.
function silmukka(kesto, ruutu, lopuksi) {
    const alku = performance.now();
    let edellinen = alku, id;
    const lopeta = () => {
        cancelAnimationFrame(id);
        siivoukset.delete(lopeta);
        if (lopuksi) lopuksi();
    };
    const kierros = nyt => {
        const kulunut = nyt - alku;
        if (kulunut >= kesto) return lopeta();
        ruutu(kulunut / kesto, kulunut, Math.min(0.05, (nyt - edellinen) / 1000));
        edellinen = nyt;
        id = requestAnimationFrame(kierros);
    };
    siivoukset.add(lopeta);
    id = requestAnimationFrame(kierros);
}

// Askeleittain vaihtuva animaatio: "nopeus" ruutua sekunnissa, jokainen ruutu tulee funktiosta.
function vilkuta(el, kesto, nopeus, ruutu) {
    const maara = Math.max(2, Math.round(kesto / 1000 * nopeus));
    const ruudut = [];
    for (let i = 0; i < maara; i++) ruudut.push({ ...ruutu(i), easing: "step-end" });
    return el.animate(ruudut, { duration: kesto });
}

// Elementin keskikohta ruudulla
function keskikohta(el) {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2, r];
}

// ================= Uudet äänet =================

function saro(maara = 50) {
    const w = ac.createWaveShaper();
    const kayra = new Float32Array(1024);
    for (let i = 0; i < kayra.length; i++) {
        const x = i * 2 / kayra.length - 1;
        kayra[i] = (1 + maara) * x / (1 + maara * Math.abs(x));
    }
    w.curve = kayra;
    return w;
}

// Hitaasti nouseva äänenvoimakkuus (dronet, aallot)
function verhoHidas(alku, kesto, huippu, nousu = kesto / 2) {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, alku);
    g.gain.exponentialRampToValueAtTime(huippu, alku + nousu);
    g.gain.exponentialRampToValueAtTime(0.0001, alku + kesto);
    g.connect(paa);
    return g;
}

function kohinaPurske(alku, kesto, tyyppi, taajuus, huippu, Q = 1) {
    const k = kohina(kesto), f = ac.createBiquadFilter();
    f.type = tyyppi;
    f.frequency.value = taajuus;
    f.Q.value = Q;
    k.connect(f);
    f.connect(verho(alku, kesto, huippu));
    k.start(alku);
    return f;
}

// Oskillaattori, jonka taajuutta heiluttaa toinen oskillaattori (vibrato)
function vibrato(tyyppi, alku, kesto, hz, lfoHz, lfoMaara, kohde) {
    const o = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain();
    o.type = tyyppi;
    o.frequency.setValueAtTime(hz, alku);
    lfo.frequency.value = lfoHz;
    lg.gain.value = lfoMaara;
    lfo.connect(lg);
    lg.connect(o.frequency);
    o.connect(kohde);
    o.start(alku); lfo.start(alku);
    o.stop(alku + kesto); lfo.stop(alku + kesto);
    return o;
}

Object.assign(syna, {
    ukkonen() {
        aaniKone(); const t = ac.currentTime;
        kohinaPurske(t, 0.2, "highpass", 2500, 0.7);
        const k = kohina(4), f = ac.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.setValueAtTime(1500, t);
        f.frequency.exponentialRampToValueAtTime(70, t + 3.5);
        k.connect(f); f.connect(verho(t, 4, 0.9));
        k.start(t);
    },
    zap(kesto = 0.5) {
        aaniKone(); const t = ac.currentTime;
        const o = ac.createOscillator();
        o.type = "sawtooth";
        for (let s = 0; s < kesto; s += 0.015) o.frequency.setValueAtTime(arvo(60, 900), t + s);
        const sr = saro(80);
        o.connect(sr); sr.connect(verho(t, kesto, 0.2));
        o.start(t); o.stop(t + kesto);
        kohinaPurske(t, kesto, "highpass", 5000, 0.15);
    },
    arpeggio(kesto = 1, askel = 0.05, pohja = 220) {
        aaniKone(); const t = ac.currentTime;
        const o = ac.createOscillator();
        o.type = "square";
        const savelet = [0, 4, 7, 12, 16, 19, 24, 19, 16, 12, 7, 4];
        let i = 0;
        for (let s = 0; s < kesto; s += askel) {
            o.frequency.setValueAtTime(pohja * 2 ** (savelet[i++ % savelet.length] / 12), t + s);
        }
        o.connect(verho(t, kesto, 0.12));
        o.start(t); o.stop(t + kesto);
    },
    piippi(hz = 880, kesto = 0.12, viive = 0, aalto = "square", huippu = 0.15) {
        aaniKone(); const t = ac.currentTime + viive;
        oskillaattori(aalto, t, kesto, [[0, hz]], verho(t, kesto, huippu));
    },
    syke() {
        aaniKone(); const t = ac.currentTime;
        oskillaattori("sine", t, 0.15, [[0, 90], [0.15, 40]], verho(t, 0.15, 0.9));
        oskillaattori("sine", t + 0.18, 0.15, [[0, 80], [0.15, 35]], verho(t + 0.18, 0.15, 0.7));
    },
    poks() {
        aaniKone(); const t = ac.currentTime;
        oskillaattori("sine", t, 0.09, [[0, arvo(700, 1100)], [0.09, 120]], verho(t, 0.09, 0.4));
    },
    kamera() {
        aaniKone(); const t = ac.currentTime;
        kohinaPurske(t, 0.03, "highpass", 3000, 0.5);
        kohinaPurske(t + 0.07, 0.04, "highpass", 2000, 0.4);
    },
    warp(kesto = 1.5) {
        aaniKone(); const t = ac.currentTime;
        oskillaattori("sine", t, kesto, [[0, 80], [kesto, 3000]], verhoHidas(t, kesto, 0.3, kesto * 0.9));
        oskillaattori("sawtooth", t, kesto, [[0, 40], [kesto, 1500]], verhoHidas(t, kesto, 0.12, kesto * 0.9));
        oskillaattori("sine", t + kesto, 0.6, [[0, 150], [0.6, 30]], verho(t + kesto, 0.6, 1));
        kohinaPurske(t + kesto, 0.8, "lowpass", 900, 0.7);
    },
    ufo(kesto = 3) {
        aaniKone(); const t = ac.currentTime;
        const o = vibrato("sine", t, kesto, 700, 7, 90, verho(t, kesto, 0.2));
        o.frequency.setValueAtTime(700, t);
        o.frequency.linearRampToValueAtTime(1300, t + kesto * 0.4);
        o.frequency.linearRampToValueAtTime(400, t + kesto);
    },
    wobble(kesto = 2, nopeus = 4) {
        aaniKone(); const t = ac.currentTime;
        const f = ac.createBiquadFilter(), lfo = ac.createOscillator(), lg = ac.createGain();
        f.type = "lowpass"; f.Q.value = 10; f.frequency.value = 700;
        lfo.frequency.value = nopeus; lg.gain.value = 600;
        lfo.connect(lg); lg.connect(f.frequency);
        f.connect(verho(t, kesto, 0.35));
        oskillaattori("sawtooth", t, kesto, [[0, 55]], f);
        oskillaattori("sawtooth", t, kesto, [[0, 55.7]], f);
        lfo.start(t); lfo.stop(t + kesto);
    },
    basso() {
        aaniKone(); const t = ac.currentTime;
        const sr = saro(20);
        sr.connect(verho(t, 1.4, 0.5));
        oskillaattori("sine", t, 1.4, [[0, 90], [1.4, 30]], sr);
    },
    halytys(kesto = 2) {
        aaniKone(); const t = ac.currentTime;
        const o = ac.createOscillator();
        o.type = "square";
        for (let s = 0, i = 0; s < kesto; s += 0.12, i++) o.frequency.setValueAtTime(i % 2 ? 720 : 960, t + s);
        o.connect(verho(t, kesto, 0.13));
        o.start(t); o.stop(t + kesto);
    },
    lasi() {
        aaniKone(); const t = ac.currentTime;
        kohinaPurske(t, 0.5, "highpass", 3000, 0.6);
        for (let i = 0; i < 16; i++) {
            const a = t + arvo(0, 0.7);
            oskillaattori("sine", a, 0.15, [[0, arvo(2500, 7000)]], verho(a, 0.15, 0.07));
        }
    },
    ratina(kesto = 3) {
        aaniKone(); const t = ac.currentTime;
        for (let i = 0; i < kesto * 25; i++) {
            kohinaPurske(t + arvo(0, kesto), 0.03, "bandpass", arvo(800, 4000), 0.35, 3);
        }
        const k = kohina(kesto), f = ac.createBiquadFilter();
        f.type = "lowpass"; f.frequency.value = 400;
        k.connect(f); f.connect(verhoHidas(t, kesto, 0.4, kesto * 0.3));
        k.start(t);
    },
    aalto(kesto = 3) {
        aaniKone(); const t = ac.currentTime;
        const k = kohina(kesto), f = ac.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.setValueAtTime(250, t);
        f.frequency.exponentialRampToValueAtTime(3000, t + kesto * 0.5);
        f.frequency.exponentialRampToValueAtTime(200, t + kesto);
        k.connect(f); f.connect(verhoHidas(t, kesto, 0.8, kesto * 0.5));
        k.start(t);
    },
    vihellys(kesto = 0.9) {
        aaniKone(); const t = ac.currentTime;
        oskillaattori("sine", t, kesto, [[0, 2600], [kesto, 300]], verhoHidas(t, kesto, 0.1, kesto * 0.8));
    },
    orina(kesto = 1.6) {
        aaniKone(); const t = ac.currentTime;
        const f = ac.createBiquadFilter();
        f.type = "bandpass"; f.frequency.value = 500; f.Q.value = 3;
        f.connect(verhoHidas(t, kesto, 0.6, 0.4));
        const o = vibrato("sawtooth", t, kesto, arvo(75, 95), 5, 6, f);
        o.frequency.linearRampToValueAtTime(65, t + kesto);
    },
    nauru(pohja = 320) {
        aaniKone(); const t = ac.currentTime;
        const f = ac.createBiquadFilter();
        f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 2;
        f.connect(paa);
        for (let i = 0; i < 7; i++) {
            const a = t + i * 0.17;
            const g = ac.createGain();
            g.gain.setValueAtTime(0.0001, a);
            g.gain.exponentialRampToValueAtTime(0.5, a + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, a + 0.13);
            g.connect(f);
            oskillaattori("square", a, 0.13, [[0, pohja - i * pohja * 0.06], [0.13, pohja * 0.8 - i * pohja * 0.06]], g);
        }
    },
    naputus(kesto = 1.5) {
        aaniKone(); const t = ac.currentTime;
        for (let s = 0; s < kesto; s += arvo(0.04, 0.11)) kohinaPurske(t + s, 0.03, "highpass", 2500, 0.3);
    },
    imu(kesto = 2.5) {
        aaniKone(); const t = ac.currentTime;
        oskillaattori("sine", t, kesto, [[0, 500], [kesto, 25]], verho(t, kesto, 0.5));
        const k = kohina(kesto), f = ac.createBiquadFilter();
        f.type = "bandpass"; f.Q.value = 3;
        f.frequency.setValueAtTime(4000, t);
        f.frequency.exponentialRampToValueAtTime(100, t + kesto);
        k.connect(f); f.connect(verhoHidas(t, kesto, 0.6, kesto * 0.7));
        k.start(t);
    },
    virhe() {
        aaniKone(); const t = ac.currentTime;
        oskillaattori("triangle", t, 0.1, [[0, 880]], verho(t, 0.1, 0.3));
        oskillaattori("triangle", t + 0.1, 0.3, [[0, 587]], verho(t + 0.1, 0.3, 0.3));
    },
    kolina(kesto = 1.5) {
        aaniKone(); const t = ac.currentTime;
        for (let i = 0; i < 25; i++) {
            const a = t + arvo(0, kesto);
            oskillaattori("square", a, 0.06, [[0, arvo(200, 2000)], [0.06, arvo(80, 400)]], verho(a, 0.06, 0.12));
            kohinaPurske(a, 0.08, "bandpass", arvo(500, 3000), 0.3, 2);
        }
    },
    drone(kesto = 4) {
        aaniKone(); const t = ac.currentTime;
        const f = ac.createBiquadFilter();
        f.type = "lowpass"; f.frequency.value = 350;
        f.connect(verhoHidas(t, kesto, 0.4, kesto * 0.4));
        for (const hz of [41, 41.6, 61.7, 82.3]) oskillaattori("sawtooth", t, kesto, [[0, hz]], f);
    },
    bitti(viive = 0) {
        aaniKone(); const t = ac.currentTime + viive;
        oskillaattori("sine", t, 0.05, [[0, arvo(1000, 4000)]], verho(t, 0.05, 0.08));
    },
});

// =====================================================================
// 20 EPILEPSIATILAN EFEKTIÄ (vain kun epilepsiaturvallisuus on POIS)
// =====================================================================

function salamaViiva() {
    let x = arvo(0.1, 0.9) * leveys(), y = 0, pisteet = `${x},0`;
    while (y < korkeus()) {
        x += arvo(-70, 70);
        y += arvo(30, 90);
        pisteet += ` ${x.toFixed(0)},${y.toFixed(0)}`;
    }
    const d = kerros("z-index:10000;");
    d.innerHTML = `<svg width="100%" height="100%" viewBox="0 0 ${leveys()} ${korkeus()}">
        <polyline points="${pisteet}" fill="none" stroke="white" stroke-width="6"
            style="filter:drop-shadow(0 0 14px #8cf) drop-shadow(0 0 30px #8cf)"/></svg>`;
    d.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, easing: "steps(4)" }).onfinish = () => d.remove();
}

const epilepsiaEfektit = [
    {
        nimi: "SALAMAMYRSKY",
        aja: voima => {
            syna.ukkonen();
            const tumma = kerros("background:#05051a; opacity:0;");
            tumma.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.1 }, { opacity: 0.9, offset: 0.9 }, { opacity: 0 }],
                { duration: 3200 }).onfinish = () => tumma.remove();
            for (let i = 0; i < 6 + 2 * voima; i++) {
                ajasta(() => {
                    peite.style.background = "white";
                    peite.animate([{ opacity: 1 }, { opacity: 0 }, { opacity: 0.9 }, { opacity: 0 }], { duration: 200 });
                    salamaViiva();
                    tarise(document.body, 0.6 * voima, 300);
                    if (Math.random() < 0.4) syna.ukkonen();
                }, arvo(100, 3000));
            }
            huuto("⚡ SALAMAMYRSKY ⚡", "#b8d8ff");
        },
    },
    {
        nimi: "NEGATIIVIPOMMI",
        aja: voima => {
            syna.basso(); syna.zap(1.4);
            vilkuta(document.body, 1600, 14, i => ({
                filter: i % 2 ? "invert(1) hue-rotate(180deg) contrast(1.8)" : "none",
                transform: `scale(${i % 2 ? 1.15 : 0.95})`,
            }));
            tarise(document.body, voima, 1600);
            huuto("NEGATIIVIPOMMI", "white");
        },
    },
    {
        nimi: "SATEENKAARI",
        aja: () => {
            syna.arpeggio(2.5, 0.04, 330);
            vilkuta(peite, 2500, 20, i => ({ opacity: 0.85, backgroundColor: `hsl(${i * 47 % 360}, 100%, 50%)` }));
            document.body.animate([{ filter: "saturate(1)" }, { filter: "saturate(8)" }, { filter: "saturate(1)" }],
                { duration: 2500 });
            huuto("🌈 SATEENKAARI 🌈", `hsl(${arvo(0, 360)}, 100%, 60%)`);
        },
    },
    {
        nimi: "SHAKKILAUTA",
        aja: () => {
            const lauta = kerros(`background: repeating-conic-gradient(#000 0 25%, #fff 0 50%) 0 0 / 90px 90px;
                mix-blend-mode: difference; inset: -40%;`);
            vilkuta(lauta, 2000, 12, i => ({
                filter: i % 2 ? "invert(1)" : "none",
                transform: `scale(${1 + (i % 3) * 0.3}) rotate(${i * 15}deg)`,
            })).onfinish = () => lauta.remove();
            for (let i = 0; i < 16; i++) syna.piippi(i % 2 ? 880 : 440, 0.08, i * 0.125);
            huuto("♟ SHAKKIMATTI ♟", "white");
        },
    },
    {
        nimi: "POLIISIRATSIA",
        aja: voima => {
            syna.sireeni(3); syna.halytys(3);
            vilkuta(peite, 3000, 20, i => ({ opacity: 0.8, backgroundColor: i % 2 ? "red" : "blue" }));
            const [x, y] = napinKeskikohta();
            for (let i = 0; i < 10 * voima; i++) {
                partikkeli("🚨", x, y, arvo(-700, 700), arvo(-1100, -400), 2000, arvo(30, 60));
            }
            tarise(document.body, voima, 3000);
            huuto("🚨 POLIISIRATSIA 🚨", "#3d8bff");
        },
    },
    {
        nimi: "HYPNOTUNNELI",
        aja: () => {
            syna.warp(2.6);
            const tunneli = kerros(`inset: -50%; background: repeating-radial-gradient(circle,
                #000 0 20px, #ff00ff 20px 40px, #000 40px 60px, #00ffff 60px 80px); mix-blend-mode: hard-light;`);
            tunneli.animate([
                { transform: "scale(0.4) rotate(0deg)", filter: "hue-rotate(0deg)" },
                { transform: "scale(2.5) rotate(90deg)", filter: "hue-rotate(360deg)" },
            ], { duration: 300, iterations: 10 }).onfinish = () => tunneli.remove();
            huuto("👁 KATSO SYVÄLLE 👁", "#ff00ff");
        },
    },
    {
        nimi: "TV-LUMI",
        aja: () => {
            aaniKone(); kohinaPurske(ac.currentTime, 2.2, "highpass", 800, 0.35);
            const c = kangas(0.25), g = c.getContext("2d");
            const kuva = g.createImageData(c.width, c.height), d = kuva.data;
            silmukka(2200, () => {
                for (let i = 0; i < d.length; i += 4) {
                    d[i] = d[i + 1] = d[i + 2] = Math.random() * 255;
                    d[i + 3] = 235;
                }
                g.putImageData(kuva, 0, 0);
            }, () => c.remove());
            huuto("📺 EI SIGNAALIA 📺", "white");
        },
    },
    {
        nimi: "PIKSELIMYRSKY",
        aja: () => {
            syna.glitch(2.2);
            for (let i = 0; i < 30; i++) syna.bitti(i * 0.07);
            const c = kangas(), g = c.getContext("2d");
            c.width = 24; c.height = 14;
            c.style.mixBlendMode = "difference";
            silmukka(2200, () => {
                for (let x = 0; x < 24; x++) for (let y = 0; y < 14; y++) {
                    g.fillStyle = `hsl(${arvo(0, 360)}, 100%, ${arvo(30, 70)}%)`;
                    g.fillRect(x, y, 1, 1);
                }
            }, () => c.remove());
            huuto("PIKSELIMYRSKY", "#3dff6e");
        },
    },
    {
        nimi: "SPIRAALI",
        aja: () => {
            syna.wobble(3, 8);
            const s = kerros(`inset: -60%; background: repeating-conic-gradient(from 0deg,
                #ff0 0 10deg, #f0f 10deg 20deg, #0ff 20deg 30deg); mix-blend-mode: multiply;`);
            s.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }],
                { duration: 250, iterations: 12 }).onfinish = () => s.remove();
            vilkuta(s, 3000, 10, i => ({ filter: `hue-rotate(${i * 90}deg) contrast(${1 + (i % 2)})` }));
            huuto("🌀 SPIRAALI 🌀", "#ffd23f");
        },
    },
    {
        nimi: "SÄHKÖKATKO",
        aja: () => {
            const musta = kerros("background:black;");
            vilkuta(musta, 2500, 15, () => ({ opacity: Math.random() < 0.35 ? 0 : 1 })).onfinish = () => musta.remove();
            for (let i = 0; i < 5; i++) ajasta(() => syna.zap(0.3), i * 500);
            syna.syke();
            huuto("SÄHKÖKATKO", "#ffd23f");
        },
    },
    {
        nimi: "ELEMENTTIDISKO",
        aja: () => {
            syna.basso(); syna.arpeggio(2.5, 0.06, 165);
            for (const el of elementit()) {
                vilkuta(el, 2500, arvo(8, 20), () => ({
                    filter: `hue-rotate(${arvo(0, 360)}deg) saturate(5) brightness(${arvo(0.5, 2.5)})` +
                        (Math.random() < 0.3 ? " invert(1)" : ""),
                    transform: `scale(${arvo(0.8, 1.3)}) rotate(${arvo(-15, 15)}deg)`,
                }));
            }
            huuto("🪩 ELEMENTTIDISKO 🪩", "#ff00ff");
        },
    },
    {
        nimi: "PAPARAZZIT",
        aja: voima => {
            for (let i = 0; i < 25 * voima; i++) {
                ajasta(() => {
                    const x = arvo(0, leveys()), y = arvo(0, korkeus());
                    const f = kerros(`z-index:10000; background: radial-gradient(circle at ${x}px ${y}px,
                        white 0, rgba(255,255,255,.9) 80px, transparent 400px);`);
                    f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150 }).onfinish = () => f.remove();
                    syna.kamera();
                }, arvo(0, 2500));
            }
            huuto("📸 PAPARAZZIT 📸", "white");
        },
    },
    {
        nimi: "LASERSHOW",
        aja: () => {
            const musta = kerros("background:black; opacity:0; z-index:9997;");
            musta.animate([{ opacity: 0 }, { opacity: 0.7, offset: 0.1 }, { opacity: 0.7, offset: 0.9 }, { opacity: 0 }],
                { duration: 3000 }).onfinish = () => musta.remove();
            for (let i = 0; i < 14; i++) {
                const v = satunnainen(["#f00", "#0f0", "#0ff", "#f0f", "#ff0"]);
                const sade = kerros(`left:50%; right:auto; top:auto; bottom:0; width:4px; height:160vh;
                    transform-origin:50% 100%; background:${v}; box-shadow:0 0 12px ${v}, 0 0 30px ${v}; z-index:10000;`);
                const kulma = arvo(-75, 75), kesto = arvo(300, 700);
                sade.animate([
                    { transform: `translateX(-50%) rotate(${kulma}deg)` },
                    { transform: `translateX(-50%) rotate(${-kulma}deg)` },
                ], { duration: kesto, iterations: Math.ceil(3000 / kesto), direction: "alternate" });
                vilkuta(sade, 3000, arvo(6, 14), j => ({ opacity: j % 2 ? 0.1 : 1 })).onfinish = () => sade.remove();
            }
            for (let i = 0; i < 15; i++) ajasta(syna.laser, i * 200);
            huuto("LASERSHOW", "#0f0");
        },
    },
    {
        nimi: "HYPERAVARUUS",
        aja: () => {
            syna.warp(1.8);
            const musta = kerros("background:black; opacity:0; z-index:9997;");
            musta.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }],
                { duration: 2400 }).onfinish = () => musta.remove();
            const matka = Math.hypot(leveys(), korkeus()) * 0.6;
            for (let i = 0; i < 80; i++) {
                const t = kerros(`left:50%; top:50%; right:auto; bottom:auto; width:3px; height:3px;
                    background:white; border-radius:2px;`);
                const k = arvo(0, 360);
                t.animate([
                    { transform: `rotate(${k}deg) translateX(0) scaleX(1)`, opacity: 0 },
                    { transform: `rotate(${k}deg) translateX(${matka}px) scaleX(60)`, opacity: 1 },
                ], { duration: arvo(350, 800), iterations: 3, delay: arvo(0, 400), easing: "ease-in" })
                    .onfinish = () => t.remove();
            }
            ajasta(() => {
                peite.style.background = "white";
                peite.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600 });
                tarise(document.body, 2, 600);
            }, 1800);
            huuto("HYPERAVARUUS", "#00ffff");
        },
    },
    {
        nimi: "GLITCH-HELVETTI",
        aja: voima => {
            syna.glitch(2); syna.zap(2);
            vilkuta(document.body, 2000, 25, () => ({
                filter: `hue-rotate(${arvo(0, 360)}deg) contrast(${arvo(1, 4)}) saturate(${arvo(0, 10)})` +
                    (Math.random() < 0.5 ? " invert(1)" : ""),
                transform: `translate(${arvo(-40, 40) * voima / 2}px, ${arvo(-20, 20)}px) skewX(${arvo(-20, 20)}deg)`,
                clipPath: `inset(${arvo(0, 20)}% 0 ${arvo(0, 20)}% 0)`,
            }));
            huuto("G̷L̷I̷T̷C̷H̷", "#ff2121");
        },
    },
    {
        nimi: "SYKE",
        aja: () => {
            let hetki = 0, vali = 700;
            while (hetki < 4000) {
                const kesto = Math.max(80, vali * 0.6);
                ajasta(() => {
                    syna.syke();
                    peite.style.background = "#c00000";
                    peite.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: kesto });
                    document.body.animate([{ transform: "scale(1.08)" }, { transform: "scale(1)" }],
                        { duration: 200, composite: "add" });
                }, hetki);
                hetki += vali;
                vali = Math.max(70, vali * 0.8);
            }
            huuto("❤️ SYKE NOUSEE ❤️", "#ff2121");
        },
    },
    {
        nimi: "VÄRIPOMMIT",
        aja: voima => {
            for (let i = 0; i < 20 * voima; i++) {
                ajasta(() => {
                    const x = arvo(0, leveys()), y = arvo(0, korkeus());
                    const r = kerros(`left:${x}px; top:${y}px; right:auto; bottom:auto; width:20px; height:20px;
                        border-radius:50%; background:hsl(${arvo(0, 360)}, 100%, 55%); mix-blend-mode:difference; z-index:10000;`);
                    r.animate([
                        { transform: "translate(-50%, -50%) scale(1)", opacity: 1 },
                        { transform: "translate(-50%, -50%) scale(120)", opacity: 0 },
                    ], { duration: 600, easing: "ease-out" }).onfinish = () => r.remove();
                    syna.poks();
                }, i * 90);
            }
            huuto("💥 VÄRIPOMMIT 💥", "#ff00ff");
        },
    },
    {
        nimi: "UFO-SIEPPAUS",
        aja: () => {
            syna.ufo(3);
            const valo = kerros(`left:50%; right:auto; width:420px; transform:translateX(-50%); z-index:9997;
                background: linear-gradient(rgba(120,255,120,.9), rgba(120,255,120,.15));
                clip-path: polygon(45% 0, 55% 0, 100% 100%, 0 100%); mix-blend-mode: screen;`);
            vilkuta(valo, 3000, 16, i => ({ opacity: i % 2 ? 0.3 : 1 })).onfinish = () => valo.remove();
            const ufo = kerros("left:50%; right:auto; bottom:auto; top:-20px; font-size:120px; line-height:1; z-index:10000;");
            ufo.textContent = "🛸";
            ufo.animate([
                { transform: "translate(-50%, -150%)" },
                { transform: "translate(-50%, 0) rotate(-8deg)", offset: 0.15 },
                { transform: "translate(-50%, 0) rotate(8deg)", offset: 0.85 },
                { transform: "translate(-50%, -150%)" },
            ], { duration: 3000 }).onfinish = () => ufo.remove();
            for (const el of elementit()) {
                const [x, y] = keskikohta(el);
                el.animate([
                    { transform: "none" },
                    { transform: `translate(${leveys() / 2 - x}px, ${80 - y}px) scale(0.2) rotate(720deg)`, offset: 0.6 },
                    { transform: `translate(${leveys() / 2 - x}px, ${80 - y}px) scale(0.2) rotate(720deg)`, offset: 0.75 },
                    { transform: "none" },
                ], { duration: 3000, easing: "ease-in-out" });
            }
            huuto("👽 SIEPPAUS 👽", "#3dff6e");
        },
    },
    {
        nimi: "SALAMATEKSTI",
        aja: () => {
            syna.arpeggio(2.4, 0.09, 110); syna.basso();
            const sanat = ["UG", "AG", "PUPU", "KAKA", "MUNAVOI", "🦉", "🐟", "HIENO", "NAPPI", "💀", "APUA"];
            const t = kerros(`display:flex; align-items:center; justify-content:center; z-index:10001;
                font: 900 min(28vw, 300px) Impact, "Arial Black", sans-serif;`);
            let edellinen = -1;
            silmukka(2400, (_, ms) => {
                const n = Math.floor(ms / 90);
                if (n === edellinen) return;
                edellinen = n;
                const savy = arvo(0, 360);
                t.textContent = sanat[n % sanat.length];
                t.style.color = `hsl(${savy}, 100%, 50%)`;
                t.style.background = `hsl(${(savy + 180) % 360}, 100%, 50%)`;
            }, () => t.remove());
        },
    },
    {
        nimi: "YLIKUORMITUS",
        aja: voima => {
            syna.halytys(3); syna.zap(1.5); syna.jyrina(3, 2);
            strobo(3000, 15);
            vilkuta(document.body, 3000, 10, i => ({ filter: i % 2 ? "invert(1) saturate(4)" : "contrast(3) hue-rotate(90deg)" }));
            tarise(document.body, 3 * voima, 3000);
            for (const el of elementit()) tarise(el, 2 * voima, 3000);
            huuto("⚠️ YLIKUORMITUS ⚠️", "#ffd23f");
        },
    },
];

// Lisätään hulluihin efekteihin, joita ajetaan vain epilepsiaturvallisuuden ollessa POIS
hulluEfektit.push(...epilepsiaEfektit);

// =====================================================================
// 20 VAARALLISEN TILAN EFEKTIÄ
// =====================================================================

// Kirjainkaaoksen alkuperäiset tekstit, jotta ne voi aina palauttaa
const alkuperaisetTekstit = new Map();
function tekstisolmut() {
    const kulkija = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode: n => n.parentElement.closest("script, style, .partikkeli") || !n.nodeValue.trim()
            ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    const solmut = [];
    while (kulkija.nextNode()) solmut.push(kulkija.currentNode);
    return solmut;
}
function palautaTekstit() {
    for (const [solmu, teksti] of alkuperaisetTekstit) solmu.nodeValue = teksti;
    alkuperaisetTekstit.clear();
    siivoukset.delete(palautaTekstit);
}

let nappiPakenee = false;
let viimeisinPomppu = 0;

const kursoriSvg = `<svg width="22" height="32" viewBox="0 0 22 32">
    <path d="M1 1 L1 25 L7 19 L11 30 L15 28 L11 18 L19 18 Z" fill="white" stroke="black" stroke-width="2"/></svg>`;

const vaarallisetEfektit = [
    {
        nimi: "SININEN RUUTU",
        aja: () => {
            syna.virhe(); syna.jyrina(0.6, 0.5);
            const r = kerros(`background:#1a5fb4; color:white; font-family:"Segoe UI", Arial, sans-serif;
                padding:8vh 10vw; pointer-events:auto; cursor:none; z-index:10002;
                display:flex; flex-direction:column; gap:24px;`);
            r.innerHTML = `
                <div style="font-size:120px; line-height:1">:(</div>
                <div style="font-size:28px; max-width:900px">Hieno nappi kohtasi ongelman eikä kestänyt näin paljon
                    hienoutta. Keräämme munavoita ja käynnistämme sivun uudelleen.</div>
                <div style="font-size:28px"><span class="prosentti">0</span> % valmis</div>
                <div style="font-size:16px; opacity:.8">Pysäytyskoodi: UG_AG_LIIKAA_KAAOSTA</div>`;
            const p = r.querySelector(".prosentti");
            for (let i = 1; i <= 10; i++) ajasta(() => { p.textContent = i * 10; }, i * 300);
            ajasta(() => { r.remove(); huuto("HEHE, PILAA 😜", "#3dff6e"); syna.nauru(); }, 3300);
        },
    },
    {
        nimi: "SULAMINEN",
        aja: () => {
            aaniKone();
            const t = ac.currentTime;
            const o = vibrato("sine", t, 3, 400, 8, 40, verho(t, 3, 0.35));
            o.frequency.exponentialRampToValueAtTime(60, t + 3);
            for (const el of elementit()) {
                const sula = `translateY(${arvo(40, 140)}px) scaleY(${arvo(1.6, 2.6)}) scaleX(0.8) skewX(${arvo(-15, 15)}deg)`;
                el.animate([
                    { transform: "none", filter: "none", transformOrigin: "50% 0" },
                    { transform: sula, filter: "blur(3px)", transformOrigin: "50% 0", offset: 0.6 },
                    { transform: sula, filter: "blur(3px)", transformOrigin: "50% 0", offset: 0.8 },
                    { transform: "none", filter: "none", transformOrigin: "50% 0" },
                ], { duration: 3500, easing: "ease-in" });
            }
            document.body.animate([{ filter: "none" }, { filter: "sepia(1) saturate(3) hue-rotate(-20deg)" }, { filter: "none" }],
                { duration: 3500 });
            for (let i = 0; i < 30; i++) {
                ajasta(() => partikkeli("💧", arvo(0, leveys()), arvo(0, korkeus() / 2), 0, 0, 1800, arvo(20, 40)), i * 100);
            }
            huuto("SULAMINEN", "#ff7a1a");
        },
    },
    {
        nimi: "MUSTA AUKKO",
        aja: () => {
            syna.imu(3);
            ajasta(syna.rajahdys, 3000);
            const aukko = kerros(`left:50%; top:50%; right:auto; bottom:auto; width:200px; height:200px; margin:-100px 0 0 -100px;
                border-radius:50%; background:radial-gradient(circle, #000 40%, #4b0082 60%, transparent 70%);
                box-shadow:0 0 80px 30px #4b0082; z-index:9997;`);
            aukko.animate([
                { transform: "scale(0) rotate(0deg)" },
                { transform: "scale(1.5) rotate(360deg)", offset: 0.2 },
                { transform: "scale(1.8) rotate(1080deg)", offset: 0.7 },
                { transform: "scale(0) rotate(1440deg)" },
            ], { duration: 4000 }).onfinish = () => aukko.remove();
            for (const el of elementit()) {
                const [x, y] = keskikohta(el);
                const dx = leveys() / 2 - x, dy = korkeus() / 2 - y;
                el.animate([
                    { transform: "none" },
                    { transform: `translate(${dx * 0.3}px, ${dy * 0.3}px) rotate(180deg) scale(0.8)`, offset: 0.3 },
                    { transform: `translate(${dx}px, ${dy}px) rotate(900deg) scale(0)`, offset: 0.6 },
                    { transform: `translate(${dx}px, ${dy}px) scale(0)`, offset: 0.75, easing: "cubic-bezier(.2, 1.6, .4, 1)" },
                    { transform: "none" },
                ], { duration: 4000, easing: "ease-in" });
            }
            huuto("MUSTA AUKKO", "#b388ff");
        },
    },
    {
        nimi: "KIRJAINKAAOS",
        aja: () => {
            const merkit = [..."ÄÖÅ#%&@$!?¤§ΩΣЖЯ漢字01☠"];
            const solmut = tekstisolmut();
            for (const n of solmut) if (!alkuperaisetTekstit.has(n)) alkuperaisetTekstit.set(n, n.nodeValue);
            siivoukset.add(palautaTekstit);
            for (let k = 0; k < 25; k++) {
                ajasta(() => {
                    for (const n of solmut) {
                        const alkup = alkuperaisetTekstit.get(n);
                        if (alkup === undefined) continue;
                        n.nodeValue = [...alkup].map(c => c.trim() && Math.random() < 0.6 ? satunnainen(merkit) : c).join("");
                    }
                }, k * 100);
            }
            ajasta(palautaTekstit, 2600);
            syna.naputus(2.5);
            huuto("K1RJ41NK44OS", "#3dff6e");
        },
    },
    {
        nimi: "KARKAAVA NAPPI",
        aja: () => {
            if (nappiPakenee) return;
            nappiPakenee = true;
            let x = 0, y = 0;
            const pakene = () => {
                const [cx, cy, r] = keskikohta(nappi);
                const dx = cx - hiiri.x, dy = cy - hiiri.y, etaisyys = Math.hypot(dx, dy) || 1;
                if (etaisyys > 170) return;
                const k = 230 / etaisyys;
                const pohjaX = cx - x, pohjaY = cy - y; // napin paikka ilman siirtoa
                x = Math.min(leveys() - r.width / 2, Math.max(r.width / 2, cx + dx * k * arvo(0.6, 1.3))) - pohjaX;
                y = Math.min(korkeus() - r.height / 2, Math.max(r.height / 2, cy + dy * k * arvo(0.6, 1.3))) - pohjaY;
                nappi.style.transition = "transform 0.25s cubic-bezier(.2, 1.6, .4, 1)";
                nappi.style.transform = `translate(${x}px, ${y}px) rotate(${arvo(-20, 20)}deg)`;
                if (Math.random() < 0.3) syna.piippi(arvo(600, 1400), 0.06, 0, "sine", 0.1);
            };
            document.addEventListener("mousemove", pakene);
            const lopeta = () => {
                document.removeEventListener("mousemove", pakene);
                nappi.style.transform = "";
                nappi.style.transition = "";
                nappiPakenee = false;
                siivoukset.delete(lopeta);
            };
            siivoukset.add(lopeta);
            ajasta(lopeta, 5000);
            syna.nauru();
            huuto("NAPPI PAKENEE!", "#ffd23f");
        },
    },
    {
        nimi: "ROMAHDUS",
        aja: () => {
            syna.kolina(2.5);
            elementit().forEach((el, i) => {
                const [, , r] = keskikohta(el);
                const pudotus = korkeus() - r.top + 200;
                const n = Math.min(i, 15);
                el.animate([
                    { transform: "none" },
                    { transform: `rotate(${arvo(-8, 8)}deg)`, offset: 0.1 + n * 0.02 },
                    { transform: `translateY(${pudotus}px) rotate(${arvo(-120, 120)}deg)`, offset: 0.35 + n * 0.02 },
                    { transform: `translateY(${pudotus}px)`, offset: 0.8 },
                    { transform: "none" },
                ], { duration: 4500, easing: "ease-in" });
            });
            ajasta(() => { syna.tomahdys(); tarise(document.body, 2, 600); }, 1700);
            ajasta(syna.boing, 3800);
            huuto("SIVU ROMAHTAA", "#ff7a1a");
        },
    },
    {
        nimi: "VIRHEIKKUNAT",
        aja: voima => {
            const viestit = ["Pöllö.exe ei vastaa", "Liikaa munavoita!", "Ug ag: tuntematon virhe",
                "Kala pyörii liian nopeasti", "Pupu kaka havaittu", "Hienous ylitti 9000",
                "Virhe 404: järkeä ei löytynyt", "Nappi on väsynyt", "Apina #11 karkasi", "Muisti loppui (munavoi)"];
            for (let i = 0; i < 12 + 4 * voima; i++) {
                ajasta(() => {
                    const w = document.createElement("div");
                    w.className = "partikkeli";
                    w.style.cssText = `position:fixed; left:${arvo(0, Math.max(0, leveys() - 300))}px;
                        top:${arvo(0, Math.max(0, korkeus() - 140))}px; width:300px; z-index:10002; color:black;
                        background:#c0c0c0; border:2px outset #fff; box-shadow:4px 4px 0 rgba(0,0,0,.5);
                        font:14px Tahoma, Arial, sans-serif;`;
                    const otsikko = document.createElement("div");
                    otsikko.style.cssText = "background:linear-gradient(90deg, #000080, #1084d0); color:white; padding:3px 6px; font-weight:bold;";
                    otsikko.textContent = "Hieno nappi";
                    const viesti = document.createElement("div");
                    viesti.style.cssText = "padding:14px; display:flex; gap:12px; align-items:center;";
                    viesti.textContent = "⚠️ " + satunnainen(viestit);
                    const ok = document.createElement("button");
                    ok.textContent = "OK";
                    ok.style.cssText = "display:block; margin:0 auto 10px; padding:2px 24px; font:inherit; cursor:pointer;";
                    ok.onclick = () => { w.remove(); syna.poks(); };
                    w.append(otsikko, viesti, ok);
                    document.body.appendChild(w);
                    w.animate([{ transform: "scale(0)" }, { transform: "scale(1)" }], { duration: 150, easing: "ease-out" });
                    syna.virhe();
                    ajasta(() => w.remove(), 8000);
                }, i * 180);
            }
        },
    },
    {
        nimi: "YDINPOMMI", vilkkuu: true,
        aja: voima => {
            ["3", "2", "1"].forEach((n, i) => ajasta(() => { huuto(n, "#ff2121"); syna.piippi(880, 0.15); }, i * 700));
            ajasta(() => {
                syna.rajahdys(); syna.jyrina(5, 3); syna.basso();
                peite.style.background = "#fff3c0";
                peite.animate([{ opacity: 1 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }], { duration: 3000 });
                const tulipallo = kerros(`left:50%; top:auto; bottom:-150px; right:auto; width:300px; height:300px; margin-left:-150px;
                    border-radius:50%; z-index:10000;
                    background:radial-gradient(circle, #fff 0, #ffe066 25%, #ff7a1a 50%, #c00 70%, transparent 72%);`);
                tulipallo.animate([
                    { transform: "scale(0)", opacity: 1 },
                    { transform: "scale(4)", opacity: 1, offset: 0.4 },
                    { transform: "scale(6) translateY(-30px)", opacity: 0 },
                ], { duration: 4000, easing: "ease-out" }).onfinish = () => tulipallo.remove();
                document.body.animate([{ filter: "sepia(1) saturate(4) brightness(1.4)" }, { filter: "none" }], { duration: 5000 });
                tarise(document.body, 4 * voima, 4000);
                for (const el of elementit()) {
                    const [x, y] = keskikohta(el);
                    const dx = x - leveys() / 2, dy = y - korkeus();
                    const k = 600 / (Math.hypot(dx, dy) || 1);
                    el.animate([
                        { transform: "none" },
                        { transform: `translate(${dx * k}px, ${dy * k}px) rotate(${arvo(-90, 90)}deg)`, offset: 0.2 },
                        { transform: "none" },
                    ], { duration: 3500, easing: "ease-out" });
                }
                huuto("☢️ YDINPOMMI ☢️", "#ffd23f");
            }, 2100);
        },
    },
    {
        nimi: "ITSETUHO",
        aja: voima => {
            const punainen = kerros("background:radial-gradient(transparent 30%, rgba(255,0,0,.6)); opacity:0;");
            punainen.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: 1000, iterations: 5 });
            for (let i = 0; i < 5; i++) {
                ajasta(() => { huuto(`SIVU TUHOUTUU ${5 - i}`, "#ff2121"); syna.piippi(1200, 0.3, 0, "square", 0.12); }, i * 1000);
            }
            ajasta(() => {
                punainen.remove();
                syna.rajahdys(); syna.kolina(2);
                tarise(document.body, 3 * voima, 1200);
                const [x, y] = napinKeskikohta();
                for (let i = 0; i < 30; i++) {
                    const kulma = arvo(0, Math.PI * 2), nopeus = arvo(300, 1000);
                    partikkeli(satunnainen(["💥", "🔩", "⚙️", "🧱", "💀"]), x, y,
                        Math.cos(kulma) * nopeus, Math.sin(kulma) * nopeus - 400, 2000, arvo(24, 56));
                }
                for (const el of elementit()) {
                    el.animate([
                        { transform: "none", opacity: 1 },
                        { transform: `translate(${arvo(-800, 800)}px, ${arvo(-600, 600)}px) rotate(${arvo(-720, 720)}deg) scale(0.3)`,
                          opacity: 0, offset: 0.3 },
                        { transform: `translate(${arvo(-800, 800)}px, ${arvo(-600, 600)}px) scale(0.3)`, opacity: 0, offset: 0.7 },
                        { transform: "none", opacity: 1 },
                    ], { duration: 3500, easing: "ease-out" });
                }
                ajasta(() => { huuto("...tai sitten ei", "#3dff6e"); syna.boing(); }, 2600);
            }, 5000);
        },
    },
    {
        nimi: "NOLLAPAINOVOIMA",
        aja: () => {
            syna.drone(4.5); syna.ufo(4.5);
            for (const el of elementit()) {
                const ruudut = [{ transform: "none" }];
                for (let i = 0; i < 4; i++) {
                    ruudut.push({ transform: `translate(${arvo(-200, 200)}px, ${arvo(-200, 200)}px) rotate(${arvo(-200, 200)}deg)` });
                }
                ruudut.push({ transform: "none" });
                el.animate(ruudut, { duration: 4500, easing: "ease-in-out" });
            }
            for (let i = 0; i < 40; i++) {
                ajasta(() => partikkeli(satunnainen(["⭐", "✨", "🪐", "☄️"]), arvo(0, leveys()), arvo(0, korkeus()),
                    arvo(-60, 60), arvo(-60, 60), 2500, arvo(14, 30), 0), i * 100);
            }
            huuto("🧑‍🚀 NOLLAPAINOVOIMA", "#b8d8ff");
        },
    },
    {
        nimi: "PALLOMERI",
        aja: voima => {
            const [nx, ny] = napinKeskikohta();
            const pallot = [];
            for (let i = 0; i < 25 + 5 * voima; i++) {
                const koko = arvo(30, 70);
                const el = kerros(`right:auto; bottom:auto; font-size:${koko}px; line-height:1; z-index:10000;`);
                el.textContent = satunnainen(["⚽", "🏀", "🎱", "🏐", "🦉", "🐟", "🥚", "🔴"]);
                pallot.push({ el, koko, x: nx, y: ny, vx: arvo(-900, 900), vy: arvo(-1500, -400), kierto: 0 });
            }
            silmukka(5500, (_, __, dt) => {
                for (const p of pallot) {
                    p.vy += 2200 * dt;
                    p.x += p.vx * dt;
                    p.y += p.vy * dt;
                    if (p.x < 0 || p.x > leveys() - p.koko) { p.vx *= -0.9; p.x = Math.max(0, Math.min(leveys() - p.koko, p.x)); }
                    if (p.y > korkeus() - p.koko) {
                        p.y = korkeus() - p.koko;
                        if (Math.abs(p.vy) > 300 && performance.now() - viimeisinPomppu > 90) {
                            viimeisinPomppu = performance.now();
                            syna.poks();
                        }
                        p.vy *= -0.82;
                        p.vx *= 0.97;
                    }
                    p.kierto += p.vx * dt;
                    p.el.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${p.kierto}deg)`;
                }
            }, () => pallot.forEach(p => p.el.remove()));
            huuto("PALLOMERI!", "#3d8bff");
        },
    },
    {
        nimi: "KURSORIARMEIJA",
        aja: () => {
            syna.naputus(4); syna.nauru(500);
            const kursorit = [];
            for (let i = 0; i < 40; i++) {
                const el = kerros("right:auto; bottom:auto; z-index:10002;");
                el.innerHTML = kursoriSvg;
                kursorit.push({ el, x: arvo(0, leveys()), y: arvo(0, korkeus()), ox: arvo(-90, 90), oy: arvo(-90, 90),
                                nopeus: arvo(2, 6) });
            }
            silmukka(4500, (osuus, _, dt) => {
                for (const k of kursorit) {
                    let kx = hiiri.x + k.ox, ky = hiiri.y + k.oy;
                    if (osuus > 0.8) { kx = k.x + k.ox * 20; ky = k.y + k.oy * 20; } // hajaannus lopussa
                    k.x += (kx - k.x) * Math.min(1, k.nopeus * dt) + arvo(-3, 3);
                    k.y += (ky - k.y) * Math.min(1, k.nopeus * dt) + arvo(-3, 3);
                    k.el.style.transform = `translate(${k.x}px, ${k.y}px)`;
                }
            }, () => kursorit.forEach(k => k.el.remove()));
            huuto("KURSORIARMEIJA", "white");
        },
    },
    {
        nimi: "LASIRIKKO", vilkkuu: true,
        aja: voima => {
            syna.lasi(); syna.tomahdys();
            const [x, y] = napinKeskikohta();
            let viivat = "";
            for (let i = 0; i < 16; i++) {
                const kulma = i / 16 * Math.PI * 2 + arvo(-0.15, 0.15);
                let px = x, py = y, pisteet = `${x.toFixed(0)},${y.toFixed(0)}`;
                for (let s = 0; s < 10; s++) {
                    const pituus = arvo(40, 140);
                    px += Math.cos(kulma + arvo(-0.4, 0.4)) * pituus;
                    py += Math.sin(kulma + arvo(-0.4, 0.4)) * pituus;
                    pisteet += ` ${px.toFixed(0)},${py.toFixed(0)}`;
                }
                viivat += `<polyline points="${pisteet}" fill="none" stroke="white" stroke-width="${arvo(1, 3).toFixed(1)}"/>`;
            }
            for (let r = 60; r < 400; r += arvo(60, 110)) {
                viivat += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(0)}" fill="none" stroke="white"
                    stroke-width="1.5" stroke-dasharray="${arvo(20, 60).toFixed(0)} ${arvo(10, 40).toFixed(0)}"/>`;
            }
            const sarot = kerros("z-index:10000;");
            sarot.innerHTML = `<svg width="100%" height="100%" viewBox="0 0 ${leveys()} ${korkeus()}"
                style="filter:drop-shadow(0 0 3px #9cf)">${viivat}</svg>`;
            peite.style.background = "white";
            peite.animate([{ opacity: 0.8 }, { opacity: 0 }], { duration: 300 });
            tarise(document.body, 1.5 * voima, 500);
            ajasta(() => {
                syna.kolina(1.2);
                sarot.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600 }).onfinish = () => sarot.remove();
                for (let i = 0; i < 30; i++) {
                    const sirpale = document.createElement("div");
                    const koko = arvo(30, 120);
                    sirpale.style.cssText = `width:${koko}px; height:${koko}px; background:rgba(200,230,255,.45);
                        border:1px solid rgba(255,255,255,.8);
                        clip-path:polygon(${arvo(0, 50)}% 0, 100% ${arvo(0, 60)}%, ${arvo(20, 80)}% 100%, 0 ${arvo(30, 90)}%);`;
                    partikkeli(sirpale, x + arvo(-300, 300), y + arvo(-200, 200), arvo(-200, 200), arvo(-300, 0), 1800);
                }
            }, 1500);
            huuto("💔 KRAKS 💔", "#9cf");
        },
    },
    {
        nimi: "TULIPALO",
        aja: voima => {
            syna.ratina(4); syna.aalto(4);
            const hehku = kerros("background:linear-gradient(to top, rgba(255,90,0,.85), rgba(255,160,0,.3) 40%, transparent 70%); opacity:0;");
            hehku.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0.7, offset: 0.5 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }],
                { duration: 4000 }).onfinish = () => hehku.remove();
            const helle = [];
            for (let i = 0; i < 16; i++) helle.push({ filter: `blur(${arvo(0, 2)}px) sepia(.6) saturate(2)`, transform: `skewX(${arvo(-2, 2)}deg)` });
            helle.push({ filter: "none", transform: "none" });
            document.body.animate(helle, { duration: 4000, easing: "ease-in-out" });
            for (let i = 0; i < 60 * voima / 2; i++) {
                ajasta(() => partikkeli(satunnainen(["🔥", "🔥", "🔥", "💨", "🧯"]), arvo(0, leveys()), korkeus() + 20,
                    arvo(-60, 60), arvo(-700, -300), 2200, arvo(30, 80), 100), i * 60);
            }
            huuto("🔥 TULIPALO 🔥", "#ff7a1a");
        },
    },
    {
        nimi: "TSUNAMI",
        aja: voima => {
            syna.aalto(3.5); syna.jyrina(3, 1.5);
            const aalto = kerros(`width:140vw; right:auto; left:0; z-index:10000; border-radius:0 60% 0 0 / 0 100% 0 0;
                background:linear-gradient(90deg, #003a8c, #1e6fd9 70%, #bfe3ff);`);
            aalto.animate([{ transform: "translateX(-150vw)" }, { transform: "translateX(110vw)" }],
                { duration: 2600, easing: "ease-in" }).onfinish = () => aalto.remove();
            for (const el of elementit()) {
                const [x] = keskikohta(el);
                const viive = x / leveys() * 0.5; // vasemmalla olevat lähtevät ensin
                el.animate([
                    { transform: "none" },
                    { transform: "none", offset: 0.2 + viive * 0.5 },
                    { transform: `translate(${arvo(400, 900)}px, ${arvo(-200, 100)}px) rotate(${arvo(180, 540)}deg)`, offset: 0.5 + viive * 0.5 },
                    { transform: "none" },
                ], { duration: 4000, easing: "ease-out" });
            }
            for (let i = 0; i < 30 * voima / 2; i++) {
                ajasta(() => partikkeli(satunnainen(["🐟", "🐠", "🐙", "🦀", "💦", "🐳"]), arvo(0, leveys() / 2), korkeus(),
                    arvo(300, 900), arvo(-1200, -500), 2000, arvo(30, 60)), 400 + i * 50);
            }
            huuto("🌊 TSUNAMI 🌊", "#3d8bff");
        },
    },
    {
        nimi: "METEORIITIT",
        aja: voima => {
            for (let i = 0; i < 8 + 3 * voima; i++) {
                ajasta(() => {
                    const x = arvo(0.1, 0.9) * leveys(), y = arvo(0.3, 0.95) * korkeus();
                    syna.vihellys();
                    const m = kerros(`left:${x}px; top:${y}px; right:auto; bottom:auto; font-size:64px; line-height:1; z-index:10000;`);
                    m.textContent = "☄️";
                    m.animate([
                        { transform: "translate(400px, -900px)" },
                        { transform: "translate(-50%, -50%)" },
                    ], { duration: 900, easing: "ease-in" }).onfinish = () => {
                        m.remove();
                        syna.tomahdys(); syna.rajahdys();
                        tarise(document.body, 0.8 * voima, 400);
                        const kraatteri = kerros(`left:${x - 80}px; top:${y - 80}px; right:auto; bottom:auto; width:160px; height:160px;
                            border-radius:50%; background:radial-gradient(#000 20%, rgba(60,30,0,.7) 50%, transparent 70%); z-index:9997;`);
                        kraatteri.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 2500 })
                            .onfinish = () => kraatteri.remove();
                        for (let j = 0; j < 8; j++) {
                            partikkeli(satunnainen(["💥", "🔥", "🪨"]), x, y, arvo(-500, 500), arvo(-800, -200), 1200, arvo(20, 44));
                        }
                    };
                }, i * 350);
            }
            huuto("☄️ METEORIITIT ☄️", "#ff7a1a");
        },
    },
    {
        nimi: "ZOMBIT",
        aja: voima => {
            for (let i = 0; i < 10 + 2 * voima; i++) {
                const z = kerros(`left:0; right:auto; top:auto; bottom:${arvo(0, 60)}px; font-size:${arvo(50, 90)}px;
                    line-height:1; z-index:10000;`);
                z.textContent = satunnainen(["🧟", "🧟‍♂️", "🧟‍♀️"]);
                z.animate([{ transform: "translateX(-150px)" }, { transform: `translateX(${leveys() + 150}px)` }],
                    { duration: arvo(4000, 6000), delay: i * 250, fill: "backwards" }).onfinish = () => z.remove();
                z.animate([{ translate: "0 0", rotate: "-6deg" }, { translate: "0 -12px", rotate: "6deg" }],
                    { duration: 400, iterations: 20, direction: "alternate" });
            }
            for (const el of elementit()) {
                tarise(el, 0.4, 4000);
                ajasta(() => el.animate([
                    { filter: "none" },
                    { filter: "sepia(1) hue-rotate(60deg) saturate(3)", offset: 0.2 },
                    { filter: "sepia(1) hue-rotate(60deg) saturate(3)", offset: 0.8 },
                    { filter: "none" },
                ], { duration: 3000 }), arvo(1000, 4000));
            }
            for (let i = 0; i < 6; i++) ajasta(syna.orina, i * 900);
            huuto("🧟 ZOMBIT TULEE 🧟", "#3dff6e");
        },
    },
    {
        nimi: "3D-PYÖRRE",
        aja: () => {
            syna.whoosh(3); syna.wobble(3, 3);
            document.body.animate([
                { transform: "perspective(800px) rotateX(0deg) rotateY(0deg) rotateZ(0deg)" },
                { transform: "perspective(800px) rotateX(360deg) rotateY(180deg) rotateZ(90deg)", offset: 0.5 },
                { transform: "perspective(800px) rotateX(720deg) rotateY(360deg) rotateZ(0deg)" },
            ], { duration: 3000, easing: "ease-in-out" });
            for (const el of elementit()) {
                el.animate([{ transform: "perspective(500px) rotateY(0deg)" }, { transform: `perspective(500px) rotateY(${satunnainen([-720, 720])}deg)` }],
                    { duration: arvo(1000, 3000), composite: "add" });
            }
            huuto("3D-PYÖRRE", "#00ffff");
        },
    },
    {
        nimi: "KIROUS",
        aja: () => {
            syna.drone(5);
            ajasta(() => syna.nauru(140), 1500);
            ajasta(() => syna.nauru(110), 3200);
            const kirottu = "grayscale(1) contrast(1.6) brightness(.6) sepia(.6) hue-rotate(-40deg) saturate(3)";
            document.body.animate([
                { filter: "none" }, { filter: kirottu, offset: 0.2 }, { filter: kirottu, offset: 0.85 }, { filter: "none" },
            ], { duration: 5000 });
            for (const el of elementit()) {
                const vino = `rotate(${arvo(-12, 12)}deg) skewX(${arvo(-10, 10)}deg)`;
                const valuu = "0 6px 2px #a00, 0 14px 4px #600";
                el.animate([
                    { transform: "none", textShadow: "none" },
                    { transform: vino, textShadow: valuu, offset: 0.3 },
                    { transform: vino, textShadow: valuu, offset: 0.85 },
                    { transform: "none", textShadow: "none" },
                ], { duration: 5000, easing: "ease-in-out" });
            }
            for (let i = 0; i < 15; i++) {
                const silma = kerros(`left:${arvo(0, leveys() - 60)}px; top:${arvo(0, korkeus() - 60)}px; right:auto; bottom:auto;
                    font-size:${arvo(30, 70)}px; line-height:1; z-index:10000;`);
                silma.textContent = "👁️";
                silma.animate([
                    { transform: "scaleY(0)" }, { transform: "scaleY(1)", offset: 0.1 },
                    { transform: "scaleY(1)", offset: 0.45 }, { transform: "scaleY(0.05)", offset: 0.5 },
                    { transform: "scaleY(1)", offset: 0.55 }, { transform: "scaleY(1)", offset: 0.9 },
                    { transform: "scaleY(0)" },
                ], { duration: 4500, delay: arvo(0, 500), fill: "backwards" }).onfinish = () => silma.remove();
            }
            huuto("KIROTTU", "#8b0000");
        },
    },
    {
        nimi: "DIGISADE",
        aja: () => {
            for (let i = 0; i < 40; i++) syna.bitti(i * 0.1);
            syna.drone(4);
            const c = kangas(), g = c.getContext("2d");
            const koko = 18, merkit = "アイウエオカキクケコ0123456789ÄÖ#$%&@";
            const rivit = Array.from({ length: Math.ceil(c.width / koko) }, () => Math.floor(arvo(-40, 0)));
            c.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.1 }, { opacity: 0.9, offset: 0.85 }, { opacity: 0 }], { duration: 4000 });
            let edellinen = 0;
            silmukka(4000, (_, ms) => {
                if (ms - edellinen < 45) return;
                edellinen = ms;
                g.fillStyle = "rgba(0, 0, 0, 0.1)";
                g.fillRect(0, 0, c.width, c.height);
                g.fillStyle = "#3dff6e";
                g.font = `${koko}px monospace`;
                rivit.forEach((y, i) => {
                    g.fillText(merkit[Math.floor(Math.random() * merkit.length)], i * koko, y * koko);
                    rivit[i] = y * koko > c.height && Math.random() > 0.95 ? 0 : y + 1;
                });
            }, () => c.remove());
            document.body.animate([{ filter: "none" }, { filter: "sepia(1) hue-rotate(70deg) saturate(4)" }, { filter: "none" }],
                { duration: 4000 });
            huuto("SIMULAATIO PALJASTUI", "#3dff6e");
        },
    },
];
