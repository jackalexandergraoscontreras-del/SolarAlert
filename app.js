'use strict';

const state = {
  lat: null, lon: null, city: 'Tu ubicación',
  temp: null, feels: null, uv: null,
  humidity: null, wind: null, clouds: null,
  sunrise: null, sunset: null,
  forecast: [], hourly: [],
  unit: 'C', skinType: 2,
  accent: '#FF6B00', accentGrad: 'linear-gradient(135deg,#FF6B00,#FFB347)', accentName: 'Naranja solar',
  theme: 'light', fontSize: 'md',
  accounts: [{name:'Juan Solis', initials:'JS'}],
  alerts: 0, days: 1, lastUpdate: null,
  toggles: {tog1:true,tog2:true,tog3:false,tog4:true},
  history: [], alertLog: [],
  notifPermission: 'default',
  lastNotified: {uv:0, heat:false, daily:null, clouds:null}
};

const PALETTES = [
  {solid:'#FF6B00', grad:'linear-gradient(135deg,#FF6B00,#FFB347)', name:'Naranja solar'},
  {solid:'#1565C0', grad:'linear-gradient(135deg,#1565C0,#42A5F5)', name:'Azul océano'},
  {solid:'#2E7D32', grad:'linear-gradient(135deg,#2E7D32,#66BB6A)', name:'Verde naturaleza'},
  {solid:'#6A1B9A', grad:'linear-gradient(135deg,#6A1B9A,#AB47BC)', name:'Violeta'},
  {solid:'#00838F', grad:'linear-gradient(135deg,#00838F,#4DD0E1)', name:'Cian'},
  {solid:'#C62828', grad:'linear-gradient(135deg,#C62828,#EF5350)', name:'Rojo alerta'},
  {solid:'#4E342E', grad:'linear-gradient(135deg,#4E342E,#8D6E63)', name:'Café tierra'},
  {solid:'#37474F', grad:'linear-gradient(135deg,#37474F,#78909C)', name:'Gris pizarra'},
];

const SKIN_TYPES = ['Tipo I','Tipo II','Tipo III','Tipo IV','Tipo V','Tipo VI'];
const SKIN_MED   = [67, 100, 200, 300, 400, 500];
const FS_NAMES   = {sm:'Pequeño', md:'Normal', lg:'Grande', xl:'Extra grande'};

let uvMap = null, mapLayerGroup = null;

/* ── BOOT ── */
window.addEventListener('load', () => {
  loadState();
  setTimeout(() => {
    document.getElementById('splash').style.display = 'none';
    document.getElementById('main-app').style.display = 'flex';
    initApp();
  }, 2500);
});

function initApp() {
  updateClock();
  setInterval(updateClock, 1000);
  buildPalette();
  renderAccounts();
  applyTheme(state.theme, false);
  applyFontSize(state.fontSize, false);
  applyAccent(state.accent, state.accentGrad, false);
  updateNotifStatus();
  setupKeyboardActivation();
  getLocation();
  trackDays();
  renderHistorial();
  renderConsejos();
  // revisa recordatorio diario cada minuto
  setInterval(checkDailySummary, 60000);
}

/* ── ACCESIBILIDAD: activar role="button"/radio/switch con teclado ── */
function setupKeyboardActivation() {
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target;
    if (el && el.matches && el.matches('[role="button"],[role="radio"],[role="switch"]')) {
      e.preventDefault();
      el.click();
    }
  });
}

/* ── CLOCK ── */
function updateClock() {
  document.getElementById('topbar-time').textContent =
    new Date().toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit'});
}

/* ── LOCATION ── */
function getLocation() {
  if (!navigator.geolocation) { useFallback(); return; }
  navigator.geolocation.getCurrentPosition(
    pos => { state.lat = pos.coords.latitude.toFixed(4); state.lon = pos.coords.longitude.toFixed(4); fetchWeather(); },
    () => useFallback()
  );
}
function useFallback() {
  state.lat = -8.1116; state.lon = -79.0287; state.city = 'Trujillo, PE';
  fetchWeather();
}

