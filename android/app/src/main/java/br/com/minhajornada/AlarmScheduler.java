package br.com.minhajornada;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public final class AlarmScheduler {
    public static final String PREFS = "minha_jornada_alarm";
    public static final String KEY_NOTIFICATION = "notification_at";
    public static final String KEY_ALARM = "alarm_at";
    private static final int REQUEST_NOTIFICATION = 7415;
    private static final int REQUEST_ALARM = 7412;
    private AlarmScheduler() {}

    private static PendingIntent eventIntent(Context context, String event, int requestCode) {
        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction("br.com.minhajornada." + event);
        intent.putExtra("event", event);
        return PendingIntent.getBroadcast(context, requestCode, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent showIntent(Context context) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction("SHOW_JOURNEY_ALARM");
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 7413, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    public static boolean canSchedule(Context context) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return manager != null && manager.canScheduleExactAlarms();
    }

    public static boolean scheduleBoth(Context context, long notificationAt, long alarmAt) {
        if (alarmAt <= System.currentTimeMillis() ||
            (notificationAt > 0L && alarmAt <= notificationAt) || !canSchedule(context)) return false;
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return false;
        if (notificationAt > System.currentTimeMillis()) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, notificationAt,
                eventIntent(context, "NOTIFICATION", REQUEST_NOTIFICATION));
        } else {
            manager.cancel(eventIntent(context, "NOTIFICATION", REQUEST_NOTIFICATION));
        }
        manager.setAlarmClock(new AlarmManager.AlarmClockInfo(alarmAt, showIntent(context)),
            eventIntent(context, "ALARM", REQUEST_ALARM));
        return true;
    }

    public static void cancelBoth(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager != null) {
            manager.cancel(eventIntent(context, "NOTIFICATION", REQUEST_NOTIFICATION));
            manager.cancel(eventIntent(context, "ALARM", REQUEST_ALARM));
        }
    }

    public static void restore(Context context) {
        android.content.SharedPreferences prefs =
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long notificationAt = prefs.getLong(KEY_NOTIFICATION, 0L);
        long alarmAt = prefs.getLong(KEY_ALARM, 0L);
        if (alarmAt > System.currentTimeMillis() &&
            (notificationAt <= 0L || alarmAt > notificationAt) && canSchedule(context)) {
            try { scheduleBoth(context, notificationAt, alarmAt); }
            catch (SecurityException ignored) { }
        }
    }
}
