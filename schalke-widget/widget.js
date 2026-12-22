// Schalke 04: the next match, then the ones after it. Data: OpenLigaDB, free and public.
const TEAM = 9, URL_API = "https://api.openligadb.de/getmatchesbyteamid/" + TEAM + "/5/14"; // 5 weeks back, 14 ahead
const OTHER_TEAMS = /frauen|junior|\bu ?\d\d\b/i; // the women's and youth sides share the club's id
const LASTS = 115 * 60000, LANG = "de-DE";
const M = Modifier, P = ColorProvider, { Normal, SemiBold, Bold } = FontWeight, middle = Alignment.CenterVertically;
const K = { ground: P("#0B4EA2", "#0C2A52"), ink: P("#FFFFFF", "#FFFFFF"), soft: P("#D3E3F8", "#BACCE5"), box: P("#0A3F85", "#17406F"), accent: P("#FFFFFF", "#FFFFFF"), patch: P("#0A3266", "#0A2547") };

const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...more });
const lengthOf = text => [...String(text)].reduce((w, c) => w + (/[a-zäöüß .,:]/.test(c) ? 0.55 : 0.7), 0);
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));
const DAY = 86400000;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => { const p = {}; for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(when))) p[type] = +value; return Date.UTC(p.year, p.month - 1, p.day) / DAY; };
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });

// A football, flat: a disc, the patch in its middle and 5 at its rim, joined by seams.
const turn = (r, deg) => [24 + r * Math.sin(deg * Math.PI / 180), 24 - r * Math.cos(deg * Math.PI / 180)].map(n => n.toFixed(2)).join(" ");
const poly = points => "M" + points.join("L") + "Z";
const PATCHES = [0, 72, 144, 216, 288].map(a => poly([turn(14.5, a), turn(17, a + 20), turn(20.6, a + 18), turn(21, a), turn(20.6, a - 18), turn(17, a - 20)])).join("") + poly([0, 72, 144, 216, 288].map(a => turn(7, a)));
const SEAMS = [0, 72, 144, 216, 288].map(a => "M" + turn(7, a) + "L" + turn(15, a) + "M" + turn(17, a + 20) + "L" + turn(17, a + 52)).join("");
const ball = (s, m = M) => Canvas(m.requiredSize(s), { viewport: [48, 48] }, d => {
  d.drawCircle({ color: K.accent, radius: 21, center: Offset(24, 24) });
  d.drawPath({ path: Path(SEAMS), color: K.patch, style: Stroke({ width: s / 34 }) });
  d.drawPath({ path: Path(PATCHES), color: K.patch });
});

const trim = m => {
  const home = m.team1.teamId === TEAM, foe = home ? m.team2 : m.team1, end = (m.matchResults ?? []).find(r => r.resultTypeID === 2);
  const cup = String(m.leagueName ?? "").replace(/\s*\d{4}\s*\/\s*\d{2,4}/, "").replace("1. Fußball-", "").replace("Fußball-", "");
  return { id: m.matchID, foe: foe.shortName || foe.teamName, home, at: Date.parse(m.matchDateTimeUTC), cup, round: m.group?.groupName ?? "", done: !!m.matchIsFinished, score: end ? (home ? [end.pointsTeam1, end.pointsTeam2] : [end.pointsTeam2, end.pointsTeam1]) : null };
};