/* ── FETCH WEATHER (Open-Meteo, sin API key) ── */
async function fetchWeather() {
  updateAlertBar('🔄 Obteniendo datos del clima...');
  try {
    const [wRes, gRes] = await Promise.all([
      fetch(`https://api.open-meteo.com/v1/forecast?latitude=${state.lat}&longitude=${state.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,cloud_cover&hourly=uv_index,temperature_2m&daily=uv_index_max,temperature_2m_max,temperature_2m_min,sunrise,sunset&timezone=auto&forecast_days=7`),
      fetch(`https://nominatim.openstreetmap.org/reverse?lat=${state.lat}&lon=${state.lon}&format=json`)
    ]);
    const w = await wRes.json();
    const g = await gRes.json();

    if (g.address) {
      const c = g.address.city || g.address.town || g.address.village || g.address.county || 'Tu ciudad';
      const cc = g.address.country_code ? g.address.country_code.toUpperCase() : '';
      state.city = c + (cc ? ', ' + cc : '');
    }

    const cur = w.current;
    const prevClouds = state.clouds;
    state.temp   = Math.round(cur.temperature_2m);
    state.feels  = Math.round(cur.apparent_temperature);
    state.humidity = Math.round(cur.relative_humidity_2m);
    state.wind   = Math.round(cur.wind_speed_10m);
    state.clouds = Math.round(cur.cloud_cover);

    const now = new Date();
    const hIdx = w.hourly.time.findIndex(t => new Date(t) >= now);
    state.uv = Math.round(w.hourly.uv_index[Math.max(0, hIdx)] || 0);

    state.sunrise = w.daily.sunrise?.[0] ? fmtTime(w.daily.sunrise[0]) : '--';
    state.sunset  = w.daily.sunset?.[0]  ? fmtTime(w.daily.sunset[0])  : '--';

    state.hourly = [];
    for (let i = 0; i < 12; i++) {
      const idx = hIdx + i;
      if (idx < w.hourly.uv_index.length) {
        const h = (now.getHours() + i) % 24;
        state.hourly.push({label: fmtHour(h), uv: Math.round(w.hourly.uv_index[idx] || 0)});
      }
    }

    const days = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
    state.forecast = [];
    for (let i = 0; i < Math.min(7, w.daily.uv_index_max.length); i++) {
      const d = new Date(w.daily.time[i]);
      state.forecast.push({
        day: i === 0 ? 'Hoy' : days[d.getDay()],
        uv: Math.round(w.daily.uv_index_max[i] || 0),
        maxT: Math.round(w.daily.temperature_2m_max[i]),
        minT: Math.round(w.daily.temperature_2m_min[i])
      });
    }

    state.lastUpdate = now;
    state.alerts++;
    renderAll();
    logReading();
    checkAndNotify(prevClouds);
    saveState();
  } catch(e) {
    updateAlertBar('⚠️ Error de conexión. Reintentando...');
  }
}

function refreshData() { fetchWeather(); showToast('Actualizando...'); }

