
import admin from "firebase-admin";

admin.initializeApp({
  credential: admin.credential.applicationDefault()
});

const db = admin.firestore();
const messaging = admin.messaging();

const TIMEZONE_PADRAO = "America/Sao_Paulo";
const JANELA_ENVIO_MINUTOS = 4;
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
    hora * 60 + minuto + jornada + intervalo - 10;

  const deslocamento = Math.floor(totalAlvo / 1440);
  const dataAlvo = adicionarDias(dataEntrada, deslocamento);

  const minutoAlvo =
    ((totalAlvo % 1440) + 1440) % 1440;

  return {
    dataEntrada,
    dataAlvo,
    minutoAlvo,
    chaveAlerta: `${dataEntrada}-${minutoAlvo}-${dataAlvo}`
  };
}

/* Reserva do alerta automático. */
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
    }, { merge: true });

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
    }, { merge: true });
  });
}

async function liberarReserva(ref, chaveAlerta) {
  await db.runTransaction(async transaction => {
    const atual = await transaction.get(ref);
    if (!atual.exists) return;

    if (atual.data().alertClaim?.key !== chaveAlerta) return;

    transaction.set(ref, {
      alertClaim: admin.firestore.FieldValue.delete()
    }, { merge: true });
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
  }, { merge: true });
}

/* Envio da notificação automática de jornada. */
async function enviarNotificacao(documento, dispositivo, alerta) {
  const ref = documento.ref;
  const chaveAlerta = alerta.chaveAlerta;

  const autorizado = await reservarEnvio(ref, chaveAlerta);

  if (!autorizado) {
    console.log(`Envio não autorizado ou já realizado: ${documento.id}`);
    return false;
  }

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

/* Reserva transacional de uma solicitação de teste manual. */
async function reservarTeste(ref, solicitacao) {
  return db.runTransaction(async transaction => {
    const atual = await transaction.get(ref);

    if (!atual.exists) return false;

    const dados = atual.data();

    if (dados.enabled !== true || !dados.token) return false;

    const solicitacaoAtual =
      Number(dados.testNotificationRequestedAt);

    if (solicitacaoAtual !== solicitacao) return false;

    if (
      Number(dados.testNotificationHandledAt || 0) >= solicitacao
    ) {
      return false;
    }

    const reserva = dados.testNotificationClaim;
    const agora = Date.now();

    if (
      reserva?.requestedAt === solicitacao &&
      Number(reserva.claimedAt) > 0 &&
      agora - Number(reserva.claimedAt) < TEMPO_BLOQUEIO_MS
    ) {
      return false;
    }

    transaction.set(ref, {
      testNotificationClaim: {
        requestedAt: solicitacao,
        claimedAt: agora
      },
      testNotificationStatus: "processing"
    }, { merge: true });

    return true;
  });
}

async function concluirTeste(ref, solicitacao) {
  await db.runTransaction(async transaction => {
    const atual = await transaction.get(ref);
    if (!atual.exists) return;

    const dados = atual.data();

    if (
      dados.testNotificationClaim?.requestedAt !== solicitacao
    ) {
      return;
    }

    transaction.set(ref, {
      testNotificationHandledAt: solicitacao,
      testNotificationSentAt: Date.now(),
      testNotificationStatus: "sent",
      testNotificationClaim: admin.firestore.FieldValue.delete()
    }, { merge: true });
  });
}

async function liberarTeste(ref, solicitacao) {
  await db.runTransaction(async transaction => {
    const atual = await transaction.get(ref);
    if (!atual.exists) return;

    const dados = atual.data();

    if (
      dados.testNotificationClaim?.requestedAt !== solicitacao
    ) {
      return;
    }

    transaction.set(ref, {
      testNotificationClaim: admin.firestore.FieldValue.delete(),
      testNotificationStatus: "pending"
    }, { merge: true });
  });
}

/* Processa o pedido manual independentemente do horário de saída. */
async function processarTeste(documento, dispositivo) {
  const solicitacao = Number(
    dispositivo.testNotificationRequestedAt
  );

  if (!Number.isFinite(solicitacao) || solicitacao <= 0) {
    return false;
  }

  if (
    Number(dispositivo.testNotificationHandledAt || 0) >= solicitacao
  ) {
    return false;
  }

  const ref = documento.ref;
  const autorizado = await reservarTeste(ref, solicitacao);

  if (!autorizado) return false;

  try {
    await messaging.send({
      token: dispositivo.token,
      data: {
        title: "Teste Minha Jornada",
        body: "Notificação de teste recebida com sucesso.",
        tag: `teste-minha-jornada-${solicitacao}`,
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

    await concluirTeste(ref, solicitacao);

    console.log(`Notificação de teste enviada: ${documento.id}`);
    return true;

  } catch (erro) {
    console.error(
      `Erro no teste de notificação para ${documento.id}:`,
      erro.code || erro.message
    );

    if (tokenInvalido(erro)) {
      await desativarTokenInvalido(ref);
    } else {
      await liberarTeste(ref, solicitacao);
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
  let testesEncontrados = 0;
  let testesEnviados = 0;

  console.log(`Dispositivos cadastrados: ${snapshot.size}`);

  for (const documento of snapshot.docs) {
    const dispositivo = documento.data();

    if (dispositivo.enabled !== true || !dispositivo.token) {
      continue;
    }

    dispositivosAtivos++;

    /* O teste manual é verificado antes do horário automático. */
    const solicitacaoTeste =
      Number(dispositivo.testNotificationRequestedAt);

    if (
      Number.isFinite(solicitacaoTeste) &&
      solicitacaoTeste > 0 &&
      Number(dispositivo.testNotificationHandledAt || 0) <
        solicitacaoTeste
    ) {
      testesEncontrados++;

      const testeEnviado = await processarTeste(
        documento,
        dispositivo
      );

      if (testeEnviado) testesEnviados++;
    }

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
      console.log(
        `Configuração inválida ou entryDate ausente: ${documento.id}`
      );
      configuracoesInvalidas++;
      continue;
    }

    if (agora.data !== alerta.dataAlvo) continue;

    const diferenca = agora.minutos - alerta.minutoAlvo;

    if (
      diferenca < 0 ||
      diferenca > JANELA_ENVIO_MINUTOS
    ) {
      continue;
    }

    alertasEncontrados++;

    const enviado = await enviarNotificacao(
      documento,
      dispositivo,
      alerta
    );

    if (enviado) notificacoesEnviadas++;
  }

  console.log("Verificação concluída.");
  console.log(`Dispositivos ativos: ${dispositivosAtivos}`);
  console.log(`Configurações inválidas: ${configuracoesInvalidas}`);
  console.log(`Alertas encontrados: ${alertasEncontrados}`);
  console.log(`Notificações enviadas: ${notificacoesEnviadas}`);
  console.log(`Testes encontrados: ${testesEncontrados}`);
  console.log(`Testes enviados: ${testesEnviados}`);
}

executar().catch(erro => {
  console.error("Erro na rotina de notificações:", erro);
  process.exitCode = 1;
});
