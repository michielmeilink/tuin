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

let G, dagen = null, filter = 'alles', zoek = '', fotos = null;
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
let uitgesteld = false;
function neemOver() { if (!kluis || proef) return; kaart = kluis.kaart; S = naarStand(kaart); }
function vanElders() {
  neemOver();
  if (document.activeElement?.matches('input:not([type=range]),textarea,select')) { uitgesteld = true; return; }
  if (G) toon();
}
document.addEventListener('focusout', () => setTimeout(() => { if (uitgesteld && !document.activeElement?.matches('input:not([type=range]),textarea,select') && ![...document.querySelectorAll('textarea')].some((x) => x.value)) { uitgesteld = false; toon(); } }, 200));
let meldTijd;
function meld(tekst, ongedaan) {
  const m = $('#melding');
  m.innerHTML = `<div><span>${esc(tekst)}</span>${ongedaan ? '<button>Ongedaan maken</button>' : ''}</div>`;
  if (ongedaan) $('button', m).onclick = () => { m.innerHTML = ''; ongedaan(); };
  clearTimeout(meldTijd); meldTijd = setTimeout(() => { m.innerHTML = ''; }, 6000);
}

const planten = () => [...G.planten, ...S.eigen].map((p) => ({ ...p, status: S.status[p.id] || p.status }));
// Potten met een winterplek staan daar van half oktober tot half mei.
const inWinter = (d) => { const n = (d.getMonth() + 1) * 100 + d.getDate(); return n >= 1015 || n < 515; };
const zonesVan = (p) => [p.winterplek && inWinter(nu()) ? p.winterplek : p.zone].flat().filter(Boolean);
const plekNaam = (id) => G.plekken.find((z) => z.id === id)?.naam;
// Achtertuin en voortuin. beeld is de enige plek die bijhoudt wat je ziet; 3D en platte kaart volgen.
const beeld = { kant: 'achter', boven: false, avond: false };
let heeftVoor = false;
const thuis = () => (beeld.kant === 'voor' ? '#/voor' : '#/');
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

const label = (l, b) => `<div class="bron">${esc(LABEL[l])}${b ? ` <a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.naam)}</a>` : ''}</div>`;
const weekdag = (s) => datum(vanIso(s), { weekday: 'long' });
const notitieLink = '<div class="onder"><a href="#/plekken">Alle plekken</a><a href="#/notities">Eerder gedaan</a></div>';
const leeg = '<p class="rustig">Niets te doen. Geniet van de tuin.</p>';
const TERUG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8"/></svg>', KRUIS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>';
const terug = (href, naam) => `<a class="rondknop" href="${href}" aria-label="${naam}">${TERUG}</a>`;
const MAAND = [...'JFMAMJJASOND'], maandNaam = (i) => datum(new Date(2027, i, 1), { month: 'long' });
// Welke maanden (0-11) raakt een taak?
const maandenVan = (t) => { const a = +t.van.slice(0, 2) - 1, b = +t.tot.slice(0, 2) - 1, u = []; for (let i = a; ; i = (i + 1) % 12) { u.push(i); if (i === b) return u; } };
const voorbeeld = (metDatum) => proef ? `<p class="voorbeeld">Voorbeelddatum${metDatum ? ' ' + datum(nu()) : ''}. Wijzigingen zijn tijdelijk.</p>` : '';
let allesOpen = false, gedaanOpen = false, wegOpen = false, openTaak = '';

const wanneer = (r) => moment(r) + (r.ook ? ', achter en voor' : kantVan(r.taak) === 'voor' ? ', voortuin' : '');
function moment(r) {
  if (r.staat === 'jaar') return `${datum(vanIso(`2027-${r.taak.van}`))} t/m ${datum(vanIso(`2027-${r.taak.tot}`))}`;
  if (r.staat === 'gedaan') return `Gedaan op ${datum(vanIso(r.laatst))}`;
  if (r.staat === 'straks' || r.staat === 'later') return `Vanaf ${datum(r.start)}`;
  const w = r.weer;
  if (w?.spoed) return w.i ? `Voor ${weekdag(w.datum)}, dan komt er vorst` : 'Vandaag komt er vorst';
  if (r.staat === 'laat') return 'Beste tijd is voorbij';
  if (r.taak.weer === 'vorstvrij-droog' && w) {
    if (w.i == null || w.i > r.over) return 'Wacht op droog weer';
    return w.i ? `Kan het best ${weekdag(w.datum)}` : 'Kan vandaag';
  }
  if (!r.over) return 'Laatste dag';
  if (r.over <= 7) return `Nog ${r.over} ${r.over === 1 ? 'dag' : 'dagen'}`;
  return `Tot ${datum(r.eind)}`;
}

