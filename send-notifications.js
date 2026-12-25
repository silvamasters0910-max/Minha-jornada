import admin from "firebase-admin";

admin.initializeApp({
  credential: admin.credential.applicationDefault()
});

const db = admin.firestore();
const messaging = admin.messaging();
const TIMEZONE_PADRAO = "America/Sao_Paulo";
// Tolera atrasos do agendamento gratuito do GitHub Actions.
// O alerta pode chegar atrasado, mas reduz a chance de ser descartado.
const JANELA_ENVIO_MINUTOS = 20;
const TEMPO_BLOQUEIO_MS = 2 * 60 * 1000;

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
  if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;

  const [ano, mes, dia] = data.split("-").map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));

  return d.getUTCFullYear() === ano &&
    d.getUTCMonth() === mes - 1 &&
    d.getUTCDate() === dia;
}

function validarHora(hora) {
  if (typeof hora !== "string" || !/^\d{2}:\d{2}$/.test(hora)) return false;

  const [h, m] = hora.split(":").map(Number);

  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

function calcularAlerta(dispositivo) {
  const entrada = dispositivo.entry;
  const jornada = Number(dispositivo.jornadaMinutes);
  const intervalo = Number(dispositivo.intervalMinutes);
  const dataEntrada = dispositivo.entryDate;
  const saldoAnterior = Number(dispositivo.balanceBeforeMinutes ?? 0);

  if (!validarHora(entrada) || !validarData(dataEntrada)) return null;

  if (!Number.isFinite(jornada) ||
      !Number.isFinite(intervalo) ||
      !Number.isFinite(saldoAnterior) ||
      jornada <= 0 ||
      intervalo < 0 ||
      jornada > 1440 ||
      intervalo > 1440) return null;

  const [hora, minuto] = entrada.split(":").map(Number);

  const totalAlvo =
    hora * 60 + minuto + jornada + intervalo - saldoAnterior - 10;

  const deslocamento = Math.floor(totalAlvo / 1440);
  const dataAlvo = adicionarDias(dataEntrada, deslocamento);
  const minutoAlvo = ((totalAlvo % 1440) + 1440) % 1440;
  const minutoSaida = (minutoAlvo + 10) % 1440;
  const horarioSaida =
    String(Math.floor(minutoSaida / 60)).padStart(2, "0") + ":" +
    String(minutoSaida % 60).padStart(2, "0");

  return {
    dataEntrada,
    dataAlvo,
    minutoAlvo,
    horarioSaida,
    chaveAlerta: `${dataEntrada}-${minutoAlvo}-${dataAlvo}`
  };
}

async function reservarEnvio(ref, chaveAlerta) {
  return db.runTransaction(async transaction => {
    const atual = await transaction.get(ref);

    if (!atual.exists) return false;

    const dados = atual.data();

    if (dados.enabled !== true || !dados.token) return false;
    if (dados.lastAlertKey === chaveAlerta) return false;

    const reserva = dados.alertClaim;
    const agora = Date.now();

    if (
      reserva?.key === chaveAlerta &&
      Number(reserva.claimedAt) > 0 &&
      agora - Number(reserva.claimedAt) < TEMPO_BLOQUEIO_MS
    ) {
      return false;
    }

    transaction.set(ref, {
      alertClaim: {
        key: chaveAlerta,
        claimedAt: agora
      }
    }, {merge: true});

    return true;
  });
}

async function confirmarEnvio(ref, chaveAlerta, dataAlvo) {
  await db.runTransaction(async transaction => {
    const atual = await transaction.get(ref);

    if (!atual.exists) return;

    const dados = atual.data();

    if (dados.alertClaim?.key !== chaveAlerta) return;

    transaction.set(ref, {
      lastAlertKey: chaveAlerta,
      lastAlertDate: dataAlvo,
      alertClaim: admin.firestore.FieldValue.delete(),
      lastAlertSentAt: Date.now()
    }, {merge: true});
  });
}

async function liberarReserva(ref, chaveAlerta) {
  await db.runTransaction(async transaction => {
    const atual = await transaction.get(ref);

    if (!atual.exists || atual.data().alertClaim?.key !== chaveAlerta) return;

    transaction.set(ref, {
      alertClaim: admin.firestore.FieldValue.delete()
    }, {merge: true});
  });
}

function tokenInvalido(erro) {
  const codigo = erro?.code || erro?.errorInfo?.code || "";

  return [
    "messaging/registration-token-not-registered",
    "messaging/invalid-registration-token"
  ].includes(codigo);
}

async function desativarTokenInvalido(ref) {
  await ref.set({
    enabled: false,
    token: admin.firestore.FieldValue.delete(),
    alertClaim: admin.firestore.FieldValue.delete()
  }, {merge: true});
}

async function enviarNotificacao(documento, dispositivo, alerta) {
  const ref = documento.ref;
  const chaveAlerta = alerta.chaveAlerta;

  const autorizado = await reservarEnvio(ref, chaveAlerta);

  if (!autorizado) {
    console.log(`Envio não autorizado ou já realizado: ${documento.id}`);
    return false;
  }

  try {
    const titulo = "Minha Jornada";
    const corpo = `Faltam 10 minutos para a saída ajustada às ${alerta.horarioSaida}.`;
    const tag = `jornada-${alerta.dataEntrada}`;
    const linkApp = "https://minha-jornada-7beb1.web.app/";

    await messaging.send({
      token: dispositivo.token,
      notification: {
        title: titulo,
        body: corpo
      },
      data: {
        title: titulo,
        body: corpo,
        tag,
        url: linkApp
      },
      android: {priority: "high"},
      webpush: {
        headers: {
          Urgency: "high",
          TTL: "3600"
        },
        notification: {
          title: titulo,
          body: corpo,
          tag,
          renotify: false
        },
        fcmOptions: {
          link: linkApp
        }
      }
    });

    await confirmarEnvio(ref, chaveAlerta, alerta.dataAlvo);

    console.log(`Notificação aceita pelo Firebase para ${documento.id}.`);

    return true;

  } catch (erro) {
    console.error(
      `Erro ao enviar notificação para ${documento.id}:`,
      erro.code || erro.message
    );

    if (tokenInvalido(erro)) {
      await desativarTokenInvalido(ref);
      console.log(`Token inválido desativado: ${documento.id}`);
    } else {
      await liberarReserva(ref, chaveAlerta);
    }

    return false;
  }
}

async function executar() {
  console.log("Iniciando verificação de notificações.");

  const snapshot = await db.collection("devices").get();

  let dispositivosAtivos = 0;
  let configuracoesInvalidas = 0;
  let alertasEncontrados = 0;
  let notificacoesEnviadas = 0;

  console.log(`Dispositivos cadastrados: ${snapshot.size}`);

  for (const documento of snapshot.docs) {
    const dispositivo = documento.data();

    if (dispositivo.enabled !== true || !dispositivo.token) continue;

    dispositivosAtivos++;
    const identificadorCurto = documento.id.slice(-6);
    console.log(`Dispositivo ativo identificado pelo final do UID: ...${identificadorCurto}`);

    const timezone =
      typeof dispositivo.timezone === "string" &&
      dispositivo.timezone.length > 0
        ? dispositivo.timezone
        : TIMEZONE_PADRAO;

    let agora;

    try {
      agora = obterHorarioLocal(timezone);
    } catch {
      console.error(`Fuso horário inválido: ${documento.id}`);
      configuracoesInvalidas++;
      continue;
    }

    const alerta = calcularAlerta(dispositivo);

    if (!alerta) {
      console.log(`Configuração inválida ou entryDate ausente: ${documento.id}`);
      configuracoesInvalidas++;
      continue;
    }

    if (agora.data !== alerta.dataAlvo) continue;

    const diferenca = agora.minutos - alerta.minutoAlvo;

    if (diferenca < 0 || diferenca > JANELA_ENVIO_MINUTOS) continue;

    alertasEncontrados++;

    const enviado = await enviarNotificacao(documento, dispositivo, alerta);

    if (enviado) notificacoesEnviadas++;
  }

  console.log("Verificação concluída.");
  console.log(`Dispositivos ativos: ${dispositivosAtivos}`);
  console.log(`Configurações inválidas: ${configuracoesInvalidas}`);
  console.log(`Alertas encontrados: ${alertasEncontrados}`);
  console.log(`Notificações enviadas: ${notificacoesEnviadas}`);
}

executar().catch(erro => {
  console.error("Erro na rotina de notificações:", erro);
  process.exitCode = 1;
});
