package br.com.minhajornada;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public final class AlarmScheduler {
    private AlarmScheduler() {}

    private static PendingIntent fireIntent(Context context) {
        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction("FIRE_ALARM");
        return PendingIntent.getBroadcast(context, 7412, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent showIntent(Context context) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction("SHOW_ALARM");
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 7413, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    public static boolean canSchedule(Context context) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return manager != null && manager.canScheduleExactAlarms();
    }

    public static boolean schedule(Context context, long at) {
        if (at <= System.currentTimeMillis() || !canSchedule(context)) return false;
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return false;
        manager.setAlarmClock(
            new AlarmManager.AlarmClockInfo(at, showIntent(context)),
            fireIntent(context)
        );
        return true;
    }

    public static void cancel(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager != null) manager.cancel(fireIntent(context));
    }
}
