// =========================================================
//  Shakkibotti: alfa-beeta-haku + rauhoittumishaku (lyönnit loppuun)
//  Arviointi: materiaali + nappuloiden sijaintitaulukot.
//  Tasot eroavat hakusyvyyden, miettimisajan ja "satunnaisuuden" osalta.
// =========================================================
"use strict";

const ShakkiBotti = (() => {
    const ARVO = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
    const MATTI = 100000;
    const AARETON = 1e9;

    const TASOT = {
        helppo: { syvyys: 1, aika: 300,  kohina: 150, satunnainen: 0.25, lepo: false },
        keski:  { syvyys: 3, aika: 1000, kohina: 25,  satunnainen: 0,    lepo: true },
        vaikea: { syvyys: 8, aika: 2500, kohina: 0,   satunnainen: 0,    lepo: true },
    };

    // Sijaintitaulukot valkean näkökulmasta, a8 ensin (rivi kerrallaan).
    const PST = {
        p: [
             0,  0,  0,  0,  0,  0,  0,  0,
            50, 50, 50, 50, 50, 50, 50, 50,
            10, 10, 20, 30, 30, 20, 10, 10,
             5,  5, 10, 25, 25, 10,  5,  5,
             0,  0,  0, 20, 20,  0,  0,  0,
             5, -5,-10,  0,  0,-10, -5,  5,
             5, 10, 10,-20,-20, 10, 10,  5,
             0,  0,  0,  0,  0,  0,  0,  0],
        n: [
            -50,-40,-30,-30,-30,-30,-40,-50,
            -40,-20,  0,  0,  0,  0,-20,-40,
            -30,  0, 10, 15, 15, 10,  0,-30,
            -30,  5, 15, 20, 20, 15,  5,-30,
            -30,  0, 15, 20, 20, 15,  0,-30,
            -30,  5, 10, 15, 15, 10,  5,-30,
            -40,-20,  0,  5,  5,  0,-20,-40,
            -50,-40,-30,-30,-30,-30,-40,-50],
        b: [
            -20,-10,-10,-10,-10,-10,-10,-20,
            -10,  0,  0,  0,  0,  0,  0,-10,
            -10,  0,  5, 10, 10,  5,  0,-10,
            -10,  5,  5, 10, 10,  5,  5,-10,
            -10,  0, 10, 10, 10, 10,  0,-10,
            -10, 10, 10, 10, 10, 10, 10,-10,
            -10,  5,  0,  0,  0,  0,  5,-10,
            -20,-10,-10,-10,-10,-10,-10,-20],
        r: [
              0,  0,  0,  0,  0,  0,  0,  0,
              5, 10, 10, 10, 10, 10, 10,  5,
             -5,  0,  0,  0,  0,  0,  0, -5,
             -5,  0,  0,  0,  0,  0,  0, -5,
             -5,  0,  0,  0,  0,  0,  0, -5,
             -5,  0,  0,  0,  0,  0,  0, -5,
             -5,  0,  0,  0,  0,  0,  0, -5,
              0,  0,  0,  5,  5,  0,  0,  0],
        q: [
            -20,-10,-10, -5, -5,-10,-10,-20,
            -10,  0,  0,  0,  0,  0,  0,-10,
            -10,  0,  5,  5,  5,  5,  0,-10,
             -5,  0,  5,  5,  5,  5,  0, -5,
              0,  0,  5,  5,  5,  5,  0, -5,
            -10,  5,  5,  5,  5,  5,  0,-10,
            -10,  0,  5,  0,  0,  0,  0,-10,
            -20,-10,-10, -5, -5,-10,-10,-20],
        k: [
            -30,-40,-40,-50,-50,-40,-40,-30,
            -30,-40,-40,-50,-50,-40,-40,-30,
            -30,-40,-40,-50,-50,-40,-40,-30,
            -30,-40,-40,-50,-50,-40,-40,-30,
            -20,-30,-30,-40,-40,-30,-30,-20,
            -10,-20,-20,-20,-20,-20,-20,-10,
             20, 20,  0,  0,  0,  0, 20, 20,
             20, 30, 10,  0,  0, 10, 30, 20],
        // Kuningas loppupelissä: keskustaan
        kl: [
            -50,-40,-30,-20,-20,-30,-40,-50,
            -30,-20,-10,  0,  0,-10,-20,-30,
            -30,-10, 20, 30, 30, 20,-10,-30,
            -30,-10, 30, 40, 40, 30,-10,-30,
            -30,-10, 30, 40, 40, 30,-10,-30,
            -30,-10, 20, 30, 30, 20,-10,-30,
            -30,-30,  0,  0,  0,  0,-30,-30,
            -50,-30,-30,-30,-30,-30,-30,-50],
    };

    const keskietaisyys = sq => {
        const r = sq >> 4, f = sq & 7;
        return Math.max(3 - r, r - 4) + Math.max(3 - f, f - 4);
    };

    // Arvio vuorossa olevan näkökulmasta (positiivinen = hyvä vuorossa olevalle)
    function arvioi(peli) {
        const L = peli.lauta;
        let w = 0, b = 0, upseerit = 0;
        for (let sq = 0; sq < 128; sq++) {
            if (sq & 0x88) { sq += 7; continue; }
            const p = L[sq];
            if (!p) continue;
            const t = p.toLowerCase();
            if (t === "k") continue;
            if (t !== "p") upseerit += ARVO[t];
            const r = sq >> 4, f = sq & 7;
            if (p === t) b += ARVO[t] + PST[t][(7 - r) * 8 + f];
            else w += ARVO[t] + PST[t][r * 8 + f];
        }
        const kw = peli.kuninkaat.w, kb = peli.kuninkaat.b;
        const loppupeli = upseerit <= 2600;
        const kt = loppupeli ? PST.kl : PST.k;
        w += kt[(kw >> 4) * 8 + (kw & 7)];
        b += kt[(7 - (kb >> 4)) * 8 + (kb & 7)];

        // Loppupelissä vahvempi puoli ajaa heikomman kuninkaan reunaan (helpottaa matittamista)
        if (loppupeli && Math.abs(w - b) > 300) {
            const vahva = w > b ? 1 : -1;
            const heikkoK = vahva > 0 ? kb : kw;
            const etaisyys = Math.abs((kw >> 4) - (kb >> 4)) + Math.abs((kw & 7) - (kb & 7));
            const bonus = 10 * keskietaisyys(heikkoK) + 4 * (14 - etaisyys);
            if (vahva > 0) w += bonus; else b += bonus;
        }

        const tulos = w - b;
        return peli.vuoro === "w" ? tulos : -tulos;
    }

    class Keskeytys {}

    function valitseSiirto(alkuperainen, tasoNimi = "keski", aikaraja = null) {
        const asetukset = { ...(TASOT[tasoNimi] || TASOT.keski) };
        if (aikaraja != null) asetukset.aika = Math.min(asetukset.aika, aikaraja);

        const lailliset = alkuperainen.laillisetSiirrot();
        if (!lailliset.length) return null;
        if (lailliset.length === 1) return lailliset[0];
        if (Math.random() < asetukset.satunnainen) {
            return lailliset[Math.floor(Math.random() * lailliset.length)];
        }

        // Haetaan kopiolla, jotta keskeytys ei sotke oikeaa peliä
        const peli = new Shakki.Peli(alkuperainen.fen());
        const loppuu = Date.now() + asetukset.aika;
        let solmut = 0;
        const tarkista = () => {
            if ((++solmut & 1023) === 0 && Date.now() > loppuu) throw new Keskeytys();
        };

        const jarjesta = (siirrot, paras) => {
            for (const m of siirrot) {
                let p = 0;
                if (m.syoty) p += 10000 + 10 * ARVO[m.syoty.toLowerCase()] - ARVO[m.nappula.toLowerCase()] / 10;
                if (m.ylennys) p += 9000 + ARVO[m.ylennys];
                if (paras && m.mista === paras.mista && m.minne === paras.minne && m.ylennys === paras.ylennys) p += 1e6;
                m.pisteet = p;
            }
            return siirrot.sort((a, b) => b.pisteet - a.pisteet);
        };

        function lepo(alfa, beeta) {
            tarkista();
            const seis = arvioi(peli);
            if (seis >= beeta) return beeta;
            if (seis > alfa) alfa = seis;
            const us = peli.vuoro, vihu = Shakki.vastustaja(us);
            for (const m of jarjesta(peli.pseudot(true))) {
                peli.tee(m);
                if (peli.uhattu(peli.kuninkaat[us], vihu)) { peli.peru(); continue; }
                const a = -lepo(-beeta, -alfa);
                peli.peru();
                if (a >= beeta) return beeta;
                if (a > alfa) alfa = a;
            }
            return alfa;
        }

        function hae(syvyys, alfa, beeta, ply) {
            tarkista();
            if (peli.puoli >= 100) return 0;
            const us = peli.vuoro, vihu = Shakki.vastustaja(us);
            const shakissa = peli.uhattu(peli.kuninkaat[us], vihu);
            if (shakissa) syvyys++; // shakista ei pysähdytä kesken
            if (syvyys <= 0) return asetukset.lepo ? lepo(alfa, beeta) : arvioi(peli);

            let laillisia = 0;
            for (const m of jarjesta(peli.pseudot())) {
                peli.tee(m);
                if (peli.uhattu(peli.kuninkaat[us], vihu)) { peli.peru(); continue; }
                laillisia++;
                const a = -hae(syvyys - 1, -beeta, -alfa, ply + 1);
                peli.peru();
                if (a >= beeta) return beeta;
                if (a > alfa) alfa = a;
            }
            if (!laillisia) return shakissa ? -MATTI + ply : 0;
            return alfa;
        }

        const juuri = peli.laillisetSiirrot();
        let paras = jarjesta(juuri.slice())[0];
        for (let d = 1; d <= asetukset.syvyys; d++) {
            let parasNyt = null, parasArvo = -AARETON, alfa = -AARETON;
            try {
                for (const m of jarjesta(juuri.slice(), paras)) {
                    peli.tee(m);
                    let a;
                    if (asetukset.kohina > 0) {
                        a = -hae(d - 1, -AARETON, AARETON, 1) + (Math.random() * 2 - 1) * asetukset.kohina;
                    } else {
                        a = -hae(d - 1, -AARETON, -alfa, 1);
                    }
                    peli.peru();
                    if (a > parasArvo) { parasArvo = a; parasNyt = m; }
                    if (a > alfa) alfa = a;
                }
            } catch (e) {
                if (!(e instanceof Keskeytys)) throw e;
                // Ensimmäisen kierroksen keskeneräinenkin tulos on parempi kuin ei mitään
                if (d === 1 && parasNyt) paras = parasNyt;
                break;
            }
            paras = parasNyt;
            if (parasArvo > MATTI - 1000) break; // matti löytyi
        }

        const tunnus = Shakki.uci(paras);
        return lailliset.find(m => Shakki.uci(m) === tunnus) || lailliset[0];
    }

    return { valitseSiirto, TASOT };
})();
