// =========================================================
//  Stockfish-moottori Web Workerissa (UCI-protokolla)
//  Moottori: stockfish/stockfish.js (Stockfish 10, GPLv3, niklasf/stockfish.js)
//  Jos paikallinen tiedosto ei lataudu (esim. sivu avattu file://-osoitteesta),
//  yritetään CDN:stä. Jos sekään ei onnistu, lupaus hylätään ja peli käyttää omaa bottia.
// =========================================================
"use strict";

const ShakkiStockfish = (() => {
    const CDN = "https://cdn.jsdelivr.net/npm/stockfish.js@10.0.2/stockfish.js";

    // skill = Stockfishin "Skill Level" (0–20), aika = miettimisaika ms, syvyys = hakusyvyyden yläraja
    const TASOT = {
        "sf-1": { nimi: "Stockfish 1",  skill: 0,  aika: 300,  syvyys: 4 },
        "sf-2": { nimi: "Stockfish 2",  skill: 5,  aika: 500,  syvyys: 8 },
        "sf-3": { nimi: "Stockfish 3",  skill: 10, aika: 800,  syvyys: 12 },
        "sf-4": { nimi: "Stockfish 4",  skill: 15, aika: 1200, syvyys: 18 },
        "sf-5": { nimi: "Stockfish MAX", skill: 20, aika: 2000, syvyys: 30 },
    };

    let moottori = null;   // Promise<Worker>
    let kuuntelija = null; // nykyisen haun viestikäsittelijä
    let jono = Promise.resolve();

    function kaynnista(url) {
        return new Promise((resolve, reject) => {
            let w;
            try { w = new Worker(url); } catch (e) { reject(e); return; }
            const katkaisu = setTimeout(() => { w.terminate(); reject(new Error("Stockfish ei vastannut")); }, 20000);
            w.onerror = e => { clearTimeout(katkaisu); w.terminate(); reject(e); };
            w.onmessage = e => {
                if (String(e.data).trim() !== "uciok") return;
                clearTimeout(katkaisu);
                w.onerror = null;
                w.onmessage = ev => kuuntelija && kuuntelija(String(ev.data));
                resolve(w);
            };
            w.postMessage("uci");
        });
    }

    // Toisen palvelimen skriptiä ei voi käynnistää Workerina suoraan, joten kääritään se blobiin.
    function cdnUrl() {
        const blob = new Blob([`importScripts(${JSON.stringify(CDN)});`], { type: "application/javascript" });
        return URL.createObjectURL(blob);
    }

    function lataa() {
        moottori ??= kaynnista("stockfish/stockfish.js")
            .catch(() => kaynnista(cdnUrl()))
            .catch(e => { moottori = null; throw e; });
        return moottori;
    }

    function odota(w, ehto) {
        return new Promise(resolve => {
            kuuntelija = rivi => {
                if (!ehto(rivi)) return;
                kuuntelija = null;
                resolve(rivi);
            };
        });
    }

    async function hae(fen, tasoNimi, aikaraja) {
        const t = TASOT[tasoNimi] || TASOT["sf-3"];
        const w = await lataa();
        w.postMessage(`setoption name Skill Level value ${t.skill}`);
        w.postMessage("isready");
        await odota(w, r => r.trim() === "readyok");
        const aika = Math.max(50, Math.round(aikaraja != null ? Math.min(t.aika, aikaraja) : t.aika));
        const valmis = odota(w, r => r.startsWith("bestmove"));
        w.postMessage(`position fen ${fen}`);
        w.postMessage(`go movetime ${aika} depth ${t.syvyys}`);
        const rivi = await valmis;
        const siirto = rivi.split(/\s+/)[1];
        return siirto && siirto !== "(none)" ? siirto : null;
    }

    // Palauttaa lupauksen parhaasta siirrosta UCI-muodossa (esim. "e2e4", "e7e8q").
    // Haut ajetaan jonossa, koska moottori voi miettiä vain yhtä asemaa kerrallaan.
    function valitseSiirto(fen, tasoNimi, aikaraja = null) {
        const tulos = jono.then(() => hae(fen, tasoNimi, aikaraja));
        jono = tulos.catch(() => {});
        return tulos;
    }

    // Keskeyttää käynnissä olevan haun (moottori vastaa heti bestmove-rivillä)
    function pysayta() {
        if (kuuntelija && moottori) moottori.then(w => w.postMessage("stop"), () => {});
    }

    // Tyhjentää moottorin muistin uutta peliä varten ja aloittaa latauksen etukäteen
    function uusiPeli() {
        pysayta();
        const t = jono.then(async () => {
            const w = await lataa();
            w.postMessage("ucinewgame");
            w.postMessage("isready");
            await odota(w, r => r.trim() === "readyok");
        });
        jono = t.catch(() => {});
    }

    return { valitseSiirto, pysayta, uusiPeli, lataa, TASOT };
})();
