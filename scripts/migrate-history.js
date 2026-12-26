import admin from "firebase-admin";
import { isDeepStrictEqual } from "node:util";

admin.initializeApp({ credential: admin.credential.applicationDefault() });
const db = admin.firestore();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DOCUMENT_BYTES = 700 * 1024; // margem conservadora abaixo do limite Firestore de 1 MiB

function validDate(value) {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function validRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fail(message) {
  throw new Error(message);
}

async function main() {
  const sourceUid = String(process.env.SOURCE_UID || "").trim();
  const targetUid = String(process.env.TARGET_UID || "").trim();

  if (!/^[A-Za-z0-9_-]{20,128}$/.test(sourceUid) ||
      !/^[A-Za-z0-9_-]{20,128}$/.test(targetUid)) {
    fail("SOURCE_UID e TARGET_UID devem ser UIDs válidos do Firebase Auth.");
  }
  if (sourceUid === targetUid) {
    fail("Origem e destino são iguais; nenhuma alteração foi feita.");
  }

  const sourceRef = db.collection("devices").doc(sourceUid);
  const targetRef = db.collection("devices").doc(targetUid);
  let expectedRecords = {};
  let sourceSnapshotRecords = {};
  let sourceValidCount = 0;
  let copied = 0;
  let keptTarget = 0;

  await db.runTransaction(async tx => {
    const [sourceSnap, targetSnap] = await Promise.all([
      tx.get(sourceRef),
      tx.get(targetRef)
    ]);

    if (!sourceSnap.exists) fail("Documento de origem não encontrado.");
    const source = sourceSnap.data() || {};
    const target = targetSnap.exists ? targetSnap.data() || {} : {};
    const sourceRecords = validRecord(source.records) ? source.records : {};
    sourceSnapshotRecords = sourceRecords;
    const targetRecords = validRecord(target.records) ? target.records : {};

    expectedRecords = { ...targetRecords };
    copied = 0;
    keptTarget = 0;
    sourceValidCount = 0;

    for (const [date, sourceRecord] of Object.entries(sourceRecords)) {
      if (!validDate(date) || !validRecord(sourceRecord)) continue;
      sourceValidCount++;

      const targetRecord = targetRecords[date];
      const sourceTime = Number(sourceRecord.syncUpdatedAt) || 0;
      const targetTime = Number(targetRecord?.syncUpdatedAt) || 0;

      if (!validRecord(targetRecord) || sourceTime >= targetTime) {
        expectedRecords[date] = sourceRecord;
        copied++;
      } else {
        keptTarget++;
      }
    }

    const resultingDocument = {
      ...target,
      records: expectedRecords,
      recordsUpdatedAt: Date.now(),
      historyMigration: {
        sourceUid,
        migratedAt: Date.now(),
        sourceRecordCount: sourceValidCount,
        targetRecordCount: Object.keys(expectedRecords).length
      }
    };

    const estimatedBytes = Buffer.byteLength(JSON.stringify(resultingDocument), "utf8");
    if (estimatedBytes > MAX_DOCUMENT_BYTES) {
      fail("Migração cancelada antes da gravação: documento estimado acima da margem segura de 700 KiB.");
    }

    // Atualiza somente o destino. O documento de origem não é alterado.
    tx.set(targetRef, {
      records: expectedRecords,
      recordsUpdatedAt: resultingDocument.recordsUpdatedAt,
      historyMigration: resultingDocument.historyMigration
    }, { merge: true });
  });

  const [sourceCheck, targetCheck] = await Promise.all([
    sourceRef.get(),
    targetRef.get()
  ]);

  if (!sourceCheck.exists || !targetCheck.exists) {
    fail("Verificação pós-gravação falhou: documento de origem ou destino ausente.");
  }

  const original = sourceCheck.data()?.records || {};
  const migrated = targetCheck.data()?.records || {};
  const validSourceEntries = Object.entries(original)
    .filter(([date, record]) => validDate(date) && validRecord(record));

  const mismatches = [];
  for (const [date, sourceRecord] of validSourceEntries) {
    if (!isDeepStrictEqual(sourceRecord, sourceSnapshotRecords[date]) ||
        !Object.prototype.hasOwnProperty.call(migrated, date) ||
        !isDeepStrictEqual(migrated[date], expectedRecords[date])) {
      mismatches.push(date);
    }
  }

  if (validSourceEntries.length !== sourceValidCount || mismatches.length) {
    fail("Verificação integral falhou. Datas divergentes: " +
      (mismatches.slice(0, 20).join(", ") || "contagem de origem alterada durante a execução"));
  }

  console.log(JSON.stringify({
    status: "VERIFICACAO_INTEGRAL_OK",
    sourceUid,
    targetUid,
    validSourceRecords: sourceValidCount,
    copiedOrUpdated: copied,
    keptNewerTargetRecords: keptTarget,
    targetRecordsAfter: Object.keys(migrated).length,
    sourcePreserved: true,
    everySourceDateAndRecordVerified: true
  }, null, 2));
}

main().catch(error => {
  console.error("MIGRATION_FAILED:", error.message);
  process.exitCode = 1;
});
