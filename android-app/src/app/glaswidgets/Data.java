package app.glaswidgets;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract.Attendees;
import android.provider.CalendarContract.Calendars;
import android.provider.CalendarContract.Instances;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Prices, matches and events. The web's answers are kept, so that a widget has something to show offline. */
final class Data {
    static final String[][] COINS = {{"bitcoin", "BTC"}, {"solana", "SOL"}, {"ondo-finance", "ONDO"}, {"kaspa", "KAS"}};
    static final int SCHALKE = 9;
    static final long MATCH_MS = 115 * 60_000L;
    private static final long MATCHES_MAX_AGE = 6 * 3_600_000L;
    // The women's and youth sides share the club's id.
    private static final Pattern OTHER_TEAMS = Pattern.compile("frauen|junior|\\bu ?\\d\\d\\b", Pattern.CASE_INSENSITIVE);

    record Coin(String symbol, double price, double change) {}
    record Match(String title, String rival, long at) {}
    record Event(String title, LocalDate first, LocalDate last, long begin, long end, boolean allDay) {}

    private Data() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("widgets", Context.MODE_PRIVATE);
    }

    /** Loads prices, and matches when they are old. A failure keeps what was there. */
    static void refresh(Context c, boolean force) {
        long now = System.currentTimeMillis();
        StringBuilder ids = new StringBuilder();
        for (String[] coin : COINS) ids.append(ids.length() == 0 ? "" : ",").append(coin[0]);
        load(c, "coins", "https://api.coingecko.com/api/v3/simple/price?vs_currencies=eur&include_24hr_change=true&ids=" + ids, now);
        if (force || now - prefs(c).getLong("matches_at", 0) > MATCHES_MAX_AGE) {
            load(c, "matches", "https://api.openligadb.de/getmatchesbyteamid/" + SCHALKE + "/0/14", now);
        }
    }

    private static void load(Context c, String key, String url, long now) {
        try {
            String body = get(url);
            // Parse before saving: a broken answer must not replace a good one.
            if (key.equals("coins") ? parseCoins(body).isEmpty() : parseMatches(body, now) == null) return;
            prefs(c).edit().putString(key, body).putLong(key + "_at", now).apply();
        } catch (IOException | JSONException | RuntimeException e) { // also a date in a form unknown here
            android.util.Log.w("GlasWidgets", key + " not loaded", e);
        }
    }

    private static String get(String url) throws IOException {
        HttpURLConnection http = (HttpURLConnection) new URL(url).openConnection();
        http.setConnectTimeout(10_000);
        http.setReadTimeout(10_000);
        http.setRequestProperty("User-Agent", "GlasWidgets/1.0 (Android)");
        try {
            if (http.getResponseCode() != 200) throw new IOException("status " + http.getResponseCode());
            try (InputStream in = http.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
                return new String(out.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally {
            http.disconnect();
        }
    }

    static List<Coin> coins(Context c) {
        try {
            return parseCoins(prefs(c).getString("coins", "{}"));
        } catch (JSONException e) {
            return List.of();
        }
    }

    static List<Coin> parseCoins(String body) throws JSONException {
        JSONObject all = new JSONObject(body);
        List<Coin> coins = new ArrayList<>();
        for (String[] coin : COINS) {
            JSONObject one = all.optJSONObject(coin[0]);
            double price = one == null ? 0 : one.optDouble("eur", 0);
            if (price > 0) coins.add(new Coin(coin[1], price, one.optDouble("eur_24h_change", 0)));
        }
        return coins;
    }

    static List<Match> matches(Context c, long now) {
        try {
            return parseMatches(prefs(c).getString("matches", "[]"), now);
        } catch (JSONException e) {
            return List.of();
        }
    }

    /** The matches to come and the one under way, the home side first. */
    static List<Match> parseMatches(String body, long now) throws JSONException {
        JSONArray all = new JSONArray(body);
        List<Match> matches = new ArrayList<>();
        for (int i = 0; i < all.length(); i++) {
            JSONObject m = all.getJSONObject(i);
            if (m.optBoolean("matchIsFinished") || OTHER_TEAMS.matcher(m.optString("leagueName") + " " + m.optString("leagueShortcut")).find()) continue;
            long at = Instant.parse(m.getString("matchDateTimeUTC")).toEpochMilli();
            if (at + MATCH_MS <= now) continue;
            JSONObject home = m.getJSONObject("team1"), away = m.getJSONObject("team2");
            boolean atHome = home.getInt("teamId") == SCHALKE;
            String rival = name(atHome ? away : home);
            matches.add(new Match(atHome ? "S04 – " + rival : rival + " – S04", rival, at));
        }
        matches.sort((a, b) -> Long.compare(a.at(), b.at()));
        return matches;
    }

    private static String name(JSONObject team) {
        String shortName = team.isNull("shortName") ? "" : team.optString("shortName");
        return shortName.isEmpty() ? team.optString("teamName") : shortName;
    }

    static boolean mayReadCalendar(Context c) {
        return c.checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED;
    }

    /** Events of the person's own calendars from now on, for 30 days. Subscribed ones (holidays, fixtures) stay out. */
    static List<Event> events(Context c, long now, ZoneId zone) {
        List<Event> events = new ArrayList<>();
        LocalDate today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate();
        Uri.Builder uri = Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(uri, today.minusDays(1).atStartOfDay(zone).toInstant().toEpochMilli());
        ContentUris.appendId(uri, today.plusDays(30).atStartOfDay(zone).toInstant().toEpochMilli());
        String[] columns = {Instances.TITLE, Instances.BEGIN, Instances.END, Instances.ALL_DAY, Instances.SELF_ATTENDEE_STATUS};
        String own = ownCalendars(c);
        try (Cursor q = c.getContentResolver().query(uri.build(), columns, Instances.VISIBLE + "=1" + (own.isEmpty() ? "" : " AND " + Instances.CALENDAR_ID + " IN (" + own + ")"), null, Instances.BEGIN + " ASC")) {
            while (q != null && q.moveToNext()) {
                if (q.getInt(4) == Attendees.ATTENDEE_STATUS_DECLINED) continue;
                Event e = event(q.getString(0), q.getLong(1), q.getLong(2), q.getInt(3) == 1, zone);
                if (e.allDay() ? !e.last().isBefore(today) : e.end() > now) events.add(e);
            }
        }
        events.sort((a, b) -> !a.first().equals(b.first()) ? a.first().compareTo(b.first()) : a.allDay() != b.allDay() ? (a.allDay() ? -1 : 1) : Long.compare(a.begin(), b.begin()));
        return events;
    }

    /** The ids of each account's main calendar: the one that the account itself owns. Empty when there is none. */
    private static String ownCalendars(Context c) {
        StringBuilder ids = new StringBuilder();
        try (Cursor q = c.getContentResolver().query(Calendars.CONTENT_URI, new String[] {Calendars._ID, Calendars.ACCOUNT_NAME, Calendars.OWNER_ACCOUNT}, null, null, null)) {
            while (q != null && q.moveToNext()) {
                if (q.getString(1) != null && q.getString(1).equalsIgnoreCase(q.getString(2))) ids.append(ids.length() == 0 ? "" : ",").append(q.getLong(0));
            }
        }
        return ids.toString();
    }

    /** The calendar keeps whole days as midnight in UTC, with the day after as their end. */
    static Event event(String title, long begin, long end, boolean allDay, ZoneId zone) {
        ZoneId z = allDay ? ZoneOffset.UTC : zone;
        LocalDate first = Instant.ofEpochMilli(begin).atZone(z).toLocalDate(), last = Instant.ofEpochMilli(Math.max(begin, end - 1)).atZone(z).toLocalDate();
        return new Event(title == null || title.isBlank() ? "Ohne Titel" : title.trim(), first, last, begin, end, allDay);
    }
}
