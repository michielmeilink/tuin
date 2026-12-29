import { overzicht, iso, vanIso, seizoen, periode } from './taken.js';
import { zet, naarStand, leesKopie, vergelijk } from './samen.js';
import config from './config.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const datum = (d, o = { day: 'numeric', month: 'long' }) => d.toLocaleDateString('nl-NL', o);
const LABEL = { klopt: 'Klopt', aanpassen: 'Wijkt af van Gemini', verschilt: 'Bronnen verschillen', onbevestigd: 'Niet bevestigd', foto: 'Gezien op je foto’s' };
const hoofd = (s) => s[0].toUpperCase() + s.slice(1);
const OUD = config.oud || 'tuin.v1', SLEUTEL = config.sleutel || 'tuin.v2';
const veilig = (f, anders) => { try { return f(); } catch { return anders; } };

let G, dagen = null, zoek = '', fotos = null;
// Alle wijzigingen staan in kaart (zie samen.js); S is daarvan afgeleid en wordt nooit rechtstreeks veranderd.
let kaart = {}, S = naarStand(kaart), kluis = null;
const nieuwId = () => crypto.randomUUID();
const apparaat = veilig(() => { const a = localStorage.getItem('tuin.apparaat') || nieuwId().slice(0, 8); localStorage.setItem('tuin.apparaat', a); return a; }, 'tijdelijk');

// ?datum=2027-03-20 laat de tuin op een andere dag zien
const proef = new URLSearchParams(location.search).get('datum');
const echtNu = () => (/^\d{4}-\d\d-\d\d$/.test(proef || '') ? vanIso(proef) : new Date());
// De tijdbalk laat een andere dag zien; afvinken kan alleen op vandaag.
let blik = null;
const nu = () => blik || echtNu();

// Enige plek waar iets verandert. regels: [[ 'veld/id', waarde of null ]]
function pasAan(regels) {
  for (const [k, w] of regels) kaart = zet(kaart, k, w, apparaat);
  S = naarStand(kaart);
  if (proef) return true; // voorbeelddatum: niets bewaren of versturen
  if (kluis) { kluis.wijzig(regels, apparaat).then(neemOver).catch((e) => meld(e.message || 'Bewaren lukt niet.')); return true; }
  try { localStorage.setItem(SLEUTEL, JSON.stringify(kaart)); return true; } catch { meld('Bewaren lukt niet. Deze browser heeft geen ruimte of staat bewaren niet toe.'); return false; }
}
// Wijzigingen van een ander apparaat of tabblad tonen, maar niet terwijl je iets invult.
let uitgesteld = false, invul = null;
const vultIn = () => document.activeElement?.matches('input:not([type=range]),textarea,select') || (invul?.isConnected && !$('#scherm').hidden);
function neemOver() { if (!kluis || proef) return; kaart = kluis.kaart; S = naarStand(kaart); }
function vanElders() { neemOver(); ververs(); }
function ververs() {
  if (vultIn()) { uitgesteld = true; return; }
  if (G) toon();
}
document.addEventListener('focusout', () => setTimeout(() => { if (uitgesteld && !vultIn()) { uitgesteld = false; toon(); } }, 200));
let meldTijd;
function meld(tekst, ongedaan, knop = 'Ongedaan maken', duur = 6000) {
  const m = $('#melding');
  m.innerHTML = `<div><span>${esc(tekst)}</span>${ongedaan ? `<button>${esc(knop)}</button>` : ''}</div>`;
  if (ongedaan) $('button', m).onclick = () => { m.innerHTML = ''; ongedaan(); };
  clearTimeout(meldTijd); meldTijd = setTimeout(() => { m.innerHTML = ''; }, duur);
}

const nieuweVersie = () => meld('Er is een nieuwe versie', () => location.reload(), 'Laden', 20000);

const planten = () => [...G.planten, ...S.eigen].map((p) => ({ ...p, status: S.status[p.id] || p.status }));
// Potten met een winterplek staan daar van half oktober tot half mei.
const inWinter = (d) => { const n = (d.getMonth() + 1) * 100 + d.getDate(); return n >= 1015 || n < 515; };
const zonesVan = (p) => [p.winterplek && inWinter(nu()) ? p.winterplek : p.zone].flat().filter(Boolean);
const plekNaam = (id) => G.plekken.find((z) => z.id === id)?.naam;
// Achtertuin en voortuin. beeld is de enige plek die bijhoudt wat je ziet; 3D en platte kaart volgen.
const beeld = { kant: 'achter', avond: false, boven: false, groep: null };
let heeftVoor = false;
const thuis = () => ({ voor: '#/voor', huis: '#/huis' })[beeld.kant] || '#/';
// Een taak kent alleen zijn eigen plekken, een plant de plek van dit seizoen. Zonder plek is er geen kant.
const kantVan = (x) => G.plekken.find((z) => (x.zones || zonesVan(x)).includes(z.id))?.kant || null;
function voegSamen(g) {
  const v = g.voor;
  g.plekken = g.plekken.map((z) => ({ ...z, kant: 'achter' }));
  if (!v?.kaart) return g;
  heeftVoor = true;
  g.plekken.push(...v.plekken.map((z) => ({ ...z, kant: 'voor' })));
  for (const k of ['planten', 'taken', 'geschiedenis', 'checken']) g[k] = [...(g[k] || []), ...(v[k] || [])];
  return g;
}
const waar = (p) => p.kamer || zonesVan(p).map(plekNaam).join(' en ') || 'Plek nog onbekend';
const actieveTaken = () => {
  const weg = new Set(planten().filter((p) => p.status === 'weg').map((p) => p.id));
  return G.taken.filter((t) => !t.planten.length || t.planten.some((id) => !weg.has(id)));
};
const stand = () => overzicht(actieveTaken(), nu(), S.gedaan, blik ? null : dagen);

const label = (l, b) => `<div class="bron">${l === 'klopt' && b ? '' : esc(LABEL[l])}${b ? ` <a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.naam)}</a>` : ''}</div>`;
const weekdag = (s) => datum(vanIso(s), { weekday: 'long' });
const TERUG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8"/></svg>', PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>', KRUIS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>';
const terug = (href, naam) => `<a class="rondknop" href="${href}" aria-label="${naam}">${TERUG}</a>`;
const MAAND = [...'JFMAMJJASOND'], maandNaam = (i) => datum(new Date(2027, i, 1), { month: 'long' });
// Welke maanden (0-11) raakt een taak?
const maandenVan = (t) => { const a = +t.van.slice(0, 2) - 1, b = +t.tot.slice(0, 2) - 1, u = []; for (let i = a; ; i = (i + 1) % 12) { u.push(i); if (i === b) return u; } };
const voorbeeld = (metDatum) => proef ? `<p class="voorbeeld">Voorbeelddatum${metDatum ? ' ' + datum(nu()) : ''}. Wijzigingen zijn tijdelijk.</p>` : '';
const VINK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
let openTaak = '';

const wanneer = (r) => moment(r) + (r.ook ? ', achter en voor' : kantVan(r.taak) === 'voor' ? ', voortuin' : '');
function moment(r) {
  if (r.staat === 'jaar') return `${datum(vanIso(`2027-${r.taak.van}`))} t/m ${datum(vanIso(`2027-${r.taak.tot}`))}`;
  if (r.staat === 'gedaan') return `Gedaan op ${datum(vanIso(r.laatst))}`;
  if (r.staat === 'straks' || r.staat === 'later') return `Vanaf ${datum(r.start)}`;
  const w = r.weer;
  if (w?.spoed) return w.i ? `Voor ${weekdag(w.datum)}, vorst` : 'Vandaag, vorst';
  if (r.staat === 'laat') return 'Beste tijd voorbij';
  if (r.taak.weer === 'vorstvrij-droog' && w) {
    if (w.i == null || w.i > r.over) return 'Wacht op droog weer';
    return w.i ? hoofd(weekdag(w.datum)) : 'Kan vandaag';
  }
  if (!r.over) return 'Laatste dag';
  if (r.over <= 7) return `Nog ${r.over} ${r.over === 1 ? 'dag' : 'dagen'}`;
  return `Tot ${datum(r.eind)}`;
}

