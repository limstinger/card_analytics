async function fetchJSON(url){
  const res = await fetch(url);
  if(!res.ok) throw new Error(`HTTP ${res.status} - ${url}`);
  return await res.json();
}

// 숫자 포맷: 큰 값은 조/억 단위로 축에 표시
function fmtNumberKR(n){
  const x = Number(n || 0);
  return new Intl.NumberFormat("ko-KR").format(x);
}
function fmtCompactKR(n){
  const x = Number(n || 0);
  const abs = Math.abs(x);
  if (abs >= 1e12) return (x/1e12).toFixed(1) + "조";
  if (abs >= 1e8)  return (x/1e8).toFixed(1) + "억";
  if (abs >= 1e4)  return (x/1e4).toFixed(1) + "만";
  return fmtNumberKR(x);
}

const state = { cty_rgn_no:"", admi_cty_no:"", from_ymd:"", to_ymd:"" };

function buildQS(extra={}){
  const p = new URLSearchParams();
  const merged = { ...state, ...extra };
  for(const [k,v] of Object.entries(merged)){
    if(v !== null && v !== undefined && String(v).trim() !== "") p.set(k, String(v).trim());
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

function setChips(){
  const el = document.getElementById("active-filters");
  el.innerHTML = "";
  const chips = [];
  if(state.cty_rgn_no) chips.push(`cty_rgn_no=${state.cty_rgn_no}`);
  if(state.from_ymd) chips.push(`from=${state.from_ymd}`);
  if(state.to_ymd) chips.push(`to=${state.to_ymd}`);
  if(chips.length===0) chips.push("전체");

  for(const t of chips){
    const c = document.createElement("div");
    c.className = "chip";
    c.textContent = t;
    el.appendChild(c);
  }
}

function normalizeYmd(s){
  const t = String(s||"").trim();
  if(t==="") return "";
  if(!/^\d{8}$/.test(t)) return "";
  return t;
}

function axisFmt(){
  return { ticks:{ callback:(v)=>fmtCompactKR(v) } };
}

let hourChart, bizChart, sexAgeChart, dayChart, regionsChart;

// ----- KPI -----
async function loadKPI(qs){
  const k = await fetchJSON(`/api/kpi${qs}`);
  document.getElementById("kpi-amt").textContent = fmtNumberKR(k.total_amt);
  document.getElementById("kpi-cnt").textContent = fmtNumberKR(k.total_cnt);
  document.getElementById("kpi-rows").textContent = fmtNumberKR(k.rows);
  const avg = (Number(k.total_cnt) > 0) ? (Number(k.total_amt)/Number(k.total_cnt)) : 0;
  document.getElementById("kpi-avg").textContent = fmtNumberKR(Math.floor(avg));
}

// ----- Charts -----
async function loadHourChart(qs){
  const data = await fetchJSON(`/api/amt_by_hour${qs}`);
  const labels = data.map(d=>d.hour);
  const values = data.map(d=>d.amt);

  const ctx = document.getElementById("chart-hour");
  if(hourChart) hourChart.destroy();
  hourChart = new Chart(ctx,{
    type:"line",
    data:{ labels, datasets:[{ label:"amt", data:values, tension:0.25 }] },
    options:{
      responsive:true,
      maintainAspectRatio:false,
      plugins:{
        legend:{ display:true },
        tooltip:{ callbacks:{ label:(c)=>` ${fmtNumberKR(c.parsed.y)}원` } }
      },
      scales:{ y: axisFmt() }
    }
  });
}

async function loadBizChart(qs){
  const data = await fetchJSON(`/api/top_biz${qs}${qs ? "&" : "?"}n=10`);
  const labels = data.map(d=>d.biz).reverse();
  const values = data.map(d=>d.amt).reverse();

  const ctx = document.getElementById("chart-biz");
  if(bizChart) bizChart.destroy();
  bizChart = new Chart(ctx,{
    type:"bar",
    data:{ labels, datasets:[{ label:"amt", data:values }] },
    options:{
      indexAxis:"y",
      responsive:true,
      maintainAspectRatio:false,
      plugins:{
        legend:{ display:false },
        tooltip:{ callbacks:{ label:(c)=>` ${fmtNumberKR(c.parsed.x)}원` } }
      },
      scales:{
        x: axisFmt(),
        y: { ticks:{ autoSkip:false, maxRotation:0, minRotation:0 } }
      }
    }
  });

  const sub = document.getElementById("biz-sub");
  if(data.length>0 && data[0].avg_ticket !== undefined){
    sub.textContent = `1위(${data[0].biz}) 평균단가(amt/cnt) ≈ ${fmtNumberKR(Math.floor(Number(data[0].avg_ticket)))}원`;
  } else sub.textContent = "";
}

async function loadSexAgeChart(qs){
  const data = await fetchJSON(`/api/sex_age${qs}`);
  const ages = [...new Set(data.map(d=>d.age))].sort((a,b)=>a-b);
  const sexSet = [...new Set(data.map(d=>d.sex))].sort();

  const map = new Map();
  for(const row of data) map.set(`${row.sex}-${row.age}`, row.amt);

  const datasets = sexSet.map(sex=>({
    label: sex,
    data: ages.map(age=>map.get(`${sex}-${age}`)||0)
  }));

  const ctx = document.getElementById("chart-sex-age");
  if(sexAgeChart) sexAgeChart.destroy();
  sexAgeChart = new Chart(ctx,{
    type:"bar",
    data:{ labels:ages, datasets },
    options:{
      responsive:true,
      maintainAspectRatio:false,
      plugins:{
        tooltip:{ callbacks:{ label:(c)=>` ${fmtNumberKR(c.parsed.y)}원` } }
      },
      scales:{ y: axisFmt() }
    }
  });
}

async function loadDayChart(qs){
  const data = await fetchJSON(`/api/amt_by_day${qs}`);
  const labels = data.map(d=>d.day);
  const values = data.map(d=>d.amt);

  const ctx = document.getElementById("chart-day");
  if(dayChart) dayChart.destroy();
  dayChart = new Chart(ctx,{
    type:"bar",
    data:{ labels, datasets:[{ label:"amt", data:values }] },
    options:{
      responsive:true,
      maintainAspectRatio:false,
      plugins:{
        legend:{ display:false },
        tooltip:{ callbacks:{ label:(c)=>` ${fmtNumberKR(c.parsed.y)}원` } }
      },
      scales:{ y: axisFmt() }
    }
  });
}

async function loadTopRegions(qs){
  const data = await fetchJSON(`/api/top_regions${qs}${qs ? "&" : "?"}n=10`);
  const labels = data.map(d => (d.cty_rgn_name ? `${d.cty_rgn_name} (${d.cty_rgn_no})` : String(d.cty_rgn_no))).reverse();
  const values = data.map(d=>d.amt).reverse();
  const codes  = data.map(d=>String(d.cty_rgn_no)).reverse();

  const ctx = document.getElementById("chart-regions");
  if(regionsChart) regionsChart.destroy();
  regionsChart = new Chart(ctx,{
    type:"bar",
    data:{ labels, datasets:[{ label:"amt", data:values }] },
    options:{
      indexAxis:"y",
      responsive:true,
      maintainAspectRatio:false,
      plugins:{
        legend:{ display:false },
        tooltip:{ callbacks:{ label:(c)=>` ${fmtNumberKR(c.parsed.x)}원` } }
      },
      scales:{
        x: axisFmt(),
        y: { ticks:{ autoSkip:false } }
      },
      onClick:(evt, elements)=>{
        if(!elements || elements.length===0) return;
        const idx = elements[0].index;
        const code = codes[idx];
        applyRegion(code);
      }
    }
  });
}

// ----- Region dropdown -----
async function loadRegionsToSelect(){
  const list = await fetchJSON("/api/regions");
  const uniq = new Map();
  for(const r of list){
    const code = String(r.cty_rgn_no);
    if(!uniq.has(code)) uniq.set(code, r.cty_rgn_name || "");
  }

  const sel = document.getElementById("sel-region");
  sel.querySelectorAll("option:not(:first-child)").forEach(o=>o.remove());

  const codes = [...uniq.keys()].sort();
  for(const code of codes){
    const name = uniq.get(code);
    const opt = document.createElement("option");
    opt.value = code;
    opt.textContent = name ? `${name} (${code})` : code;
    sel.appendChild(opt);
  }
}

function applyRegion(code){
  state.cty_rgn_no = String(code||"");
  document.getElementById("sel-region").value = state.cty_rgn_no;
  setChips();
  loadAll();
}

// ----- Map (Leaflet + GeoJSON) -----
let map, geoLayer;

function colorScale(v, minV, maxV){
  // 아주 단순한 스케일(연한~진한)
  if(maxV <= minV) return "#dbeafe";
  const t = (v - minV) / (maxV - minV);
  // 파란 계열 (직접 컬러 고정 피하고 싶으면 유지, 여기선 최소만 사용)
  const a = Math.max(0, Math.min(1, t));
  return `rgba(59,130,246,${0.15 + a*0.65})`;
}

async function initMap(){
  const el = document.getElementById("map");
  if(!el) return;

  map = L.map("map", { zoomControl:true }).setView([37.35, 127.1], 9);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap"
  }).addTo(map);

  // GeoJSON 파일은 네가 프로젝트에 넣어야 함:
  // static/geo/gyeonggi_sigungu.geojson
  try{
    const gj = await fetchJSON("/static/geo/gyeonggi_sigungu.geojson");
    geoLayer = L.geoJSON(gj, {
      style: () => ({ color:"#93c5fd", weight:1, fillColor:"#dbeafe", fillOpacity:0.5 }),
      onEachFeature: (feature, layer) => {
        layer.on("click", () => {
          // ✅ 여기 매핑이 중요:
          // GeoJSON feature.properties에 cty_rgn_no(예: 41450) 같은 코드가 있어야 함
          const code = feature?.properties?.cty_rgn_no || feature?.properties?.SIG_CD || feature?.properties?.sig_cd;
          if(code) applyRegion(code);
        });
      }
    }).addTo(map);

    document.getElementById("map-status").textContent = "지도 로드 완료 · 시군구 클릭하면 필터가 적용됩니다.";
  }catch(e){
    console.warn("GeoJSON not found or invalid:", e);
    document.getElementById("map-status").textContent =
      "지도 표시 실패: /static/geo/gyeonggi_sigungu.geojson 파일이 필요합니다.";
  }
}

