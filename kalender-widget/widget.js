// Today's events from the person's main Google calendar, then the next 30 days. It only reads.
const LANG = "de-DE", AHEAD = 30, LINK = "https://www.google.com/";
const M = Modifier, P = ColorProvider, { Normal, SemiBold, Bold } = FontWeight, middle = Alignment.CenterVertically;
const K = { ground: P("#161616", "#0E0E0E"), ink: P("#FFFFFF", "#FFFFFF"), soft: P("#B8B8B8", "#B0B0B0"), later: P("#5A5A5A", "#4E4E4E"), accent: P("#F5EEDC", "#F5EEDC"), onAccent: P("#161616", "#161616") };

const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...more });
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));
// A day is a whole number: the days since 1970, so that days add with no hours and no zone.
const DAY = 86400000;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => { const p = {}; for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(when))) p[type] = +value; return Date.UTC(p.year, p.month - 1, p.day) / DAY; };
const sayDay = (day, options) => formatOf(LANG, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const weekday = day => sayDay(day, { weekday: "short" }).replace(".", "");
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });
const iso = day => new Date(day * DAY).toISOString().slice(0, 10) + "T00:00:00";

// One event: whole days as numbers (last: the last day that it covers), a time as ms.
const trim = (e, zone) => {
  const all = !!e.start?.date, from = all ? Date.parse(e.start.date) : Date.parse(e.start?.dateTime), to = all ? Date.parse(e.end?.date ?? e.start.date) : Date.parse(e.end?.dateTime ?? e.start?.dateTime);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  const first = all ? from / DAY : dayOf(from, zone), last = Math.max(first, all ? to / DAY - 1 : dayOf(Math.max(from, to - 1), zone));
  return { id: String(e.id), title: typeof e.summary === "string" && e.summary.trim() ? e.summary.trim() : "Ohne Titel", first, last, from: all ? null : from, to: all ? null : to, url: typeof e.htmlLink === "string" && e.htmlLink.startsWith(LINK) ? e.htmlLink : null };
};
const isOver = (e, now, today) => e.last < today || e.to !== null && e.to <= now;