// Foto's staan als bestand naast de gegevens, of versleuteld in de kluis. Zonder foto verschijnt een tekening.
const fotoBron = (p, klein) => p.foto && (fotos ? fotos[p.id] : config.basis && `${config.basis}plantfotos/${encodeURIComponent(p.id)}${klein ? '-k' : ''}.jpg`);
function illustratie(p) {
  const bron = fotoBron(p, true);
  if (bron) return `<img class="portret" src="${esc(bron)}" alt="" width="200" height="200">`;
  const teken = /^plant-[a-z]+$/.test(p.teken) ? p.teken : 'plant-blad';
  return `<svg class="portret" aria-hidden="true" viewBox="0 0 100 100"><use href="#${teken}" width="100" height="100"/></svg>`;
}
const korteNaam = (p) => p.naam.split(' ')[0];
const plantLink = (p) => `#/planten/${encodeURIComponent(p.id)}`;

// Een afgevinkte taak telt pas weer mee op de volgende herhaling of in het volgende jaar.
function volgendeTaken(id) {
  const o = stand(), hoortBij = (r) => r.taak.planten.includes(id);
  const later = o.alles.filter(hoortBij).filter((r) => ['straks', 'later', 'gedaan'].includes(r.staat)).map((r) => {
    if (r.staat !== 'gedaan') return r;
    const start = vanIso(r.laatst);
    start.setDate(start.getDate() + (r.taak.elke || 0));
    const volgende = r.taak.elke && start <= r.eind ? { start } : periode(r.taak, r.seizoen + 1);
    return { ...r, ...volgende, staat: 'later' };
  });
  return [...o.nu.filter(hoortBij), ...later.sort((a, b) => a.start - b.start)].slice(0, 2);
}

// Wat al gedaan is: vaste geschiedenis uit gegevens.json plus eigen notities, nieuwste eerst.
function eerder(hoort = () => true) {
  const vast = (G.geschiedenis || []).filter(hoort), eigen = S.log.filter(hoort);
  const op = (x) => x.datum || '0';
  return [...vast, ...[...eigen].reverse()].sort((x, y) => op(y).localeCompare(op(x))).map((l) => `<li><b>${esc(l.titel || l.tekst)}</b>
    <span>${l.datum ? datum(vanIso(l.datum), { day: 'numeric', month: 'long', year: 'numeric' }) : esc(l.wanneer || 'Datum nog onbekend')}${!l.titel && l.plant ? `, ${esc(planten().find((p) => p.id === l.plant)?.naam)}` : ''}</span>
    ${l.gevolg ? `<p>${esc(l.gevolg)}</p>` : ''}${l.titel ? '' : `<button class="tekst" data-logweg="${esc(l.id)}">Verwijderen</button>`}</li>`).join('');
}
const eerderLijst = (h) => h && `<ul class="eerder">${h}</ul>`;

const LEESBAAR = (k, w) => { if (k.startsWith('elektra/')) return `${aantalNaam(w)}, ${plekOfKamer(w.plek)}, ${(w.groepen || []).map(groepNaam).join(' en ') || 'groep onbekend'}`; if (k.startsWith('gedaan/')) { const [t, j] = k.slice(7).split(':'); return `${G.taken.find((x) => x.id === t)?.titel || t} (${j}): gedaan op ${datum(vanIso(w))}`; } if (k.startsWith('status/')) return `${planten().find((p) => p.id === k.slice(7))?.naam || k.slice(7)}: ${w === 'weg' ? 'staat er niet' : 'staat er'}`; return w.tekst || w.naam; };
let botsing = null;
function syncZin() {
  const s = kluis.status, wacht = s.wacht ? ' Je wijzigingen staan veilig op dit apparaat en gaan later mee.' : '';
  if (s.soort === 'bezig') return 'Bezig met bijwerken…';
  if (s.soort === 'offline') return `Geen internet.${wacht}`;
  if (s.soort !== 'rust') return `${s.tekst}${wacht}`;
  if (s.wacht) return 'Wordt zo bijgewerkt.';
  return s.laatst ? `Bijgewerkt om ${s.laatst.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}.` : 'Nog niet bijgewerkt.';
}
const tokenVeld = '<label>Token<input name="token" type="password" required autocomplete="off" spellcheck="false"></label>';
function apparaatHtml() {
  const kopie = `<details><summary>Overzetten uit een andere browser</summary><div>
    <p>Kopieer daar de gegevens en plak ze hier.</p><button class="pil" id="kopie">Kopieer van deze browser</button>
    <form id="inleesform"><label>Plak hier<textarea name="tekst" required></textarea></label><button class="pil vol">Inlezen</button></form>
    ${botsing ? `<p><b>Hier staat iets anders dan in de kopie.</b> Kies wat klopt.</p>${botsing.map(([k, w], i) => `<div class="notitie"><p>Hier: ${esc(LEESBAAR(k, kaart[k].w))}</p><p>Kopie: ${esc(LEESBAAR(k, w))}</p><button class="tekst" data-houd="${i}">Houd wat hier staat</button><button class="tekst" data-neem="${i}">Neem de kopie</button></div>`).join('')}` : ''}</div></details>`;
  if (!kluis) return `<h2>Dit apparaat</h2><p class="zacht">Vinkjes en notities staan alleen in deze browser.</p>${kopie}`;
  return `<h2>Dit apparaat</h2><p class="zacht" id="syncstatus">${esc(syncZin())}</p>
    ${kluis.status.soort === 'token' ? `<form id="tokenform">${tokenVeld}<button class="pil vol">Nieuw token opslaan</button></form>` : ''}
    <div class="onder"><button class="tekst" id="nubij">Nu bijwerken</button><button class="tekst" id="opslot">Op slot doen</button></div>${kopie}
    <details><summary>Dit apparaat vergeten</summary><div><p>Haalt alles van dit apparaat. Je tuin blijft online staan.${kluis.status.wacht ? ' <b>Let op: er staan hier nog wijzigingen die niet online staan. Die raak je kwijt.</b>' : ''}</p><button class="pil vol" id="vergeet">Vergeten</button></div></details>`;
}

/* Huis en elektra. De tekening staat in de gegevens; wat jij verandert of toevoegt staat in S.elektra en gaat voor. */
const SOORT = { stopcontact: ['stopcontact', 'stopcontacten'], schakelaar: ['schakelaar', 'schakelaars'], dimmer: ['dimmer', 'dimmers'], lamp: ['lamp', 'lampen'], kabel: ['kabel', 'kabels'], lasdoos: ['lasdoos', 'lasdozen'], anders: ['aansluiting', 'aansluitingen'] };
const kamers = () => G.huis?.kamers || [], kamer = (id) => kamers().find((k) => k.id === id);
const plekOfKamer = (id) => kamer(id)?.naam || plekNaam(id) || 'Plek onbekend';
const aantalNaam = (p) => telt(p.aantal || 1, ...(SOORT[p.soort] || SOORT.anders));
const groepNaam = (g) => (g && g !== '?' ? G.elektra?.groepen.find((x) => x.id === g)?.naam || `Groep ${g}` : 'Groep onbekend');
function punten() {
  const eigen = new Map(S.elektra.map((e) => [e.id, e])), vast = G.elektra?.punten || [], bekend = new Set(vast.map((p) => p.id));
  return [...vast.map((p) => (eigen.has(p.id) ? { ...p, ...eigen.get(p.id), plek: eigen.get(p.id).plek || p.plek } : p)), ...S.elektra.filter((e) => !bekend.has(e.id)).map((e) => ({ ...e, eigen: true }))];
}
const letters = (p) => (p.groepen?.length ? p.groepen : ['?']);
// Eerst de groepen van de tekening, dan die je zelf toevoegde, en onbekend achteraan.
function groepen() {
  const vast = (G.elektra?.groepen || []).map((g) => g.id), los = [...new Set(punten().flatMap(letters))].filter((g) => !vast.includes(g));
  return [...vast, ...los.sort((a, b) => (a === '?') - (b === '?') || a.localeCompare(b, 'nl'))];
}
const letter = (g) => `<i class="letter">${esc(g)}</i>`;
const puntLijst = (ps) => ps.length ? `<ul class="punten">${ps.map((p) => `<li><a href="#/elektra/${encodeURIComponent(p.id)}">${letters(p).map(letter).join('')}<span aria-label="${esc(aantalNaam(p))}">${esc(hoofd((SOORT[p.soort] || SOORT.anders)[0]))}${p.aantal > 1 ? ` <span class="zacht">${p.aantal}</span>` : ''}</span></a></li>`).join('')}</ul>` : '';

