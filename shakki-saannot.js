// =========================================================
//  Shakin säännöt
//  Lauta on "0x88"-taulukko: ruutu = rivi * 16 + linja,
//  rivi 0 = 8. rivi (ylhäällä), linja 0 = a-linja.
//  Jos (ruutu & 0x88) ei ole nolla, ruutu on laudan ulkopuolella.
//  Nappulat: isot kirjaimet valkeita (KQRBNP), pienet mustia.
// =========================================================
"use strict";

const Shakki = (() => {
    const ALKU_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    const SUUNNAT = {
        n: [-33, -31, -18, -14, 14, 18, 31, 33],
        b: [-17, -15, 15, 17],
        r: [-16, -1, 1, 16],
        q: [-17, -16, -15, -1, 1, 15, 16, 17],
        k: [-17, -16, -15, -1, 1, 15, 16, 17],
    };

    // Linnoitusoikeudet bitteinä: K=1, Q=2, k=4, q=8.
    // Kun nappula liikkuu ruudusta tai ruutuun, oikeudet ANDataan tällä maskilla.
    const LINNA_MASKI = new Array(128).fill(15);
    LINNA_MASKI[116] = 12; // e1
    LINNA_MASKI[119] = 14; // h1
    LINNA_MASKI[112] = 13; // a1
    LINNA_MASKI[4] = 3;    // e8
    LINNA_MASKI[7] = 11;   // h8
    LINNA_MASKI[0] = 7;    // a8

    const vari = p => (p === p.toUpperCase() ? "w" : "b");
    const vastustaja = v => (v === "w" ? "b" : "w");
    const ruutuNimi = sq => "abcdefgh"[sq & 7] + (8 - (sq >> 4));
    const ruutuIndeksi = nimi => (8 - Number(nimi[1])) * 16 + (nimi.charCodeAt(0) - 97);
    const uci = m => ruutuNimi(m.mista) + ruutuNimi(m.minne) + (m.ylennys || "");

    class Peli {
        constructor(fen = ALKU_FEN) {
            this.lataa(fen);
        }

        lataa(fen) {
            const [asema, vuoro, linnat, ep, puoli, nro] = fen.trim().split(/\s+/);
            this.lauta = new Array(128).fill(null);
            this.kuninkaat = { w: -1, b: -1 };
            let r = 0, f = 0;
            for (const c of asema) {
                if (c === "/") { r++; f = 0; }
                else if (/\d/.test(c)) f += Number(c);
                else {
                    const sq = r * 16 + f;
                    this.lauta[sq] = c;
                    if (c === "K") this.kuninkaat.w = sq;
                    if (c === "k") this.kuninkaat.b = sq;
                    f++;
                }
            }
            this.vuoro = vuoro === "b" ? "b" : "w";
            this.linnat = 0;
            if (linnat && linnat !== "-") {
                if (linnat.includes("K")) this.linnat |= 1;
                if (linnat.includes("Q")) this.linnat |= 2;
                if (linnat.includes("k")) this.linnat |= 4;
                if (linnat.includes("q")) this.linnat |= 8;
            }
            this.ep = ep && ep !== "-" ? ruutuIndeksi(ep) : -1;
            this.puoli = Number(puoli) || 0;
            this.nro = Number(nro) || 1;
            this.historia = [];          // peruttavat siirrot
            this.asemat = [this.avain()]; // toistojen tunnistamiseen
        }

        fen() {
            let s = "";
            for (let r = 0; r < 8; r++) {
                let tyhjia = 0;
                for (let f = 0; f < 8; f++) {
                    const p = this.lauta[r * 16 + f];
                    if (!p) { tyhjia++; continue; }
                    if (tyhjia) { s += tyhjia; tyhjia = 0; }
                    s += p;
                }
                if (tyhjia) s += tyhjia;
                if (r < 7) s += "/";
            }
            const l = (this.linnat & 1 ? "K" : "") + (this.linnat & 2 ? "Q" : "") +
                      (this.linnat & 4 ? "k" : "") + (this.linnat & 8 ? "q" : "");
            const ep = this.ep >= 0 ? ruutuNimi(this.ep) : "-";
            return `${s} ${this.vuoro} ${l || "-"} ${ep} ${this.puoli} ${this.nro}`;
        }

        avain() {
            return this.fen().split(" ").slice(0, 4).join(" ");
        }

        // Onko ruutu sq kenen-värin uhkaama?
        uhattu(sq, kenen) {
            const L = this.lauta;
            // Sotilaat: valkea sotilas lyö ylöspäin, eli se on ruudun alapuolella
            if (kenen === "w") {
                if (!((sq + 15) & 0x88) && L[sq + 15] === "P") return true;
                if (!((sq + 17) & 0x88) && L[sq + 17] === "P") return true;
            } else {
                if (!((sq - 15) & 0x88) && L[sq - 15] === "p") return true;
                if (!((sq - 17) & 0x88) && L[sq - 17] === "p") return true;
            }
            const iso = kenen === "w";
            const N = iso ? "N" : "n", B = iso ? "B" : "b", R = iso ? "R" : "r",
                  Q = iso ? "Q" : "q", K = iso ? "K" : "k";
            for (const d of SUUNNAT.n) {
                const k = sq + d;
                if (!(k & 0x88) && L[k] === N) return true;
            }
            for (const d of SUUNNAT.k) {
                const k = sq + d;
                if (!(k & 0x88) && L[k] === K) return true;
            }
            for (const d of SUUNNAT.b) {
                let k = sq + d;
                while (!(k & 0x88)) {
                    const p = L[k];
                    if (p) { if (p === B || p === Q) return true; break; }
                    k += d;
                }
            }
            for (const d of SUUNNAT.r) {
                let k = sq + d;
                while (!(k & 0x88)) {
                    const p = L[k];
                    if (p) { if (p === R || p === Q) return true; break; }
                    k += d;
                }
            }
            return false;
        }

        shakissa(v = this.vuoro) {
            return this.uhattu(this.kuninkaat[v], vastustaja(v));
        }

        // Kaikki siirrot sääntöjen mukaan, mutta oma kuningas voi jäädä shakkiin.
        pseudot(vainLyonnit = false) {
            const m = [], us = this.vuoro, L = this.lauta;
            for (let sq = 0; sq < 128; sq++) {
                if (sq & 0x88) { sq += 7; continue; }
                const p = L[sq];
                if (!p || vari(p) !== us) continue;
                const t = p.toLowerCase();

                if (t === "p") {
                    const suunta = us === "w" ? -16 : 16;
                    const alkuRivi = us === "w" ? 6 : 1;
                    const viimeinen = us === "w" ? 0 : 7;
                    const yksi = sq + suunta;
                    if (!(yksi & 0x88) && !L[yksi]) {
                        const ylennys = (yksi >> 4) === viimeinen;
                        if (!vainLyonnit || ylennys) this.lisaaSotilas(m, sq, yksi, p, null, viimeinen);
                        const kaksi = yksi + suunta;
                        if (!vainLyonnit && (sq >> 4) === alkuRivi && !L[kaksi]) {
                            m.push({ mista: sq, minne: kaksi, nappula: p, syoty: null, tupla: true });
                        }
                    }
                    for (const d of [suunta - 1, suunta + 1]) {
                        const k = sq + d;
                        if (k & 0x88) continue;
                        if (L[k] && vari(L[k]) !== us) this.lisaaSotilas(m, sq, k, p, L[k], viimeinen);
                        else if (k === this.ep) {
                            m.push({ mista: sq, minne: k, nappula: p, syoty: us === "w" ? "p" : "P", ohesta: true });
                        }
                    }
                    continue;
                }

                const liukuva = t === "b" || t === "r" || t === "q";
                for (const d of SUUNNAT[t]) {
                    let k = sq + d;
                    while (!(k & 0x88)) {
                        const q = L[k];
                        if (q) {
                            if (vari(q) !== us) m.push({ mista: sq, minne: k, nappula: p, syoty: q });
                            break;
                        }
                        if (!vainLyonnit) m.push({ mista: sq, minne: k, nappula: p, syoty: null });
                        if (!liukuva) break;
                        k += d;
                    }
                }

                if (t === "k" && !vainLyonnit) this.lisaaLinnoitukset(m, sq, p);
            }
            return m;
        }

        lisaaSotilas(m, mista, minne, p, syoty, viimeinen) {
            if ((minne >> 4) === viimeinen) {
                for (const y of ["q", "r", "b", "n"]) m.push({ mista, minne, nappula: p, syoty, ylennys: y });
            } else {
                m.push({ mista, minne, nappula: p, syoty });
            }
        }

        lisaaLinnoitukset(m, sq, p) {
            const L = this.lauta, us = this.vuoro, vihu = vastustaja(us);
            const kotiRivi = us === "w" ? 7 : 0;
            const e = kotiRivi * 16 + 4;
            if (sq !== e) return;
            const lyhyt = us === "w" ? 1 : 4, pitka = us === "w" ? 2 : 8;
            const torni = us === "w" ? "R" : "r";
            if (!(this.linnat & (lyhyt | pitka)) || this.uhattu(e, vihu)) return;
            if ((this.linnat & lyhyt) && L[e + 3] === torni && !L[e + 1] && !L[e + 2] &&
                !this.uhattu(e + 1, vihu) && !this.uhattu(e + 2, vihu)) {
                m.push({ mista: e, minne: e + 2, nappula: p, syoty: null, linna: "K" });
            }
            if ((this.linnat & pitka) && L[e - 4] === torni && !L[e - 1] && !L[e - 2] && !L[e - 3] &&
                !this.uhattu(e - 1, vihu) && !this.uhattu(e - 2, vihu)) {
                m.push({ mista: e, minne: e - 2, nappula: p, syoty: null, linna: "Q" });
            }
        }

        // Tekee siirron laudalla (nopea, ei kirjaa toistoja). Botti käyttää tätä.
        tee(m) {
            const L = this.lauta, us = this.vuoro;
            this.historia.push({ m, linnat: this.linnat, ep: this.ep, puoli: this.puoli });
            L[m.minne] = m.ylennys ? (us === "w" ? m.ylennys.toUpperCase() : m.ylennys) : m.nappula;
            L[m.mista] = null;
            if (m.ohesta) L[m.minne + (us === "w" ? 16 : -16)] = null;
            if (m.linna === "K") { L[m.minne - 1] = L[m.minne + 1]; L[m.minne + 1] = null; }
            if (m.linna === "Q") { L[m.minne + 1] = L[m.minne - 2]; L[m.minne - 2] = null; }
            if (m.nappula === "K" || m.nappula === "k") this.kuninkaat[us] = m.minne;
            this.linnat &= LINNA_MASKI[m.mista] & LINNA_MASKI[m.minne];
            this.ep = m.tupla ? (m.mista + m.minne) / 2 : -1;
            this.puoli = m.syoty || m.nappula === "P" || m.nappula === "p" ? 0 : this.puoli + 1;
            if (us === "b") this.nro++;
            this.vuoro = vastustaja(us);
        }

        peru() {
            const h = this.historia.pop();
            if (!h) return null;
            const m = h.m, L = this.lauta;
            const us = vari(m.nappula);
            this.vuoro = us;
            L[m.mista] = m.nappula;
            L[m.minne] = m.ohesta ? null : m.syoty;
            if (m.ohesta) L[m.minne + (us === "w" ? 16 : -16)] = m.syoty;
            if (m.linna === "K") { L[m.minne + 1] = L[m.minne - 1]; L[m.minne - 1] = null; }
            if (m.linna === "Q") { L[m.minne - 2] = L[m.minne + 1]; L[m.minne + 1] = null; }
            if (m.nappula === "K" || m.nappula === "k") this.kuninkaat[us] = m.mista;
            this.linnat = h.linnat;
            this.ep = h.ep;
            this.puoli = h.puoli;
            if (us === "b") this.nro--;
            return m;
        }

        laillisetSiirrot(ruudusta = -1) {
            const us = this.vuoro, vihu = vastustaja(us);
            return this.pseudot().filter(m => {
                if (ruudusta >= 0 && m.mista !== ruudusta) return false;
                this.tee(m);
                const ok = !this.uhattu(this.kuninkaat[us], vihu);
                this.peru();
                return ok;
            });
        }

        // Siirto pelin kulkuun: kirjaa myös aseman toistojen laskemista varten
        siirra(m) {
            this.tee(m);
            this.asemat.push(this.avain());
        }

        peruSiirto() {
            if (!this.historia.length) return null;
            this.asemat.pop();
            return this.peru();
        }

        // Siirto shakkinotaationa (SAN), esim. Nf3, exd5, O-O, e8=Q+
        san(m) {
            let s;
            if (m.linna) {
                s = m.linna === "K" ? "O-O" : "O-O-O";
            } else {
                const t = m.nappula.toLowerCase();
                const kohde = ruutuNimi(m.minne);
                if (t === "p") {
                    s = m.syoty ? ruutuNimi(m.mista)[0] + "x" + kohde : kohde;
                    if (m.ylennys) s += "=" + m.ylennys.toUpperCase();
                } else {
                    s = t.toUpperCase();
                    const muut = this.laillisetSiirrot().filter(x =>
                        x.nappula === m.nappula && x.minne === m.minne && x.mista !== m.mista);
                    if (muut.length) {
                        const samaLinja = muut.some(x => (x.mista & 7) === (m.mista & 7));
                        const samaRivi = muut.some(x => (x.mista >> 4) === (m.mista >> 4));
                        const nimi = ruutuNimi(m.mista);
                        if (!samaLinja) s += nimi[0];
                        else if (!samaRivi) s += nimi[1];
                        else s += nimi;
                    }
                    if (m.syoty) s += "x";
                    s += kohde;
                }
            }
            this.tee(m);
            if (this.shakissa()) s += this.laillisetSiirrot().length ? "+" : "#";
            this.peru();
            return s;
        }

        // Voiko väri v teoriassa vielä matittaa (aikahäviön tasapelisääntöä varten)
        voiMatittaa(v) {
            let upseereita = 0;
            for (let sq = 0; sq < 128; sq++) {
                if (sq & 0x88) { sq += 7; continue; }
                const p = this.lauta[sq];
                if (!p || vari(p) !== v) continue;
                const t = p.toLowerCase();
                if (t === "p" || t === "r" || t === "q") return true;
                if (t === "n" || t === "b") upseereita++;
            }
            return upseereita >= 2;
        }

        riittamatonMateriaali() {
            const lahetit = [];
            let muita = 0;
            for (let sq = 0; sq < 128; sq++) {
                if (sq & 0x88) { sq += 7; continue; }
                const p = this.lauta[sq];
                if (!p) continue;
                const t = p.toLowerCase();
                if (t === "k") continue;
                if (t === "b") lahetit.push(((sq >> 4) + (sq & 7)) % 2);
                else if (t === "n") muita++;
                else return false;
            }
            if (muita + lahetit.length <= 1) return true;
            // Pelkkiä lähettejä, kaikki samanvärisillä ruuduilla
            return muita === 0 && lahetit.every(x => x === lahetit[0]);
        }

        // Palauttaa { tulos: "w" | "b" | "tasan", syy } tai null, jos peli jatkuu
        loppuTila() {
            if (!this.laillisetSiirrot().length) {
                if (this.shakissa()) return { tulos: vastustaja(this.vuoro), syy: "Shakkimatti" };
                return { tulos: "tasan", syy: "Patti" };
            }
            if (this.puoli >= 100) return { tulos: "tasan", syy: "50 siirron sääntö" };
            const nyt = this.asemat[this.asemat.length - 1];
            if (this.asemat.filter(a => a === nyt).length >= 3) return { tulos: "tasan", syy: "Kolminkertainen toisto" };
            if (this.riittamatonMateriaali()) return { tulos: "tasan", syy: "Riittämätön materiaali" };
            return null;
        }
    }

    return { Peli, ALKU_FEN, vari, vastustaja, ruutuNimi, ruutuIndeksi, uci };
})();