function taakHtml(r, los) {
  const t = r.taak, klaar = r.staat === 'gedaan', kan = !blik && (klaar || r.staat === 'nu' || r.staat === 'laat');
  const id = esc(t.id), open = openTaak === t.id;
  const plek = t.zones.map(plekNaam).join(' en ') || 'Plek nog onbekend', hier = route();
  const bij = planten().filter((p) => p.status !== 'weg' && (t.planten.includes(p.id) || r.ook?.planten.includes(p.id)) && !(hier.naam === 'planten' && hier.id === p.id));
  return `<li class="taak${klaar ? ' klaar' : ''}" data-rij="${id}"><div class="balk">
    ${kan ? `<button class="vink" data-taak="${id}" data-jaar="${r.seizoen}" aria-pressed="${klaar}" aria-label="${esc(t.titel)} ${klaar ? 'weer openzetten' : 'afvinken'}"><i aria-hidden="true"></i></button>` : ''}
    <button class="titel openknop" id="titel-${id}" data-open="${id}" aria-expanded="${open}" aria-controls="uitleg-${id}"><b>${esc(t.titel)}</b>${los ? `<span class="wanneer">${esc(wanneer(r))}</span>` : ''}</button></div>
    <div class="uitleg" id="uitleg-${id}" role="region" aria-labelledby="titel-${id}"${open ? '' : ' hidden'}>
      <p>${esc(t.hoe)}</p>${bij.length ? plantRij(bij) : `<p class="zacht">${esc(plek)}</p>`}
      ${r.staat === 'laat' ? `<p class="let">${esc(t.teLaat)}</p>` : ''}${label(t.label, t.bron)}</div></li>`;
}
// Klussen met hetzelfde moment staan onder een kopje, zodat het moment er maar een keer staat.
function lijst(rs) {
  const groepen = [];
  for (const r of rs) { const w = wanneer(r); if (groepen.at(-1)?.w === w) groepen.at(-1).rs.push(r); else groepen.push({ w, rs: [r] }); }
  return groepen.map((g) => { const los = g.rs.length === 1; return `${los ? '' : `<p class="moment">${esc(g.w)}</p>`}<ul class="taken">${g.rs.map((r) => taakHtml(r, los)).join('')}</ul>`; }).join('');
}

function weerZin() {
  if (blik) return 'Dit speelt er dan in de tuin.';
  if (!dagen?.length) return '';
  const { max, regen } = dagen[0], graden = Math.round(max);
  return `${graden} ${graden === 1 ? 'graad' : 'graden'} en ${regen >= 0.5 ? 'regen' : 'droog'}.`;
}

// Wat er op deze dag bloeit aan de kant die je ziet
function bloeit() {
  const ps = planten().filter((p) => p.status !== 'weg' && kantVan(p) === beeld.kant && inBloei(p, nu().getMonth() + 1));
  return ps.length ? `<h2>In bloei</h2>${bloeiRij(ps)}` : '';
}

function tuin() {
  const o = stand(), n = o.nu.length, max = 5;
  const daarna = o.straks.slice(0, 1);
  return `<h1>${hoofd(datum(nu(), blik ? undefined : { weekday: 'long', day: 'numeric', month: 'long' }))}</h1><p class="weer">${weerZin()}</p>${voorbeeld(false)}
    ${n ? lijst(allesOpen ? o.nu : o.nu.slice(0, max)) : leeg}
    ${n > max && !allesOpen ? `<button class="tekst" id="alle">Toon alle ${n}</button>` : ''}
    ${o.gedaan.length ? `<button class="tekst" id="gedaan" aria-expanded="${gedaanOpen}">Gedaan (${o.gedaan.length})</button>${gedaanOpen ? lijst(o.gedaan) : ''}` : ''}
    ${daarna.map((r) => `<p class="daarna">Daarna: ${esc(r.taak.titel)}, <time datetime="${iso(r.start)}">${datum(r.start)}</time></p>`).join('')}${bloeit()}${notitieLink}`;
}

function plek(id) {
  const z = G.plekken.find((x) => x.id === id);
  if (!z) return tuin();
  const ps = planten().filter((p) => zonesVan(p).includes(id) && p.status !== 'weg');
  const open = stand().nu.filter((r) => r.taak.zones.includes(id));
  const gedaan = eerder((l) => (l.plek ? l.plek === id : ps.some((p) => p.id === l.plant)));
  return `<div class="kop"><h1>${esc(z.naam)}</h1><a class="rondknop" href="${thuis()}" aria-label="Plek sluiten">${KRUIS}</a></div>
    ${z.let ? `<p class="${z.gevaar ? 'let' : 'zacht'}">${esc(z.let)}</p>` : ''}
    <h2>Te doen</h2>${open.length ? lijst(open) : '<p class="zacht">Hier hoeft nu niets.</p>'}
    ${ps.length ? `<h2>Wat hier staat</h2><div class="tegels ruim">${ps.map((p) => plantTegel(p, true)).join('')}</div>` : ''}
    ${z.licht?.length ? `<h2>Licht en stroom</h2>${z.licht.map((t) => `<p>${esc(t)}</p>`).join('')}` : ''}
    ${gedaan ? `<h2>Eerder gedaan</h2>${eerderLijst(gedaan)}` : ''}`;
}

function plekken() {
  const open = stand().nu, tel = (id) => open.filter((r) => r.taak.zones.includes(id)).length;
  return `<div class="kop"><h1>${!heeftVoor ? 'Alle plekken' : beeld.kant === 'voor' ? 'Plekken in de voortuin' : 'Plekken in de achtertuin'}</h1>${terug(thuis(), 'Terug naar de tuin')}</div>
    <ul class="plekken">${G.plekken.filter((z) => z.kant === beeld.kant).map((z) => `<li><a href="#/plek/${encodeURIComponent(z.id)}"><b>${esc(z.naam)}</b>${tel(z.id) ? `<span class="zacht">${tel(z.id)} te doen</span>` : ''}</a></li>`).join('')}</ul>`;
}