function fmtTime(iso) { return new Date(iso).toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit'}); }
function fmtHour(h) { return h === 0 ? '12am' : h < 12 ? h+'am' : h === 12 ? '12pm' : (h-12)+'pm'; }

/* ── RENDER ALL ── */
function renderAll() {
  document.getElementById('topbar-loc').textContent = state.city;
  document.getElementById('profile-city').textContent = state.city;
  renderAlertBar();
  renderThermometer();
  renderTempDisplay();
  renderUV();
  renderHoraChart();
  renderAlerts();
  renderLocalConditions();
  renderForecast();
  renderSafeTime();
  renderRecommendations();
  renderProfileHeader();
  renderConsejos();
}

function renderAlertBar() {
  const uv = state.uv;
  let msg = 'Cargando...';
  if (uv !== null) {
    if (uv <= 2)  msg = `✅ UV bajo (${uv}) — Disfruta el sol con precaución`;
    else if(uv<=5) msg = `⚡ UV moderado (${uv}) — Usa protector solar`;
    else if(uv<=7) msg = `⚠️ UV alto (${uv}) — Protección obligatoria`;
    else if(uv<=10)msg = `🚨 UV muy alto (${uv}) — Evita exposición 10am–3pm`;
    else           msg = `🔴 UV EXTREMO (${uv}) — Quédate bajo techo`;
  }
  document.getElementById('alertbar-text').textContent = msg;
}

function updateAlertBar(msg) { document.getElementById('alertbar-text').textContent = msg; }

function renderThermometer() {
  if (state.temp === null) return;
  const fillH = Math.min(150, Math.max(0, Math.round((state.temp - 20) / 36 * 150)));
  const fillY = 160 - fillH;
  const m = document.getElementById('mercury');
  m.setAttribute('y', Math.max(10, fillY));
  m.setAttribute('height', fillH);
  const col = state.temp >= 44 ? '#B71C1C' : state.temp >= 36 ? '#E65100' : state.temp >= 28 ? '#FF6B00' : '#2196F3';
  m.setAttribute('fill', col);
}

function renderTempDisplay() {
  if (state.temp === null) return;
  const u = state.unit === 'C' ? '°C' : '°F';
  const t = state.unit === 'C' ? state.temp : Math.round(state.temp*9/5+32);
  const f = state.unit === 'C' ? state.feels: Math.round(state.feels*9/5+32);
  document.getElementById('temp-display').textContent = `${t}${u}`;
  document.getElementById('feels-like').textContent = `Sensación: ${f}${u}`;
  document.getElementById('last-update').textContent = state.lastUpdate
    ? `Última act.: ${fmtTime(state.lastUpdate)}` : '';
}

function renderUV() {
  if (state.uv === null) return;
  const uv = state.uv;
  document.getElementById('uv-number').textContent = uv;
  let badge='', style='';
  if(uv<=2){badge='✅ Bajo';style='background:#E8F5E9;color:#1B5E20';}
  else if(uv<=5){badge='⚡ Moderado';style='background:#FFFDE7;color:#F57F17';}
  else if(uv<=7){badge='⚠️ Alto';style='background:#FFF3E0;color:#E65100';}
  else if(uv<=10){badge='🚨 Muy alto';style='background:#FBE9E7;color:#BF360C';}
  else{badge='🔴 Extremo';style='background:#FCE4EC;color:#880E4F';}
  const el=document.getElementById('uv-badge');
  el.textContent=badge; el.style.cssText=style;
}

const uvCol = v => v<=2?'#4CAF50':v<=5?'#FFEB3B':v<=7?'#FF9800':v<=10?'#F44336':'#9C27B0';

/* Escala continua de color por temperatura, tipo mapa de calor */
function tempColor(t) {
  const stops = [
    {t:10, c:[33,150,243]},   // azul frío
    {t:20, c:[76,175,80]},    // verde templado
    {t:28, c:[255,193,7]},    // amarillo cálido
    {t:36, c:[255,87,34]},    // naranja caliente
    {t:44, c:[183,28,28]},    // rojo extremo
  ];
  if (t <= stops[0].t) return rgb(stops[0].c);
  if (t >= stops[stops.length-1].t) return rgb(stops[stops.length-1].c);
  for (let i=0;i<stops.length-1;i++){
    const a=stops[i], b=stops[i+1];
    if (t>=a.t && t<=b.t){
      const p=(t-a.t)/(b.t-a.t);
      const c=a.c.map((v,idx)=>Math.round(v+(b.c[idx]-v)*p));
      return rgb(c);
    }
  }
  return rgb(stops[2].c);
}
function rgb(c){return `rgb(${c[0]},${c[1]},${c[2]})`;}

function renderHoraChart() {
  document.getElementById('hora-chart').innerHTML = state.hourly.map(h=>{
    const p=Math.round((h.uv/11)*100);
    return `<div class="bar-row">
      <div class="bar-lbl">${h.label}</div>
      <div class="bar-bg"><div class="bar-fill" style="width:${p}%;background:${uvCol(h.uv)}"></div></div>
      <div class="bar-val">UV ${h.uv}</div></div>`;
  }).join('') || '<p style="font-size:11px;color:var(--text3)">Sin datos</p>';
}

function renderAlerts() {
  const uv=state.uv, t=state.temp;
  const list=[];
  if(uv!==null){
    if(uv>=8) list.push({c:'#E53935',txt:`UV ${uv} — Protección máxima requerida`,tm:'Ahora · Prioridad alta'});
    if(t>=33)  list.push({c:'#FF9800',txt:`${t}°C — Riesgo de golpe de calor`,tm:'Ahora · Bebe agua'});
    list.push({c:'#2196F3',txt:'Mejor hora al exterior: 6–8am',tm:'Condiciones favorables'});
  }
  if(!list.length) list.push({c:'#4CAF50',txt:'Sin alertas críticas',tm:'Todo tranquilo'});
  document.getElementById('alerts-list').innerHTML = list.map(a=>
    `<div class="alert-item"><div class="adot" style="background:${a.c}" aria-hidden="true"></div>
    <div><div class="atext">${a.txt}</div><div class="atime">${a.tm}</div></div></div>`
  ).join('');
}

function renderLocalConditions() {
  document.getElementById('local-conditions').innerHTML = `
    <div class="mrow"><span class="mlabel">💧 Humedad</span><span class="mval">${state.humidity??'--'}%</span></div>
    <div class="mrow"><span class="mlabel">💨 Viento</span><span class="mval">${state.wind??'--'} km/h</span></div>
    <div class="mrow"><span class="mlabel">☁️ Nubosidad</span><span class="mval">${state.clouds??'--'}%</span></div>
    <div class="mrow"><span class="mlabel">🌅 Amanecer</span><span class="mval">${state.sunrise||'--'}</span></div>
    <div class="mrow"><span class="mlabel">🌇 Puesta</span><span class="mval">${state.sunset||'--'}</span></div>`;
}

function renderForecast() {
  document.getElementById('forecast-list').innerHTML = state.forecast.map((d,i)=>{
    const p=Math.round((d.uv/11)*100), c=uvCol(d.uv);
    return `<div class="frow" style="${i===0?'font-weight:700':''}">
      <div class="fday">${d.day}</div>
      <div class="fbar-bg"><div class="fbar-fill" style="width:${p}%;background:${c}"></div></div>
      <div class="fval" style="color:${c}">${d.uv} UV</div></div>`;
  }).join('') || '<p style="font-size:11px;color:var(--text3)">Sin datos</p>';
}

function renderSafeTime() {
  const uv=state.uv, med=SKIN_MED[state.skinType-1]||100;
  const mins=uv>0?Math.round(med/(uv*3.5)):999;
  const txt=mins>=60?Math.round(mins/60)+' h':mins+' min';
  document.getElementById('safe-time').textContent=txt;
  document.getElementById('skin-label-home').textContent=SKIN_TYPES[state.skinType-1];
  document.getElementById('fps-list').innerHTML=[15,30,50].map(f=>{
    const t=mins*f; const s=t>=120?Math.round(t/60)+' h':t+' min';
    return `<div class="fps-row"><span style="color:var(--text2)">Con FPS ${f}</span><span style="font-weight:700;color:#2E7D32">${s}</span></div>`;
  }).join('');
}

function renderRecommendations() {
  const uv=state.uv;
  let rec='Obteniendo recomendaciones...';
  if(uv!==null){
    if(uv<=2) rec='☀️ UV bajo. Puedes salir sin protección especial. Hidrátate bien.';
    else if(uv<=5) rec='🧴 Aplica FPS 15–30. Usa gafas de sol. Disfruta con moderación.';
    else if(uv<=7) rec='🧴 FPS 30+ obligatorio. Sombrero de ala ancha. Busca sombra al mediodía.';
    else if(uv<=10) rec='🚨 FPS 50+ cada 2 horas. Manga larga. Evita sol 10am–3pm. Hidrátate constantemente.';
    else rec='⛔ UV extremo. Quédate bajo techo si puedes. Si sales: FPS 50+, ropa protectora total, sombrero y gafas UV400.';
  }
  document.getElementById('rec-box').textContent=rec;
}

function renderProfileHeader() {
  document.getElementById('stat-days').textContent=state.days;
  document.getElementById('stat-accounts').textContent=state.accounts.length;
  document.getElementById('stat-alerts').textContent=state.alerts;
}

/* ── THEME ── */
function setTheme(t) {
  state.theme=t;
  applyTheme(t);
  saveState();
  showToast('Tema: '+(t==='light'?'Claro':t==='dark'?'Oscuro':'Blanco'));
}
function applyTheme(t, toast=true) {
  document.body.classList.remove('theme-light','theme-dark','theme-white');
  document.body.classList.add('theme-'+t);
  document.querySelectorAll('.theme-btn').forEach(b=>{b.classList.remove('selected');b.setAttribute('aria-checked','false');});
  const el=document.getElementById('theme-'+t);
  if(el){el.classList.add('selected');el.setAttribute('aria-checked','true');}
}

/* ── FONT SIZE ── */
function setFontSize(fs) {
  state.fontSize=fs;
  applyFontSize(fs);
  saveState();
  showToast('Letra: '+FS_NAMES[fs]);
}
function applyFontSize(fs, toast=true) {
  document.body.classList.remove('fs-sm','fs-md','fs-lg','fs-xl');
  document.body.classList.add('fs-'+fs);
  document.querySelectorAll('.fs-btn').forEach(b=>{b.classList.remove('selected');b.setAttribute('aria-checked','false');});
  const el=document.getElementById('fs-'+fs);
  if(el){el.classList.add('selected');el.setAttribute('aria-checked','true');}
  const label=document.getElementById('fs-label');
  if(label){label.textContent=FS_NAMES[fs]; label.style.color=state.accent;}
}

/* ── PALETTE (degradados) ── */
function buildPalette() {
  document.getElementById('palette-row').innerHTML = PALETTES.map(p=>
    `<div class="pal-btn${p.solid===state.accent?' selected':''}" style="background:${p.grad}" role="radio" aria-checked="${p.solid===state.accent}" tabindex="0" aria-label="${p.name}" onclick="setPalette('${p.solid}','${p.grad}','${p.name}')"></div>`
  ).join('');
  const nt=document.getElementById('palette-name-text');
  if(nt){nt.textContent=state.accentName;nt.style.color=state.accent;}
}

function setPalette(solid,grad,name) {
  state.accent=solid; state.accentGrad=grad; state.accentName=name;
  applyAccent(solid,grad);
  document.querySelectorAll('.pal-btn').forEach(b=>{b.classList.remove('selected');b.setAttribute('aria-checked','false');});
  if(window.event && window.event.target){window.event.target.classList.add('selected');window.event.target.setAttribute('aria-checked','true');}
  const nt=document.getElementById('palette-name-text');
  if(nt){nt.textContent=name;nt.style.color=solid;}
  saveState();
  showToast('Color: '+name);
}

function applyAccent(solid, grad, rebuild=true) {
  document.documentElement.style.setProperty('--accent',solid);
  document.documentElement.style.setProperty('--accent-grad',grad);
  document.querySelectorAll('.toggle.on').forEach(t=>t.style.background=grad);
  document.querySelectorAll('.btn-action').forEach(b=>{b.style.borderColor=solid;b.style.color=solid;});
  const fsLabel=document.getElementById('fs-label');
  if(fsLabel) fsLabel.style.color=solid;
  const pnt=document.getElementById('palette-name-text');
  if(pnt) pnt.style.color=solid;
  document.querySelector('#nav-home .nav-bump').style.background=grad;
}

/* ── ACCOUNTS ── */
function renderAccounts() {
  document.getElementById('accounts-list').innerHTML =
    state.accounts.map((a,i)=>
      `<div class="prow"><div class="prow-icon" style="background:#FFF3E0">👤</div>
      <div class="prow-label">${a.name}${i===0?'<span class="acc-badge">Principal</span>':''}</div>
      <div class="prow-right">›</div></div>`
    ).join('') +
    `<div class="prow" onclick="addAccount()"><div class="prow-icon" style="background:var(--bg3)">➕</div>
    <div class="prow-label" style="color:var(--text3)">Añadir cuenta</div>
    <div class="prow-right">›</div></div>`;
}

function addAccount() {
  const name=prompt('Nombre de la nueva cuenta:');
  if(!name?.trim()) return;
  const initials=name.trim().split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  state.accounts.push({name:name.trim(),initials});
  renderAccounts(); renderProfileHeader(); saveState();
  showToast('Cuenta añadida: '+name.trim());
}

/* ── TOGGLES ── */
function toggleSwitch(id) {
  const el=document.getElementById(id);
  el.classList.toggle('on');
  const on = el.classList.contains('on');
  state.toggles[id]=on;
  el.setAttribute('aria-checked', String(on));
  el.style.background = on ? state.accentGrad : '';
  saveState();
}

/* ── PREFERENCES ── */
function changeSkinType() {
  state.skinType=state.skinType>=6?1:state.skinType+1;
  document.getElementById('skin-type-label').textContent=SKIN_TYPES[state.skinType-1];
  renderSafeTime(); renderConsejos(); saveState();
  showToast('Tipo de piel: '+SKIN_TYPES[state.skinType-1]);
}
function toggleUnit() {
  state.unit=state.unit==='C'?'F':'C';
  document.getElementById('unit-label').textContent='°'+state.unit;
  renderTempDisplay(); saveState();
  showToast('Temperatura en °'+state.unit);
}
function editName() {
  const name=prompt('Tu nombre:',state.accounts[0].name);
  if(!name?.trim()) return;
  state.accounts[0].name=name.trim();
  state.accounts[0].initials=name.trim().split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  document.getElementById('avatar-el').textContent=state.accounts[0].initials;
  document.getElementById('profile-name-el').textContent=state.accounts[0].name;
  renderAccounts(); saveState(); showToast('Nombre actualizado');
}
function exportData() {
  const data={fecha:new Date().toLocaleString('es-PE'),ciudad:state.city,temperatura:state.temp+'°C',uvActual:state.uv,humedad:state.humidity+'%',viento:state.wind+' km/h',pronostico:state.forecast,historial:state.history,alertas:state.alertLog};
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download=`solaralert-${new Date().toISOString().split('T')[0]}.json`;
  a.click(); showToast('Datos exportados');
}
function showAbout() { alert('SolarAlert v2.1\n\nApp de alerta solar en tiempo real.\nDatos: Open-Meteo (sin API key)\nMapa: OpenStreetMap + Leaflet\nTemas: Claro / Oscuro / Blanco\nLetra configurable para personas mayores\n\n☀️ Cuida tu piel.'); }
function showUVInfo(uv) { showToast(uv<=2?'UV bajo: sin riesgo':uv<=5?'UV mod: usa FPS 15+':uv<=7?'UV alto: FPS 30+':uv<=10?'UV muy alto: FPS 50+':'UV extremo: quédate en casa'); }

/* ── NAV ── */
function goTo(screen) {
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b=>{b.classList.remove('active');b.removeAttribute('aria-current');});
  document.getElementById('screen-'+screen).classList.add('active');
  const btn=document.getElementById('nav-'+screen);
  btn.classList.add('active'); btn.setAttribute('aria-current','page');

  if (screen === 'mapa') {
    setTimeout(initOrRefreshMap, 50);
  }
}