/* Schermen. Tuin, plek en jaar liggen over de 3D-tuin; planten en logboek zijn een blad ervoor. */
const OVER3D = ['tuin', 'plek', 'jaar', 'huis', 'kamer', 'plaats'];
let vorigeKamer = '', rijen = [], actief = 0, bewogen = false, toonPlant = null, schuif = 0;
const plek = (id) => G.plekken.find((z) => z.id === id);
const plantRij = (ps) => ps.length ? `<div class="chips">${ps.map((p) => `<a href="${plantLink(p)}">${illustratie(p)}${esc(p.naam)}</a>`).join('')}</div>` : '';
const punt = (s) => `${esc(s)}<span class="punt">.</span>`;
const kopHtml = (klein, groot) => `<p class="mono">${esc(klein)}</p><h1>${punt(groot)}</h1>`;
const telt = (n, een, meer) => `${n} ${n === 1 ? een : meer}`;

function taakHtml(r, metPlek = true) {
  const t = r.taak, id = esc(t.id), uit = openTaak === t.id, kan = !blik && (r.staat === 'nu' || r.staat === 'laat');
  const onder = [metPlek && plekNaam(t.zones[0]), wanneer(r)].filter(Boolean).join(' · ');
  return `<div class="taak"><div class="rij"><button class="openknop" id="titel-${id}" data-open="${id}" aria-expanded="${uit}" aria-controls="uitleg-${id}"><b>${esc(t.titel)}</b><span class="mono">${esc(onder)}</span></button>
    ${kan ? `<button class="vink" data-vink="${id}" data-jaar="${r.seizoen}" aria-pressed="false" aria-label="${esc(t.titel)} afvinken">${VINK}</button>` : ''}</div>
    <div class="uitleg" id="uitleg-${id}" role="region" aria-labelledby="titel-${id}"${uit ? '' : ' hidden'}><p>${esc(t.hoe)}</p>${r.staat === 'laat' ? `<p class="let">${esc(t.teLaat)}</p>` : ''}${plantRij(planten().filter((p) => p.status !== 'weg' && (t.planten.includes(p.id) || r.ook?.planten.includes(p.id))))}${label(t.label, t.bron)}</div></div>`;
}
const kaartHtml = (r, i) => `<article class="kaart" data-i="${i}">${taakHtml(r)}</article>`;

// Elk scherm over de tuin geeft zijn kop en kaarten terug en zet de rijen waar je doorheen veegt.
function tuin() {
  const o = stand(), d = dagen?.[0], straks = o.straks[0];
  rijen = o.nu;
  const klein = [proef && 'Voorbeeld', datum(nu(), { day: 'numeric', month: 'short' }), d && `${Math.round(d.max)}°`, d && (d.regen >= 0.5 ? 'regen' : 'droog')].filter(Boolean).join(' · ');
  return { kop: kopHtml(klein, rijen.length ? telt(rijen.length, 'klus', 'klussen') : 'Niets te doen'), kaarten: rijen.length ? rijen.map(kaartHtml).join('') : straks ? `<article class="kaart"><p class="mono">Daarna, ${datum(straks.start)}</p><b class="groot">${esc(straks.taak.titel)}</b></article>` : '' };
}
function plekScherm(id) {
  const z = plek(id), ps = planten().filter((p) => p.status !== 'weg' && zonesVan(p).includes(id)), open = stand().nu.filter((r) => r.taak.zones.includes(id));
  const stroom = punten().filter((p) => p.plek === id);
  const gedaan = eerder((l) => (l.plek ? l.plek === id : ps.some((p) => p.id === l.plant)));
  rijen = [];
  return { kop: `<h1>${punt(z.naam)}</h1>`, kaarten: `<article class="kaart"><div class="rij"><p class="waarschuw">${z.gevaar ? esc(z.let) : ''}</p><a class="rondknop" href="${thuis()}" aria-label="Plek sluiten">${KRUIS}</a></div>
    ${open.map((r) => taakHtml(r, false)).join('')}${plantRij(ps)}
    ${puntLijst(stroom)}
    ${z.licht?.length || gedaan || (z.let && !z.gevaar) ? `<details><summary>Meer</summary><div>${z.let && !z.gevaar ? `<p>${esc(z.let)}</p>` : ''}${(z.licht || []).map((t) => `<p>${esc(t)}</p>`).join('')}${eerderLijst(gedaan)}</div></details>` : ''}</article>` };
}
function jaar() {
  const alle = actieveTaken(), m = Math.floor(schuif), begin = (r) => +r.taak.van.slice(0, 2) - 1 === m;
  // Dezelfde klus achter en voor is hier een kaart. Wat deze maand begint staat vooraan.
  rijen = alle.filter((t) => maandenVan(t).includes(m) && (!t.paar || !alle.some((x) => x.id === t.paar))).map((t) => ({ taak: t, staat: 'jaar', ook: alle.find((x) => x.paar === t.id) })).sort((a, b) => begin(b) - begin(a) || a.taak.van.localeCompare(b.taak.van));
  return { kop: kopHtml(telt(rijen.length, 'klus', 'klussen'), hoofd(maandNaam(m))), kaarten: rijen.map(kaartHtml).join('') || '<article class="kaart"><p>Deze maand hoeft er niets.</p></article>' };
}