// Twaalf maanden onder elkaar, te beginnen met deze. Er is er een open, en de tuin laat die maand zien.
let maandDicht = false;
function jaar() {
  const alle = actieveTaken(), eerste = echtNu().getMonth(), open = maandDicht ? -1 : nu().getMonth();
  // Dezelfde klus achter en voor is hier een regel
  const klussen = alle.filter((t) => !t.paar || !alle.some((x) => x.id === t.paar)).map((t) => ({ taak: t, staat: 'jaar', ook: alle.find((x) => x.paar === t.id) })).sort((a, b) => a.taak.van.localeCompare(b.taak.van));
  return `<h1>Het hele jaar</h1><p class="weer">Tik op een maand.</p><div class="maandlijst">${Array.from({ length: 12 }, (_, i) => (eerste + i) % 12).map((m) => {
    const begin = klussen.filter((r) => +r.taak.van.slice(0, 2) - 1 === m), loopt = klussen.filter((r) => !begin.includes(r) && maandenVan(r.taak).includes(m)), kort = (rs) => hoofd(rs.map((r) => r.taak.kort || r.taak.titel).join(', '));
    const ps = planten().filter((p) => p.status !== 'weg' && inBloei(p, m + 1)), uniek = ps.filter((p, k) => ps.findIndex((x) => x.latijn === p.latijn) === k);
    return `<section${m === open ? ' class="open"' : ''}><button class="maandknop" data-jaarmaand="${m}" aria-expanded="${m === open}"><b>${hoofd(maandNaam(m))}</b><span>${m === open ? '' : begin.length ? esc(kort(begin)) : 'Niets nieuws'}</span></button>
      ${m === open ? `<div class="maandin">${begin.length ? `<ul class="taken">${begin.map((r) => taakHtml(r, true)).join('')}</ul>` : ''}${loopt.length ? `<p class="zacht">Loopt nog door: ${esc(kort(loopt).replace(/^./, (c) => c.toLowerCase()))}.</p>` : begin.length ? '' : '<p class="zacht">Deze maand hoeft er niets.</p>'}${uniek.length ? `<p class="moment">In bloei</p>${bloeiRij(uniek)}` : ''}</div>` : ''}</section>`;
  }).join('')}</div>`;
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

function plantTegel(p, kort) {
  return `<a class="tegel" href="${plantLink(p)}">${illustratie(p)}<span><b>${esc(p.naam)}</b>
    <span class="zacht">${esc(kort ? p.kort || p.latijn || '' : waar(p))}</span></span>${p.status === 'verwacht' ? '<span class="stip" title="Nog bevestigen" aria-label="nog bevestigen">?</span>' : ''}</a>`;
}
// Kleine foto's op een rij, om door te klikken naar de plant
const plantRij = (ps) => `<div class="plantrij">${ps.map((p) => `<a href="${plantLink(p)}">${illustratie(p)}<span>${esc(p.naam)}</span></a>`).join('')}</div>`;
const bloeiRij = (ps) => `<div class="bloeirij">${ps.map((p) => `<a href="${plantLink(p)}">${illustratie(p)}<span>${esc(korteNaam(p))}</span></a>`).join('')}</div>`;
// Maanden als [van, tot], met 1 voor januari
const inBloei = (p, m) => p.bloei && m >= p.bloei[0] && m <= p.bloei[1];

function plantLijst() {
  const q = zoek.trim().toLowerCase();
  const ps = planten().filter((p) => (!q || `${p.naam} ${p.latijn || ''} ${waar(p)}`.toLowerCase().includes(q))
    && (filter === 'alles' || (filter === 'binnen' ? !!p.kamer : kantVan(p) === filter)))
    .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  const aanwezig = ps.filter((p) => p.status !== 'weg'), weg = ps.filter((p) => p.status === 'weg');
  return (aanwezig.length ? `<div class="galerij">${aanwezig.map((p) => plantTegel(p)).join('')}</div>` : `<p class="rustig">${filter === 'binnen' && !q ? 'Je binnenplanten staan er nog niet in. Voeg de eerste toe.' : 'Geen planten gevonden.'}</p>`) +
    (weg.length ? `<button class="tekst" id="weg" aria-expanded="${wegOpen}">Weg (${weg.length})</button>${wegOpen ? `<div class="tegels">${weg.map((p) => plantTegel(p)).join('')}</div>` : ''}` : '');
}

function plantenScherm(id) {
  if (id === 'nieuw') return `<div class="kop"><h1>Plant toevoegen</h1>${terug('#/planten', 'Alle planten')}</div>
    <form id="plantform">
      <label>Naam<input name="naam" required maxlength="80"></label>
      <label>Aantal<input name="aantal" type="number" min="1" max="999" inputmode="numeric"></label>
      <label>Plek<select name="zone"><option value="binnen">Binnen, in een kamer</option>
      ${G.plekken.map((z) => `<option value="${esc(z.id)}">${esc(z.naam)}</option>`).join('')}</select></label>
      <label id="kamerveld">Kamer<input name="kamer" maxlength="60" placeholder="Woonkamer"></label>
      <button class="pil vol">Plant toevoegen</button>
    </form>`;
  if (id) return plant(id);
  return `<div class="kop"><h1>Planten</h1><a class="pil" href="#/planten/nieuw">Toevoegen</a></div>
    <input id="zoek" type="search" aria-label="Zoek een plant" placeholder="Zoek een plant" value="${esc(zoek)}">
    <div class="filters">${['alles', 'achter', ...(heeftVoor ? ['voor'] : []), 'binnen'].map((k) =>
      `<button data-filter="${k}" aria-pressed="${filter === k}">${hoofd(k)}</button>`).join('')}</div>
    <div id="lijst">${plantLijst()}</div>`;
}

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

function plant(id) {
  const p = planten().find((x) => x.id === id);
  if (!p) return '<h1>Plant niet gevonden</h1><a href="#/planten">Alle planten</a>';
  const ts = p.status === 'weg' ? [] : volgendeTaken(id), gedaan = eerder((l) => l.plant === id);
  const maanden = new Set(p.status === 'weg' ? [] : G.taken.filter((t) => t.planten.includes(id)).flatMap(maandenVan));
  const foto = fotoBron(p), rij = (naam, soort, wel) => `<div class="jaarstrook ${soort}" aria-label="${naam}"><span>${naam}</span>${MAAND.map((m, i) => `<button class="${wel(i) ? 'wel' : ''}" data-maand="${i}" aria-label="${maandNaam(i)}${wel(i) ? `, ${naam.toLowerCase()}` : ''}"><i></i>${soort === 'werk' ? m : ''}</button>`).join('')}</div>`;
  const plekken = zonesVan(p).filter(plekNaam);
  return `<div class="kop"><div><h1>${esc(p.naam)}</h1><i class="zacht">${esc(p.latijn)}</i></div>${terug('#/planten', 'Alle planten')}</div>
    ${foto ? `<img class="foto" src="${esc(foto)}" alt="${esc(p.naam)} in je eigen tuin">` : ''}
    ${p.kort ? `<p class="herken">${esc(p.kort)}</p>` : ''}
    ${p.let || p.giftig ? `<p class="let">${esc(p.let || 'Giftig. Houd huisdieren en kinderen erbij weg.')}</p>` : ''}
    <dl class="feiten">${[...(plekken.length ? [['Staat bij', plekken.map((z) => `<a href="#/plek/${encodeURIComponent(z)}">${esc(plekNaam(z))}</a>`).join(', ')]] : p.kamer ? [['Staat in', esc(p.kamer)]] : []), ...(p.aantal ? [['Aantal', esc(p.aantal)]] : []), ...Object.entries(p.feiten || {}).map(([k, w]) => [k === 'Plek' ? 'Houdt van' : esc(k), esc(w)])].map(([k, w]) => `<div><dt>${k}</dt><dd>${w}</dd></div>`).join('')}</dl>
    ${p.meer ? `<div class="onder"><a href="${esc(p.meer.url)}" target="_blank" rel="noopener">Lees meer bij ${esc(p.meer.naam)}</a></div>` : ''}
    ${maanden.size || p.bloei ? `<h2>Door het jaar</h2>${p.bloei ? rij('Bloei', 'bloei', (i) => inBloei(p, i + 1)) : ''}${rij('Werk', 'werk', (i) => maanden.has(i))}` : ''}
    <h2>Nu en straks</h2>${ts.length ? lijst(ts) : '<p class="zacht">Geen taken gepland.</p>'}
    <h2>Verzorging</h2>${p.advies?.length ? p.advies.map((a) =>
      `<details><summary>${esc(a.onderwerp)}</summary><div><p>${esc(a.tekst)}</p>${label(a.label, a.bron)}</div></details>`).join('')
      : '<p class="zacht">Er is nog geen nagekeken advies voor deze plant.</p>'}
    ${gedaan ? `<h2>Eerder gedaan</h2>${eerderLijst(gedaan)}` : ''}
    <h2 id="vraag">Staat deze plant er nog?</h2>
    <div class="keuze" role="group" aria-labelledby="vraag">${[['bevestigd', 'Ja'], ['weg', 'Nee']].map(([k, n]) =>
      `<button class="pil" data-status="${k}" data-plant="${esc(id)}" aria-pressed="${p.status === k}">${n}</button>`).join('')}</div>`;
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

const LEESBAAR = (k, w) => { if (k.startsWith('gedaan/')) { const [t, j] = k.slice(7).split(':'); return `${G.taken.find((x) => x.id === t)?.titel || t} (${j}): gedaan op ${datum(vanIso(w))}`; } if (k.startsWith('status/')) return `${planten().find((p) => p.id === k.slice(7))?.naam || k.slice(7)}: ${w === 'weg' ? 'staat er niet' : 'staat er'}`; return w.tekst || w.naam; };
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

function notitieScherm() {
  const dag = iso(echtNu());
  return `<div class="kop"><h1>Eerder gedaan</h1>${terug(thuis(), 'Terug naar de tuin')}</div>
    <details><summary>Toevoegen</summary><div><form id="logform"><label>Wat deed of zag je?<textarea name="tekst" required maxlength="2000"></textarea></label>
    <label>Wanneer<input type="date" name="datum" value="${dag}" max="${dag}" required></label>
    <label>Hoort bij<select name="plant"><option value="">De hele tuin</option>${planten().map((p) => `<option value="${esc(p.id)}">${esc(p.naam)}</option>`).join('')}</select></label>
    <button class="pil vol">Bewaren</button></form></div></details>
    ${eerderLijst(eerder())}
    <h2>Te checken</h2>
    ${[...S.tips].reverse().map((t) => `<div class="notitie"><p>${esc(t.tekst)}</p><button class="tekst" data-tipweg="${esc(t.id)}">Verwijderen</button></div>`).join('')}
    ${G.checken.map((t) => `<div class="notitie"><p>${esc(t)}</p></div>`).join('')}
    <details><summary>Tip of vraag toevoegen</summary><div><form id="tipform"><label>Tip of vraag<textarea name="tekst" required maxlength="2000"></textarea></label><button class="pil vol">Toevoegen</button></form></div></details>
${apparaatHtml()}`;
}

const schermen = { tuin, plek, plekken, planten: plantenScherm, jaar, notities: notitieScherm };
function route() {
  let [, naam, id] = location.hash.split('/');
  try { id = id && decodeURIComponent(id); } catch { id = ''; }
  if (naam === 'kaart') naam = id ? 'plek' : 'tuin';
  if (naam === 'vandaag') naam = 'tuin';
  if (naam === 'logboek') naam = 'notities';
  if (naam === 'voor' && heeftVoor) return { naam: 'tuin', kant: 'voor' };
  if (!Object.hasOwn(schermen, naam) || (naam === 'plek' && !plekNaam(id))) naam = 'tuin';
  // Zonder kant (jaar, notities, binnenplant) blijft staan wat je zag.
  const p = naam === 'planten' && id ? planten().find((x) => x.id === id) : null;
  return { naam, id, kant: naam === 'tuin' ? 'achter' : naam === 'plek' ? G.plekken.find((z) => z.id === id).kant : p && kantVan(p) };
}

let tuin3d = null, basisNadruk = [];
function kleurKaart() {
  const { naam, id } = route(), tel = {};
  stand().nu.forEach((r) => r.taak.zones.forEach((z) => { tel[z] = (tel[z] || 0) + 1; }));
  const plant = naam === 'planten' && id ? planten().find((p) => p.id === id) : null;
  const nadruk = G.taken.find((t) => t.id === openTaak)?.zones || [];
  const kort = { achter: 'Achter', voor: 'Voor' };
  if (heeftVoor) for (const b of document.querySelectorAll('[data-kant]')) {
    const k = b.dataset.kant, hier = k === beeld.kant, n = hier ? 0 : stand().nu.filter((r) => kantVan(r.taak) === k).length;
    b.setAttribute('aria-pressed', hier);
    b.innerHTML = kort[k] + (n ? ` <b>${n}</b>` : '');
    b.setAttribute('aria-label', `${kort[k]}tuin${n ? `, ${n} te doen` : ''}`);
  }
  if (tuin3d) {
    $('#bovenknop').textContent = beeld.boven ? '3D' : '2D'; $('#bovenknop').setAttribute('aria-label', beeld.boven ? 'Terug naar 3D' : 'Van boven bekijken'); $('#avondknop').setAttribute('aria-pressed', beeld.avond);
    tuin3d.labels(G.plekken.filter((z) => !z.stil && z.kant === beeld.kant).map((z) => ({ id: z.id, naam: z.naam, n: tel[z.id] || 0 })));
    const gekozen = naam === 'plek' ? id : plant && zonesVan(plant).find((z) => G.plekken.some((x) => x.id === z && x.kant === beeld.kant)) || null;
    // Oudere tuingegevens kennen zicht nog niet
    if (tuin3d.zicht) tuin3d.zicht({ ...beeld, gekozen });
    else { tuin3d.kies(gekozen); if (tuin3d.boven !== beeld.boven) tuin3d.bovenaanzicht(tuin3d.boven = beeld.boven); }
    tuin3d.planten?.(gekozen ? planten().filter((p) => p.status !== 'weg' && zonesVan(p).includes(gekozen)).map((p) => ({ id: p.id, naam: korteNaam(p) })) : [], plant?.id || null);
    basisNadruk = nadruk; tuin3d.nadruk(nadruk);
  } else for (const z of G.plekken) $(`[data-merk="${z.id}"]`)?.toggleAttribute('hidden', !tel[z.id]);
  // Platte kaart: alleen de tekening van deze kant is zichtbaar en te bedienen.
  for (const t of document.querySelectorAll('[data-tekening]')) { const uit = t.dataset.tekening !== beeld.kant; t.inert = uit; t.classList.toggle('uit', uit); }
}

/* Tijdbalk */
const dagVanJaar = (d) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12) - new Date(d.getFullYear(), 0, 1, 12)) / 864e5) + 1;
const HEMEL = ['#dce6e8', '#dde8e6', '#dcebdc', '#d9edd3', '#d6edcd', '#d3ebcf', '#d6ebcb', '#dcebc8', '#e8e9c9', '#eee1c4', '#e6dccb', '#dde4e3'];
function toonTijd() {
  const d = nu(), n = Math.min(365, dagVanJaar(d)), m = d.getMonth();
  $('#schuif').value = n;
  $('#schuif').setAttribute('aria-valuetext', datum(d));
  $('#vandaag').hidden = !blik;
  document.querySelectorAll('#maanden span').forEach((s, i) => s.classList.toggle('hier', i === m));
  $('#numerk').style.left = `calc(7px + (100% - 14px) * ${(Math.min(365, dagVanJaar(echtNu())) - 1) / 364})`;
  const hemel = beeld.avond ? '#1b2732' : HEMEL[m];
  document.body.classList.toggle('avond', beeld.avond);
  document.body.style.setProperty('--lucht', hemel);
  $('meta[name=theme-color]').content = hemel;
  tuin3d?.zetMaand(m + (d.getDate() - 1) / 30.5);
}
function kijkOp(d) {
  const e = echtNu();
  blik = d && iso(d) !== iso(e) ? d : null;
  // Een dag die dit jaar al geweest is, is de eerstvolgende keer volgend jaar.
  if (blik && dagVanJaar(blik) < dagVanJaar(e)) blik = new Date(e.getFullYear() + 1, blik.getMonth(), blik.getDate(), 12);
  if (route().naam === 'jaar') maandDicht = false;
  toonTijd();
  toon();
}
function maakTijd() {
  const tel = MAAND.map((_, i) => actieveTaken().filter((t) => maandenVan(t).includes(i)).length), top = Math.max(...tel);
  $('#maanden').innerHTML = MAAND.map((m, i) => `<span><i style="height:${Math.round(8 + 28 * tel[i] / top)}px"></i>${m}</span>`).join('');
  // Hooguit een keer per beeld bijwerken, zodat slepen ook op een telefoon soepel blijft.
  let wacht = 0;
  $('#schuif').oninput = () => { wacht ||= requestAnimationFrame(() => { wacht = 0; kijkOp(new Date(echtNu().getFullYear(), 0, +$('#schuif').value, 12)); }); };
  $('#vandaag').onclick = () => { kijkOp(null); $('#schuif').focus({ preventScroll: true }); };
}