/* ── TOAST ── */
function showToast(msg) {
  const t=document.getElementById('toast');
  t.textContent=msg; t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),2500);
}

/* ── DAYS ── */
function trackDays() {
  const today=new Date().toDateString(), last=localStorage.getItem('sa_last');
  if(last!==today){state.days=parseInt(localStorage.getItem('sa_days')||'0')+1;localStorage.setItem('sa_last',today);localStorage.setItem('sa_days',state.days);}
  else state.days=parseInt(localStorage.getItem('sa_days')||'1');
}

/* ══════════════ MAPA DE CALOR (Leaflet + Open-Meteo) ══════════════ */
async function initOrRefreshMap() {
  if (!state.lat) return;
  if (!uvMap) {
    uvMap = L.map('uv-map', {zoomControl:true}).setView([+state.lat, +state.lon], 10);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxZoom: 15
    }).addTo(uvMap);
    mapLayerGroup = L.layerGroup().addTo(uvMap);
  }
  uvMap.invalidateSize();
  await loadHeatPoints();
}

function refreshMap() { showToast('Actualizando mapa...'); loadHeatPoints(); }

async function loadHeatPoints() {
  const hint = document.getElementById('map-hint');
  hint.textContent = 'Cargando puntos alrededor de tu zona...';
  mapLayerGroup.clearLayers();

  const lat = +state.lat, lon = +state.lon;
  const offset = 0.25; // ~25km
  const points = [
    {dLat:0, dLon:0, label:'Tu ubicación'},
    {dLat:offset, dLon:0, label:'Norte'},
    {dLat:-offset, dLon:0, label:'Sur'},
    {dLat:0, dLon:offset, label:'Este'},
    {dLat:0, dLon:-offset, label:'Oeste'},
  ];

  try {
    const results = await Promise.all(points.map(p => {
      const plat=(lat+p.dLat).toFixed(4), plon=(lon+p.dLon).toFixed(4);
      return fetch(`https://api.open-meteo.com/v1/forecast?latitude=${plat}&longitude=${plon}&current=temperature_2m&hourly=uv_index&forecast_days=1&timezone=auto`)
        .then(r=>r.json())
        .then(d=>({ label:p.label, lat:+plat, lon:+plon, temp: Math.round(d.current?.temperature_2m ?? state.temp ?? 25), uv: Math.round((d.hourly?.uv_index||[])[new Date().getHours()] ?? state.uv ?? 0) }))
        .catch(()=>({ label:p.label, lat:+plat, lon:+plon, temp: state.temp ?? 25, uv: state.uv ?? 0 }));
    }));

    results.forEach(pt => {
      const color = tempColor(pt.temp);
      L.circle([pt.lat, pt.lon], {
        radius: 14000,
        color: color,
        fillColor: color,
        fillOpacity: 0.35,
        weight: 2
      }).bindPopup(`<b>${pt.label}</b><br>🌡 ${pt.temp}°C · UV ${pt.uv}`).addTo(mapLayerGroup);
    });

    hint.textContent = `Puntos alrededor de ${state.city} — toca un círculo para ver detalles`;
  } catch (e) {
    hint.textContent = '⚠️ No se pudieron cargar los puntos del mapa.';
  }
}