function huis() {
  rijen = [];
  const g = beeld.groep, tel = new Map();
  if (g) for (const p of punten()) if (letters(p).includes(g)) tel.set(p.plek, (tel.get(p.plek) || 0) + 1);
  return { kop: `<h1>${punt(g ? groepNaam(g) : 'Huis')}</h1>`, kaarten: `<article class="kaart"><div class="groepen" role="group" aria-label="Kies een groep">${groepen().map((x) => `<button id="groep-${esc(x)}" data-groep="${esc(x)}" aria-pressed="${x === g}" aria-label="${esc(groepNaam(x))}">${esc(x)}</button>`).join('')}</div>
    ${g ? `<div class="chips">${[...tel].map(([id, n]) => `<a href="#/${kamer(id) ? 'kamer' : 'plek'}/${encodeURIComponent(id)}">${esc(plekOfKamer(id))}<span class="zacht">${n}</span></a>`).join('')}</div><p class="klein">Volgens de tekening. Meet altijd na.</p>` : ''}</article>` };
}
function kamerScherm(id) {
  const k = kamer(id), ps = punten().filter((p) => p.plek === id), groen = planten().filter((p) => p.status !== 'weg' && p.kamer?.trim().toLowerCase() === k.naam.toLowerCase());
  rijen = [];
  return { kop: `<h1>${punt(k.naam)}</h1>`, kaarten: `<article class="kaart"><div class="rij"><a class="rondknop" href="#/plaats/nieuw" aria-label="Elektra toevoegen">${PLUS}</a><a class="rondknop" href="#/huis" aria-label="Kamer sluiten">${KRUIS}</a></div>${puntLijst(ps) || '<p class="zacht leeg">Nog geen elektra. Voeg toe met +.</p>'}${plantRij(groen)}</article>` };
}
/* Een punt aanwijzen op de plattegrond. concept is wat je nog niet bewaard hebt. */
let concept = null;
const HOOG = { schakelaar: 1.1, dimmer: 1.1, lamp: 2 };
const hoogte = (p) => p.h ?? HOOG[p.soort] ?? 0.3;
const puntVan = (id) => { const p = id === 'nieuw' ? { soort: 'stopcontact', aantal: 1, plek: vorigeKamer, groepen: [] } : punten().find((x) => x.id === id); return p && concept?.voor === id ? { ...p, ...concept.w } : p; };
function plaatsScherm(id) {
  rijen = [];
  return { kop: `<h1>${id === 'nieuw' ? 'Waar zit het?' : 'Waarheen?'}</h1>`, kaarten: `<article class="kaart"><div class="rij"><p>Tik op de plek.</p>${id === 'nieuw' ? '<a class="tekst" href="#/elektra/nieuw">Overslaan</a>' : ''}<a class="rondknop" href="${id === 'nieuw' ? (kamer(vorigeKamer) ? `#/kamer/${esc(vorigeKamer)}` : '#/huis') : `#/elektra/${encodeURIComponent(id)}`}" aria-label="Stoppen">${KRUIS}</a></div></article>` };
}
// Dichtste punt op de rand van een vlak, en of de tik erbinnen valt
function naarRand(vlak, x, y) {
  let best = { d: Infinity }, binnen = false;
  vlak.forEach(([ax, ay], i) => {
    const [bx, by] = vlak[(i + 1) % vlak.length], t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
    const px = ax + t * (bx - ax), py = ay + t * (by - ay), d = Math.hypot(px - x, py - y);
    if (d < best.d) best = { d, x: px, y: py };
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) binnen = !binnen;
  });
  return { ...best, binnen };
}
// De kamer waar je vandaan komt gaat voor: een tik op zijn muur hoort bij die kamer.
function plekBij(x, y) {
  const alle = G.vlakken.map((z) => ({ ...z, ...naarRand(z.vlak, x, y) }));
  return alle.find((z) => z.id === vorigeKamer && (z.binnen || z.d < 14)) || alle.find((z) => z.binnen) || alle.filter((z) => z.d < 22).sort((p, q) => p.d - q.d)[0];
}
function aangewezen(id, x, y) {
  const z = plekBij(x, y), p = puntVan(id); if (!p) return;
  if (!z) { meld('Tik in een kamer of in de tuin'); return; }
  // Binnen een halve meter van de muur schuift het punt ertegenaan; een lamp mag overal hangen.
  const vast = z.huis && p.soort !== 'lamp' && z.d < 28;
  concept = { voor: id, w: { ...(concept?.voor === id ? concept.w : {}), plek: z.id, x: Math.round(vast ? z.x : x), y: Math.round(vast ? z.y : y) } };
  location.replace(`#/elektra/${encodeURIComponent(id)}`);
}
function leesElektra(form) {
  const f = new FormData(form), anders = f.get('anders').trim(), bekend = groepen().find((g) => g.toLowerCase() === anders.toLowerCase());
  return { soort: f.get('soort'), aantal: +f.get('aantal') || 1, groepen: [...new Set([...f.getAll('groep'), ...(anders && anders !== '?' ? [bekend || anders] : [])])], notitie: f.get('notitie').trim(), ...(f.has('plek') ? { plek: f.get('plek') } : {}) };
}
function elektraScherm(id) {
  const p = puntVan(id), terugKnop = terug(kamer(vorigeKamer) ? `#/kamer/${esc(vorigeKamer)}` : '#/huis', 'Terug');
  if (!p) return `<div class="kop"><h1>${punt('Punt niet gevonden')}</h1>${terugKnop}</div>`;
  const optie = (w, n, aan) => `<option value="${esc(w)}"${aan ? ' selected' : ''}>${esc(n)}</option>`, vast = p.id && !p.eigen, dubbel = new Set(kamers().map((k) => k.id)), los = (p.groepen || []).filter((g) => !groepen().includes(g));
  return `<div class="kop"><h1>${punt(p.id || p.x != null ? plekOfKamer(p.plek) : 'Toevoegen')}</h1>${terugKnop}</div>
    <form id="elektraform" data-id="${esc(id)}">
      <fieldset class="groepen"><legend>Groep</legend>${groepen().filter((g) => g !== '?').map((g) => `<label><input type="checkbox" name="groep" value="${esc(g)}"${p.groepen?.includes(g) ? ' checked' : ''}><span>${esc(g)}</span></label>`).join('')}<input name="anders" maxlength="20" autocomplete="off" aria-label="Andere groep" placeholder="Anders" value="${esc(los[0] || '')}"></fieldset>
      <div class="twee"><label>Wat<select name="soort">${Object.entries(SOORT).map(([k, [n]]) => optie(k, hoofd(n), k === p.soort)).join('')}</select></label>
      <label>Aantal<input name="aantal" type="number" min="1" max="99" inputmode="numeric" value="${+p.aantal || 1}"></label></div>
      ${vast || p.x != null ? '' : `<label>Plek<select name="plek"><optgroup label="Huis">${kamers().map((k) => optie(k.id, k.naam, k.id === p.plek)).join('')}</optgroup><optgroup label="Tuin">${G.plekken.filter((z) => !dubbel.has(z.id)).map((z) => optie(z.id, z.naam, z.id === p.plek)).join('')}</optgroup></select></label>`}
      <label>Notitie<textarea name="notitie" maxlength="300">${esc(p.notitie || '')}</textarea></label>
      <button class="pil vol">Bewaren</button>${tuin3d?.richt ? `<button type="button" class="tekst" data-verplaats="${esc(id)}">${p.x != null ? 'Verplaatsen' : 'Plek aanwijzen'}</button>` : ''}${p.eigen ? `<button type="button" class="tekst" data-puntweg="${esc(p.id)}">Verwijderen</button>` : vast && S.elektra.some((e) => e.id === p.id) ? `<button type="button" class="tekst" data-puntweg="${esc(p.id)}">Terug naar de tekening</button>` : ''}</form>`;
}

function plekken() {
  const open = stand().nu, tel = (id) => open.filter((r) => r.taak.zones.includes(id)).length;
  return `<div class="kop"><h1>${punt('Alle plekken')}</h1>${terug('#/logboek', 'Terug naar het logboek')}</div>
    <ul class="plekken">${G.plekken.map((z) => `<li><a href="#/plek/${encodeURIComponent(z.id)}"><b>${esc(z.naam)}</b>${tel(z.id) ? `<span class="mono">${tel(z.id)} te doen</span>` : ''}</a></li>`).join('')}</ul>`;
}