/* Schuifpaneel op de telefoon */
const smal = matchMedia('(max-width:819.98px)'), STANDEN = { laag: 0.2, half: 0.52, hoog: 0.93 };
let paneel = 'half';
function zetPaneel(s) {
  paneel = s;
  document.body.dataset.paneel = s;
  document.documentElement.style.setProperty('--hoogte', `${Math.round(innerHeight * STANDEN[s])}px`);
  meetInzet();
}
function meetInzet() {
  if (!tuin3d) return;
  const tijd = $('#tijd').offsetHeight;
  if (smal.matches) { if (paneel !== 'hoog') tuin3d.inzet({ rechts: 0, onder: Math.round(innerHeight * STANDEN[paneel]) + tijd + 18, boven: 58 }); }
  else tuin3d.inzet({ rechts: $('#paneel').offsetWidth + 16, onder: tijd + 32, boven: 20 });
}
function maakPaneel() {
  const p = $('#paneel'); let s = null, gesleept = false;
  for (const g of [$('#greep'), $('nav')]) {
    g.addEventListener('pointerdown', (e) => { if (smal.matches) { s = { y: e.clientY, h: p.offsetHeight, id: e.pointerId }; gesleept = false; } });
    g.addEventListener('pointermove', (e) => {
      if (!s) return;
      const d = s.y - e.clientY;
      if (!gesleept && Math.abs(d) > 6) { gesleept = true; g.setPointerCapture(s.id); p.classList.add('sleept'); }
      if (gesleept) document.documentElement.style.setProperty('--hoogte', `${Math.max(110, Math.min(innerHeight * 0.95, s.h + d))}px`);
    });
    const los = () => { if (!s) return; s = null; p.classList.remove('sleept'); if (gesleept) { const h = p.offsetHeight / innerHeight; zetPaneel(Object.keys(STANDEN).sort((a, b) => Math.abs(STANDEN[a] - h) - Math.abs(STANDEN[b] - h))[0]); } };
    g.addEventListener('pointerup', los); g.addEventListener('pointercancel', los);
    g.addEventListener('click', (e) => { if (gesleept) { e.preventDefault(); e.stopPropagation(); gesleept = false; } }, true);
  }
  $('#greep').addEventListener('click', () => zetPaneel({ laag: 'half', half: 'hoog', hoog: 'half' }[paneel]));
  addEventListener('resize', () => zetPaneel(paneel));
  zetPaneel('half');
}