/* ══════════════ HISTORIAL ══════════════ */
function logReading() {
  state.history.unshift({
    t: Date.now(), city: state.city, temp: state.temp, uv: state.uv
  });
  if (state.history.length > 50) state.history = state.history.slice(0,50);
  renderHistorial();
}

function logAlert(txt, color) {
  state.alertLog.unshift({ t: Date.now(), txt, color });
  if (state.alertLog.length > 50) state.alertLog = state.alertLog.slice(0,50);
  renderHistorial();
}

function renderHistorial() {
  const rEl = document.getElementById('hist-readings');
  const aEl = document.getElementById('hist-alerts');
  if (!rEl || !aEl) return;

  rEl.innerHTML = state.history.length ? state.history.slice(0,15).map(h=>{
    const c = uvCol(h.uv);
    return `<div class="hist-row">
      <div class="hist-time">${fmtTime(h.t)}</div>
      <div class="hist-badge" style="background:${c}22;color:${c}">UV ${h.uv}</div>
      <div class="hist-city">${h.city}</div>
      <div class="hist-temp">${h.temp}°C</div>
    </div>`;
  }).join('') : '<div class="hist-empty">Aún no hay mediciones. Se irán guardando cada vez que la app actualice el clima.</div>';

  aEl.innerHTML = state.alertLog.length ? state.alertLog.slice(0,15).map(a=>
    `<div class="alertlog-item"><div class="adot" style="background:${a.color};margin-top:4px" aria-hidden="true"></div>
    <div><div class="atext">${a.txt}</div><div class="atime">${new Date(a.t).toLocaleString('es-PE')}</div></div></div>`
  ).join('') : '<div class="hist-empty">Sin alertas registradas todavía.</div>';
}