widget = {
  initialState: { events: null },
  refreshMinutes: 30,
  leftOut: { small: ["refresh"] }, // the phone loads by itself, small keeps the room for the events
  async load(ctx) {
    const today = dayOf(ctx.now, ctx.timeZone);
    const { data, text } = await connector.call("list_events", { startTime: iso(today), endTime: iso(today + AHEAD), orderBy: "startTime", pageSize: 60 });
    const seen = data ?? (text ? JSON.parse(text) : null);
    // Google leaves "events" out when there are none. Any other shape is a failure, never "free".
    const list = Array.isArray(seen?.events) ? seen.events : seen && typeof seen === "object" && !("events" in seen) && !seen.nextPageToken && ("timeZone" in seen || !Object.keys(seen).length) ? [] : null;
    if (!list) throw new Error("list_events gave another shape");
    ctx.state.events = list.filter(e => e?.id && e.status !== "cancelled" && !(e.attendees ?? []).some(a => a?.self && a.responseStatus === "declined")).map(e => trim(e, ctx.timeZone)).filter(Boolean)
      .sort((a, b) => a.first - b.first || (a.from ?? 0) - (b.from ?? 0)).slice(0, 60);
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  timeline(ctx) { // a new day at midnight, and an event leaves when it ends
    const ends = (ctx.state.events ?? []).map(e => e.to).filter(at => at > ctx.now && at < ctx.now + 2 * DAY).slice(0, 12);
    return [...midnights(ctx.now), ...ends.map(at => ({ at, state: {} }))].sort((a, b) => a.at - b.at);
  },
  render(ctx) {
    const W = ctx.width, H = ctx.height, size = ctx.size, flat = H < 160, wide = size === "wide", E = W < 150 || flat || wide && W < 300 ? 16 : 20, w = W - 2 * E, zone = ctx.timeZone, today = dayOf(ctx.now, zone);
    const all = ctx.state.events, open = (all ?? []).filter(e => !isOver(e, ctx.now, today)), now = open.filter(e => e.first <= today), some = (all ?? []).some(e => e.first <= today && e.last >= today);
    const root = child => Surface({ color: K.ground, contentColor: K.ink }, child);
    const refresh = IconButton(M.size(20).requiredSize(32), { onClick: action("refresh") }, Icon("arrowClockwise", M.size(20), { tint: K.soft, contentDescription: "Aktualisieren" }));

    // The leaf: today's weekday over its number.
    const leaf = s => Column(M.size(s).background(K.accent, RoundedCornerShape(s > 60 ? 16 : 12)), { horizontalAlignment: Alignment.CenterHorizontally, verticalArrangement: Arrangement.Center }, say(weekday(today), s > 60 ? 15 : 13, SemiBold, K.onAccent), say(sayDay(today, { day: "numeric" }).replace(".", ""), s > 60 ? 34 : 20, Bold, K.onAccent), s > 96 ? say(sayDay(today, { month: "long" }), 13, Normal, K.onAccent) : null);
    const word = room => !all ? (ctx.loadError ? (room < 110 ? "offline" : "Gerade nicht da") : "lädt") : now.length ? (room < 66 ? null : now.length + (now.length === 1 ? " Termin" : " Termine")) : room < 110 ? "frei" : some ? "Nichts mehr" : "Keine Termine";
    const words = (room, m = M) => Column(m, { verticalArrangement: Arrangement.spacedBy(4) }, say("Heute", room < 110 ? 15 : 17, Bold, K.ink), word(room) ? say(word(room), room < 110 ? 13 : 15, Normal, K.soft) : null);

    const time = at => formatOf(LANG, { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(at);
    const date = (day, narrow) => day === today + 1 ? "Morgen" : (narrow ? "" : weekday(day) + ", ") + sayDay(day, { day: "numeric", month: "numeric" });
    const meta = (e, room) => {
      const tight = room < 130;
      if (e.first <= today) return e.from !== null && e.first === today ? (e.last === today && !tight ? time(e.from) + " – " + time(e.to) : time(e.from)) : e.last > today ? "bis " + date(e.last, tight) : e.from !== null ? "bis " + time(e.to) : "Ganztägig";
      return e.last > e.first && room < 150 ? "ab " + date(e.first, true).replace("Morgen", "morgen") : e.last > e.first ? date(e.first, room < 170) + " – " + date(e.last, room < 170) : date(e.first, tight) + (e.from !== null ? " · " + time(e.from) : "");
    };
    const row = (k, room) => e => Row(M.fillMaxWidth().fillParentMaxHeight(1 / k).clickable(openUrl(e.url)), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(room < 130 ? 8 : 12) },
      Box(M.size(6, 34).background(e.first <= today ? K.accent : K.later, CircleShape)),
      Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) }, say(e.title, 15, SemiBold, K.ink, M, { maxLines: 2, lineHeight: 19 }), say(meta(e, room), 13, Normal, e.first <= today ? K.accent : K.soft)));
    const pitchOf = room => (open.some(e => e.title.length * 7.8 > room - 20) ? 68 : 50);
    const rows = (room, h, m) => open.length ? LazyColumn(m, items(open, { key: e => e.id }, row(Math.min(Math.max(open.length, 2), fits(h, pitchOf(room), ctx)), room)))
      : Column(m, { verticalArrangement: Arrangement.Center }, say(all ? "Nichts geplant" : ctx.loadError ? "Kein Kalender" : "Termine laden", room < 130 ? 13 : 15, SemiBold, K.ink), all && room >= 170 ? say("in den nächsten 30 Tagen", 13, Normal, K.soft, M.padding({ top: 4 })) : null);

    if (flat) return root(Row(M.fillMaxSize().padding({ horizontal: E, vertical: 12 }), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) }, leaf(56), rows(w - 100, H - 24, M.weight(1).fillMaxHeight()), refresh));
    if (wide) {
      const s = Math.round(Math.min(H - 2 * E, W * 0.29)), room = w - s - 16;
      return root(Row(M.fillMaxSize().padding({ horizontal: E }), { horizontalArrangement: Arrangement.spacedBy(16) }, Box(M.padding({ top: E }), leaf(s)),
        Column(M.weight(1).fillMaxHeight().padding({ top: E, bottom: 8 }), Row(M.fillMaxWidth(), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(8) }, say("Heute", 15, Bold, K.ink), say(word(room - 80) ?? "", 15, Normal, K.soft, M.weight(1)), refresh),
          Spacer(M.height(4)), rows(room, H - E - 32, M.weight(1).fillMaxWidth()))));
    }
    if (size === "small") { const s = w < 125 ? 40 : 56;
      return root(Column(M.fillMaxSize().padding({ horizontal: E, top: E, bottom: 8 }), Row(M.fillMaxWidth(), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(10) }, leaf(s), words(w - s - 10, M.weight(1))), Spacer(M.height(8)), rows(w, H - E - s - 16, M.weight(1).fillMaxWidth()))); }

    // The next 7 days, each with a dot when something is on.
    const strip = Row(M.fillMaxWidth(), ...Array.from({ length: 7 }, (_, i) => today + i).map(day => { const busy = open.some(e => e.first <= day && e.last >= day);
      return Column(M.weight(1).semantics({ contentDescription: busy ? "belegt" : "frei" }), { horizontalAlignment: Alignment.CenterHorizontally, verticalArrangement: Arrangement.spacedBy(6) }, say(weekday(day), 13, Normal, K.soft), say(sayDay(day, { day: "numeric" }).replace(".", ""), 15, day === today ? Bold : Normal, K.ink), Box(M.size(8).background(busy ? K.accent : K.later, CircleShape))); }));
    const strips = all && size === "large" && H >= 380, tall = size === "tall", s = tall ? Math.min(84, w - 32) : 84, headH = tall ? s + 12 + 44 * ctx.fontScale : 84, h = H - E - headH - 12 - 8 - (strips ? 72 * ctx.fontScale : 0);
    return root(Column(M.fillMaxSize().padding({ horizontal: E, top: E, bottom: 8 }),
      tall ? [Row(M.fillMaxWidth(), leaf(s), Spacer(M.weight(1)), refresh), Spacer(M.height(12)), words(w)]
        : Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.spacedBy(16) }, leaf(s), words(w - s - 52, M.weight(1).align(middle)), refresh),
      strips ? [Spacer(M.height(16)), strip] : null, Spacer(M.height(12)), rows(w, h, M.weight(1).fillMaxWidth())));
  },
};
