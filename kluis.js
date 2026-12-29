// De kluis: gegevens versleuteld op dit apparaat, en gelijk houden via een besloten GitHub-repo.
// Op het apparaat staat niets leesbaars: ook het token is versleuteld met de sleutel uit het wachtwoord.
import { maakSleutel, versleutel, ontsleutel, voegSamen, gelijk, zet, b64, unb64 } from './samen.js';

const PLEK = 'tuin.kluis', te = new TextEncoder(), td = new TextDecoder();
export class Fout extends Error { constructor(soort, tekst) { super(tekst); this.soort = soort; } }

/* De sleutel mag op verzoek op dit apparaat blijven. Hij is niet uit te lezen, alleen te gebruiken. */
const idb = (doe, modus = 'readonly') => new Promise((ja, nee) => {
  const o = indexedDB.open('tuin', 1);
  o.onupgradeneeded = () => o.result.createObjectStore('sleutel');
  o.onerror = () => nee(o.error);
  o.onsuccess = () => { const t = o.result.transaction('sleutel', modus), r = doe(t.objectStore('sleutel')); t.oncomplete = () => { o.result.close(); ja(r.result); }; t.onerror = t.onabort = () => { o.result.close(); nee(t.error); }; };
});

export function maakKluis({ api, eigenaar, repo }, { opWijziging, opStatus, opNieuw, winkel = localStorage } = {}) {
  let sleutel = null, token = '', kaart = {}, zout, rondes, bezig = null, nogEens = false, timer = 0, tuinGezien = false;
  const status = { soort: 'rust', wacht: false, laatst: null };
  const meld = (o) => { Object.assign(status, o); opStatus?.(status); };
  const lees = () => { try { return JSON.parse(winkel.getItem(PLEK)) || {}; } catch { return {}; } };
  const schrijf = (o) => winkel.setItem(PLEK, JSON.stringify({ ...lees(), ...o }));
  // Twee tabbladen tegelijk schrijven na elkaar, niet door elkaar.
  let rij = Promise.resolve();
  const omBeurt = (f) => (navigator.locks ? navigator.locks.request('tuin-kluis', f) : (rij = rij.then(f, f)));

  async function gh(pad, o = {}, t = token, soort = 'json', wacht = 20000) {
    let r;
    try {
      r = await fetch(`${api}/repos/${encodeURIComponent(eigenaar)}/${encodeURIComponent(repo)}/contents/${pad}`, { ...o, cache: 'no-store', signal: AbortSignal.timeout(wacht), headers: { Authorization: `Bearer ${t}`, Accept: `application/vnd.github.${soort === 'json' ? '' : soort}+json`.replace('.+', '+'), 'X-GitHub-Api-Version': '2022-11-28' } });
    } catch { throw new Fout('offline', 'Geen verbinding'); }
    if (r.status === 401) throw new Fout('token', 'Het token is verlopen of klopt niet.');
    if (r.status === 403 && r.headers.get('x-ratelimit-remaining') !== '0') throw new Fout('token', 'Het token mag niet bij de gegevens.');
    return r;
  }
  async function haal(naam, t) {
    const r = await gh(naam, {}, t);
    if (r.status === 404) return null;
    if (!r.ok) throw new Fout('storing', `GitHub gaf fout ${r.status}`);
    const j = await r.json();
    if (!j.content) throw new Fout('storing', 'GitHub gaf een leeg bestand terug');
    return { blob: td.decode(unb64(j.content)), sha: j.sha };
  }

  // Foto's staan in een eigen bestand. Dat is te groot voor localStorage en voor het gewone antwoord van GitHub
  // (boven 1 MB komt er geen inhoud mee), dus: versleuteld in IndexedDB, en ruw ophalen als er een nieuwe versie is.
  async function haalFotos() {
    const oud = await idb((w) => w.get('fotos')).catch(() => null);
    const s = sleutel, uitpak = (b) => ontsleutel(s, 'fotos', b);
    try {
      const kop = await gh('fotos.enc', {}, token, 'object');
      if (kop.ok) {
        const { sha } = await kop.json();
        if (sha !== oud?.sha) {
          const r = await gh('fotos.enc', {}, token, 'raw', 180000);
          if (r.ok) { const blob = await r.text(), f = await uitpak(blob); if (sleutel === s) await idb((w) => w.put({ sha, blob }, 'fotos'), 'readwrite').catch(() => {}); return f; }
        }
      }
    } catch { /* offline of storing: dan de bewaarde foto's */ }
    return oud ? uitpak(oud.blob).catch(() => null) : null;
  }

  // Bewaart de lijst versleuteld op dit apparaat, samen met wat een ander tabblad er intussen in zette.
  const bewaar = (extra = {}) => omBeurt(async () => {
    const l = lees();
    if (l.stand) kaart = voegSamen(kaart, await ontsleutel(sleutel, 'stand', l.stand));
    try { schrijf({ stand: await versleutel(sleutel, 'stand', kaart, zout, rondes), ...extra }); } catch { throw new Fout('vol', 'Bewaren op dit apparaat lukt niet.'); }
  });

  async function open(s, l, tok) {
    // Een verkeerd wachtwoord valt hier door de mand
    let inhoud;
    try { inhoud = await ontsleutel(s, 'tuin', l.tuin); } catch { throw new Fout('wachtwoord', 'Dit wachtwoord klopt niet.'); }
    const o = JSON.parse(l.tuin);
    const stand = l.stand ? await ontsleutel(s, 'stand', l.stand) : {};
    const t = tok || (l.token ? await ontsleutel(s, 'token', l.token) : '');
    sleutel = s; zout = o.zout; rondes = o.rondes; kaart = stand; token = t; status.wacht = !!l.wacht;
    return inhoud;
  }
  const uitWachtwoord = (ww, blob) => { const o = JSON.parse(blob); return maakSleutel(ww, o.zout, o.rondes); };

  const zelf = {
    status,
    get kaart() { return kaart; },
    fotos: haalFotos,
    bekend: () => !!lees().tuin,
    async auto() {
      const l = lees(); if (!l.tuin) return null;
      const s = await idb((w) => w.get('s')).catch(() => null);
      return s ? open(s, l).catch(() => null) : null;
    },
    async ontgrendel(ww, onthoud) {
      const l = lees(), s = await uitWachtwoord(ww, l.tuin), inhoud = await open(s, l);
      if (onthoud) await idb((w) => w.put(s, 's'), 'readwrite').catch(() => {});
      return inhoud;
    },
    async eersteKeer(ww, tok, onthoud) {
      const t = await haal('tuin.enc', tok);
      if (!t) throw new Fout('token', 'Niets gevonden. Klopt het token, en mag het bij de juiste repo?');
      const s = await uitWachtwoord(ww, t.blob), inhoud = await open(s, { tuin: t.blob }, tok);
      schrijf({ tuin: t.blob, tuinSha: t.sha, token: await versleutel(s, 'token', tok, zout, rondes) });
      if (onthoud) await idb((w) => w.put(s, 's'), 'readwrite').catch(() => {});
      return inhoud;
    },
    async nieuwToken(tok) {
      if (!await haal('tuin.enc', tok)) throw new Fout('token', 'Dit token mag niet bij de juiste repo.');
      token = tok; schrijf({ token: await versleutel(sleutel, 'token', tok, zout, rondes) });
      return zelf.sync();
    },
    // regels: [[sleutel, waarde]]
    async wijzig(regels, apparaat) {
      for (const [k, w] of regels) kaart = zet(kaart, k, w, apparaat);
      meld({ wacht: true });
      await bewaar({ wacht: true });
      clearTimeout(timer); timer = setTimeout(() => zelf.sync(), 1200);
    },
    sync() {
      if (!sleutel) return Promise.resolve();
      if (bezig) { nogEens = true; return bezig; }
      bezig = (async () => { do { nogEens = false; await ronde(); } while (nogEens); })().finally(() => { bezig = null; });
      return bezig;
    },
    async vergrendel() { await bezig?.catch(() => {}); await omBeurt(() => {}); sleutel = null; token = ''; kaart = {}; clearTimeout(timer); await idb((w) => w.delete('s'), 'readwrite').catch(() => {}); },
    async vergeet() { await zelf.vergrendel(); await idb((w) => w.delete('fotos'), 'readwrite').catch(() => {}); winkel.removeItem(PLEK); },
  };

  async function ronde() {
    meld({ soort: 'bezig' });
    try {
      for (let poging = 0; ; poging++) {
        const ver = await haal('stand.enc');
        let daar = {};
        if (ver) { try { daar = await ontsleutel(sleutel, 'stand', ver.blob); } catch { throw new Fout('sleutel', 'De gegevens online zijn met een ander wachtwoord gemaakt.'); } }
        const voor = kaart;
        kaart = voegSamen(kaart, daar);
        if (!gelijk(voor, kaart)) { await bewaar(); opWijziging?.(); }
        if (gelijk(kaart, daar)) break;
        const stuur = kaart, blob = await versleutel(sleutel, 'stand', stuur, zout, rondes);
        const r = await gh('stand.enc', { method: 'PUT', body: JSON.stringify({ message: 'bijgewerkt', content: b64(te.encode(blob)), ...(ver ? { sha: ver.sha } : {}) }) });
        if (r.ok) { if (gelijk(kaart, stuur)) break; continue; }
        if (r.status === 404) throw new Fout('token', 'Het token mag niet opslaan.');
        // 409/422: een ander apparaat was eerder. Opnieuw ophalen en samenvoegen.
        if (![409, 422].includes(r.status) || poging >= 5) throw new Fout('storing', `Opslaan gaf fout ${r.status}`);
        await new Promise((k) => setTimeout(k, 200 + Math.random() * 600));
      }
      const klaar = kaart;
      await bewaar();
      if (gelijk(klaar, kaart)) { schrijf({ wacht: false }); meld({ soort: 'rust', wacht: false, laatst: new Date() }); } else nogEens = true;
      // Nieuwe tuingegevens gelden vanaf de volgende keer openen
      const t = tuinGezien ? null : await haal('tuin.enc'); tuinGezien = true;
      if (t && t.sha !== lees().tuinSha) { await ontsleutel(sleutel, 'tuin', t.blob); schrijf({ tuin: t.blob, tuinSha: t.sha }); opNieuw?.(); }
    } catch (e) { meld({ soort: e.soort || 'storing', tekst: e.message }); }
  }

  addEventListener('online', () => zelf.sync());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') zelf.sync(); });
  addEventListener('storage', async (e) => {
    if (e.key !== PLEK || !sleutel || !lees().stand) return;
    const oud = kaart; try { kaart = voegSamen(kaart, await ontsleutel(sleutel, 'stand', lees().stand)); } catch { return; }
    if (!gelijk(oud, kaart)) opWijziging?.();
  });
  return zelf;
}
