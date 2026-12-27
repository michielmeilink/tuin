// Takenlogica zonder scherm, zodat die los te testen is.
const DAG = 864e5;
export const dag = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const vanIso = (s) => { const [j, m, d] = s.split('-').map(Number); return new Date(j, m - 1, d, 12); };
const op = (jaar, md) => { const [m, d] = md.split('-').map(Number); return new Date(jaar, m - 1, d, 12); };
const verschil = (a, b) => Math.round((dag(b) - dag(a)) / DAG);

export function seizoen(datum) {
  return ['winter', 'lente', 'zomer', 'herfst'][Math.floor(((datum.getMonth() + 1) % 12) / 3)];
}

// Een periode mag over de jaarwisseling lopen (van 12-01 tot 02-28).
export function periode(taak, jaar) {
  const over = taak.tot < taak.van;
  return { seizoen: jaar, start: op(jaar, taak.van), eind: op(jaar + (over ? 1 : 0), taak.tot) };
}

export function stand(taak, nu, gedaan = {}) {
  nu = dag(nu);
  const j = nu.getFullYear();
  for (const jaar of [j - 1, j]) {
    const p = periode(taak, jaar);
    const laatst = gedaan[`${taak.id}:${jaar}`];
    if (nu >= p.start && nu <= p.eind) {
      const over = verschil(nu, p.eind);
      if (laatst) {
        const wacht = taak.elke ? taak.elke - verschil(vanIso(laatst), nu) : Infinity;
        if (wacht > 0) return { ...p, staat: 'gedaan', laatst, over, wacht };
      }
      return { ...p, staat: 'nu', over, laatst };
    }
    if (taak.teLaat && nu > p.eind && verschil(p.eind, nu) <= (taak.naloop || 21))
      return { ...p, staat: laatst ? 'gedaan' : 'laat', laatst, over: -verschil(p.eind, nu) };
  }
  let p = periode(taak, j);
  if (p.start < nu) p = periode(taak, j + 1);
  const nog = verschil(nu, p.start);
  return { ...p, staat: nog <= 31 ? 'straks' : 'later', nog };
}

// dagen: [{ datum, min, max, regen }], vanaf vandaag
export function weerAdvies(taak, dagen) {
  if (!taak.weer || !dagen?.length) return null;
  if (taak.weer === 'vorstvrij-droog') {
    const i = dagen.findIndex((d) => d.min > 0 && d.regen < 0.5);
    if (i < 0) return { goed: false, tekst: 'Komende week geen droge, vorstvrije dag' };
    return { goed: i === 0, i, datum: dagen[i].datum };
  }
  const i = dagen.findIndex((d) => d.min < 0);
  return i < 0 ? { goed: true, tekst: 'Komende week geen vorst verwacht' } : { goed: true, spoed: true, i, datum: dagen[i].datum };
}

export function overzicht(taken, nu, gedaan, dagen) {
  const rij = taken.map((taak) => ({ taak, ...stand(taak, nu, gedaan), weer: weerAdvies(taak, dagen) }));
  const gewicht = (r) => (r.weer?.spoed ? -1000 : 0) + (r.staat === 'laat' ? 40 : r.over);
  return {
    nu: rij.filter((r) => r.staat === 'nu' || r.staat === 'laat').sort((a, b) => gewicht(a) - gewicht(b)),
    straks: rij.filter((r) => r.staat === 'straks').sort((a, b) => a.nog - b.nog),
    gedaan: rij.filter((r) => r.staat === 'gedaan'),
    alles: rij,
  };
}
