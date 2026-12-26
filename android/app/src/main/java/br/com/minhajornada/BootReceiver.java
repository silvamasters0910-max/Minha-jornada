package br.com.minhajornada;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.SharedPreferences;

public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        SharedPreferences prefs = context.getSharedPreferences("minha_jornada_alarm", Context.MODE_PRIVATE);
        long at = prefs.getLong("at", 0L);
        if (at <= System.currentTimeMillis()) return;
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        Intent fire = new Intent(context, AlarmReceiver.class);
        fire.setAction("FIRE_ALARM");
        PendingIntent pending = PendingIntent.getBroadcast(context, 7412, fire,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            manager.setAlarmClock(new AlarmManager.AlarmClockInfo(at, pending), pending);
        } catch (SecurityException ignored) { }
    }
}
