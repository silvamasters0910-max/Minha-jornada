package br.com.minhajornada;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.content.ContentValues;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeAlarm")
public class NativeAlarmPlugin extends Plugin {
    // Compatibilidade com a versão web já publicada: ela envia "at" como
    // horário do alarme (10 min antes da saída). O aviso fica 5 min antes
    // desse alarme, portanto 15 min antes da saída prevista.
    @PluginMethod
    public void getStatus(PluginCall call) {
        Context context = getContext();
        JSObject result = new JSObject();
        result.put("exactAlarmPermission", AlarmScheduler.canSchedule(context));
        result.put("notificationsEnabled",
            androidx.core.app.NotificationManagerCompat.from(context).areNotificationsEnabled());
        android.content.SharedPreferences prefs =
            context.getSharedPreferences(AlarmScheduler.PREFS, Context.MODE_PRIVATE);
        result.put("notificationAt", prefs.getLong(AlarmScheduler.KEY_NOTIFICATION, 0L));
        result.put("alarmAt", prefs.getLong(AlarmScheduler.KEY_ALARM, 0L));
        call.resolve(result);
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        long alarmAt = call.getLong("at", 0L);
        long notificationAt = alarmAt - (5L * 60L * 1000L);
        if (notificationAt <= System.currentTimeMillis()) notificationAt = 0L;
        scheduleEvents(call, notificationAt, alarmAt);
    }

    private void scheduleEvents(PluginCall call, long notificationAt, long alarmAt) {
        if (alarmAt <= System.currentTimeMillis() ||
            (notificationAt > 0L && alarmAt <= notificationAt)) {
            call.reject("Horários inválidos ou já ultrapassados.");
            return;
        }
        Context context = getContext();
        context.getSharedPreferences(AlarmScheduler.PREFS, Context.MODE_PRIVATE)
            .edit().putLong(AlarmScheduler.KEY_NOTIFICATION, notificationAt)
            .putLong(AlarmScheduler.KEY_ALARM, alarmAt).apply();
        if (!AlarmScheduler.canSchedule(context)) {
            JSObject result = new JSObject();
            result.put("permissionRequired", true);
            call.resolve(result);
            Intent settings = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:" + context.getPackageName()));
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(settings);
            return;
        }
        try {
            boolean scheduled = AlarmScheduler.scheduleBoth(context, notificationAt, alarmAt);
            JSObject result = new JSObject();
            result.put("scheduled", scheduled);
            result.put("notificationAt", notificationAt);
            result.put("alarmAt", alarmAt);
            call.resolve(result);
        } catch (SecurityException error) {
            call.reject("O Android não autorizou os alarmes exatos.", error);
        }
    }
    @PluginMethod
    public void scheduleBoth(PluginCall call) {
        scheduleEvents(call, call.getLong("notificationAt", 0L),
            call.getLong("alarmAt", 0L));
    }

    @PluginMethod
    public void cancelBoth(PluginCall call) {
        Context context = getContext();
        AlarmScheduler.cancelBoth(context);
        context.getSharedPreferences(AlarmScheduler.PREFS, Context.MODE_PRIVATE)
            .edit().remove(AlarmScheduler.KEY_NOTIFICATION)
            .remove(AlarmScheduler.KEY_ALARM).apply();
        call.resolve();
    }

    // Alias para o método cancel() chamado pela versão web atual.
    @PluginMethod
    public void cancel(PluginCall call) {
        Context context = getContext();
        AlarmScheduler.cancelBoth(context);
        context.getSharedPreferences(AlarmScheduler.PREFS, Context.MODE_PRIVATE)
            .edit().remove(AlarmScheduler.KEY_NOTIFICATION)
            .remove(AlarmScheduler.KEY_ALARM).apply();
        call.resolve();
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra("android.provider.extra.APP_PACKAGE", getContext().getPackageName());
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Não foi possível abrir as configurações de notificações.", error);
        }
    }

    @PluginMethod
    public void exportCsv(PluginCall call) {
        String content = call.getString("content");
        String filename = call.getString("filename", "minha-jornada.csv");
        if (content == null || content.isEmpty()) {
            call.reject("O conteúdo CSV está vazio.");
            return;
        }
        if (Build.VERSION.SDK_INT < 29) {
            call.reject("A exportação direta para Downloads requer Android 10 ou superior.");
            return;
        }
        android.content.ContentResolver resolver = getContext().getContentResolver();
        Uri uri = null;
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
            values.put(MediaStore.Downloads.MIME_TYPE, "text/csv");
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IllegalStateException("O Android não criou o arquivo em Downloads.");
            try (OutputStream output = resolver.openOutputStream(uri)) {
                if (output == null) throw new IllegalStateException("Não foi possível gravar o arquivo CSV.");
                output.write(content.getBytes(StandardCharsets.UTF_8));
                output.flush();
            }
            ContentValues completed = new ContentValues();
            completed.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(uri, completed, null, null);
            JSObject result = new JSObject();
            result.put("uri", uri.toString());
            result.put("filename", filename);
            result.put("saved", true);
            call.resolve(result);
        } catch (Exception error) {
            if (uri != null) {
                try { resolver.delete(uri, null, null); } catch (Exception ignored) { }
            }
            call.reject("Falha ao salvar CSV em Downloads: " + error.getMessage(), error);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), AlarmService.class));
        call.resolve();
    }
}