async function paintMapByData(qs){
  if(!geoLayer) return;

  // 전체 지역 amt
  const rows = await fetchJSON(`/api/amt_by_region${qs}`);
  const m = new Map(rows.map(r => [String(r.cty_rgn_no), Number(r.amt||0)]));

  const vals = rows.map(r=>Number(r.amt||0));
  const minV = Math.min(...vals, 0);
  const maxV = Math.max(...vals, 0);

  geoLayer.eachLayer(layer => {
    const f = layer.feature;
    const code = String(f?.properties?.cty_rgn_no || f?.properties?.SIG_CD || f?.properties?.sig_cd || "");
    const v = m.get(code) || 0;
    layer.setStyle({
      fillColor: colorScale(v, minV, maxV),
      fillOpacity: 0.85,
      color: "#60a5fa",
      weight: 1
    });
    layer.bindTooltip(`${code} · ${fmtCompactKR(v)} (${fmtNumberKR(v)}원)`, { sticky:true });
  });
}

// ----- Orchestration -----
async function loadAll(){
  const qs = buildQS();
  await loadKPI(qs);
  await loadTopRegions(qs);
  await loadHourChart(qs);
  await loadBizChart(qs);
  await loadSexAgeChart(qs);
  await loadDayChart(qs);
  await paintMapByData(qs); // 지도 색칠 동기화
}

