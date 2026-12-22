package app.glaswidgets;

import android.Manifest;
import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;

/** The settings: how dark the glass is, leave to read the calendar, and a button that places each widget. */
public final class MainActivity extends Activity {
    private LinearLayout list;
    private Button calendar;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        RefreshJob.schedule(this);
        int pad = Math.round(20 * getResources().getDisplayMetrics().density);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(pad, pad, pad, pad);

        TextView label = text("", 18);
        SeekBar bar = new SeekBar(this);
        bar.setMax(100);
        bar.setPadding(pad, pad / 2, pad, pad);
        bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar b, int value, boolean byPerson) {
                label.setText("Abdunklung: " + value + " %" + (value == 0 ? " (ganz durchsichtig)" : ""));
            }
            @Override public void onStartTrackingTouch(SeekBar b) {}
            @Override public void onStopTrackingTouch(SeekBar b) {
                Data.prefs(MainActivity.this).edit().putInt("opacity", b.getProgress()).apply();
                Widgets.showAll(MainActivity.this);
            }
        });
        label.setText("Abdunklung: 0 % (ganz durchsichtig)");
        bar.setProgress(Data.prefs(this).getInt("opacity", Widgets.DEFAULT_OPACITY));
        list.addView(bar);

        text("Auf den Startbildschirm legen", 18);
        place("Krypto", Widgets.Crypto.class);
        place("Schalke", Widgets.Schalke.class);
        place("Termine", Widgets.Termine.class);
        calendar = button("Kalender erlauben", () -> {
            if (Data.prefs(this).getBoolean("asked", false) && !shouldShowRequestPermissionRationale(Manifest.permission.READ_CALENDAR)) {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
            } else {
                Data.prefs(this).edit().putBoolean("asked", true).apply();
                requestPermissions(new String[] {Manifest.permission.READ_CALENDAR}, 1);
            }
        });
        text("Kurse: CoinGecko. Spiele: OpenLigaDB. Deine Termine bleiben auf dem Handy.", 14);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(list);
        setContentView(scroll);
    }

    @Override protected void onResume() {
        super.onResume();
        calendar.setEnabled(!Data.mayReadCalendar(this));
        calendar.setText(Data.mayReadCalendar(this) ? "Kalender ist erlaubt" : "Kalender erlauben");
        new Thread(() -> {
            Data.refresh(getApplicationContext(), false);
            Widgets.showAll(getApplicationContext());
        }).start();
    }

    private TextView text(String words, int size) {
        TextView view = new TextView(this);
        view.setText(words);
        view.setTextSize(size);
        view.setPadding(0, list.getPaddingTop(), 0, list.getPaddingTop() / 2);
        list.addView(view);
        return view;
    }

    private Button button(String words, Runnable tap) {
        Button button = new Button(this);
        button.setText(words);
        button.setAllCaps(false);
        button.setOnClickListener(v -> tap.run());
        list.addView(button);
        return button;
    }

    private void place(String words, Class<?> widget) {
        button(words, () -> getSystemService(AppWidgetManager.class).requestPinAppWidget(new ComponentName(this, widget), null, null));
    }
}