let vorige;
function toon() {
  const { naam, id } = route(), wissel = vorige !== location.hash;
  if (wissel) {
    const { kant } = route();
    if (kant) beeld.kant = kant;
    if (naam === 'plek' || (naam === 'planten' && id)) beeld.boven = false;
    // Het jaaroverzicht verschuift de tijd; daarna is het weer vandaag.
    if (vorige === '#/jaar' && blik) { blik = null; toonTijd(); }
    maandDicht = false;
    openTaak = '';
    allesOpen = gedaanOpen = wegOpen = false;
  }
  document.body.dataset.scherm = naam;
  document.body.dataset.seizoen = seizoen(nu());
  const scherm = $('#scherm');
  scherm.innerHTML = (naam === 'tuin' ? '' : voorbeeld(true)) + schermen[naam](id);
  if (!$('.openknop[aria-expanded="true"]')) openTaak = '';
  document.querySelectorAll('nav a').forEach((a, i) => {
    if (!i) a.href = thuis();
    if (i === (['planten', 'jaar'].indexOf(naam) + 1)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  kleurKaart();
  if (wissel) {
    if (vorige !== undefined) scherm.focus({ preventScroll: true });
    scherm.scrollTop = 0;
    if (smal.matches && vorige !== undefined) { if (naam === 'tuin' || naam === 'plek' || naam === 'plekken' || (naam === 'planten' && id && id !== 'nieuw')) zetPaneel('half'); else zetPaneel('hoog'); }
    vorige = location.hash;
  }
}

function klapUit(knop) {
  const sluiten = knop.getAttribute('aria-expanded') === 'true';
  const oud = $('.openknop[aria-expanded="true"]');
  if (oud) {
    oud.setAttribute('aria-expanded', 'false');
    document.getElementById(oud.getAttribute('aria-controls')).hidden = true;
  }
  openTaak = sluiten ? '' : knop.dataset.open;
  if (!sluiten) {
    knop.setAttribute('aria-expanded', 'true');
    document.getElementById(knop.getAttribute('aria-controls')).hidden = false;
    const kant = kantVan(G.taken.find((t) => t.id === openTaak));
    if (kant) toonKant(kant, knop.closest('.taak'));
  }
  kleurKaart();
}
// Een open taak brengt zijn kant in beeld. De lijst, de focus en de open taak blijven staan.
function toonKant(kant, rij) {
  if (kant !== beeld.kant) {
    beeld.kant = kant;
    if (route().naam === 'tuin') { try { history.replaceState(null, '', thuis()); } catch { /* adres blijft dan staan */ } vorige = location.hash; }
    $('nav a').href = thuis();
  }
  if (smal.matches && paneel === 'hoog') { zetPaneel('half'); const naar = () => rij.scrollIntoView({ block: 'start' }); naar(); setTimeout(naar, 360); }
}
function kiesKant(kant) {
  const { naam } = route();
  // Nog een keer op dezelfde kant tikken zet de camera terug.
  if (kant === beeld.kant && naam === 'tuin') { beeld.boven = false; kleurKaart(); tuin3d?.herstel(); return; }
  beeld.kant = kant;
  if (naam === 'plekken' || location.hash === thuis()) toon(); else location.hash = thuis();
}

function wijzig(veld, sleutel, waarde, tekst) {
  const k = `${veld}/${sleutel}`, oud = kaart[k]?.w ?? null;
  if (pasAan([[k, waarde ?? null]])) meld(tekst, () => { pasAan([[k, oud]]); toon(); });
  toon();
}

document.addEventListener('click', async (e) => {
  const zone = e.target.closest('[data-plek]');
  if (zone) { location.hash = `#/plek/${zone.dataset.plek}`; return; }
  const strook = e.target.closest('[data-maand]');
  if (strook) { kijkOp(new Date(echtNu().getFullYear(), +strook.dataset.maand, 15, 12)); $(`[data-maand="${strook.dataset.maand}"]`)?.focus({ preventScroll: true }); return; }
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.kant) kiesKant(d.kant);
  else if (b.id === 'bovenknop') { beeld.boven = !beeld.boven; kleurKaart(); }
  else if (b.id === 'avondknop') { beeld.avond = !beeld.avond; tuin3d.avond?.(beeld.avond); toonTijd(); kleurKaart(); }
  else if (d.jaarmaand) {
    const m = +d.jaarmaand, nuOpen = b.getAttribute('aria-expanded') === 'true';
    if (nuOpen) { maandDicht = true; toon(); } else { const e = echtNu(); kijkOp(m === e.getMonth() ? null : new Date(e.getFullYear(), m, 15, 12)); }
    const k = $(`[data-jaarmaand="${m}"]`); k.focus({ preventScroll: true }); if (!nuOpen) k.scrollIntoView({ block: 'nearest' });
  }
  else if (d.open) klapUit(b);
  else if (d.taak) {
    const klaar = b.getAttribute('aria-pressed') === 'true';
    const index = [...document.querySelectorAll('[data-taak]')].indexOf(b), rij = b.closest('.taak');
    if (rij.classList.contains('gaat')) return;
    if (!klaar && !matchMedia('(prefers-reduced-motion:reduce)').matches) { b.setAttribute('aria-pressed', 'true'); rij.classList.add('gaat'); await new Promise((k) => setTimeout(k, 260)); }
    if (openTaak === d.taak) openTaak = '';
    wijzig('gedaan', `${d.taak}:${d.jaar}`, klaar ? undefined : iso(nu()), klaar ? 'Weer opengezet' : 'Afgevinkt');
    const knoppen = document.querySelectorAll('[data-taak]');
    (knoppen[index] || $('#gedaan') || $('#scherm')).focus({ preventScroll: true });
  } else if (d.status) {
    wijzig('status', d.plant, d.status, d.status === 'weg' ? 'Plant staat er niet meer' : 'Plant bevestigd');
    $(`[data-status="${d.status}"]`).focus({ preventScroll: true });
  } else if (b.id === 'alle') {
    allesOpen = true;
    toon();
    document.querySelectorAll('.taak .titel')[5]?.focus({ preventScroll: true });
  } else if (b.id === 'gedaan') {
    gedaanOpen = !gedaanOpen;
    toon();
    $('#gedaan').focus({ preventScroll: true });
  } else if (d.filter || b.id === 'weg') {
    if (d.filter) {
      filter = d.filter;
      for (const f of document.querySelectorAll('[data-filter]')) f.setAttribute('aria-pressed', f === b);
    }
    wegOpen = !d.filter && !wegOpen;
    $('#lijst').innerHTML = plantLijst();
    if (!d.filter) $('#weg').focus({ preventScroll: true });
  } else if (d.logweg || d.tipweg) {
    wijzig(d.logweg ? 'log' : 'tips', d.logweg || d.tipweg, null, 'Verwijderd');
  } else if (b.id === 'kopie') {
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
// Wijs een klus aan en de plek licht op in de tuin.
document.addEventListener('pointerover', (e) => {
  if (!tuin3d || e.pointerType !== 'mouse') return;
  const t = G?.taken.find((x) => x.id === e.target.closest?.('[data-rij]')?.dataset.rij);
  tuin3d.nadruk(t ? [...basisNadruk, ...t.zones] : basisNadruk);
});
document.addEventListener('keydown', (e) => {
  const p = e.target.closest?.('[data-plek]');
  if (p && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    location.hash = `#/plek/${p.dataset.plek}`;
  }
});
document.addEventListener('input', (e) => {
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
  if (e.target.id === 'plantform') {
    if (!f.naam.trim()) return;
    const id = nieuwId(), p = { naam: f.naam.trim(), aantal: +f.aantal || null, zone: f.zone === 'binnen' ? null : f.zone, status: 'bevestigd', advies: [] };
    if (f.zone === 'binnen') p.kamer = f.kamer.trim() || 'Binnen';
    if (pasAan([[`eigen/${id}`, p]])) meld('Plant toegevoegd'); location.hash = `#/planten/${id}`; return;
  }
  if (!f.tekst.trim()) return;
  const r = e.target.id === 'logform' ? [`log/${nieuwId()}`, { datum: f.datum || iso(echtNu()), tekst: f.tekst.trim(), plant: f.plant }] : [`tips/${nieuwId()}`, { tekst: f.tekst.trim() }];
  if (pasAan([r])) meld('Bewaard'); toon();
});
addEventListener('hashchange', toon);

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
  if ($('.taken, .weer')) {
    const focus = document.activeElement;
    const taak = focus.closest('.taak')?.querySelector('.openknop').dataset.open;
    toon();
    if (taak) {
      const rij = document.getElementById('titel-' + taak)?.closest('.taak');
      const doel = focus.matches('a') ? 'a' : focus.matches('[data-taak]') ? '[data-taak]' : '.openknop';
      rij?.querySelector(doel)?.focus({ preventScroll: true });
    } else if (focus.id) document.getElementById(focus.id)?.focus({ preventScroll: true });
  }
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
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  kluis = maakKluis(config, { opWijziging: vanElders, opStatus: () => { const s = $('#syncstatus'); if (s) s.textContent = syncZin(); $('#paneel').toggleAttribute('data-let', !['rust', 'bezig', 'offline'].includes(kluis.status.soort)); } });
  const inhoud = await kluis.auto() || await vraagWachtwoord();
  kaart = kluis.kaart;
  return { ...inhoud, module: async () => { const u = URL.createObjectURL(new Blob([inhoud.module], { type: 'text/javascript' })); try { return await import(u); } finally { URL.revokeObjectURL(u); } } };
}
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
        document.body.classList.remove('dicht'); klaar(inhoud);
      } catch (x) { fout.textContent = x.soort ? `${x.message}` : 'Openen lukt niet. Probeer het opnieuw.'; fout.hidden = false; knop.disabled = false; knop.textContent = 'Openen'; }
    };
  });
}
try {
  const t = await (config.repo ? haalKluis() : haalLos()), plan = t.plan;
  G = voegSamen(t.gegevens); S = naarStand(kaart);
  $('#tekens').innerHTML = `<div data-tekening="achter">${t.kaart}</div>${heeftVoor ? `<div data-tekening="voor">${G.voor.kaart}</div>` : ''}`;
  $('#kanten').hidden = !heeftVoor;
  document.head.append(Object.assign(document.createElement('style'), { textContent: t.stijl }));
  maakTijd(); maakPaneel(); toonTijd();
  toon();
  haalWeer();
  if (!proef) kluis?.sync();
  // Foto's komen na: de tuin opent meteen, met tekeningen tot ze er zijn
  kluis?.fotos().then((f) => { if (!f) return; fotos = f; if (!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement.id === 'schuif') toon(); }).catch(() => {});
  try {
    if (new URLSearchParams(location.search).has('plat')) throw new Error('platte kaart gevraagd');
    const { maakTuin } = await t.module();
    tuin3d = maakTuin($('#toneel'), { ...plan, voor: heeftVoor ? G.voor.plan : null }, { kies: (id) => { const nu = route(); if (id && !(nu.naam === 'plek' && nu.id === id)) location.hash = `#/plek/${id}`; else if (nu.naam === 'plek') location.hash = thuis(); }, kiesPlant: (id) => { location.hash = `#/planten/${id}`; }, uit2D: () => { beeld.boven = false; kleurKaart(); } });
    $('#bovenknop').hidden = $('#avondknop').hidden = false;
    meetInzet(); toonTijd(); kleurKaart();
  } catch (e) {
    // Zonder 3D (oude browser of geen internet) blijft de platte kaart bruikbaar.
    console.warn('3D werkt hier niet, platte kaart gebruikt.', e);
    $('#toneel').replaceChildren(); document.body.classList.add('plat'); tuin3d = null; $('#bovenknop').hidden = $('#avondknop').hidden = true; $('#tekens').inert = false; $('#tekens').removeAttribute('aria-hidden'); kleurKaart();
  }
} catch (e) { console.error(e); $('#scherm').innerHTML = '<h1>De tuin laadt niet</h1><p>Laad de pagina opnieuw. Op je Mac hoort de map prive naast index.html te staan.</p>'; }
