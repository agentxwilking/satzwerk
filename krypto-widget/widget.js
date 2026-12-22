// Five coins in euro, with their change over 24 hours. Data: CoinGecko, public, no key.
const COINS = [["bitcoin", "BTC", "Bitcoin"], ["ripple", "XRP", "XRP"], ["solana", "SOL", "Solana"], ["ondo-finance", "ONDO", "Ondo"], ["kaspa", "KAS", "Kaspa"]];
const API = "https://api.coingecko.com/api/v3/coins/markets?vs_currency=eur&ids=" + COINS.map(c => c[0]).join(",") + "&sparkline=true";
const LANG = "de-DE", M = Modifier, P = ColorProvider, { Normal, SemiBold, Bold } = FontWeight, middle = Alignment.CenterVertically;
const K = { ground: P("#161616", "#0E0E0E"), ink: P("#FFFFFF", "#FFFFFF"), soft: P("#B8B8B8", "#B0B0B0"), up: P("#63D45A", "#63D45A"), down: P("#FF6B66", "#FF6B66") };

const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, fontFeatureSettings: "tnum", ...more });
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));
const euro = v => (v >= 1000 ? Math.round(v).toLocaleString(LANG) : v >= 1 ? v.toLocaleString(LANG, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v.toLocaleString(LANG, { maximumSignificantDigits: 4 })) + " €";
const percent = v => Math.abs(v).toLocaleString(LANG, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " %";
const tone = c => (c.day >= 0 ? K.up : K.down);
const arrow = (c, s = 9) => Canvas(M.size(s).semantics({ contentDescription: c.day >= 0 ? "gestiegen" : "gefallen" }), { viewport: [10, 10] }, d => d.drawPath({ path: Path(c.day >= 0 ? "M5 1L10 9L0 9Z" : "M5 9L10 1L0 1Z"), color: tone(c) }));
const change = (c, size) => Row({ verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(4) }, arrow(c), say(percent(c.day), size, SemiBold, tone(c)));
// The last 24 hours as a line, its low at the foot and its high at the top.
const curve = (c, m, width = 2) => {
  const lo = Math.min(...c.hours), hi = Math.max(...c.hours), n = c.hours.length - 1;
  const path = c.hours.map((v, i) => (i ? "L" : "M") + (1 + 98 * i / n).toFixed(1) + " " + (36 - 32 * (v - lo) / (hi - lo || 1)).toFixed(1)).join("");
  return Canvas(m.semantics({ contentDescription: c.sym + ", 24 Stunden" }), { viewport: [100, 40], contentScale: ContentScale.FillBounds }, d => d.drawPath({ path: Path(path), color: tone(c), style: Stroke({ width, cap: StrokeCap.Round, join: StrokeJoin.Round }) }));
};

widget = {
  initialState: { coins: null, at: 0 },
  refreshMinutes: 15,
  leftOut: { small: ["refresh"] }, // the phone loads by itself, small keeps the room for the coins
  async load(ctx) {
    const r = await fetch(API);
    if (!r.ok) throw new Error("status " + r.status);
    const list = await r.json();
    if (!Array.isArray(list)) throw new Error("no list");
    const coins = COINS.map(([id, sym, name]) => {
      const c = list.find(x => x.id === id);
      if (!(c?.current_price > 0)) return null;
      const hours = (c.sparkline_in_7d?.price ?? []).slice(-25).map(v => +v.toPrecision(6)); // in dollars whatever vs_currency says: for the shape of the line alone
      return { id, sym, name, price: c.current_price, day: c.price_change_percentage_24h ?? 0, high: c.high_24h, low: c.low_24h, hours: hours.length > 2 ? hours : null };
    }).filter(Boolean);
    if (!coins.length) throw new Error("no coins");
    ctx.state.coins = coins;
    ctx.state.at = ctx.now;
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  render(ctx) {
    const W = ctx.width, H = ctx.height, size = ctx.size, flat = H < 160, E = W < 150 || flat ? 16 : 20, w = W - 2 * E, coins = ctx.state.coins;
    const root = child => Surface({ color: K.ground, contentColor: K.ink }, child);
    const old = coins && ctx.now - ctx.state.at > 30 * 60000 ? "Stand " + new Intl.DateTimeFormat(LANG, { timeZone: ctx.timeZone, hour: "2-digit", minute: "2-digit" }).format(ctx.state.at) : null;
    const refresh = IconButton(M.size(20).requiredSize(32), { onClick: action("refresh") }, Icon("arrowClockwise", M.size(20), { tint: K.soft, contentDescription: "Aktualisieren" }));
    const title = Row(M.fillMaxWidth(), { verticalAlignment: middle }, say(w < 125 ? "Krypto" : old && w < 200 ? old : "Krypto · " + (old ?? "24 h"), 15, SemiBold, K.ink, M.weight(1)), refresh);
    if (!coins) return root(Column(M.fillMaxSize().padding(E), size === "small" ? say("Krypto", 15, SemiBold, K.ink) : title, Spacer(M.weight(1)), say(ctx.loadError ? "Keine Kurse" : "Kurse laden", W < 150 ? 15 : 20, Bold, K.ink), Spacer(M.height(4)), say("BTC · SOL · KAS", 13, Normal, K.soft), Spacer(M.weight(1))));

    const link = c => openUrl("https://www.coingecko.com/en/coins/" + c.id);
    const line = k => c => Row(M.fillMaxWidth().fillParentMaxHeight(1 / k).clickable(link(c)), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(w < 200 ? 5 : 8) },
      w >= 260 ? [say(c.sym, 15, Normal, K.soft, M.width(50)), c.hours && w >= 290 ? curve(c, M.weight(1).height(18)) : Spacer(M.weight(1)), Box(M.width(76), { contentAlignment: Alignment.CenterEnd }, change(c, 13)), say(euro(c.price), 15, Bold, K.ink, M.width(86), { textAlign: TextAlign.End })]
        : w >= 200 ? [say(c.sym, 13, Normal, K.soft, M.weight(1)), Box(M.width(70), { contentAlignment: Alignment.CenterEnd }, change(c, 13)), say(euro(c.price), 13, Bold, K.ink, M.width(74), { textAlign: TextAlign.End })]
          : [say(c.sym, 13, Normal, K.soft, M.weight(1)), w < 125 ? null : arrow(c), say(euro(c.price), w < 125 ? 13 : 15, Bold, w < 125 ? tone(c) : K.ink, w < 125 ? M : M.width(76), { textAlign: TextAlign.End })]);
    const stacked = k => c => Row(M.fillMaxWidth().fillParentMaxHeight(1 / k).clickable(link(c)), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) },
      w < 125 ? Column({ verticalArrangement: Arrangement.spacedBy(4) }, Row({ verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(6) }, say(c.sym, 13, Normal, K.soft), arrow(c), say(percent(c.day).replace(" %", "%"), 13, SemiBold, tone(c))), say(euro(c.price), 15, Bold, K.ink))
        : w < 200 ? [Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) }, say(c.sym, 15, Normal, K.soft), change(c, 13)), say(euro(c.price), 15, Bold, K.ink)]
          : [Column(M.width(58), { verticalArrangement: Arrangement.spacedBy(4) }, say(c.name, 15, Normal, K.ink), c.name === c.sym ? null : say(c.sym, 13, Normal, K.soft)), c.hours ? curve(c, M.weight(1).height(30)) : Spacer(M.weight(1)),
            Column(M.width(86), { verticalArrangement: Arrangement.spacedBy(4), horizontalAlignment: Alignment.End }, say(euro(c.price), 15, Bold, K.ink), change(c, 13))]);
    const rows = (list, room, pitch, row, m = M.weight(1).fillMaxWidth()) => LazyColumn(m, items(list, { key: c => c.id }, row(Math.min(list.length, fits(room, pitch, ctx)))));

    if (size === "small") return root(Column(M.fillMaxSize().padding({ horizontal: E, vertical: 10 }), rows(coins, H - 20, 34, line)));
    if (flat) return root(Row(M.fillMaxSize().padding({ horizontal: E, vertical: 10 }), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) },
      rows(coins, H - 20, 34, k => c => Row(M.fillMaxWidth().fillParentMaxHeight(1 / k).clickable(link(c)), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(8) }, say(c.sym, 13, Normal, K.soft, M.weight(1)), change(c, 13), say(euro(c.price), 13, Bold, K.ink, M.width(74), { textAlign: TextAlign.End })), M.weight(1).fillMaxHeight()), refresh));
    const top = coins[0], high = H >= (size === "large" ? 380 : 480) && top.hours;
    // A high cell leads with the first coin: its price, its day as a large line, its low and high.
    const lead = high ? Column(M.fillMaxWidth().weight(1).clickable(link(top)).padding({ top: 8, bottom: 4 }),
      Row(M.fillMaxWidth(), { verticalAlignment: middle }, say(w < 125 ? top.sym : top.name, 15, Normal, K.soft, M.weight(1)), w < 125 ? arrow(top) : change(top, 15)), Spacer(M.height(4)), say(euro(top.price), w < 125 ? 20 : 28, Bold, K.ink), Spacer(M.height(12)),
      curve(top, M.weight(1).fillMaxWidth(), 3), Spacer(M.height(8)),
      w < 200 ? null : Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.SpaceBetween }, say("Tief " + euro(top.low), 13, Normal, K.soft), say("Hoch " + euro(top.high), 13, Normal, K.soft))) : null;
    const list = high ? coins.slice(1) : coins, room = H - E - 20 - 8 - 8, listH = Math.max(list.length * (H < 480 ? 50 : 54) * Math.min(ctx.fontScale, 1.2), high ? room * 0.5 : 0);
    return root(Column(M.fillMaxSize().padding({ start: E, end: E, top: E, bottom: 8 }), title, lead, Spacer(M.height(8)),
      size === "wide" ? rows(list, room, 34, line) : rows(list, high ? listH : room, high ? 44 : 48, stacked, high ? M.fillMaxWidth().height(listH) : undefined)));
  },
};
