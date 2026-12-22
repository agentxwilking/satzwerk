package app.glaswidgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.CalendarContract;
import android.view.View;
import android.widget.RemoteViews;
import java.math.BigDecimal;
import java.math.MathContext;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

/** The three widgets. Each is drawn anew for the size that the person gave it. */
public final class Widgets {
    static final String REFRESH = "app.glaswidgets.REFRESH";
    static final int DEFAULT_OPACITY = 40;
    private static final Locale DE = Locale.GERMANY;
    private static final int UP = 0xFF8DF084, DOWN = 0xFFFFA6A1;
    private static final int PADDING = 16, PRICE_ROW = 17, TEXT_ROW = 38, HEAD = 22;

    private Widgets() {}

    abstract static class Base extends AppWidgetProvider {
        /** w and h: the widget's size in dp. */
        abstract RemoteViews draw(Context c, int w, int h, long now, ZoneId zone);

        @Override public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
            RefreshJob.schedule(c);
            for (int id : ids) show(c, manager, id);
            loadThenShow(c, false);
        }

        @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager manager, int id, Bundle options) {
            show(c, manager, id);
        }

        @Override public void onReceive(Context c, Intent intent) {
            if (REFRESH.equals(intent.getAction())) loadThenShow(c, true);
            else super.onReceive(c, intent);
        }

        private void loadThenShow(Context c, boolean force) {
            PendingResult result = goAsync();
            Context app = c.getApplicationContext();
            new Thread(() -> {
                try {
                    Data.refresh(app, force);
                    showAll(app);
                } finally {
                    if (result != null) result.finish();
                }
            }).start();
        }

        void show(Context c, AppWidgetManager manager, int id) {
            Bundle o = manager.getAppWidgetOptions(id);
            // Upright, a launcher gives the least width and the greatest height.
            int w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 160), h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 110);
            manager.updateAppWidget(id, draw(c, w <= 0 ? 160 : w, h <= 0 ? 110 : h, System.currentTimeMillis(), ZoneId.systemDefault()));
        }
    }

    static void showAll(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        for (Base widget : new Base[] {new Crypto(), new Schalke(), new Termine()}) {
            for (int id : manager.getAppWidgetIds(new ComponentName(c, widget.getClass()))) widget.show(c, manager, id);
        }
    }

    private static RemoteViews frame(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setInt(R.id.panel, "setImageAlpha", Data.prefs(c).getInt("opacity", DEFAULT_OPACITY) * 255 / 100);
        v.removeAllViews(R.id.content);
        return v;
    }

    private static RemoteViews lines(Context c, String title, String meta) {
        RemoteViews row = new RemoteViews(c.getPackageName(), R.layout.two_lines);
        row.setTextViewText(R.id.name, title);
        row.setTextViewText(R.id.meta, meta);
        if (meta.isEmpty()) row.setViewVisibility(R.id.meta, View.GONE);
        return row;
    }

    private static RemoteViews head(Context c, String text) {
        RemoteViews head = new RemoteViews(c.getPackageName(), R.layout.head);
        head.setTextViewText(R.id.name, text);
        return head;
    }

    /** How many rows of this height fit, with the person's text size counted in. */
    private static int fit(Context c, int room, int row) {
        return Math.max(1, (int) (room / (row * Math.max(1f, c.getResources().getConfiguration().fontScale))));
    }

    private static PendingIntent refresh(Context c, Class<?> widget) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, widget).setAction(REFRESH), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent open(Context c, Intent intent) {
        return PendingIntent.getActivity(c, 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static String time(long at, ZoneId zone) {
        return DateTimeFormatter.ofPattern("HH:mm", DE).format(Instant.ofEpochMilli(at).atZone(zone));
    }

    static String day(LocalDate day, LocalDate today) {
        if (day.equals(today)) return "Heute";
        if (day.equals(today.plusDays(1))) return "Morgen";
        return DateTimeFormatter.ofPattern("EE", DE).format(day).replace(".", "") + ", " + day.getDayOfMonth() + "." + day.getMonthValue() + ".";
    }

    static String euro(double price) {
        NumberFormat f = NumberFormat.getInstance(DE);
        if (price >= 1000) f.setMaximumFractionDigits(0);
        else if (price >= 1) { f.setMinimumFractionDigits(2); f.setMaximumFractionDigits(2); }
        else { f.setMaximumFractionDigits(10); return f.format(new BigDecimal(price).round(new MathContext(4))) + " €"; }
        return f.format(price) + " €";
    }

    /** Four coins in euro. A tap loads them anew. */
    public static final class Crypto extends Base {
        @Override RemoteViews draw(Context c, int w, int h, long now, ZoneId zone) {
            RemoteViews v = frame(c);
            v.setOnClickPendingIntent(android.R.id.background, refresh(c, Crypto.class));
            List<Data.Coin> coins = Data.coins(c);
            if (coins.isEmpty()) {
                v.addView(R.id.content, lines(c, "Keine Kurse", "Tippen: laden"));
                return v;
            }
            int rows = fit(c, h - PADDING, PRICE_ROW);
            long at = Data.prefs(c).getLong("coins_at", 0);
            if (rows < coins.size() && w >= 270) { // low and broad: two beside each other
                for (int i = 0; i < coins.size() && i / 2 < rows; i += 2) {
                    RemoteViews pair = new RemoteViews(c.getPackageName(), R.layout.pair);
                    for (int k = i; k < Math.min(i + 2, coins.size()); k++) pair.addView(R.id.row, price(c, R.layout.price_cell, coins.get(k), w >= 340, true));
                    v.addView(R.id.content, pair);
                }
                return v;
            }
            if (fit(c, h - PADDING - HEAD, PRICE_ROW + 4) >= coins.size()) v.addView(R.id.content, head(c, now - at > 24 * 3_600_000L ? "Kurse veraltet" : "24 h · " + time(at, zone)));
            for (Data.Coin coin : coins.subList(0, Math.min(rows, coins.size()))) v.addView(R.id.content, price(c, R.layout.price_row, coin, w >= 185, w >= 155));
            return v;
        }

        private static RemoteViews price(Context c, int layout, Data.Coin coin, boolean percent, boolean arrow) {
            RemoteViews row = new RemoteViews(c.getPackageName(), layout);
            boolean up = coin.change() >= 0;
            row.setTextViewText(R.id.name, coin.symbol());
            row.setTextViewText(R.id.change, (up ? "▲" : "▼") + (percent ? String.format(DE, " %.2f %%", Math.abs(coin.change())) : ""));
            row.setTextColor(R.id.change, up ? UP : DOWN);
            row.setTextViewText(R.id.price, euro(coin.price()));
            if (!arrow) { // too narrow: the price itself takes the color
                row.setViewVisibility(R.id.change, View.GONE);
                row.setTextColor(R.id.price, up ? UP : DOWN);
            }
            return row;
        }
    }

    /** Schalke's matches to come. A tap looks the next one up. */
    public static final class Schalke extends Base {
        @Override RemoteViews draw(Context c, int w, int h, long now, ZoneId zone) {
            RemoteViews v = frame(c);
            List<Data.Match> matches = Data.matches(c, now);
            if (matches.isEmpty()) {
                boolean loaded = Data.prefs(c).contains("matches");
                v.addView(R.id.content, lines(c, loaded ? "Spielpause" : "Schalke 04", loaded ? "Termine offen" : "Tippen: laden"));
                v.setOnClickPendingIntent(android.R.id.background, refresh(c, Schalke.class));
                return v;
            }
            LocalDate today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate();
            int rows = fit(c, h - PADDING, TEXT_ROW);
            for (Data.Match m : matches.subList(0, Math.min(rows, matches.size()))) {
                String when = m.at() <= now ? "Läuft seit " + time(m.at(), zone) : day(Instant.ofEpochMilli(m.at()).atZone(zone).toLocalDate(), today) + " · " + time(m.at(), zone);
                v.addView(R.id.content, lines(c, m.title(), when));
            }
            LocalDate day = Instant.ofEpochMilli(matches.get(0).at()).atZone(zone).toLocalDate();
            Uri search = Uri.parse("https://www.google.com/search").buildUpon().appendQueryParameter("q", "Schalke 04 " + matches.get(0).rival() + " " + DateTimeFormatter.ofPattern("d.M.yyyy").format(day)).build();
            v.setOnClickPendingIntent(android.R.id.background, open(c, new Intent(Intent.ACTION_VIEW, search)));
            return v;
        }
    }

    /** The events of today and the days after. A tap opens the calendar. */
    public static final class Termine extends Base {
        @Override RemoteViews draw(Context c, int w, int h, long now, ZoneId zone) {
            RemoteViews v = frame(c);
            if (!Data.mayReadCalendar(c)) {
                v.addView(R.id.content, lines(c, "Termine", "Tippen und erlauben"));
                v.setOnClickPendingIntent(android.R.id.background, open(c, new Intent(c, MainActivity.class)));
                return v;
            }
            fill(c, v, Data.events(c, now, zone), w, h, now, zone);
            Uri.Builder uri = CalendarContract.CONTENT_URI.buildUpon().appendPath("time");
            ContentUris.appendId(uri, now);
            v.setOnClickPendingIntent(android.R.id.background, open(c, new Intent(Intent.ACTION_VIEW, uri.build())));
            return v;
        }

        static void fill(Context c, RemoteViews v, List<Data.Event> events, int w, int h, long now, ZoneId zone) {
            LocalDate today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate();
            boolean free = events.isEmpty() || events.get(0).first().isAfter(today);
            int room = h - PADDING;
            if (room >= HEAD + TEXT_ROW) {
                room -= HEAD;
                v.addView(R.id.content, head(c, DateTimeFormatter.ofPattern("EE", DE).format(today).replace(".", "") + ", " + DateTimeFormatter.ofPattern("d. MMMM", DE).format(today) + (free ? " · frei" : "")));
            }
            if (events.isEmpty()) v.addView(R.id.content, lines(c, "Nichts geplant", "30 Tage frei"));
            for (Data.Event e : events.subList(0, Math.min(fit(c, room, TEXT_ROW), events.size()))) v.addView(R.id.content, lines(c, e.title(), when(e, today, zone, w >= 160)));
        }

        static String when(Data.Event e, LocalDate today, ZoneId zone, boolean withEnd) {
            boolean several = e.last().isAfter(e.first());
            if (!e.first().isAfter(today)) {
                if (e.last().isAfter(today)) return "Heute · bis " + day(e.last(), today);
                return e.allDay() ? "Heute" : e.first().equals(today) ? "Heute · " + time(e.begin(), zone) + (withEnd ? "–" + time(e.end(), zone) : "") : "Heute · bis " + time(e.end(), zone);
            }
            return day(e.first(), today) + (several ? " – " + day(e.last(), today) : e.allDay() ? "" : " · " + time(e.begin(), zone));
        }
    }
}