function plantLijst() {
  const q = zoek.trim().toLowerCase(), tegel = (p) => `<a href="${plantLink(p)}">${illustratie(p)}${esc(p.naam)}${p.status === 'verwacht' ? '<span class="zacht"> ?</span>' : ''}</a>`;
  const ps = planten().filter((p) => !q || `${p.naam} ${p.latijn || ''} ${waar(p)} ${p.kamer ? 'binnen' : `${kantVan(p) || ''}tuin`}`.toLowerCase().includes(q)).sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  const weg = ps.filter((p) => p.status === 'weg'), er = ps.filter((p) => p.status !== 'weg');
  return (er.length ? `<div class="raster">${er.map(tegel).join('')}</div>` : '<p class="zacht">Geen planten gevonden.</p>') + (weg.length ? `<details><summary>Weg (${weg.length})</summary><div class="raster">${weg.map(tegel).join('')}</div></details>` : '');
}
function plantenScherm(id) {
  if (id === 'nieuw') return `<div class="kop"><h1>${punt('Nieuwe plant')}</h1>${terug('#/planten', 'Alle planten')}</div>
    <form id="plantform">
      <label>Naam<input name="naam" required maxlength="80"></label>
      <label>Aantal<input name="aantal" type="number" min="1" max="999" inputmode="numeric"></label>
      <label>Plek<select name="zone"><option value="binnen">Binnen, in een kamer</option>
      ${G.plekken.map((z) => `<option value="${esc(z.id)}">${esc(z.naam)}</option>`).join('')}</select></label>
      <label id="kamerveld">Kamer<input name="kamer" maxlength="60" list="kamerlijst" placeholder="Woonkamer"></label><datalist id="kamerlijst">${kamers().map((k) => `<option value="${esc(k.naam)}">`).join('')}</datalist>
      <button class="pil vol">Plant toevoegen</button>
    </form>`;
  if (id) return plant(id);
  return `<div class="kop"><h1>${punt('Planten')}</h1><a class="pil" href="#/planten/nieuw">Toevoegen</a></div>
    <input id="zoek" type="search" aria-label="Zoek een plant of plek" placeholder="Zoek een plant of plek" value="${esc(zoek)}"><div id="lijst">${plantLijst()}</div>`;
}
function plant(id) {
  const p = planten().find((x) => x.id === id);
  if (!p) return `<div class="kop"><h1>${punt('Plant niet gevonden')}</h1>${terug('#/planten', 'Alle planten')}</div>`;
  const r = p.status === 'weg' ? null : volgendeTaken(id)[0], gedaan = eerder((l) => l.plant === id), z = zonesVan(p).find(plekNaam), foto = fotoBron(p);
  const feiten = [...(p.aantal ? [['Aantal', p.aantal]] : []), ...Object.entries(p.feiten || {}).map(([k, w]) => [k === 'Plek' ? 'Houdt van' : k, w])];
  const knop = (k, n) => `<button class="pil" data-status="${k}" data-plant="${esc(id)}">${n}</button>`;
  return `<div class="plantkop">${foto ? `<img class="foto" src="${esc(foto)}" alt="${esc(p.naam)} in je eigen tuin">` : illustratie(p)}${terug('#/planten', 'Alle planten')}</div>
    ${kopHtml(waar(p), p.naam)}${p.latijn ? `<p class="zacht"><i>${esc(p.latijn)}</i></p>` : ''}${p.kort ? `<p class="intro">${esc(p.kort)}</p>` : ''}
    ${z && p.status !== 'weg' ? `<button class="pil vol" data-intuin="${esc(z)}" data-plant="${esc(id)}">Toon in de tuin</button>` : ''}
    ${r ? `<div class="volgende"><p class="mono">${esc(wanneer(r))}</p><b class="groot">${esc(r.taak.titel)}</b></div>` : ''}
    ${p.bloei ? `<p class="bloeitijd">Bloeit ${p.bloei[0] === p.bloei[1] ? `in ${maandNaam(p.bloei[0] - 1)}` : `van ${maandNaam(p.bloei[0] - 1)} tot en met ${maandNaam(p.bloei[1] - 1)}`}.</p>` : ''}
    ${p.let || p.giftig ? `<p class="let">${esc(p.let || 'Giftig. Houd huisdieren en kinderen erbij weg.')}</p>` : ''}
    <div class="klapjes">${(p.advies || []).map((a) => `<details><summary>${esc(a.onderwerp)}</summary><div><p>${esc(a.tekst)}</p>${label(a.label, a.bron)}</div></details>`).join('')}
    ${feiten.length || p.meer ? `<details><summary>Feiten</summary><div><dl class="feiten">${feiten.map(([k, w]) => `<div><dt>${esc(k)}</dt><dd>${esc(w)}</dd></div>`).join('')}</dl>${p.meer ? `<p><a href="${esc(p.meer.url)}" target="_blank" rel="noopener">Lees meer bij ${esc(p.meer.naam)}</a></p>` : ''}</div></details>` : ''}
    ${gedaan ? `<details><summary>Eerder gedaan</summary><div>${eerderLijst(gedaan)}</div></details>` : ''}</div>
    <div class="status">${p.status === 'weg' ? `<p>Deze plant staat er niet meer.</p>${knop('bevestigd', 'Staat er weer')}` : p.status === 'verwacht' ? `<p>Staat deze plant er nog?</p>${knop('bevestigd', 'Ja')}${knop('weg', 'Nee')}` : knop('weg', 'Staat er niet meer')}</div>`;
}

function logboek() {
  const dag = iso(echtNu()), klaar = overzicht(actieveTaken(), echtNu(), S.gedaan, dagen).gedaan;
  return `<h1>${punt('Logboek')}</h1>
    <details class="eerste"><summary>Notitie toevoegen</summary><div><form id="logform"><label>Wat deed of zag je?<textarea name="tekst" required maxlength="2000"></textarea></label>
    <label>Wanneer<input type="date" name="datum" value="${dag}" max="${dag}" required></label>
    <label>Hoort bij<select name="plant"><option value="">De hele tuin</option>${planten().map((p) => `<option value="${esc(p.id)}">${esc(p.naam)}</option>`).join('')}</select></label>
    <button class="pil vol">Bewaren</button></form></div></details>
    ${klaar.length ? `<h2>Afgevinkt</h2><ul class="eerder">${klaar.map((r) => `<li><b>${esc(r.taak.titel)}</b><span>${datum(vanIso(r.laatst))}</span><button class="tekst" data-heropen="${esc(r.taak.id)}:${r.seizoen}">Weer openzetten</button></li>`).join('')}</ul>` : ''}
    <h2>Eerder gedaan</h2>${eerderLijst(eerder()) || '<p class="zacht">Nog niets.</p>'}
    <h2>Te checken</h2>
    ${[...S.tips].reverse().map((t) => `<div class="notitie"><p>${esc(t.tekst)}</p><button class="tekst" data-tipweg="${esc(t.id)}">Verwijderen</button></div>`).join('')}
    ${G.checken.map((t) => `<div class="notitie"><p>${esc(t)}</p></div>`).join('')}
    <details><summary>Tip of vraag toevoegen</summary><div><form id="tipform"><label>Tip of vraag<textarea name="tekst" required maxlength="2000"></textarea></label><button class="pil vol">Toevoegen</button></form></div></details>
    <p><a href="#/plekken">Alle plekken in de tuin</a></p>
    ${apparaatHtml()}`;
}

const schermen = { tuin, plek: plekScherm, jaar, plekken, planten: plantenScherm, logboek, huis, kamer: kamerScherm, elektra: elektraScherm, plaats: plaatsScherm };
function route() {
  let [, naam, id] = location.hash.split('/');
  try { id = id && decodeURIComponent(id); } catch { id = ''; }
  if (naam === 'kaart') naam = id ? 'plek' : 'tuin';
  if (naam === 'vandaag') naam = 'tuin';
  if (naam === 'notities') naam = 'logboek';
  if (naam === 'voor' && heeftVoor) return { naam: 'tuin', kant: 'voor' };
  if (!Object.hasOwn(schermen, naam) || (naam === 'plek' && !plekNaam(id)) || (['huis', 'kamer', 'elektra', 'plaats'].includes(naam) && !G.huis)) naam = 'tuin';
  if (naam === 'kamer' && !kamer(id)) naam = 'huis';
  if (['elektra', 'plaats'].includes(naam) && !id) naam = 'huis';
  if (naam === 'plaats' && (!tuin3d?.richt || !puntVan(id))) naam = 'elektra';
  return { naam, id, kant: naam === 'tuin' ? 'achter' : naam === 'plek' ? plek(id).kant : ['huis', 'kamer', 'plaats'].includes(naam) ? 'huis' : null };
}

