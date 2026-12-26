import admin from "firebase-admin";

admin.initializeApp({ credential: admin.credential.applicationDefault() });

async function main() {
  const snapshot = await admin.firestore().collection("devices").get();

  if (snapshot.empty) {
    console.log("Nenhum documento encontrado em devices.");
    return;
  }

  const rows = await Promise.all(snapshot.docs.map(async doc => {
    const data = doc.data() || {};
    const records = data.records && typeof data.records === "object"
      ? data.records
      : {};
    const dates = Object.keys(records).filter(date =>
      /^\d{4}-\d{2}-\d{2}$/.test(date)
    );

    let authMetadata = null;
    try {
      const user = await admin.auth().getUser(doc.id);
      authMetadata = {
        creationTime: user.metadata.creationTime,
        lastSignInTime: user.metadata.lastSignInTime,
        providerIds: (user.providerData || []).map(item => item.providerId)
      };
    } catch (error) {
      authMetadata = { lookupError: error.code || error.message };
    }

    return {
      uid: doc.id,
      documentCreatedAt: data.createdAt ?? null,
      authMetadata,
      recordCount: dates.length,
      recordDates: dates.sort(),
      topLevelFields: Object.keys(data).sort(),
      recordsType: Array.isArray(data.records) ? "array" : typeof data.records,
      recordsKeys: data.records && typeof data.records === "object"
        ? Object.keys(data.records).slice(0, 30)
        : [],
      recordsUpdatedAt: data.recordsUpdatedAt ?? null,
      syncUpdatedAt: data.syncUpdatedAt ?? null,
      updatedAt: data.updatedAt ?? null,
      enabled: data.enabled ?? null,
      entry: data.entry ?? null,
      entryDate: data.entryDate ?? null,
      jornadaMinutes: data.jornadaMinutes ?? null,
      intervalMinutes: data.intervalMinutes ?? null,
      balanceBeforeMinutes: data.balanceBeforeMinutes ?? null,
      adjustedExit: data.adjustedExit ?? null,
      notificationTime: data.notificationTime ?? null,
      alarmTime: data.alarmTime ?? null,
      alertTime: data.alertTime ?? null,
      extraMinutes: data.extraMinutes ?? null,
      additionalExit: data.additionalExit ?? null,
      timezone: data.timezone ?? null,
      lastNotificationDate: data.lastNotificationDate ?? null,
      lastNotificationKey: data.lastNotificationKey ?? null,
      lastNotificationSentAt: data.lastNotificationSentAt ?? null,
      lastAlarmDate: data.lastAlarmDate ?? null,
      lastAlarmKey: data.lastAlarmKey ?? null,
      lastAlarmSentAt: data.lastAlarmSentAt ?? null,
      hasFcmToken: Boolean(data.fcmToken || data.token),
      platform: data.platform ?? data.devicePlatform ?? null,
      appVersion: data.appVersion ?? null
    };
  }));

  console.log("DIAGNOSTICO_READ_ONLY");
  console.log(JSON.stringify({
    deviceDocumentsFound: rows.length,
    devices: rows
  }, null, 2));
}

main().catch(error => {
  console.error("DIAGNOSTIC_FAILED:", error.message);
  process.exitCode = 1;
});
