import admin from "firebase-admin";

admin.initializeApp({ credential: admin.credential.applicationDefault() });
const db = admin.firestore();

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

async function main() {
  const sourceUid = String(process.env.SOURCE_UID || "").trim();
  const targetUid = String(process.env.TARGET_UID || "").trim();

  if (!/^[A-Za-z0-9_-]{20,128}$/.test(sourceUid) ||
      !/^[A-Za-z0-9_-]{20,128}$/.test(targetUid)) {
    throw new Error("SOURCE_UID e TARGET_UID devem ser UIDs válidos do Firebase Auth.");
  }
  if (sourceUid === targetUid) {
    throw new Error("Origem e destino são iguais; nenhuma alteração foi feita.");
  }

  const sourceRef = db.collection("devices").doc(sourceUid);
  const targetRef = db.collection("devices").doc(targetUid);

  await db.runTransaction(async tx => {
    const sourceSnap = await tx.get(sourceRef);
    const targetSnap = await tx.get(targetRef);

    if (!sourceSnap.exists) throw new Error("Documento de origem não encontrado.");
    const source = sourceSnap.data() || {};
    const target = targetSnap.exists ? targetSnap.data() || {} : {};
    const sourceRecords = source.records && typeof source.records === "object"
      ? source.records : {};
    const targetRecords = target.records && typeof target.records === "object"
      ? target.records : {};

    const merged = { ...targetRecords };
    let copied = 0;
    let keptTarget = 0;

    for (const [date, sourceRecord] of Object.entries(sourceRecords)) {
      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) ||
          !sourceRecord || typeof sourceRecord !== "object" ||
          Array.isArray(sourceRecord)) continue;

      const targetRecord = targetRecords[date];
      const sourceTime = Number(sourceRecord.syncUpdatedAt) || 0;
      const targetTime = Number(targetRecord?.syncUpdatedAt) || 0;

      if (!targetRecord || sourceTime >= targetTime) {
        merged[date] = sourceRecord;
        copied++;
      } else {
        keptTarget++;
      }
    }

    // Só mescla records. Não copia token, preferências, horários ou flags
    // de envio; não apaga nem altera o documento de origem.
    tx.set(targetRef, {
      records: merged,
      recordsUpdatedAt: Date.now(),
      historyMigration: {
        sourceUid,
        migratedAt: Date.now(),
        sourceRecordCount: Object.keys(sourceRecords).length,
        targetRecordCount: Object.keys(merged).length
      }
    }, { merge: true });

    console.log(JSON.stringify({
      sourceRecordCount: Object.keys(sourceRecords).length,
      targetRecordCountBefore: Object.keys(targetRecords).length,
      targetRecordCountAfter: Object.keys(merged).length,
      copiedOrUpdated: copied,
      keptNewerTargetRecords: keptTarget
    }));
  });

  const [sourceCheck, targetCheck] = await Promise.all([
    sourceRef.get(),
    targetRef.get()
  ]);
  const original = sourceCheck.data()?.records || {};
  const migrated = targetCheck.data()?.records || {};
  const missing = Object.keys(original).filter(date => !migrated[date]);

  if (missing.length) {
    throw new Error("Verificação pós-migração falhou: existem datas ausentes no destino.");
  }

  console.log("VERIFICACAO_OK: origem preservada; todas as datas de origem existem no destino.");
}

main().catch(error => {
  console.error("MIGRATION_FAILED:", error.message);
  process.exitCode = 1;
});
