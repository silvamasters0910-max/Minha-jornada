
import admin from "firebase-admin";

admin.initializeApp({
  credential: admin.credential.applicationDefault()
});

const db = admin.firestore();
const TIMEZONE = "America/Sao_Paulo";

function horarioLocal() {
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date());

  const p = tipo => partes.find(item => item.type === tipo).value;

  return {
    data: `${p("year")}-${p("month")}-${p("day")}`,
    minutos: Number(p("hour")) * 60 + Number(p("minute"))
  };
}

function adicionarDias(data, quantidade) {
  const [ano, mes, dia] = data.split("-").map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  d.setUTCDate(d.getUTCDate() + quantidade);
  return d.toISOString().slice(0, 10);
}

async function executar() {
  const agora = horarioLocal();
  const snapshot = await db.collection("devices").get();

  for (const documento of snapshot.docs) {
    const ref = documento.ref;
    const dispositivo = documento.data();

    if (dispositivo.enabled !== true || !dispositivo.token) continue;

    if (!dispositivo.entryTime ||
        !Number.isFinite(Number(dispositivo.workMinutes)) ||
        !Number.isFinite(Number(dispositivo.intervalMinutes))) {
      continue;
    }

    const [hora, minuto] = dispositivo.entryTime.split(":").map(Number);

    const totalAlvo = hora * 60 + minuto +
      Number(dispositivo.workMinutes) +
      Number(dispositivo.intervalMinutes) - 10;

    const deslocamento = Math.floor(totalAlvo / 1440);
    const dataAlvo = adicionarDias(agora.data, deslocamento);
    const minutoAlvo = ((totalAlvo % 1440) + 1440) % 1440;

    if (agora.data !== dataAlvo) continue;

    const diferenca = agora.minutos - minutoAlvo;

    // Janela de execução: até quatro minutos após o horário previsto.
    if (diferenca < 0 || diferenca > 4) continue;

    let autorizado = false;

    await db.runTransaction(async transaction => {
      const atual = await transaction.get(ref);

      if (!atual.exists) return;

      const dados = atual.data();

      if (dados.enabled !== true ||
          !dados.token ||
          dados.lastAlertDate === dataAlvo) {
        return;
      }

      transaction.set(ref, {
        lastAlertDate: dataAlvo
      }, { merge: true });

      autorizado = true;
    });

    if (!autorizado) continue;

    try {
      await admin.messaging().send({
        token: dispositivo.token,
        data: {
          title: "Minha Jornada",
          body: "Faltam 10 minutos para completar sua jornada.",
          tag: `jornada-${dataAlvo}`
        },
        android: {
          priority: "high"
        },
        webpush: {
          headers: {
            Urgency: "high"
          }
        }
      });

      console.log(`Notificação enviada para ${documento.id}`);

    } catch (erro) {
      console.error(
        `Erro ao enviar para ${documento.id}:`,
        erro.message
      );

      const codigo = erro.errorInfo?.code || "";

      if (
        codigo.includes("registration-token-not-registered") ||
        codigo.includes("invalid-registration-token")
      ) {
        await ref.set({
          enabled: false,
          token: admin.firestore.FieldValue.delete()
        }, { merge: true });
      }
    }
  }
}

executar().catch(erro => {
  console.error("Erro na rotina de notificações:", erro);
  process.exitCode = 1;
});
