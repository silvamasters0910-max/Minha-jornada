
import admin from "firebase-admin";
import fs from "node:fs";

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
  let plano = [];

  try {
    const linhas = fs.readFileSync("./okr-plan.csv", "utf8")
      .replace(/^\uFEFF/, "")
      .trim()
      .split(/\r?\n/)
      .slice(1);

    plano = linhas.filter(Boolean).map(linha => {
      const campos = linha.split(";").map(campo => campo.trim());
      return {
        prioridade: campos[0],
        checkpoint: campos[2],
        tarefa: campos[3],
        meta: campos[6],
        status: campos[7]
      };
    });
  } catch (erro) {
    console.error("Erro ao carregar o plano OKR:", erro.message);
  }

  for (const documento of snapshot.docs) {
    const ref = documento.ref;
    const dispositivo = documento.data();

    if (dispositivo.enabled !== true || !dispositivo.token) continue;

    if (plano.length > 0) {
      const horaOkr = dispositivo.okrAlertTime || "08:30";
      const [horaOkrPart, minutoOkrPart] = horaOkr.split(":").map(Number);
      const alvoOkr = horaOkrPart * 60 + minutoOkrPart;
      const diferencaOkr = agora.minutos - alvoOkr;

      if (diferencaOkr >= 0 && diferencaOkr <= 4) {
        let autorizadoOkr = false;

        await db.runTransaction(async transaction => {
          const atual = await transaction.get(ref);
          if (!atual.exists) return;

          const dados = atual.data();
          if (dados.lastOkrAlertDate === agora.data) return;

          transaction.set(ref, {
            lastOkrAlertDate: agora.data
          }, { merge: true });

          autorizadoOkr = true;
        });

        if (autorizadoOkr) {
          const pendentes = plano
            .filter(item => item.status !== "Concluído")
            .sort((a, b) => {
              const converter = valor => {
                const [dia, mes, ano] = (valor || "").split("/");
                return `${ano}-${mes}-${dia}`;
              };
              return converter(a.meta).localeCompare(converter(b.meta));
            });

          const atrasadas = pendentes.filter(item => {
            const [dia, mes, ano] = item.meta.split("/");
            if (!dia || !mes || !ano) return false;
            return `${ano}-${mes}-${dia}` < agora.data;
          });

          const proximas = pendentes.slice(0, 3);
          const resumo = proximas.map(item =>
            `${item.checkpoint}: ${item.tarefa}`
          ).join(" | ");

          const corpo = atrasadas.length > 0
            ? `${atrasadas.length} entrega(s) atrasada(s). Próximos passos: ${resumo}`
            : `Próximos passos: ${resumo}`;

          try {
            await admin.messaging().send({
              token: dispositivo.token,
              data: {
                title: "Minha Jornada — OKR diário",
                body: corpo,
                tag: `okr-${agora.data}`
              },
              android: { priority: "high" },
              webpush: { headers: { Urgency: "high" } }
            });
            console.log(`Resumo OKR enviado para ${documento.id}`);
          } catch (erro) {
            console.error(`Erro ao enviar resumo OKR para ${documento.id}:`, erro.message);
          }
        }
      }
    }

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