/* De 3D-tuin of de platte kaart volgt het scherm */
let tuin3d = null;
const smal = matchMedia('(max-width:1099.98px) and (min-height:500.02px),(max-width:639.98px),(orientation:portrait)'), laag = matchMedia('(max-height:500px)');
function meetInzet() {
  // Vast per scherm: een kaart openklappen laat de camera niet springen
  tuin3d?.inzet(smal.matches ? { links: 0, rechts: 0, boven: 96, onder: { jaar: 240, huis: beeld.groep ? 230 : 150, kamer: 350, plaats: 150 }[route().naam] || 170 } : { links: route().naam === 'huis' && !laag.matches ? 0 : laag.matches ? 340 : 440, rechts: 0, boven: laag.matches ? 10 : 40, onder: laag.matches ? 10 : 40 });
}
function volgTuin() {
  const { naam, id } = route(), taak = rijen[actief]?.taak, inHuis = beeld.kant === 'huis';
  const gekozen = naam === 'plek' ? id : naam === 'kamer' ? `huis:${id}` : naam === 'plaats' ? (kamer(vorigeKamer) ? `huis:${vorigeKamer}` : null) : (bewogen && taak?.zones.find(plekNaam)) || null;
  if (gekozen && !['kamer', 'plaats'].includes(naam)) beeld.kant = plek(gekozen).kant;
  const ander = beeld.kant === 'achter' ? 'voor' : 'achter', tel = new Set(rijen.flatMap((r) => r.taak?.zones || []));
  $('#kant').textContent = hoofd(ander); $('#kant').setAttribute('aria-label', `Naar de ${ander}tuin`);
  $('#boven').textContent = beeld.boven ? '3D' : '2D'; $('#boven').setAttribute('aria-label', beeld.boven ? 'Schuin bekijken' : 'Van bovenaf bekijken');
  $('#kant').hidden = !heeftVoor || inHuis; $('#menuhuis').hidden = !G.huis;
  $('#avond').setAttribute('aria-pressed', beeld.avond); $('nav a').href = inHuis ? '#/' : thuis();
  if (tuin3d) {
    meetInzet();
    tuin3d.labels(G.plekken.filter((z) => z.kant === beeld.kant && tel.has(z.id)).map((z) => ({ id: z.id, naam: z.naam, n: 1 })));
    tuin3d.zicht({ kant: beeld.kant, boven: beeld.boven, gekozen });
    tuin3d.planten(gekozen ? planten().filter((p) => p.status !== 'weg' && zonesVan(p).includes(gekozen)).map((p) => ({ id: p.id, naam: korteNaam(p) })) : [], naam === 'plek' ? toonPlant : null);
    toonElektra(naam, id);
    tuin3d.richt?.(naam === 'plaats' ? (x, y) => aangewezen(id, x, y) : null, naam === 'plaats' ? hoogte(puntVan(id)) : 0);
  } else for (const z of G.plekken) $(`[data-merk="${z.id}"]`)?.toggleAttribute('hidden', !tel.has(z.id));
  for (const t of document.querySelectorAll('[data-tekening]')) { const uit = t.dataset.tekening !== beeld.kant; t.inert = uit; t.classList.toggle('uit', uit); }
}
function toonElektra(naam, id) {
  if (!tuin3d.elektra) return; // oudere tuingegevens kennen het huis nog niet
  const g = naam === 'huis' ? beeld.groep : null, aan = (p) => (g ? letters(p).includes(g) : naam === 'kamer' || (naam === 'plaats' && p.id === id));
  const lijst = punten().filter((p) => p.x != null && (naam === 'huis' ? !g || aan(p) : naam === 'kamer' ? p.plek === id : naam === 'plaats'));
  const namen = naam === 'huis' && !g ? kamers().filter((k) => G.huis.namen?.[k.id]) : [];
  tuin3d.elektra([...namen.map((k) => ({ id: k.id, soort: 'kamer', tekst: k.naam, x: G.huis.namen[k.id][0], y: G.huis.namen[k.id][1] })), ...lijst.map((p) => ({ id: p.id, x: p.x, y: p.y, h: hoogte(p), soort: p.soort, tekst: letters(p).join(' '), titel: `${hoofd(aantalNaam(p))}, ${plekOfKamer(p.plek)}, ${letters(p).map(groepNaam).join(' en ')}`, aan: aan(p) }))], !!g);
}
// Tik op een punt in 3D: in het overzicht kies je zijn groep, daarna het punt zelf.
function kiesPunt(id) {
  const p = punten().find((x) => x.id === id); if (!p) return;
  if (route().naam === 'huis' && !beeld.groep) { beeld.groep = letters(p)[0]; toon(); } else location.hash = `#/elektra/${encodeURIComponent(id)}`;
}
function zetActief(i) {
  if (i === actief && bewogen) return;
  actief = i; bewogen = true;
  document.querySelectorAll('.streepjes i').forEach((s, j) => s.classList.toggle('aan', j === i));
  volgTuin();
}

/* Tijd: in Jaar kijk je naar een andere dag, daarbuiten is het altijd vandaag */
function toonTijd() {
  const d = nu(), lucht = beeld.avond ? '#0b0c0e' : '#f3f4f1', m = Math.floor(schuif);
  document.body.classList.toggle('avond', beeld.avond);
  document.body.style.setProperty('--lucht', lucht);
  document.body.dataset.seizoen = seizoen(d);
  $('meta[name=theme-color]').content = lucht;
  $('#schuif').value = schuif; $('#schuif').setAttribute('aria-valuetext', maandNaam(m));
  document.querySelectorAll('#maanden span').forEach((s, i) => s.classList.toggle('aan', i === m));
  tuin3d?.zetMaand(schuif);
}
function naarVandaag() { const d = echtNu(); blik = null; schuif = d.getMonth() + (d.getDate() - 1) / 31; }
function maakTijd() {
  $('#maanden').innerHTML = MAAND.map((m) => `<span>${m}</span>`).join('');
  naarVandaag();
  // Hooguit een keer per beeld bijwerken, zodat slepen ook op een telefoon soepel blijft
  let wacht = 0;
  $('#schuif').oninput = () => { wacht ||= requestAnimationFrame(() => {
    wacht = 0; if (route().naam !== 'jaar') return;
    const oud = Math.floor(schuif); schuif = +$('#schuif').value;
    const m = Math.floor(schuif), e = echtNu();
    blik = m === e.getMonth() ? null : new Date(e.getFullYear() + (m < e.getMonth() ? 1 : 0), m, 15, 12);
    toonTijd();
    if (m !== oud) { openTaak = ''; actief = 0; bewogen = false; toon(); $('#kaarten').scrollLeft = 0; }
  }); };
}