widget = {
  initialState: { matches: null },
  refreshMinutes: 360,
  async load(ctx) {
    const r = await fetch(URL_API);
    if (!r.ok) throw new Error("status " + r.status);
    const list = await r.json();
    if (!Array.isArray(list)) throw new Error("no list");
    ctx.state.matches = list.filter(m => m?.team1 && m.team2 && !OTHER_TEAMS.test(m.leagueName + " " + m.leagueShortcut)).map(trim).filter(m => m.at > 0).sort((a, b) => a.at - b.at).slice(0, 60);
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  timeline(ctx) { // the day's name at midnight, the kick-off and the final whistle
    const games = (ctx.state.matches ?? []).filter(m => !m.done && m.at + LASTS > ctx.now).slice(0, 2);
    return [...midnights(ctx.now), ...games.flatMap(m => [m.at, m.at + LASTS]).filter(at => at > ctx.now).map(at => ({ at, state: {} }))].sort((a, b) => a.at - b.at);
  },
  leftOut: { small: ["refresh"] }, // the phone loads by itself, small has the next match alone
  render(ctx) {
    const W = ctx.width, H = ctx.height, size = ctx.size, scale = ctx.fontScale, flat = H < 160, wide = size === "wide", E = W < 150 || H < 130 || wide && W < 300 ? 16 : 20, zone = ctx.timeZone;
    const all = ctx.state.matches, coming = (all ?? []).filter(m => !m.done && m.at + LASTS > ctx.now), next = coming[0], after = coming.slice(1), past = (all ?? []).filter(m => m.done && m.score).slice(-3).reverse();
    const away = at => dayOf(at, zone) - dayOf(ctx.now, zone);
    const dateOf = (at, short) => away(at) === 0 ? "Heute" : away(at) === 1 ? "Morgen" : short ? formatOf(LANG, { timeZone: zone, day: "numeric", month: "numeric" }).format(at) : formatOf(LANG, { timeZone: zone, weekday: "short" }).format(at).replace(".", "") + ", " + formatOf(LANG, { timeZone: zone, day: "numeric", month: "numeric" }).format(at);
    const time = at => formatOf(LANG, { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(at);
    const place = m => m.home ? "Heim" : "Auswärts";
    const link = m => openUrl("https://www.google.com/search?q=" + encodeURIComponent("Schalke 04 " + m.foe + " " + formatOf(LANG, { timeZone: zone, day: "numeric", month: "numeric", year: "numeric" }).format(m.at)));
    const live = next && next.at <= ctx.now;
    const waiting = !all ? ["Spielplan", ctx.loadError ? "gerade nicht da" : "kommt gleich"] : ["Spielpause", "Termine offen"];

    // The words on a match, or on none. w: their width.
    const heroOf = (text, w) => [34, 28, 20].find(s => lengthOf(text) * s <= w * 0.95) ?? (text.includes(" ") ? 20 : [17, 15, 13].find(s => lengthOf(text) * s <= w * 0.95) ?? 13);
    const head = (w, m, game = next) => {
      const tight = w < 115, now = game && game.at <= ctx.now, name = game ? game.foe : waiting[0];
      return Column(game ? m.clickable(link(game)) : m, { verticalArrangement: Arrangement.spacedBy(4) },
        say(!game ? "Schalke 04" : tight ? "S04 gegen" : "Schalke gegen", 15, Normal, K.soft),
        say(name, heroOf(name, w), Bold, K.ink, M, { maxLines: name.includes(" ") ? 2 : 1 }),
        say(!game ? waiting[1] : now ? "Läuft jetzt" : dateOf(game.at), tight ? 13 : 15, SemiBold, K.ink),
        game ? say(now ? "seit " + time(game.at) : time(game.at) + " · " + (w < 125 ? (game.home ? "Heim" : "Ausw.") : place(game)), tight ? 13 : 15, Normal, K.soft) : null);
    };
    const headH = (w, games = [next]) => Math.max(...games.map(g => { const name = g ? g.foe : waiting[0], z = heroOf(name, w); return (3 * 19 + 12 + z * 1.2 * (lengthOf(name) * z > w ? 2 : 1)) * scale; }));
    const refresh = IconButton(M.size(20).requiredSize(32), { onClick: action("refresh") }, Icon("arrowClockwise", M.size(20), { tint: K.ink, contentDescription: "Aktualisieren" }));
    const root = child => MaterialTheme({ colorScheme: { primary: K.accent, onPrimary: K.patch } }, Surface({ color: K.ground, contentColor: K.ink }, child));

    const flatW = (W - 2 * E - 124) / 2, flatName = next ? next.foe : waiting[0];
    const flatWords = Row((next ? M.weight(1).clickable(link(next)) : M.weight(1)), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) },
      Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) }, say(next && flatW > 100 ? "Schalke gegen" : next ? "S04 gegen" : "Schalke 04", 13, Normal, K.soft), say(flatName, Math.min(28, heroOf(flatName, flatW)), Bold, K.ink)),
      Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) }, say(!next ? waiting[1] : live ? "Läuft jetzt" : dateOf(next.at), 13, SemiBold, K.ink), next ? say((live ? "seit " : "") + time(next.at) + (live || flatW < 90 ? "" : next.home ? " · Heim" : " · Ausw."), 13, Normal, K.soft) : null));
    if (flat) return root(Row(M.fillMaxSize().padding({ horizontal: E }), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) },
      ball(Math.min(56, H - 40)), flatWords, refresh));

    // Small, and the left part of wide: the words, and the ball in the lower corner, cut by the edge.
    // In small it is a list: a swipe up shows the match after it, at the same place.
    const corner = (w, m, games) => {
      const cw = w - 2 * E, room = H - E - headH(cw, games.length ? games : [null]) - 8, s = Math.max(40, Math.min(w * 0.75, room * 1.35));
      const page = (g, pm) => Box(pm, Box(M.fillMaxSize(), { contentAlignment: Alignment.TopEnd }, ball(s, M.absoluteOffset(-E + 4, H - room))), head(cw, M.fillMaxWidth().padding({ horizontal: E, top: E }), g));
      return games.length > 1 ? LazyColumn(m, items(games, { key: g => g.id }, g => page(g, M.fillMaxWidth().fillParentMaxHeight(1)))) : page(next, m);
    };
    const row = (k, w) => m => Row(M.fillMaxWidth().fillParentMaxHeight(1 / k).clickable(link(m)), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(8) },
      Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) }, say(m.foe, 15, SemiBold, K.ink), say(dateOf(m.at, w < 120) + " · " + time(m.at) + (w < 190 && w >= 150 ? (m.home ? " · H" : " · A") : ""), 13, Normal, K.soft)),
      w < 190 ? null : say(place(m), 13, Normal, K.soft));
    const rows = (h, w) => after.length ? LazyColumn(M.weight(1).fillMaxWidth(), items(after, { key: m => m.id }, row(fits(h, 50, ctx), w)))
      : Box(M.weight(1).fillMaxWidth(), { contentAlignment: Alignment.CenterStart }, say(all ? "Noch offen" : "Lädt nach", 15, Normal, K.soft));
    const title = Row(M.fillMaxWidth(), { verticalAlignment: middle }, say("Danach", 15, SemiBold, K.ink, M.weight(1)), refresh);

    if (size === "small") return root(corner(W, M.fillMaxSize(), coming));
    if (wide) {
      const bw = Math.round(W * 0.5);
      return root(Row(M.fillMaxSize(), corner(W - bw, M.weight(1).fillMaxHeight(), next ? [next] : []),
        Column(M.width(bw).fillMaxHeight().background(K.box).padding({ start: 16, end: E, top: E, bottom: 8 }), title, Spacer(M.height(4)), rows(H - E - 32, bw - 16 - E))));
    }
    const w = W - 2 * E;
    if (size === "tall") {
      const bh = H < 330 ? 36 : Math.min(96, H * 0.2, w * 0.6);
      return root(Column(M.fillMaxSize(), head(w, M.fillMaxWidth().padding({ horizontal: E, top: E })), Spacer(M.height(12)),
        Box(M.fillMaxWidth().height(bh).padding({ horizontal: E }), { contentAlignment: Alignment.CenterStart }, ball(bh, M.absoluteOffset(-bh / 16, 0))), Spacer(M.height(12)),
        Column(M.weight(1).fillMaxWidth().background(K.box).padding({ start: E, end: E, top: 14, bottom: 8 }), title, Spacer(M.height(4)), rows(H - E - headH(w) - bh - 24 - 46, w))));
    }
    const s = Math.min(116, W * 0.3), high = H >= 480 && past.length > 1;
    const results = high ? Column(M.fillMaxWidth().padding({ horizontal: E, bottom: 16 }), { verticalArrangement: Arrangement.spacedBy(8) }, say("Zuletzt", 15, SemiBold, K.ink),
      Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.spacedBy(8) }, ...past.slice(0, W < 330 ? 2 : 3).map(m => Column(M.weight(1).background(K.box, RoundedCornerShape(16)).padding(12), { verticalArrangement: Arrangement.spacedBy(4) },
        say(m.score.join(":"), 20, Bold, K.ink), say(m.foe, 13, Normal, K.soft))))) : null;
    return root(Column(M.fillMaxSize().padding({ top: E }),
      Row(M.fillMaxWidth().padding({ horizontal: E }), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) }, head(w - s - 12, M.weight(1)), ball(s)),
      Spacer(M.height(16)), results,
      Column(M.weight(1).fillMaxWidth().background(K.box).padding({ start: E, end: E, top: 14, bottom: 8 }),
        Row(M.fillMaxWidth(), { verticalAlignment: middle }, say("Danach", 15, SemiBold, K.ink, M.weight(1)), refresh), Spacer(M.height(4)), rows(H - E - Math.max(headH(w - s - 12), s) - 16 - 46 - (high ? 116 : 0), w))));
  },
};