function clearHistory() {
  if (!confirm('¿Borrar todo el historial de mediciones y alertas?')) return;
  state.history = []; state.alertLog = [];
  renderHistorial(); saveState();
  showToast('Historial borrado');
}

/* ══════════════ CONSEJOS (motor de reglas) ══════════════ */
function renderConsejos() {
  const wrap = document.getElementById('consejos-wrap');
  if (!wrap) return;
  const uv = state.uv ?? 0, temp = state.temp ?? 25, hum = state.humidity ?? 50;
  const med = SKIN_MED[state.skinType-1] || 100;
  const mins = uv>0 ? Math.round(med/(uv*3.5)) : 999;

  const fps = uv<=2?'No es indispensable, pero recomendable FPS 15':
              uv<=5?'FPS 15–30, reaplicar cada 2 horas':
              uv<=7?'FPS 30 o más, reaplicar cada 2 horas':
              uv<=10?'FPS 50+, reaplicar cada 1–2 horas':
              'FPS 50+, reaplicar cada hora, evitar exposición directa';

  const ropa = uv<=5 ? 'Ropa ligera de manga corta está bien; gafas de sol recomendadas.' :
               uv<=7 ? 'Camisa de manga larga liviana y sombrero de ala ancha.' :
               'Ropa que cubra brazos y piernas, sombrero de ala ancha y gafas UV400 obligatorias.';

  const hidra = temp>=33 ? 'Toma agua cada 20–30 min, incluso sin sed. Evita alcohol y cafeína en exceso.' :
                temp>=27 ? 'Mantente hidratado regularmente, sobre todo si estás activo al aire libre.' :
                'Hidratación normal es suficiente.';

  const horario = state.hourly && state.hourly.length
    ? (() => {
        const bajo = state.hourly.filter(h=>h.uv<=3);
        return bajo.length ? `Horas con UV bajo hoy: ${bajo.map(h=>h.label).join(', ')}.` : 'Hoy el UV se mantiene moderado-alto casi todo el día; prioriza sombra entre 10am y 3pm.';
      })()
    : 'Actualiza los datos para ver el mejor horario de hoy.';

  const cards = [
    {icon:'🧴', title:'Protector solar', body:`${fps}. Con tu tipo de piel (${SKIN_TYPES[state.skinType-1]}), tu tiempo seguro sin protección es de aproximadamente ${mins>=60?Math.round(mins/60)+' h':mins+' min'}.`},
    {icon:'👕', title:'Ropa recomendada', body:ropa},
    {icon:'💧', title:'Hidratación', body:`${hidra} Humedad actual: ${hum}%.`},
    {icon:'🕐', title:'Mejor horario', body:horario},
    {icon:'⚠️', title:'Síntomas a vigilar', body:'Enrojecimiento, dolor de cabeza, mareo, piel caliente sin sudor o calambres pueden indicar insolación o golpe de calor. Si aparecen, busca sombra, hidrátate y busca atención médica si no mejora.'},
  ];

  wrap.innerHTML = `<div class="card-title" style="padding:4px 4px 0;">💡 Recomendaciones para hoy en ${state.city}</div>` +
    cards.map(c=>`<div class="consejo-card">
      <div class="consejo-title"><span aria-hidden="true">${c.icon}</span> ${c.title}</div>
      <div class="consejo-body">${c.body}</div>
    </div>`).join('');
}

