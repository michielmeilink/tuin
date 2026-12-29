// Wijzigingen samenvoegen en versleutelen. Zonder scherm, zodat het los te testen is.
//
// Alles wat jij verandert staat in één lijst: { 'gedaan/taak:2026': { w: '2026-12-29', t: 1798…, a: 'k3f9' } }
// w = waarde (null = verwijderd), t = tijdstip, a = apparaat. De nieuwste wint, bij gelijke tijd het hoogste apparaat.
export const VELDEN = ['gedaan', 'status', 'log', 'tips', 'eigen', 'elektra'];
const PLAT = ['gedaan', 'status'];

const nieuwer = (x, y) => x.t > y.t || (x.t === y.t && (x.a > y.a || (x.a === y.a && JSON.stringify(x.w) > JSON.stringify(y.w))));

export function zet(kaart, sleutel, waarde, apparaat, nu = Date.now()) {
  // Loopt de klok van dit apparaat achter, dan telt de wijziging toch als nieuwer dan wat er al stond.
  return { ...kaart, [sleutel]: { w: waarde ?? null, t: Math.max(nu, (kaart[sleutel]?.t || 0) + 1), a: apparaat } };
}

export function voegSamen(x, y) {
  const uit = { ...x };
  for (const [k, v] of Object.entries(y)) if (!Object.hasOwn(uit, k) || nieuwer(v, uit[k])) uit[k] = v;
  return uit;
}

export const gelijk = (x, y) => {
  const a = Object.keys(x);
  return a.length === Object.keys(y).length && a.every((k) => y[k] && x[k].t === y[k].t && x[k].a === y[k].a && JSON.stringify(x[k].w) === JSON.stringify(y[k].w));
};

// Van lijst naar de vorm waar de schermen mee werken
export function naarStand(kaart) {
  const s = { gedaan: {}, status: {}, log: [], tips: [], eigen: [], elektra: [] };
  for (const [k, v] of Object.entries(kaart).sort((p, q) => p[1].t - q[1].t || (p[0] < q[0] ? -1 : 1))) {
    if (v.w === null) continue;
    const i = k.indexOf('/'), veld = k.slice(0, i), id = k.slice(i + 1);
    if (!VELDEN.includes(veld)) continue;
    if (PLAT.includes(veld)) s[veld][id] = v.w; else s[veld].push({ ...v.w, id });
  }
  return s;
}

const isDatum = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const tekst = (s, max = 2000) => typeof s === 'string' && s.length > 0 && s.length <= max;
// Leest een kopie uit een andere browser. Gooit een fout als het geen tuinkopie is; vreemde regels vallen weg.
export function leesKopie(ruw) {
  let o;
  try { o = JSON.parse(ruw); } catch { throw new Error('Dit is geen kopie van de tuin.'); }
  if (!o || typeof o !== 'object' || !VELDEN.some((v) => o[v] && typeof o[v] === 'object')) throw new Error('Dit is geen kopie van de tuin.');
  const uit = {};
  for (const [k, w] of Object.entries(o.gedaan || {})) if (/^[\w-]+:\d{4}$/.test(k) && isDatum(w)) uit[`gedaan/${k}`] = w;
  for (const [k, w] of Object.entries(o.status || {})) if (tekst(k, 80) && ['bevestigd', 'weg', 'verwacht'].includes(w)) uit[`status/${k}`] = w;
  const rij = (veld, goed) => { for (const x of Array.isArray(o[veld]) ? o[veld] : []) if (x && tekst(x.id, 80)) { const w = goed(x); if (w) uit[`${veld}/${x.id}`] = w; } };
  rij('log', (x) => tekst(x.tekst) && isDatum(x.datum) && { datum: x.datum, tekst: x.tekst, plant: typeof x.plant === 'string' ? x.plant : '' });
  rij('tips', (x) => tekst(x.tekst) && { tekst: x.tekst });
  rij('eigen', (x) => tekst(x.naam, 80) && { naam: x.naam, aantal: Number.isInteger(x.aantal) ? x.aantal : null, zone: typeof x.zone === 'string' ? x.zone : null, status: 'bevestigd', advies: [], ...(tekst(x.kamer, 60) ? { kamer: x.kamer } : {}) });
  rij('elektra', (x) => tekst(x.soort, 20) && tekst(x.plek, 80) && { plek: x.plek, soort: x.soort, aantal: Number.isInteger(x.aantal) && x.aantal > 0 ? x.aantal : 1, groepen: (Array.isArray(x.groepen) ? x.groepen : []).filter((g) => tekst(g, 20)).slice(0, 4), notitie: tekst(x.notitie, 300) ? x.notitie : '', ...(Number.isFinite(x.x) && Number.isFinite(x.y) ? { x: x.x, y: x.y } : {}) });
  return uit;
}

// Nieuwe regels komen erbij. Wat hier al anders staat is een botsing, daar kiest de gebruiker.
// Wat hier al gelijk of verwijderd is, blijft zo: twee keer inlezen geeft dus niets dubbels.
export function vergelijk(kaart, kopie) {
  const nieuw = {}, botst = {};
  const zelfde = (x, y) => JSON.stringify(Object.entries(x).sort()) === JSON.stringify(Object.entries(y).sort());
  for (const [k, w] of Object.entries(kopie)) {
    const hier = kaart[k];
    if (!hier) nieuw[k] = w;
    else if (hier.w !== null && (typeof w === 'object' ? !zelfde(w, hier.w) : w !== hier.w)) botst[k] = w;
  }
  return { nieuw, botst };
}

/* Versleutelen: AES-256-GCM, sleutel via PBKDF2 uit het wachtwoord */
export const RONDES = 600000;
const te = new TextEncoder(), td = new TextDecoder();
export const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
export const unb64 = (s) => Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0));
export const nieuwZout = () => b64(crypto.getRandomValues(new Uint8Array(16)));

export async function maakSleutel(wachtwoord, zout, rondes) {
  if (!Number.isInteger(rondes) || rondes < 100000 || rondes > 5e6) throw new Error('Onbekend formaat');
  const basis = await crypto.subtle.importKey('raw', te.encode(wachtwoord.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(zout), iterations: rondes }, basis, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
// De naam ('tuin', 'stand', 'token') zit in de controle: bestanden zijn niet onderling te verwisselen.
export async function versleutel(sleutel, naam, inhoud, zout, rondes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(naam) }, sleutel, te.encode(JSON.stringify(inhoud)));
  return JSON.stringify({ v: 1, rondes, zout, iv: b64(iv), ct: b64(new Uint8Array(ct)) });
}
export async function ontsleutel(sleutel, naam, blob) {
  const o = JSON.parse(blob);
  if (o.v !== 1) throw new Error('Onbekend formaat');
  return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv), additionalData: te.encode(naam) }, sleutel, unb64(o.ct))));
}