function bindUI(){
  const sel = document.getElementById("sel-region");
  const inpFrom = document.getElementById("inp-from");
  const inpTo   = document.getElementById("inp-to");
  const btnApply= document.getElementById("btn-apply");
  const btnReset= document.getElementById("btn-reset");

  sel.addEventListener("change", ()=>{
    state.cty_rgn_no = sel.value || "";
    setChips();
    loadAll();
  });

  btnApply.addEventListener("click", ()=>{
    state.from_ymd = normalizeYmd(inpFrom.value);
    state.to_ymd   = normalizeYmd(inpTo.value);

    if(inpFrom.value && !state.from_ymd) return alert("from_ymd는 YYYYMMDD 8자리 숫자만 가능");
    if(inpTo.value && !state.to_ymd) return alert("to_ymd는 YYYYMMDD 8자리 숫자만 가능");

    setChips();
    loadAll();
  });

  btnReset.addEventListener("click", ()=>{
    state.cty_rgn_no=""; state.admi_cty_no=""; state.from_ymd=""; state.to_ymd="";
    sel.value=""; inpFrom.value=""; inpTo.value="";
    setChips();
    loadAll();
  });
}

async function init(){
  setChips();
  bindUI();
  await loadRegionsToSelect();
  await initMap();
  await loadAll();
}

init();