/* ══════════════ NOTIFICACIONES REALES ══════════════ */
function updateNotifStatus() {
  const el = document.getElementById('notif-status');
  if (!el) return;
  if (!('Notification' in window)) { el.textContent = 'No disponible en este navegador'; return; }
  state.notifPermission = Notification.permission;
  el.textContent = state.notifPermission === 'granted' ? 'Activadas ✅'
    : state.notifPermission === 'denied' ? 'Bloqueadas — actívalas en ajustes del navegador'
    : 'Toca para activar';
}

async function requestNotifPermission() {
  if (!('Notification' in window)) { showToast('Tu navegador no soporta notificaciones'); return; }
  const perm = await Notification.requestPermission();
  state.notifPermission = perm;
  updateNotifStatus();
  showToast(perm === 'granted' ? 'Notificaciones activadas' : 'Permiso no concedido');
}

async function sendNotification(title, body) {
  if (Notification.permission !== 'granted') return;
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.ready) {
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification(title, { body, icon: 'icon-192.png', badge: 'icon-192.png' });
    } else {
      new Notification(title, { body, icon: 'icon-192.png' });
    }
  } catch (e) {
    try { new Notification(title, { body }); } catch(e2) {}
  }
}

function checkAndNotify(prevClouds) {
  const uv = state.uv, temp = state.temp;
  const todayKey = new Date().toDateString();

  // UV alto (tog1)
  if (state.toggles.tog1 && uv >= 8 && state.lastNotified.uv < 8) {
    sendNotification('☀️ UV muy alto', `Índice UV de ${uv} en ${state.city}. Protección máxima recomendada.`);
    logAlert(`Notificación enviada: UV ${uv} muy alto`, '#E53935');
  }
  state.lastNotified.uv = uv;

  // Golpe de calor (tog4)
  if (state.toggles.tog4 && temp >= 33 && !state.lastNotified.heat) {
    sendNotification('🌡 Riesgo de golpe de calor', `${temp}°C en ${state.city}. Hidrátate y evita el sol directo.`);
    logAlert(`Notificación enviada: ${temp}°C riesgo de golpe de calor`, '#FF9800');
    state.lastNotified.heat = true;
  } else if (temp < 31) {
    state.lastNotified.heat = false;
  }

  // Cambios bruscos de clima (tog3)
  if (state.toggles.tog3 && prevClouds !== null && prevClouds !== undefined) {
    if (Math.abs(state.clouds - prevClouds) >= 40) {
      sendNotification('🌧 Cambio brusco de clima', `La nubosidad cambió de ${prevClouds}% a ${state.clouds}% en ${state.city}.`);
      logAlert(`Notificación enviada: cambio de nubosidad ${prevClouds}%→${state.clouds}%`, '#2196F3');
    }
  }

  // Resumen diario (tog2)
  if (state.toggles.tog2 && state.lastNotified.daily !== todayKey) {
    const hour = new Date().getHours();
    if (hour >= 7 && hour <= 9) {
      sendNotification('☀️ Resumen de hoy', `UV máximo esperado: ${Math.max(...state.forecast.map(f=>f.uv), uv)}. Temp: ${state.forecast[0]?.minT}–${state.forecast[0]?.maxT}°C.`);
      state.lastNotified.daily = todayKey;
      logAlert('Notificación enviada: resumen diario', '#4CAF50');
    }
  }
  saveState();
}

