
<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#173b57">
<link rel="manifest" href="./manifest.webmanifest">
<title>Minha Jornada</title>
<style>
*{box-sizing:border-box}
body{margin:0;padding:16px;font-family:Arial,sans-serif;background:#f1f4f7;color:#243442}
.container{max-width:650px;margin:auto}
header{background:#173b57;color:white;padding:22px;border-radius:14px;margin-bottom:16px}
header h1{margin:0 0 6px;font-size:25px}
header p{margin:0;opacity:.9}
.card{background:white;padding:18px;margin-bottom:16px;border-radius:12px;box-shadow:0 2px 8px #0000000d}
h2{font-size:18px;margin:0 0 16px;color:#173b57}
label{display:block;font-size:14px;font-weight:bold;margin:12px 0 6px}
input{width:100%;padding:12px;border:1px solid #cbd5df;border-radius:8px;font-size:16px;background:white}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.result,.status,.stat{background:#edf4f8;padding:14px;border-radius:9px;margin-top:12px}
.result p{margin:6px 0}
.big{font-size:25px;font-weight:bold;color:#173b57}
button{width:100%;border:0;border-radius:9px;padding:14px;font-size:15px;font-weight:bold;cursor:pointer;margin-top:12px}
.primary{background:#176b49;color:white}
.secondary{background:#e5edf3;color:#173b57}
.small{color:#687987;font-size:12px;line-height:1.5}
.stat strong{display:block;font-size:21px;margin-top:5px;color:#173b57}
table{width:100%;border-collapse:collapse;font-size:13px;margin-top:10px}
th,td{text-align:left;padding:9px 5px;border-bottom:1px solid #e4e9ed}
th{color:#526575}
.table-wrap{overflow-x:auto}
@media(max-width:420px){body{padding:10px}.card{padding:14px}}
</style>
</head>
<body>
<div class="container">
<header>
<h1>Minha Jornada</h1>
<p>Controle diário e semanal da jornada de trabalho</p>
</header>

<section class="card">
<h2>Configuração da jornada</h2>
<div class="grid">
<div><label for="data">Data</label><input type="date" id="data"></div>
<div><label for="entrada">Horário de entrada</label><input type="time" id="entrada" value="07:33"></div>
<div><label for="jornada">Jornada diária</label><input type="time" id="jornada" value="08:24"></div>
<div><label for="intervalo">Intervalo</label><input type="time" id="intervalo" value="01:00"></div>
<div><label for="extra">Limite adicional</label><input type="time" id="extra" value="01:36"></div>
</div>
<div class="result">
<p>Saída prevista, sem horas extras</p><div class="big" id="saidaNormal">16:57</div>
<p>Saída prevista, com adicional máximo</p><div class="big" id="saidaMaxima">18:33</div>
<p>Alerta de 10 minutos antes</p><div class="big" id="horarioAlerta">16:47</div>
</div>
<button class="secondary" id="ativarAviso">Ativar aviso sonoro e notificações</button>
<div class="status" id="statusAviso">Aviso ainda não ativado.</div>
</section>

<section class="card">
<h2>Registro da saída real</h2>
<p class="small">Registre sua saída quando realmente deixar o trabalho. Informe o horário manualmente antes de salvar.</p>
<label for="saidaReal">Horário real de saída</label>
<input type="time" id="saidaReal">
<button class="primary" id="registrar">Registrar minha saída</button>
<div class="status" id="resultadoRegistro">Nenhuma saída registrada para esta data.</div>
</section>

<section class="card">
<h2>Resumo semanal</h2>
<div class="stat">Horas extras acumuladas na semana<strong id="totalSemanal">00h00</strong></div>
<div class="stat">Dia mais próximo de 10 horas trabalhadas<strong id="diaDezHoras">Nenhum registro</strong><span class="small" id="detalheDezHoras"></span></div>
<p class="small" id="periodoSemana"></p>
</section>

<section class="card">
<h2>Histórico diário</h2>
<div class="table-wrap">
<table>
<thead><tr><th>Data</th><th>Entrada</th><th>Saída</th><th>Trabalhadas</th><th>Extras</th></tr></thead>
<tbody id="historico"><tr><td colspan="5">Nenhum registro.</td></tr></tbody>
</table>
</div>
<button class="secondary" id="exportar">Exportar histórico CSV</button>
</section>

<section class="card">
<h2>Sobre os registros</h2>
<p class="small">Os registros ficam salvos no navegador deste aparelho. Limpar os dados do navegador pode apagar o histórico. Recomenda-se exportar o CSV periodicamente.</p>
</section>
</div>

<script type="module">
import {initializeApp} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {getAuth,signInAnonymously} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {getFirestore,doc,setDoc} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {getMessaging,getToken,isSupported} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js";

const $=id=>document.getElementById(id);
const CHAVE="minhaJornada_registros_v1";
const VAPID="BLyUgvJbsmAz7y_jlzgewFETj6HWM2DDTmjLavt1sOIj1OZltWsT9LpzrUNKDWdHBViMDSQdWHuF8BojkT1KOl4";
const firebaseConfig={
 apiKey:"AIzaSyC8FYUER0P2aGvXk1Vo6NstlU3tf5x3e5k",
 authDomain:"minha-jornada-7beb1.firebaseapp.com",
 projectId:"minha-jornada-7beb1",
 storageBucket:"minha-jornada-7beb1.firebasestorage.app",
 messagingSenderId:"562176346895",
 appId:"1:562176346895:web:22025613609424deac0c7a"
};
const app=initializeApp(firebaseConfig);
const auth=getAuth(app);
const db=getFirestore(app);
let usuario=null,messaging=null,swRegistration=null,avisoAtivo=false,ultimoAviso="";
const hojeLocal=()=>{
 const d=new Date();
 return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const minutos=h=>{
 if(!h||!h.includes(":"))return 0;
 const [a,b]=h.split(":").map(Number);
 return a*60+b;
};
const horario=n=>{
 n=((n%1440)+1440)%1440;
 return `${String(Math.floor(n/60)).padStart(2,"0")}:${String(n%60).padStart(2,"0")}`;
};
const duracao=n=>`${String(Math.floor(n/60)).padStart(2,"0")}h${String(n%60).padStart(2,"0")}`;
const carregar=()=>{
 try{return JSON.parse(localStorage.getItem(CHAVE))||{};}catch{return {};}
};
const salvar=r=>localStorage.setItem(CHAVE,JSON.stringify(r));
function dadosDia(){
 return {data:$("data").value,entrada:$("entrada").value,jornada:minutos($("jornada").value),intervalo:minutos($("intervalo").value)};
}
function calcular(){
 const d=dadosDia(),extra=minutos($("extra").value),normal=minutos(d.entrada)+d.jornada+d.intervalo;
 $("saidaNormal").textContent=horario(normal);
 $("saidaMaxima").textContent=horario(normal+extra);
 $("horarioAlerta").textContent=horario(normal-10);
 verificarAlerta();
 sincronizar();
}
function registrarSaida(){
 const d=dadosDia(),saida=$("saidaReal").value;
 if(!d.data||!d.entrada||!saida){alert("Preencha a data, a entrada e a saída real.");return;}
 let trabalhadas=minutos(saida)-minutos(d.entrada)-d.intervalo;
 if(trabalhadas<0)trabalhadas+=1440;
 const registros=carregar();
 registros[d.data]={data:d.data,entrada:d.entrada,saida,jornada:d.jornada,intervalo:d.intervalo,trabalhadas,extras:Math.max(0,trabalhadas-d.jornada)};
 salvar(registros);mostrarRegistro();atualizarResumo();
 alert("Saída registrada com sucesso.");
}
function mostrarRegistro(){
 const r=carregar()[$("data").value];
 if(!r){$("resultadoRegistro").textContent="Nenhuma saída registrada para esta data.";return;}
 $("saidaReal").value=r.saida;
 $("resultadoRegistro").innerHTML=`Entrada: <strong>${r.entrada}</strong><br>Saída real: <strong>${r.saida}</strong><br>Horas trabalhadas: <strong>${duracao(r.trabalhadas)}</strong><br>Horas extras: <strong>${duracao(r.extras)}</strong>`;
}
function inicioSemana(s){
 const [a,m,d]=s.split("-").map(Number),dt=new Date(a,m-1,d);
 dt.setDate(dt.getDate()-(dt.getDay()===0?6:dt.getDay()-1));dt.setHours(0,0,0,0);return dt;
}
function dataFmt(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}
function atualizarResumo(){
 const registros=carregar(),selecionada=$("data").value||hojeLocal(),ini=inicioSemana(selecionada),fim=new Date(ini);
 fim.setDate(fim.getDate()+6);
 const iniS=dataFmt(ini),fimS=dataFmt(fim);
 $("periodoSemana").textContent=`Período: ${iniS.split("-").reverse().join("/")} a ${fimS.split("-").reverse().join("/")}`;
 const linhas=Object.values(registros).sort((a,b)=>a.data.localeCompare(b.data));
 let extras=0,mais=null,dist=Infinity;
 linhas.forEach(r=>{
  if(r.data>=iniS&&r.data<=fimS){extras+=r.extras;const delta=Math.abs(600-r.trabalhadas);if(delta<dist){dist=delta;mais=r;}}
 });
 $("totalSemanal").textContent=duracao(extras);
 $("diaDezHoras").textContent=mais?mais.data.split("-").reverse().join("/"):"Nenhum registro";
 $("detalheDezHoras").textContent=mais?`${duracao(mais.trabalhadas)} trabalhadas. Diferença para 10h: ${duracao(dist)}.`:"";
 const corpo=$("historico");corpo.innerHTML="";
 if(!linhas.length){corpo.innerHTML='<tr><td colspan="5">Nenhum registro.</td></tr>';return;}
 linhas.forEach(r=>{
  const tr=document.createElement("tr");
  [r.data.split("-").reverse().join("/"),r.entrada,r.saida,duracao(r.trabalhadas),duracao(r.extras)].forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.appendChild(td);});
  corpo.appendChild(tr);
 });
}
function tocarAlerta(){
 try{
  const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  const ctx=new C(),osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.connect(gain);gain.connect(ctx.destination);osc.frequency.value=880;gain.gain.value=.2;osc.start();
  setTimeout(()=>{osc.stop();ctx.close();},1500);
 }catch(e){console.log(e);}
}
function verificarAlerta(){
 if(!avisoAtivo)return;
 const d=dadosDia();
 if(d.data!==hojeLocal()||!d.entrada)return;
 const alvo=(minutos(d.entrada)+d.jornada+d.intervalo-10+1440)%1440;
 const agora=new Date(),agoraMin=agora.getHours()*60+agora.getMinutes(),chave=`${d.data}-${alvo}`;
 if(agoraMin===alvo&&ultimoAviso!==chave){
  ultimoAviso=chave;
  if(swRegistration)swRegistration.showNotification("Minha Jornada",{body:"Faltam 10 minutos para completar sua jornada.",tag:chave}).catch(()=>{});
  tocarAlerta();$("statusAviso").textContent="Aviso de conclusão da jornada emitido.";
 }
}
async function sincronizar(token){
 if(!usuario)return;
 const d=dadosDia();
 const payload={enabled:avisoAtivo,entryTime:$("entrada").value,workMinutes:d.jornada,intervalMinutes:d.intervalo,timezone:"America/Sao_Paulo",updatedAt:new Date().toISOString()};
 if(token)payload.token=token;
 try{await setDoc(doc(db,"devices",usuario.uid),payload,{merge:true});}
 catch(e){console.error("Sincronização:",e);}
}
async function iniciarFirebase(){
 try{
  usuario=(await signInAnonymously(auth)).user;
  swRegistration=await navigator.serviceWorker.register("./sw.js");
  if(await isSupported())messaging=getMessaging(app);
  $("statusAviso").textContent="Conectado ao Firebase. Ative as notificações neste aparelho.";
 }catch(e){console.error(e);$("statusAviso").textContent="Falha na conexão Firebase: "+e.message;}
}
async function ativarAviso(){
 try{
  if(!usuario||!swRegistration||!messaging)throw new Error("Aguarde a conexão com Firebase.");
  const permissao=await Notification.requestPermission();
  if(permissao!=="granted")throw new Error("Permissão de notificação não concedida.");
  const token=await getToken(messaging,{vapidKey:VAPID,serviceWorkerRegistration:swRegistration});
  if(!token)throw new Error("Firebase não forneceu o token do dispositivo.");
  avisoAtivo=true;await sincronizar(token);
  $("statusAviso").textContent="Notificações autorizadas e dispositivo registrado.";
  verificarAlerta();
 }catch(e){console.error(e);$("statusAviso").textContent="Não foi possível ativar: "+e.message;}
}
function exportarCSV(){
 const linhas=[["Data","Entrada","Saída","Horas trabalhadas","Horas extras"]];
 Object.values(carregar()).sort((a,b)=>a.data.localeCompare(b.data)).forEach(r=>linhas.push([r.data,r.entrada,r.saida,duracao(r.trabalhadas),duracao(r.extras)]));
 const csv=linhas.map(l=>l.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(";")).join("\n");
 const url=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download="minha-jornada.csv";a.click();URL.revokeObjectURL(url);
}
$("data").value=hojeLocal();
["entrada","jornada","intervalo","extra"].forEach(id=>$(id).addEventListener("input",calcular));
$("data").addEventListener("change",()=>{mostrarRegistro();atualizarResumo();calcular();});
$("registrar").addEventListener("click",registrarSaida);
$("ativarAviso").addEventListener("click",ativarAviso);
$("exportar").addEventListener("click",exportarCSV);
setInterval(verificarAlerta,1000);
calcular();mostrarRegistro();atualizarResumo();iniciarFirebase();
</script>
</body>
</html>