let vorige, bovenTerug = null;
function toon() {
  const { naam, id, kant } = route(), wissel = vorige !== location.hash, over = OVER3D.includes(naam);
  if (wissel) {
    // Aanwijzen gaat het makkelijkst van bovenaf; daarna komt je eigen stand terug
    if (naam === 'plaats' && bovenTerug === null) { bovenTerug = beeld.boven; beeld.boven = true; } else if (naam !== 'plaats' && bovenTerug !== null) { beeld.boven = bovenTerug; bovenTerug = null; }
    if (!['plaats', 'elektra'].includes(naam)) concept = null;
    if (kant) beeld.kant = kant;
    if (naam !== 'plek') toonPlant = null;
    openTaak = ''; actief = 0; bewogen = false;
    if (naam === 'jaar' && beeld.kant === 'huis') beeld.kant = 'achter';
    if (naam === 'kamer') vorigeKamer = id; else if (naam === 'huis') vorigeKamer = '';
    if (['tuin', 'jaar'].includes(naam)) beeld.groep = null;
    if (naam !== 'jaar' && blik) { naarVandaag(); toonTijd(); }
  }
  // Wat focus had, krijgt die na het opnieuw tekenen terug
  const a = document.activeElement, vast = a?.id ? `#${CSS.escape(a.id)}` : a?.dataset?.vink ? `[data-vink="${CSS.escape(a.dataset.vink)}"]` : null;
  document.body.dataset.scherm = naam;
  $('#kop').hidden = $('#onder').hidden = $('#knoppen').hidden = !over; $('#scherm').hidden = over; $('nav').hidden = false; $('#tijd').hidden = naam !== 'jaar';
  if (over) {
    const s = schermen[naam](id), baan = $('#kaarten'), plaats = wissel ? 0 : baan.scrollLeft;
    actief = Math.min(actief, Math.max(0, rijen.length - 1));
    $('#kop').innerHTML = s.kop; baan.innerHTML = s.kaarten; baan.scrollLeft = plaats;
    $('#streepjes').innerHTML = rijen.length > 1 ? rijen.map((_, i) => `<i class="${i === actief ? 'aan' : ''}"></i>`).join('') : '';
    if (!baan.querySelector('.openknop[aria-expanded="true"]')) openTaak = '';
    volgTuin();
  } else {
    rijen = [];
    $('#scherm').innerHTML = voorbeeld(true) + schermen[naam](id);
    volgTuin();
  }
  const plekInMenu = { tuin: 0, plek: 0, huis: 1, kamer: 1, elektra: 1, plaats: 1, planten: 2, jaar: 3, logboek: 4, plekken: 4 }[naam];
  document.querySelectorAll('nav a').forEach((x, i) => { if (i === plekInMenu) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
  if (wissel) { if (!over) $('#scherm').scrollTop = 0; if (vorige !== undefined) $(over ? '#onder' : '#scherm').focus({ preventScroll: true }); vorige = location.hash; }
  else if (vast && document.activeElement !== a) $(vast)?.focus({ preventScroll: true });
}

function wijzig(veld, sleutel, waarde, tekst) {
  const k = `${veld}/${sleutel}`, oud = kaart[k]?.w ?? null;
  if (pasAan([[k, waarde ?? null]])) meld(tekst, () => { pasAan([[k, oud]]); toon(); });
  toon();
}

function wissKant() {
  beeld.kant = beeld.kant === 'achter' ? 'voor' : 'achter'; bewogen = false; openTaak = '';
  if (route().naam === 'jaar' || (location.hash || '#/') === thuis()) { toon(); return; }
  location.hash = thuis();
}
$('#kaarten').addEventListener('scroll', (e) => {
  const b = e.currentTarget; if (!smal.matches || rijen.length < 2) return;
  const af = (k) => Math.abs(k.offsetLeft - b.scrollLeft - b.firstElementChild.offsetLeft), i = [...b.children].reduce((x, k, j) => (af(k) < af(b.children[x]) ? j : x), 0);
  if (i !== actief) zetActief(i);
}, { passive: true });

document.addEventListener('click', async (e) => {
  const zone = e.target.closest('[data-plek]');
  if (zone) { location.hash = `#/plek/${zone.dataset.plek}`; return; }
  const kamerVlak = e.target.closest('[data-kamer]');
  if (kamerVlak) { location.hash = `#/kamer/${kamerVlak.dataset.kamer}`; return; }
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (b.id === 'kant') wissKant();
  else if (d.groep) { beeld.groep = beeld.groep === d.groep ? null : d.groep; toon(); }
  else if (b.id === 'boven') { beeld.boven = !beeld.boven; volgTuin(); }
  else if (d.verplaats) { concept = { voor: d.verplaats, w: { ...(concept?.voor === d.verplaats ? concept.w : {}), ...leesElektra(b.form) } }; location.hash = `#/plaats/${encodeURIComponent(d.verplaats)}`; }
  else if (d.puntweg) { const eigen = punten().find((p) => p.id === d.puntweg)?.eigen; if (eigen) location.hash = '#/huis'; wijzig('elektra', d.puntweg, null, eigen ? 'Punt verwijderd' : 'Weer zoals op de tekening'); }
  else if (b.id === 'avond') { beeld.avond = !beeld.avond; toonTijd(); tuin3d?.avond(beeld.avond); volgTuin(); }
  else if (d.open) {
    openTaak = openTaak === d.open ? '' : d.open;
    const i = b.closest('[data-i]')?.dataset.i;
    if (openTaak && i) { actief = +i; bewogen = true; }
    toon();
  } else if (d.vink) {
    if (b.getAttribute('aria-pressed') === 'true') return;
    b.setAttribute('aria-pressed', 'true');
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) await new Promise((k) => setTimeout(k, 380));
    openTaak = ''; bewogen = false;
    wijzig('gedaan', `${d.vink}:${d.jaar}`, iso(echtNu()), 'Afgevinkt');
    ($('.vink') || $('#onder')).focus({ preventScroll: true });
  } else if (d.heropen) wijzig('gedaan', d.heropen, null, 'Weer opengezet');
  else if (d.intuin) { toonPlant = d.plant; location.hash = `#/plek/${encodeURIComponent(d.intuin)}`; }
  else if (d.status) wijzig('status', d.plant, d.status, d.status === 'weg' ? 'Plant staat er niet meer' : 'Plant bevestigd');
  else if (d.logweg || d.tipweg) wijzig(d.logweg ? 'log' : 'tips', d.logweg || d.tipweg, null, 'Verwijderd');
  else if (b.id === 'kopie') {
    try { await navigator.clipboard.writeText(JSON.stringify(S)); meld('Gekopieerd'); } catch { const v = $('#inleesform textarea'); v.value = JSON.stringify(S); v.select(); meld('Kopieer de tekst in het vak'); }
  } else if (d.houd || d.neem) {
    const [[k, w]] = botsing.splice(+(d.houd ?? d.neem), 1);
    if (d.neem) pasAan([[k, w]]);
    if (!botsing.length) { botsing = null; meld('Alles is overgezet'); }
    toon(); openInlezen();
  } else if (b.id === 'nubij') kluis.sync();
  else if (b.id === 'opslot') { await kluis.vergrendel(); location.reload(); }
  else if (b.id === 'vergeet') { await kluis.vergeet(); location.reload();
  }
});
const openInlezen = () => { const v = $('#inleesform')?.closest('details'); if (v) v.open = true; };
document.addEventListener('keydown', (e) => {
  const p = e.target.closest?.('[data-plek],[data-kamer]');
  if (p && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    location.hash = p.dataset.kamer ? `#/kamer/${p.dataset.kamer}` : `#/plek/${p.dataset.plek}`;
  }
});
document.addEventListener('input', (e) => {
  if (e.target.form) invul = e.target.form;
  if (e.target.id === 'zoek') {
    zoek = e.target.value;
    $('#lijst').innerHTML = plantLijst();
  }
  if (e.target.name === 'zone') $('#kamerveld').hidden = e.target.value !== 'binnen';
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  if (e.target.id === 'slotform') return;
  if (e.target.id === 'tokenform') { try { await kluis.nieuwToken(f.token.trim()); meld('Token opgeslagen'); } catch (x) { meld(x.message); } toon(); return; }
  if (e.target.id === 'inleesform') {
    let v;
    try { v = vergelijk(kaart, leesKopie(f.tekst)); } catch (x) { meld(x.message); return; }
    const nieuw = Object.entries(v.nieuw); botsing = Object.entries(v.botst); if (!botsing.length) botsing = null;
    if (nieuw.length) pasAan(nieuw);
    meld(nieuw.length ? `${nieuw.length} overgezet` : 'Niets nieuws gevonden'); toon(); if (botsing) openInlezen(); return;
  }
  if (e.target.id === 'elektraform') {
    const oud = e.target.dataset.id, id = oud === 'nieuw' ? nieuwId() : oud, p = puntVan(oud), w = { plek: p.plek, ...leesElektra(e.target) }, plekId = w.plek;
    // Alleen wat je zelf aanwees gaat mee; de rest blijft de tekening volgen
    const eigen = S.elektra.find((x) => x.id === id), xy = concept?.voor === oud && concept.w.x != null ? concept.w : eigen;
    if (xy?.x != null) Object.assign(w, { x: xy.x, y: xy.y });
    concept = null;
    if (pasAan([[`elektra/${id}`, w]])) meld('Bewaard');
    location.replace(kamer(plekId) ? `#/kamer/${plekId}` : `#/plek/${plekId}`); return;
  }
  if (e.target.id === 'plantform') {
    if (!f.naam.trim()) return;
    const id = nieuwId(), p = { naam: f.naam.trim(), aantal: +f.aantal || null, zone: f.zone === 'binnen' ? null : f.zone, status: 'bevestigd', advies: [] };
    if (f.zone === 'binnen') p.kamer = f.kamer.trim() || 'Binnen';
    if (pasAan([[`eigen/${id}`, p]])) meld('Plant toegevoegd'); location.replace(`#/planten/${id}`); return;
  }
  if (!f.tekst.trim()) return;
  const r = e.target.id === 'logform' ? [`log/${nieuwId()}`, { datum: f.datum || iso(echtNu()), tekst: f.tekst.trim(), plant: f.plant }] : [`tips/${nieuwId()}`, { tekst: f.tekst.trim() }];
  if (pasAan([r])) meld('Bewaard'); toon();
});
addEventListener('hashchange', () => { if (G) toon(); });

async function haalWeer() {
  if (proef || !G.weer) return;
  try {
    // Plaats bij benadering, uit de tuingegevens. Bewust niet het adres.
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${G.weer.lat}&longitude=${G.weer.lon}&daily=temperature_2m_min,temperature_2m_max,precipitation_sum&timezone=Europe%2FAmsterdam&forecast_days=7`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(r.status);
    const d = (await r.json()).daily;
    if (!d.time.length || d.time.some((_, i) => !Number.isFinite(d.temperature_2m_max[i]) || !Number.isFinite(d.temperature_2m_min[i]))) return;
    dagen = d.time.map((t, i) => ({ datum: t, min: d.temperature_2m_min[i], max: d.temperature_2m_max[i], regen: d.precipitation_sum[i] ?? 0 }));
  } catch { return; }
  ververs();
}
/* Openen: los uit een map (op de Mac) of uit de kluis (online) */
async function haalLos() {
  const pak = async (n) => { const r = await fetch(config.basis + n); if (!r.ok) throw new Error(n); return r.text(); };
  const [gegevens, tekening, plan, stijl] = await Promise.all(['gegevens.json', 'kaart.svg', 'plan.json', 'planten.css'].map(pak));
  // Eerste keer na de oude versie: vinkjes en notities overnemen. De oude blijven staan.
  const nieuw = veilig(() => JSON.parse(localStorage.getItem(SLEUTEL)), null);
  if (nieuw) kaart = nieuw;
  else { const oud = veilig(() => leesKopie(localStorage.getItem(OUD)), {}); for (const [k, w] of Object.entries(oud)) kaart = zet(kaart, k, w, apparaat, 1); }
  return { gegevens: JSON.parse(gegevens), kaart: tekening, plan: JSON.parse(plan), stijl, module: () => import(new URL(config.basis + 'tuin3d.js', location.href).href) };
}
async function haalKluis() {
  const { maakKluis } = await import('./kluis.js');
  if ('serviceWorker' in navigator) {
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', nieuweVersie);
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  kluis = maakKluis(config, { opWijziging: vanElders, opNieuw: nieuweVersie, opStatus: () => { const s = $('#syncstatus'); if (s) s.textContent = syncZin(); $('nav').toggleAttribute('data-let', !['rust', 'bezig', 'offline'].includes(kluis.status.soort)); } });
  const inhoud = await kluis.auto() || await vraagWachtwoord();
  kaart = kluis.kaart;
  return { ...inhoud, module: async () => { const u = URL.createObjectURL(new Blob([inhoud.module], { type: 'text/javascript' })); try { return await import(u); } finally { URL.revokeObjectURL(u); } } };
}
// Zonder 3D is er een eenvoudige plattegrond uit hetzelfde plan
const huisKaart = (h) => `<svg viewBox="180 760 604 910" role="group" aria-label="Plattegrond van het huis">${Object.entries(h.zones).map(([k, v]) => `<g data-kamer="${esc(k.slice(5))}" class="plek" role="button" tabindex="0" aria-label="${esc(kamer(k.slice(5))?.naam)}">${v.map((p) => `<polygon points="${p.join(' ')}" fill="#e2dcc6"/>`).join('')}<text x="${h.label[k][0]}" y="${h.label[k][1]}">${esc(kamer(k.slice(5))?.naam)}</text></g>`).join('')}${h.muren.map(([x, y, w, d]) => `<rect x="${x}" y="${y}" width="${w}" height="${d}" fill="#2b2f31"/>`).join('')}</svg>`;
function vraagWachtwoord() {
  document.body.classList.add('dicht');
  const eerst = !kluis.bekend();
  $('#scherm').innerHTML = `<h1>Je tuin zit op slot</h1><form id="slotform">
    <input type="text" name="naam" value="tuin" autocomplete="username" hidden>
    <label>Wachtwoord<input name="ww" type="password" required autocomplete="current-password"></label>
    ${eerst ? `${tokenVeld}<p class="zacht">Het token vul je alleen de eerste keer in op dit apparaat.</p>` : ''}
    <label class="vakje"><input type="checkbox" name="onthoud" checked> Dit apparaat onthouden</label>
    <p class="let" id="slotfout" role="alert" hidden></p><button class="pil vol">Openen</button></form>`;
  $('[name=ww]').focus();
  return new Promise((klaar) => {
    $('#slotform').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target), knop = $('.vol', e.target), fout = $('#slotfout');
      knop.disabled = true; knop.textContent = 'Openen…'; fout.hidden = true;
      try {
        const inhoud = eerst ? await kluis.eersteKeer(f.get('ww'), f.get('token').trim(), f.has('onthoud')) : await kluis.ontgrendel(f.get('ww'), f.has('onthoud'));
        e.target.reset(); $('#scherm').innerHTML = '<p>Tuin laden…</p>'; document.body.classList.remove('dicht'); klaar(inhoud);
      } catch (x) { fout.textContent = x.soort ? `${x.message}` : 'Openen lukt niet. Probeer het opnieuw.'; fout.hidden = false; knop.disabled = false; knop.textContent = 'Openen'; }
    };
  });
}
try {
  if (window.top !== window.self) throw new Error('De tuin opent niet binnen een andere site.');
  const t = await (config.repo ? haalKluis() : haalLos()), plan = t.plan;
  G = voegSamen(t.gegevens); S = naarStand(kaart);
  $('#tekens').innerHTML = `<div data-tekening="achter">${t.kaart}</div>${heeftVoor ? `<div data-tekening="voor">${G.voor.kaart}</div>` : ''}${plan.huis ? `<div data-tekening="huis">${huisKaart(plan.huis)}</div>` : ''}`;
  G.vlakken = [...Object.entries(plan.huis?.zones || {}).flatMap(([k, vs]) => vs.map((vlak) => ({ id: k.slice(5), vlak, huis: true }))), ...Object.entries(plan.zones || {}).filter(([k]) => plek(k)).flatMap(([id, vs]) => (Array.isArray(vs[0]?.[0]) ? vs : [vs]).map((vlak) => ({ id, vlak })))];
  if (G.huis) G.huis.namen = Object.fromEntries(Object.entries(plan.huis?.label || {}).map(([k, w]) => [k.slice(5), w]));
  document.head.append(Object.assign(document.createElement('style'), { textContent: t.stijl }));
  maakTijd(); toonTijd();
  toon();
  haalWeer();
  if (!proef) kluis?.sync();
  // Foto's komen na: de tuin opent meteen, met tekeningen tot ze er zijn
  kluis?.fotos().then((f) => { if (!f) return; fotos = f; ververs(); }).catch(() => {});
  try {
    if (new URLSearchParams(location.search).has('plat')) throw new Error('platte kaart gevraagd');
    const { maakTuin } = await t.module();
    tuin3d = maakTuin($('#toneel'), { ...plan, voor: heeftVoor ? G.voor.plan : null }, {
      kies: (id) => { if (id?.startsWith('huis:')) location.hash = `#/kamer/${encodeURIComponent(id.slice(5))}`; else if (id) location.hash = `#/plek/${encodeURIComponent(id)}`; else if (['plek', 'kamer'].includes(route().naam)) location.hash = thuis(); else { bewogen = false; volgTuin(); tuin3d.herstel(); } },
      kiesPunt,
      uit2D: () => { beeld.boven = false; volgTuin(); },
      kiesPlant: (id) => { location.hash = `#/planten/${encodeURIComponent(id)}`; },
    });
    smal.addEventListener('change', meetInzet);
    toonTijd(); volgTuin();
  } catch (e) {
    // Zonder 3D (oude browser of geen internet) blijft de platte kaart bruikbaar.
    console.warn('3D werkt hier niet, platte kaart gebruikt.', e);
    $('#toneel').replaceChildren(); document.body.classList.add('plat'); tuin3d = null; $('#avond').hidden = $('#boven').hidden = true; $('#tekens').inert = false; $('#tekens').removeAttribute('aria-hidden'); toon();
  }
} catch (e) { console.error(e); $('#scherm').innerHTML = '<h1>De tuin laadt niet</h1><p>Laad de pagina opnieuw.</p>'; }
