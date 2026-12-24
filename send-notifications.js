
import admin from "firebase-admin";

admin.initializeApp({
  credential: admin.credential.applicationDefault()
});

const db = admin.firestore();
const messaging = admin.messaging();

const TIMEZONE_PADRAO = "America/Sao_Paulo";
const JANELA_ENVIO_MINUTOS = 4;
const TEMPO_BLOQUEIO_MS = 10 * 60 * 1000;

function obterHorarioLocal(timezone) {
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date());

  const p = tipo => partes.find(item => item.type === tipo)?.value;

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

function validarData(data) {
  if (typeof data !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return false;
  }

  const [ano, mes, dia] = data.split("-").map(Number);

  const d = new Date(Date.UTC(ano, mes - 1, dia));

  return d.getUTCFullYear() === ano &&
    d.getUTCMonth() === mes - 1 &&
    d.getUTCDate() === dia;
}

function validarHora(hora) {
  if (typeof hora !== "string" ||
      !/^\d{2}:\d{2}$/.test(hora)) {
    return false;
  }

  const [h, m] = hora.split(":").map(Number);

  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

function calcularAlerta(dispositivo) {
  /*
    Compatibilidade com os campos gravados pelo index.html:
    entry
    jornadaMinutes
    intervalMinutes
    entryDate
  */

  const entrada = dispositivo.entry;
  const jornada = Number(dispositivo.jornadaMinutes);
  const intervalo = Number(dispositivo.intervalMinutes);
  const dataEntrada = dispositivo.entryDate;

  if (!validarHora(entrada)) return null;
  if (!validarData(dataEntrada)) return null;

  if (!Number.isFinite(jornada) ||
      !Number.isFinite(intervalo) ||
      jornada <= 0 ||
      intervalo < 0 ||
      jornada > 1440 ||
      intervalo > 1440) {
    return null;
  }

  const [hora, minuto] = entrada.split(":").map(Number);

  const totalAlvo =
    hora * 60 +
    minuto +
    jornada +
    intervalo -
    10;

  const deslocamento = Math.floor(totalAlvo / 1440);

  const dataAlvo = adicionarDias(
    dataEntrada,
    deslocamento
  );

  const minutoAlvo =
    ((totalAlvo % 1440) + 1440) % 1440;

  return {
    dataEntrada,
    dataAlvo,
    minutoAlvo,
    chaveAlerta: `${dataEntrada}-${minutoAlvo}-${dataAlvo}`
  };
}

async function reservarEnvio(ref, chaveAlerta) {
  let autorizado = false;

  await db.runTransaction(async transaction => {
    const atual = await transaction.get(ref);

    if (!atual.exists) return;

    const dados = atual.data();

    if (dados.enabled !== true || !dados.token) return;

    if (dados.lastAlertKey === chaveAlerta) return;

    const agora = Date.now();

    const reserva = dados.alertClaim;

    if (
      reserva &&
      reserva.key === chaveAlerta &&
      Number(reserva.claimedAt) > 0 &&
      agora - Number(reserva.claimedAt) < TEMPO_BLOQUEIO_MS
    ) {
      return;
    }

    transaction.set(ref, {
      alertClaim: {
        key: chaveAlerta,
        claimedAt: agora
      }
    }, { merge: true });

    autorizado = true;
  });

  return autorizado;
}

async function confirmarEnvio(ref, chaveAlerta) {
  await db.runTransaction(async transaction => {
    const atual = await transaction.get(ref);

    if (!atual.exists) return;

    const dados = atual.data();

    if (dados.alertClaim?.key !== chaveAlerta) return;

    transaction.set(ref, {
      lastAlertKey: chaveAlerta,
      lastAlertDate: chaveAlerta.split("-").slice(0, 3).join("-"),
      alertClaim: admin.firestore.FieldValue.delete(),
      lastAlertSentAt: Date.now()
    }, { merge: true });
  });
}

async function liberarReserva(ref, chaveAlerta) {
  await db.runTransaction(async transaction => {
    const atual = await transaction.get(ref);

    if (!atual.exists) return;

    const dados = atual.data();

    if (dados.alertClaim?.key !== chaveAlerta) return;

    transaction.set(ref, {
      alertClaim: admin.firestore.FieldValue.delete()
    }, { merge: true });
  });
}

async function desativarTokenInvalido(ref) {
  await ref.set({
    enabled: false,
    token: admin.firestore.FieldValue.delete(),
    alertClaim: admin.firestore.FieldValue.delete()
  }, { merge: true });
}

function tokenInvalido(erro) {
  const codigo = erro?.code || erro?.errorInfo?.code || "";

  return [
    "messaging/registration-token-not-registered",
    "messaging/invalid-registration-token",
    "messaging/invalid-argument"
  ].includes(codigo);
}

async function enviarNotificacao(documento, dispositivo, alerta) {
  const ref = documento.ref;
  const chaveAlerta = alerta.chaveAlerta;

  const autorizado = await reservarEnvio(
    ref,
    chaveAlerta
  );

  if (!autorizado) return;

  try {
    await messaging.send({
      token: dispositivo.token,

      data: {
        title: "Minha Jornada",
        body: "Faltam 10 minutos para completar sua jornada.",
        tag: `jornada-${alerta.dataAlvo}`,
        url: "./"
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

    await confirmarEnvio(ref, chaveAlerta);

    console.log(
      `Notificação enviada para o dispositivo ${documento.id}.`
    );

  } catch (erro) {
    console.error(
      `Erro ao enviar notificação para ${documento.id}:`,
      erro.message
    );

    if (tokenInvalido(erro)) {
      await desativarTokenInvalido(ref);
      console.log(`Token inválido desativado: ${documento.id}`);
    } else {
      await liberarReserva(ref, chaveAlerta);
    }

    throw erro;
  }
}

async function executar() {
  console.log("Iniciando verificação de notificações.");

  const snapshot = await db.collection("devices").get();

  let encontrados = 0;
  let enviados = 0;

  for (const documento of snapshot.docs) {
    const dispositivo = documento.data();

    if (dispositivo.enabled !== true || !dispositivo.token) {
      continue;
    }

    const timezone =
      typeof dispositivo.timezone === "string" &&
      dispositivo.timezone.length > 0
        ? dispositivo.timezone
        : TIMEZONE_PADRAO;

    let agora;

    try {
      agora = obterHorarioLocal(timezone);
    } catch (erro) {
      console.error(
        `Fuso horário inválido para ${documento.id}:`,
        timezone
      );
      continue;
    }

    const alerta = calcularAlerta(dispositivo);

    if (!alerta) {
      console.log(
        `Configuração incompleta ou inválida: ${documento.id}`
      );
      continue;
    }

    /*
      O alerta é calculado a partir da data de entrada
      registrada pelo aplicativo, inclusive quando
      a jornada termina depois da meia-noite.
    */

    if (agora.data !== alerta.dataAlvo) {
      continue;
    }

    const diferenca = agora.minutos - alerta.minutoAlvo;

    if (
      diferenca < 0 ||
      diferenca > JANELA_ENVIO_MINUTOS
    ) {
      continue;
    }

    encontrados++;

    try {
      await enviarNotificacao(
        documento,
        dispositivo,
        alerta
      );

      enviados++;

    } catch (erro) {
      console.error(
        `Falha no processamento de ${documento.id}:`,
        erro.message
      );
    }
  }

  console.log("Verificação concluída.");
  console.log(`Alertas encontrados: ${encontrados}`);
  console.log(`Notificações enviadas: ${enviados}`);
}

executar().catch(erro => {
  console.error("Erro na rotina de notificações:", erro);
  process.exitCode = 1;
});