function checkDailySummary() {
  if (!state.toggles.tog2 || !state.forecast.length) return;
  const todayKey = new Date().toDateString();
  const hour = new Date().getHours();
  if (hour >= 7 && hour <= 9 && state.lastNotified.daily !== todayKey) {
    sendNotification('☀️ Resumen de hoy', `UV máximo esperado hoy en ${state.city}: ${Math.max(...state.forecast.map(f=>f.uv))}.`);
    state.lastNotified.daily = todayKey;
    logAlert('Notificación enviada: resumen diario', '#4CAF50');
    saveState();
  }
}

/* ── PERSIST ── */
function saveState() {
  try{localStorage.setItem('sa_state',JSON.stringify({
    unit:state.unit, skinType:state.skinType, accent:state.accent, accentGrad:state.accentGrad,
    accentName:state.accentName, theme:state.theme, fontSize:state.fontSize, accounts:state.accounts,
    alerts:state.alerts, toggles:state.toggles, history:state.history, alertLog:state.alertLog,
    lastNotified:state.lastNotified
  }));}catch(e){}
}
function loadState() {
  try{
    const s=JSON.parse(localStorage.getItem('sa_state')||'{}');
    if(s.unit) state.unit=s.unit;
    if(s.skinType) state.skinType=s.skinType;
    if(s.accent){state.accent=s.accent;document.documentElement.style.setProperty('--accent',s.accent);}
    if(s.accentGrad){state.accentGrad=s.accentGrad;document.documentElement.style.setProperty('--accent-grad',s.accentGrad);}
    if(s.accentName) state.accentName=s.accentName;
    if(s.theme) state.theme=s.theme;
    if(s.fontSize) state.fontSize=s.fontSize;
    if(s.accounts?.length) state.accounts=s.accounts;
    if(s.alerts) state.alerts=s.alerts;
    if(s.toggles) state.toggles=s.toggles;
    if(s.history) state.history=s.history;
    if(s.alertLog) state.alertLog=s.alertLog;
    if(s.lastNotified) state.lastNotified=s.lastNotified;
    if(s.accounts?.[0]){
      const av=document.getElementById('avatar-el');
      const nm=document.getElementById('profile-name-el');
      if(av) av.textContent=s.accounts[0].initials||'JS';
      if(nm) nm.textContent=s.accounts[0].name||'Usuario';
    }
  }catch(e){}
}
