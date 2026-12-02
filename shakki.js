// =========================================================
//  Shakki: käyttöliittymä, kello, äänet, botti ja online-peli
// =========================================================
"use strict";

(() => {
    const $ = id => document.getElementById(id);

    const KUVAT = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
    const VS = "︎"; // pakottaa tekstimerkin (ei emojia)
    const VARIN_NIMI = { w: "Valkea", b: "Musta" };
    const TASON_NIMI = { helppo: "Helppo", keski: "Keskitaso", vaikea: "Vaikea" };
    for (const [avain, t] of Object.entries(ShakkiStockfish.TASOT)) TASON_NIMI[avain] = t.nimi;
    const onStockfish = taso => taso in ShakkiStockfish.TASOT;
    const AJAT = [
        ["0", "Ei kelloa"], ["1+0", "1 min"], ["3+0", "3 min"], ["3+2", "3 + 2 s"],
        ["5+0", "5 min"], ["10+0", "10 min"], ["15+10", "15 + 10 s"], ["30+0", "30 min"],
    ];
    const VARIT = [["w", "Valkea"], ["b", "Musta"], ["satunnainen", "Satunnainen"]];

    // ---------------------------------------------------------
    //  Äänet: syntetisoidaan Web Audiolla (80-luvun piipitystä)
    // ---------------------------------------------------------
    const Aani = (() => {
        let ctx = null;
        let paalla = true;
        try { paalla = localStorage.getItem("shakki-aanet") !== "pois"; } catch { /* ei väliä */ }

        function soita(taajuus, kesto, { tyyppi = "square", voimakkuus = 0.05, viive = 0, liuku = null } = {}) {
            if (!paalla) return;
            try {
                ctx ??= new (window.AudioContext || window.webkitAudioContext)();
                if (ctx.state === "suspended") ctx.resume();
                const t = ctx.currentTime + viive;
                const osc = ctx.createOscillator(), g = ctx.createGain();
                osc.type = tyyppi;
                osc.frequency.setValueAtTime(taajuus, t);
                if (liuku) osc.frequency.exponentialRampToValueAtTime(liuku, t + kesto);
                g.gain.setValueAtTime(voimakkuus, t);
                g.gain.exponentialRampToValueAtTime(0.0001, t + kesto);
                osc.connect(g).connect(ctx.destination);
                osc.start(t);
                osc.stop(t + kesto + 0.05);
            } catch { /* ääni ei ole pakollinen */ }
        }
        const savel = (lista, vali, asetukset) =>
            lista.forEach((f, i) => soita(f, vali * 1.6, { ...asetukset, viive: i * vali }));

        return {
            siirto: () => soita(520, 0.08, { tyyppi: "triangle", voimakkuus: 0.15 }),
            syonti: () => { soita(240, 0.2, { tyyppi: "sawtooth", liuku: 60, voimakkuus: 0.07 }); soita(130, 0.15, { viive: 0.02 }); },
            linna: () => savel([440, 587], 0.08, { tyyppi: "triangle", voimakkuus: 0.12 }),
            shakki: () => savel([988, 740], 0.1, { voimakkuus: 0.05 }),
            alku: () => savel([262, 330, 392, 523], 0.09, { tyyppi: "triangle", voimakkuus: 0.1 }),
            voitto: () => savel([523, 659, 784, 1047, 784, 1047], 0.11, { voimakkuus: 0.05 }),
            havio: () => savel([392, 349, 311, 262], 0.18, { tyyppi: "sawtooth", voimakkuus: 0.05 }),
            tasan: () => savel([440, 440], 0.15, { tyyppi: "triangle", voimakkuus: 0.1 }),
            viesti: () => soita(1320, 0.06, { tyyppi: "sine", voimakkuus: 0.08 }),
            get paalla() { return paalla; },
            vaihda() {
                paalla = !paalla;
                try { localStorage.setItem("shakki-aanet", paalla ? "paalla" : "pois"); } catch { /* ei väliä */ }
                return paalla;
            },
        };
    })();

    // ---------------------------------------------------------
    //  Pelin tila
    // ---------------------------------------------------------
    let tila = null;
    let peliLaskuri = 0; // vanhentaa keskeneräiset ajastimet, kun peli vaihtuu
    let viimeAsetukset = null;

    const kelloPois = () => !tila || !tila.kello;

    function parsiAika(aika) {
        if (!aika || aika === "0") return null;
        const [min, lisa] = aika.split("+").map(Number);
        return { aika: { w: min * 60000, b: min * 60000 }, lisa: lisa * 1000, vuorossa: null, alku: 0 };
    }

    function aloitaPeli(asetukset) {
        viimeAsetukset = asetukset;
        let { tapa, omaVari = null, aika = "0", taso = null } = asetukset;
        if (omaVari === "satunnainen") omaVari = Math.random() < 0.5 ? "w" : "b";
        tila = {
            id: ++peliLaskuri,
            tapa, omaVari, taso,
            aikaTeksti: aika,
            peli: new Shakki.Peli(),
            sanat: [],
            valittu: -1,
            lailliset: [],
            viimeinen: null,
            kello: parsiAika(aika),
            kaannetty: omaVari === "b",
            ohi: false,
            tulos: null,
            bottiMiettii: false,
            sfEiToimi: false,
            tasuriTarjottu: false,
        };
        if (tapa === "botti" && onStockfish(taso)) ShakkiStockfish.uusiPeli();
        Online.omaUusinta = Online.vastUusinta = false;
        $("valikko").hidden = true;
        $("peli").hidden = false;
        $("tasuritarjous").hidden = true;
        $("chat").hidden = tapa !== "online";
        rakennaLauta();
        piirra();
        Aani.alku();
        if (tapa === "online") lisaaViesti(null, `Peli alkoi! Pelaat ${VARIN_NIMI[omaVari].toLowerCase()}lla.`);
        botinVuoro();
    }

    function palaaValikkoon() {
        if (tila && tila.tapa === "online" && !tila.ohi && !confirm("Poistutaanko kesken online-pelin?")) return;
        Online.lopeta();
        ShakkiStockfish.pysayta();
        peliLaskuri++;
        tila = null;
        $("peli").hidden = true;
        $("valikko").hidden = false;
        $("kutsu").hidden = true;
        $("luo-peli").disabled = false;
        $("viestit").textContent = "";
        onlineViesti("");
    }

    const omaVuoro = () => tila.tapa === "kaksin" || tila.peli.vuoro === tila.omaVari;
    const voiSiirtaa = () => tila && !tila.ohi && !tila.bottiMiettii && omaVuoro() && $("ylennys").hidden;

    // ---------------------------------------------------------
    //  Lauta
    // ---------------------------------------------------------
    const lautaEl = $("lauta");
    const ruudut = new Map(); // sq -> { el, nappula }

    function rakennaLauta() {
        lautaEl.textContent = "";
        ruudut.clear();
        for (let i = 0; i < 64; i++) {
            const nR = Math.floor(i / 8), nF = i % 8;
            const r = tila.kaannetty ? 7 - nR : nR;
            const f = tila.kaannetty ? 7 - nF : nF;
            const sq = r * 16 + f;
            const el = document.createElement("div");
            el.className = "ruutu " + ((r + f) % 2 ? "tumma" : "vaalea");
            el.dataset.sq = sq;
            if (nF === 0) {
                const k = document.createElement("span");
                k.className = "koord rivi";
                k.textContent = 8 - r;
                el.append(k);
            }
            if (nR === 7) {
                const k = document.createElement("span");
                k.className = "koord linja";
                k.textContent = "abcdefgh"[f];
                el.append(k);
            }
            const nappula = document.createElement("span");
            nappula.className = "nappula";
            el.append(nappula);
            lautaEl.append(el);
            ruudut.set(sq, { el, nappula });
        }
    }

    function piirra() {
        const peli = tila.peli, L = peli.lauta;
        const shakkiRuutu = peli.shakissa() ? peli.kuninkaat[peli.vuoro] : -1;
        const kohteet = new Map(tila.lailliset.map(m => [m.minne, !!m.syoty]));
        const v = tila.viimeinen;
        for (const [sq, { el, nappula }] of ruudut) {
            const p = L[sq];
            nappula.textContent = p ? KUVAT[p.toLowerCase()] + VS : "";
            nappula.className = "nappula" + (p ? (Shakki.vari(p) === "w" ? " valkea" : " musta") : "");
            el.classList.toggle("valittu", sq === tila.valittu);
            el.classList.toggle("kohde", kohteet.get(sq) === false);
            el.classList.toggle("lyonti", kohteet.get(sq) === true);
            el.classList.toggle("viimeinen", !!v && (sq === v.mista || sq === v.minne));
            el.classList.toggle("shakki", sq === shakkiRuutu);
        }
        paivitaPaneeli();
    }

    function valitse(sq) {
        tila.valittu = sq;
        tila.lailliset = tila.peli.laillisetSiirrot(sq);
        piirra();
    }

    function poistaValinta() {
        if (!tila) return;
        tila.valittu = -1;
        tila.lailliset = [];
        piirra();
    }

    // Klikkaus ja raahaus samoilla osoitintapahtumilla (toimii myös kosketusnäytöllä)
    let raahaus = null;

    lautaEl.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        const ruutu = e.target.closest(".ruutu");
        if (!ruutu || !voiSiirtaa()) return;
        const sq = Number(ruutu.dataset.sq);

        if (tila.valittu !== -1 && tila.lailliset.some(m => m.minne === sq)) {
            yritaSiirtoa(tila.valittu, sq);
            return;
        }
        const p = tila.peli.lauta[sq];
        if (!p || Shakki.vari(p) !== tila.peli.vuoro) {
            poistaValinta();
            return;
        }
        e.preventDefault();
        const oliValittu = tila.valittu === sq;
        valitse(sq);
        const alkuperainen = ruudut.get(sq).nappula;
        const haamu = alkuperainen.cloneNode(true);
        haamu.classList.add("haamu");
        haamu.style.fontSize = getComputedStyle(alkuperainen).fontSize;
        document.body.append(haamu);
        raahaus = { sq, haamu, x0: e.clientX, y0: e.clientY, liikkunut: false, oliValittu };
        lautaEl.setPointerCapture(e.pointerId);
    });

    lautaEl.addEventListener("pointermove", e => {
        if (!raahaus) return;
        if (!raahaus.liikkunut && Math.hypot(e.clientX - raahaus.x0, e.clientY - raahaus.y0) > 5) {
            raahaus.liikkunut = true;
            raahaus.haamu.style.display = "block";
            ruudut.get(raahaus.sq).nappula.style.opacity = "0.3";
        }
        raahaus.haamu.style.left = e.clientX + "px";
        raahaus.haamu.style.top = e.clientY + "px";
    });

    function lopetaRaahaus() {
        const r = raahaus;
        raahaus = null;
        if (!r) return null;
        r.haamu.remove();
        ruudut.get(r.sq)?.nappula.style.removeProperty("opacity");
        return r;
    }

    lautaEl.addEventListener("pointerup", e => {
        const r = lopetaRaahaus();
        if (!r || !tila) return;
        if (r.liikkunut) {
            const kohde = document.elementFromPoint(e.clientX, e.clientY)?.closest(".ruutu");
            if (kohde && lautaEl.contains(kohde)) {
                const sq = Number(kohde.dataset.sq);
                if (sq !== r.sq && tila.lailliset.some(m => m.minne === sq)) yritaSiirtoa(r.sq, sq);
            }
        } else if (r.oliValittu) {
            poistaValinta(); // toinen klikkaus samaan nappulaan poistaa valinnan
        }
    });
    lautaEl.addEventListener("pointercancel", lopetaRaahaus);

    function valitseYlennys(vari) {
        return new Promise(valmis => {
            const el = $("ylennys");
            el.textContent = "";
            for (const t of ["q", "r", "b", "n"]) {
                const b = document.createElement("button");
                const n = document.createElement("span");
                n.className = "nappula " + (vari === "w" ? "valkea" : "musta");
                n.textContent = KUVAT[t] + VS;
                b.append(n);
                b.addEventListener("click", () => { el.hidden = true; valmis(t); });
                el.append(b);
            }
            el.onclick = e => { if (e.target === el) { el.hidden = true; valmis(null); } };
            el.hidden = false;
        });
    }

    async function yritaSiirtoa(mista, minne) {
        const ehdokkaat = tila.lailliset.filter(m => m.mista === mista && m.minne === minne);
        if (!ehdokkaat.length) return;
        let m = ehdokkaat[0];
        if (ehdokkaat.length > 1) {
            const id = tila.id;
            const t = await valitseYlennys(tila.peli.vuoro);
            if (!tila || tila.id !== id || tila.ohi || !t) { if (tila) poistaValinta(); return; }
            m = ehdokkaat.find(x => x.ylennys === t);
        }
        pelaaSiirto(m);
    }

    // ---------------------------------------------------------
    //  Siirrot ja pelin kulku
    // ---------------------------------------------------------
    function pelaaSiirto(m, vastustajanAika) {
        const peli = tila.peli, tekija = peli.vuoro;
        const san = peli.san(m);
        peli.siirra(m);
        tila.sanat.push(san);
        tila.viimeinen = m;
        tila.valittu = -1;
        tila.lailliset = [];

        const k = tila.kello;
        if (k) {
            const nyt = performance.now();
            if (k.vuorossa === tekija) k.aika[tekija] -= nyt - k.alku;
            if (k.vuorossa === tekija) k.aika[tekija] += k.lisa; // lisäaika vasta kun kello käy
            if (typeof vastustajanAika === "number") k.aika[tekija] = vastustajanAika;
            k.vuorossa = peli.vuoro; // kello käynnistyy valkean ensimmäisen siirron jälkeen
            k.alku = nyt;
        }

        if (peli.shakissa()) Aani.shakki();
        else if (m.syoty) Aani.syonti();
        else if (m.linna) Aani.linna();
        else Aani.siirto();

        if (tila.tapa === "online" && tekija === tila.omaVari) {
            Online.laheta({ tyyppi: "siirto", uci: Shakki.uci(m), aika: k ? Math.max(0, Math.round(k.aika[tekija])) : null });
        }
        // Siirto kumoaa oman tasapelitarjouksen
        tila.tasuriTarjottu = false;
        if (tila.tapa === "online" && tekija !== tila.omaVari) $("tasuritarjous").hidden = true;

        const loppu = peli.loppuTila();
        if (loppu) lopeta(loppu.tulos, loppu.syy);
        else piirra();
        botinVuoro();
    }

    function botinVuoro() {
        if (!tila || tila.ohi || tila.tapa !== "botti" || tila.peli.vuoro === tila.omaVari) return;
        tila.bottiMiettii = true;
        paivitaPaneeli();
        const id = tila.id;
        // Pieni tauko, jotta lauta ehtii piirtyä ennen kuin botti alkaa miettiä
        setTimeout(async () => {
            if (!tila || tila.id !== id || tila.ohi) return;
            const botinVari = tila.peli.vuoro;
            let raja = null;
            if (tila.kello) raja = Math.max(100, jaljella(botinVari) / 30);

            let m = null;
            if (onStockfish(tila.taso) && !tila.sfEiToimi) {
                try {
                    const uci = await ShakkiStockfish.valitseSiirto(tila.peli.fen(), tila.taso, raja);
                    if (!tila || tila.id !== id || tila.ohi) return;
                    m = tila.peli.laillisetSiirrot().find(x => Shakki.uci(x) === uci) || null;
                } catch (e) {
                    if (!tila || tila.id !== id || tila.ohi) return;
                    console.warn("Stockfish ei käynnistynyt, käytetään omaa bottia:", e);
                    tila.sfEiToimi = true;
                }
            }
            if (!m) m = ShakkiBotti.valitseSiirto(tila.peli, onStockfish(tila.taso) ? "vaikea" : tila.taso, raja);

            tila.bottiMiettii = false;
            if (tila.kello && jaljella(botinVari) <= 0) { aikaLoppui(botinVari); return; }
            if (m) pelaaSiirto(m);
            else piirra();
        }, 400);
    }

    function lopeta(tulos, syy) {
        if (tila.ohi) return;
        const k = tila.kello;
        if (k && k.vuorossa) {
            k.aika[k.vuorossa] = Math.max(0, jaljella(k.vuorossa));
            k.vuorossa = null;
        }
        tila.ohi = true;
        tila.tulos = { tulos, syy };
        tila.valittu = -1;
        tila.lailliset = [];
        $("tasuritarjous").hidden = true;
        $("ylennys").hidden = true;

        if (tulos === "tasan" || tulos == null) Aani.tasan();
        else if (tila.tapa === "kaksin" || tulos === tila.omaVari) Aani.voitto();
        else Aani.havio();

        if (tila.tapa === "online") lisaaViesti(null, tulosTeksti());
        piirra();
    }

    function tulosTeksti() {
        const { tulos, syy } = tila.tulos;
        if (tulos == null) return syy;
        if (tulos === "tasan") return `Tasapeli – ${syy.toLowerCase()}`;
        let voittaja = `${VARIN_NIMI[tulos]} voitti`;
        if (tila.tapa !== "kaksin") voittaja = tulos === tila.omaVari ? "Sinä voitit! 🎉" : (tila.tapa === "botti" ? (onStockfish(tila.taso) && !tila.sfEiToimi ? "Stockfish voitti" : "Botti voitti") : "Vastustaja voitti");
        return `${syy}! ${voittaja}`;
    }

    function luovuta() {
        if (!tila || tila.ohi) return;
        if (!confirm("Haluatko varmasti luovuttaa?")) return;
        const luovuttaja = tila.tapa === "kaksin" ? tila.peli.vuoro : tila.omaVari;
        if (tila.tapa === "online") Online.laheta({ tyyppi: "luovutus" });
        lopeta(Shakki.vastustaja(luovuttaja), tila.tapa === "kaksin" ? `${VARIN_NIMI[luovuttaja]} luovutti` : "Luovutit");
    }

    function peruSiirto() {
        if (!tila || tila.tapa === "online" || tila.kello || tila.bottiMiettii) return;
        const peli = tila.peli;
        // Bottipelissä perutaan, kunnes on taas pelaajan vuoro
        const maara = tila.tapa === "botti" ? (peli.vuoro === tila.omaVari ? 2 : 1) : 1;
        for (let i = 0; i < maara && peli.historia.length; i++) {
            peli.peruSiirto();
            tila.sanat.pop();
        }
        tila.ohi = false;
        tila.tulos = null;
        tila.viimeinen = peli.historia.length ? peli.historia[peli.historia.length - 1].m : null;
        tila.valittu = -1;
        tila.lailliset = [];
        tila.id = ++peliLaskuri; // peruu mahdollisen botin ajastimen
        piirra();
        botinVuoro();
    }

    // ---------------------------------------------------------
    //  Kello
    // ---------------------------------------------------------
    function jaljella(v) {
        const k = tila.kello;
        return k.vuorossa === v ? k.aika[v] - (performance.now() - k.alku) : k.aika[v];
    }

    function muotoileAika(ms) {
        ms = Math.max(0, ms);
        if (ms < 10000) return (ms / 1000).toFixed(1);
        const s = Math.ceil(ms / 1000);
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    }

    function aikaLoppui(v, ilmoita = true) {
        if (!tila || tila.ohi) return;
        const k = tila.kello;
        k.aika[v] = 0;
        k.vuorossa = null;
        if (ilmoita && tila.tapa === "online") Online.laheta({ tyyppi: "aika-loppui" });
        const voittaja = Shakki.vastustaja(v);
        if (!tila.peli.voiMatittaa(voittaja)) lopeta("tasan", "Aika loppui, mutta vastustaja ei voi enää matittaa");
        else lopeta(voittaja, "Aika loppui");
    }

    setInterval(() => {
        if (kelloPois() || tila.ohi) return;
        paivitaKellot();
        const v = tila.kello.vuorossa;
        if (!v || jaljella(v) > 0 || tila.bottiMiettii) return;
        // Online-pelissä kumpikin ilmoittaa vain oman aikansa loppumisen
        if (tila.tapa === "online" && v !== tila.omaVari) return;
        aikaLoppui(v);
    }, 100);

    // ---------------------------------------------------------
    //  Sivupaneeli
    // ---------------------------------------------------------
    function pelaajanNimi(v) {
        if (tila.tapa === "kaksin") return VARIN_NIMI[v];
        if (v === tila.omaVari) return "Sinä";
        if (tila.tapa !== "botti") return "Vastustaja";
        if (tila.sfEiToimi) return "Botti (Vaikea – Stockfish ei latautunut)";
        return onStockfish(tila.taso) ? TASON_NIMI[tila.taso] : `Botti (${TASON_NIMI[tila.taso]})`;
    }

    function paivitaKellot() {
        const ala = tila.kaannetty ? "b" : "w", yla = Shakki.vastustaja(ala);
        for (const [id, v] of [["pelaaja-yla", yla], ["pelaaja-ala", ala]]) {
            const el = $(id).querySelector(".kello");
            if (kelloPois()) { el.hidden = true; continue; }
            el.hidden = false;
            const ms = jaljella(v);
            el.textContent = muotoileAika(ms);
            el.classList.toggle("kay", !tila.ohi && tila.kello.vuorossa === v);
            el.classList.toggle("vahissa", ms < 20000);
        }
    }

    function paivitaPaneeli() {
        const peli = tila.peli;
        const ala = tila.kaannetty ? "b" : "w", yla = Shakki.vastustaja(ala);
        for (const [id, v] of [["pelaaja-yla", yla], ["pelaaja-ala", ala]]) {
            $(id).dataset.vari = v;
            $(id).querySelector(".nimi").textContent = pelaajanNimi(v);
        }
        paivitaKellot();

        const rivi = $("tilarivi");
        rivi.classList.toggle("loppu", tila.ohi);
        if (tila.ohi) rivi.textContent = tulosTeksti();
        else if (tila.bottiMiettii) rivi.textContent = onStockfish(tila.taso) && !tila.sfEiToimi ? "Stockfish miettii…" : "Botti miettii…";
        else {
            let teksti = tila.tapa === "kaksin" ? `${VARIN_NIMI[peli.vuoro]}n vuoro`
                : (omaVuoro() ? "Sinun vuorosi" : "Vastustajan vuoro");
            if (peli.shakissa()) teksti = "Shakki! " + teksti;
            rivi.textContent = teksti;
        }

        // Siirtolista
        const lista = $("siirrot");
        lista.textContent = "";
        tila.sanat.forEach((san, i) => {
            if (i % 2 === 0) {
                const nro = document.createElement("span");
                nro.className = "nro";
                nro.textContent = `${i / 2 + 1}.`;
                lista.append(nro);
            }
            const s = document.createElement("span");
            s.textContent = san;
            if (i === tila.sanat.length - 1) s.className = "uusin";
            lista.append(s);
        });
        lista.scrollTop = lista.scrollHeight;

        // Napit
        const online = tila.tapa === "online";
        $("peru").hidden = online || !!tila.kello;
        $("peru").disabled = tila.bottiMiettii || !peli.historia.length;
        $("tarjoa-tasuri").hidden = !online || tila.ohi;
        $("tarjoa-tasuri").disabled = tila.tasuriTarjottu || !Online.yhteys;
        $("luovuta").hidden = tila.ohi;
        $("uusi-peli").hidden = !tila.ohi;
        $("uusi-peli").textContent = online ? (Online.omaUusinta ? "Odotetaan vastustajaa…" : "Uusintapeli") : "Uusi peli";
        $("uusi-peli").disabled = online && (Online.omaUusinta || !Online.yhteys);
        $("aanet").textContent = Aani.paalla ? "🔊 Äänet" : "🔇 Äänet";
    }

    // ---------------------------------------------------------
    //  Chat
    // ---------------------------------------------------------
    function lisaaViesti(kuka, teksti, oma = false) {
        const el = document.createElement("div");
        if (kuka == null) {
            el.className = "jarjestelma";
            el.textContent = teksti;
        } else {
            if (oma) el.className = "oma";
            const k = document.createElement("span");
            k.className = "kuka";
            k.textContent = kuka + ": ";
            el.append(k, document.createTextNode(teksti)); // textContent: ei HTML:ää vastustajalta
        }
        const viestit = $("viestit");
        viestit.append(el);
        viestit.scrollTop = viestit.scrollHeight;
    }

    // ---------------------------------------------------------
    //  Online (PeerJS: selaimet yhdistyvät suoraan toisiinsa)
    // ---------------------------------------------------------
    const ID_ETULIITE = "kymppi-shakki-";
    const AAKKOSET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ei sekoittuvia merkkejä (0/O, 1/I)

    const arvoKoodi = () => Array.from({ length: 5 }, () => AAKKOSET[Math.floor(Math.random() * AAKKOSET.length)]).join("");
    const onlineViesti = (teksti, virhe = false) => {
        const el = $("online-viesti");
        el.textContent = teksti;
        el.classList.toggle("virhe", virhe);
    };

    const Online = {
        peer: null,
        yhteys: null,
        isanta: false,
        asetukset: null,
        omaUusinta: false,
        vastUusinta: false,

        saatavilla() {
            if (typeof Peer === "function") return true;
            onlineViesti("Online-kirjasto ei latautunut. Tarkista nettiyhteys ja lataa sivu uudelleen.", true);
            return false;
        },

        lopeta() {
            const y = this.yhteys, p = this.peer;
            this.yhteys = this.peer = null;
            try { y?.close(); } catch { /* jo suljettu */ }
            try { p?.destroy(); } catch { /* jo suljettu */ }
        },

        luo(asetukset) {
            if (!this.saatavilla()) return;
            this.lopeta();
            this.isanta = true;
            this.asetukset = asetukset;
            const koodi = arvoKoodi();
            onlineViesti("Luodaan peliä…");
            $("luo-peli").disabled = true;
            const peer = this.peer = new Peer(ID_ETULIITE + koodi);
            peer.on("open", () => {
                if (this.peer !== peer) return;
                $("kutsu-koodi").textContent = koodi;
                $("kutsu").hidden = false;
                onlineViesti("");
            });
            peer.on("connection", y => {
                if (this.peer !== peer) return;
                if (this.yhteys) { y.on("open", () => y.close()); return; } // vain yksi vastustaja
                this.kytke(y);
                y.on("open", () => this.aloitaIsantana());
            });
            peer.on("error", virhe => {
                if (this.peer !== peer) return;
                if (virhe.type === "unavailable-id") { this.luo(asetukset); return; } // koodi varattu, arvotaan uusi
                this.virhe(virhe);
            });
        },

        liity(koodi) {
            if (!this.saatavilla()) return;
            this.lopeta();
            this.isanta = false;
            onlineViesti("Yhdistetään…");
            const peer = this.peer = new Peer();
            peer.on("open", () => {
                if (this.peer !== peer) return;
                const y = peer.connect(ID_ETULIITE + koodi, { reliable: true });
                this.kytke(y);
                y.on("open", () => onlineViesti("Yhdistetty! Peli alkaa…"));
            });
            peer.on("error", virhe => {
                if (this.peer !== peer) return;
                if (virhe.type === "peer-unavailable") onlineViesti(`Peliä koodilla ${koodi} ei löytynyt.`, true);
                else this.virhe(virhe);
            });
        },

        virhe(virhe) {
            console.warn("PeerJS:", virhe);
            if (tila && tila.tapa === "online") {
                if (!this.yhteys) yhteysKatkesi();
                return;
            }
            onlineViesti("Yhteysvirhe: " + (virhe.type || virhe.message || "tuntematon"), true);
            $("kutsu").hidden = true;
            $("luo-peli").disabled = false;
            this.lopeta();
        },

        kytke(y) {
            this.yhteys = y;
            y.on("data", d => { if (this.yhteys === y) vastaanota(d); });
            y.on("close", () => { if (this.yhteys === y) { this.yhteys = null; yhteysKatkesi(); } });
            y.on("error", () => { if (this.yhteys === y) { this.yhteys = null; yhteysKatkesi(); } });
        },

        aloitaIsantana(omaVari = this.asetukset.vari) {
            if (omaVari === "satunnainen") omaVari = Math.random() < 0.5 ? "w" : "b";
            this.laheta({ tyyppi: "alku", sinunVari: Shakki.vastustaja(omaVari), aika: this.asetukset.aika });
            aloitaPeli({ tapa: "online", omaVari, aika: this.asetukset.aika });
        },

        laheta(viesti) {
            if (this.yhteys && this.yhteys.open) this.yhteys.send(viesti);
        },
    };

    function yhteysKatkesi() {
        if (!tila || tila.tapa !== "online") {
            onlineViesti("Yhteys katkesi.", true);
            $("luo-peli").disabled = false;
            $("kutsu").hidden = true;
            return;
        }
        lisaaViesti(null, "Yhteys vastustajaan katkesi.");
        if (!tila.ohi) lopeta(null, "Yhteys vastustajaan katkesi");
        else paivitaPaneeli();
    }

    const pelissaOnline = () => tila && tila.tapa === "online" && !tila.ohi;

    function vastaanota(d) {
        if (!d || typeof d !== "object" || typeof d.tyyppi !== "string") return;
        switch (d.tyyppi) {
            case "alku": {
                if (Online.isanta) return;
                if (d.sinunVari !== "w" && d.sinunVari !== "b") return;
                if (!AJAT.some(([arvo]) => arvo === d.aika)) return;
                aloitaPeli({ tapa: "online", omaVari: d.sinunVari, aika: d.aika });
                break;
            }
            case "siirto": {
                if (!pelissaOnline() || tila.peli.vuoro === tila.omaVari || typeof d.uci !== "string") return;
                const m = tila.peli.laillisetSiirrot().find(x => Shakki.uci(x) === d.uci);
                if (!m) return; // laiton siirto: ei hyväksytä
                pelaaSiirto(m, Number.isFinite(d.aika) ? Math.max(0, d.aika) : undefined);
                break;
            }
            case "viesti":
                if (!tila || tila.tapa !== "online" || typeof d.teksti !== "string") return;
                lisaaViesti("Vastustaja", d.teksti.slice(0, 300));
                Aani.viesti();
                break;
            case "luovutus":
                if (pelissaOnline()) lopeta(tila.omaVari, "Vastustaja luovutti");
                break;
            case "aika-loppui":
                if (pelissaOnline() && tila.kello) aikaLoppui(Shakki.vastustaja(tila.omaVari), false);
                break;
            case "tasuri-tarjous":
                if (!pelissaOnline()) return;
                $("tasuritarjous").hidden = false;
                lisaaViesti(null, "Vastustaja tarjoaa tasapeliä.");
                Aani.viesti();
                break;
            case "tasuri-ok":
                if (pelissaOnline() && tila.tasuriTarjottu) lopeta("tasan", "Tasapeli sovittu");
                break;
            case "tasuri-ei":
                if (!pelissaOnline()) return;
                tila.tasuriTarjottu = false;
                lisaaViesti(null, "Vastustaja hylkäsi tasapelitarjouksen.");
                paivitaPaneeli();
                break;
            case "uusinta":
                if (!tila || tila.tapa !== "online" || !tila.ohi) return;
                Online.vastUusinta = true;
                lisaaViesti(null, "Vastustaja haluaa uusintapelin.");
                Aani.viesti();
                tarkistaUusinta();
                break;
        }
    }

    function tarkistaUusinta() {
        // Isäntä aloittaa uusintapelin, kun kumpikin on pyytänyt sitä. Värit vaihtuvat.
        if (Online.isanta && Online.omaUusinta && Online.vastUusinta) {
            Online.aloitaIsantana(Shakki.vastustaja(tila.omaVari));
        }
    }

    // ---------------------------------------------------------
    //  Napit ja lomakkeet
    // ---------------------------------------------------------
    for (const sel of document.querySelectorAll(".aika-valinta")) {
        for (const [arvo, nimi] of AJAT) sel.add(new Option(nimi, arvo));
        sel.value = sel.id === "kaksin-aika" ? "0" : (sel.id === "botti-aika" ? "0" : "10+0");
    }
    for (const sel of document.querySelectorAll(".vari-valinta")) {
        for (const [arvo, nimi] of VARIT) sel.add(new Option(nimi, arvo));
    }

    $("aloita-kaksin").addEventListener("click", () =>
        aloitaPeli({ tapa: "kaksin", aika: $("kaksin-aika").value }));

    $("aloita-botti").addEventListener("click", () =>
        aloitaPeli({ tapa: "botti", omaVari: $("botti-vari").value, taso: $("botti-taso").value, aika: $("botti-aika").value }));

    $("luo-peli").addEventListener("click", () =>
        Online.luo({ vari: $("online-vari").value, aika: $("online-aika").value }));

    $("peru-kutsu").addEventListener("click", () => {
        Online.lopeta();
        $("kutsu").hidden = true;
        $("luo-peli").disabled = false;
    });

    $("kopioi-linkki").addEventListener("click", async () => {
        const linkki = `${location.origin}${location.pathname}?peli=${$("kutsu-koodi").textContent}`;
        try {
            await navigator.clipboard.writeText(linkki);
            onlineViesti("Linkki kopioitu! Lähetä se kaverille.");
        } catch {
            prompt("Kopioi tämä linkki:", linkki);
        }
    });

    $("liity-lomake").addEventListener("submit", e => {
        e.preventDefault();
        const koodi = $("liity-koodi").value.trim().toUpperCase();
        if (!/^[A-Z0-9]{4,6}$/.test(koodi)) { onlineViesti("Anna kaverin pelikoodi.", true); return; }
        $("kutsu").hidden = true;
        $("luo-peli").disabled = false;
        Online.liity(koodi);
    });

    $("kaanna").addEventListener("click", () => {
        if (!tila) return;
        tila.kaannetty = !tila.kaannetty;
        rakennaLauta();
        piirra();
    });
    $("peru").addEventListener("click", peruSiirto);
    $("luovuta").addEventListener("click", luovuta);
    $("valikkoon").addEventListener("click", palaaValikkoon);
    $("aanet").addEventListener("click", () => { Aani.vaihda(); paivitaPaneeli(); });

    $("uusi-peli").addEventListener("click", () => {
        if (!tila) return;
        if (tila.tapa !== "online") { aloitaPeli(viimeAsetukset); return; }
        Online.omaUusinta = true;
        Online.laheta({ tyyppi: "uusinta" });
        lisaaViesti(null, "Pyysit uusintapeliä.");
        paivitaPaneeli();
        tarkistaUusinta();
    });

    $("tarjoa-tasuri").addEventListener("click", () => {
        if (!pelissaOnline() || tila.tasuriTarjottu) return;
        tila.tasuriTarjottu = true;
        Online.laheta({ tyyppi: "tasuri-tarjous" });
        lisaaViesti(null, "Tarjosit tasapeliä.");
        paivitaPaneeli();
    });
    $("hyvaksy-tasuri").addEventListener("click", () => {
        if (!pelissaOnline()) return;
        Online.laheta({ tyyppi: "tasuri-ok" });
        lopeta("tasan", "Tasapeli sovittu");
    });
    $("hylkaa-tasuri").addEventListener("click", () => {
        $("tasuritarjous").hidden = true;
        Online.laheta({ tyyppi: "tasuri-ei" });
    });

    $("chat-lomake").addEventListener("submit", e => {
        e.preventDefault();
        const input = $("chat-teksti");
        const teksti = input.value.trim().slice(0, 300);
        if (!teksti || !Online.yhteys) return;
        Online.laheta({ tyyppi: "viesti", teksti });
        lisaaViesti("Sinä", teksti, true);
        input.value = "";
    });

    window.addEventListener("beforeunload", () => Online.lopeta());

    // Kutsulinkki (shakki.html?peli=KOODI) liittyy peliin suoraan
    const kutsuKoodi = new URLSearchParams(location.search).get("peli");
    if (kutsuKoodi && /^[A-Za-z0-9]{4,6}$/.test(kutsuKoodi)) {
        $("liity-koodi").value = kutsuKoodi.toUpperCase();
        Online.liity(kutsuKoodi.toUpperCase());
    }
})();
