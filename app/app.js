(function(){
"use strict";
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nf=new Intl.NumberFormat("vi-VN");
const num=n=>nf.format(Math.max(0,Math.round(Number(n)||0)));

const P={facebook:{name:"Facebook",v:"--fb"},youtube:{name:"YouTube",v:"--yt"},tiktok:{name:"TikTok",v:"--tt"},threads:{name:"Threads",v:"--th"},x:{name:"X",v:"--x"}};
const PO=["facebook","youtube","tiktok","threads","x"];
const ROLE={content:"Content",content_aff:"Content + AFF",aff:"Chuyên AFF",business:"Bán hàng thương hiệu",support:"Hỗ trợ"};
const ROLE_O=["content","content_aff","aff","business","support"];
const STATUS={active:"Đang chạy",building:"Đang xây",paused:"Tạm dừng",limited:"Bị hạn chế"};
const QSTATUS={draft:"Nháp",scheduled:"Đã hẹn giờ",posting:"Agent đang đăng",posted:"Đã đăng",failed:"Lỗi",skipped:"Bỏ qua"};
const CSTATUS={draft:"Ý tưởng",ready:"Sẵn sàng",posted:"Đã dùng"};

/* Mốc điều kiện kiếm tiền, công khai tại 14/12/2026. Nền tảng có thể đổi. */
const MONET={
  youtube:[
    {label:"YPP bậc mở rộng (Memberships, Supers, Shopping)",items:[["Subscriber",500,"followers"],["Giờ xem hợp lệ 365 ngày",3000,"watchHours"]],
     note:"Cần thêm 3 video công khai hợp lệ trong 90 ngày. Có thể thay giờ xem bằng 3 triệu view Shorts hợp lệ trong 90 ngày."},
    {label:"YPP đầy đủ (doanh thu quảng cáo + Premium)",items:[["Subscriber",1000,"followers"],["Giờ xem hợp lệ 365 ngày",4000,"watchHours"]],
     note:"Có thể thay giờ xem bằng 10 triệu view Shorts hợp lệ trong 90 ngày. Video riêng tư, không công khai và Shorts không tính vào giờ xem."}],
  tiktok:[{label:"Creator Rewards Program",items:[["Follower",10000,"followers"],["View 30 ngày",100000,"views30d"]],
     note:"Tài khoản cá nhân, đủ 18 tuổi, video từ 1 phút trở lên và đạt lượng view For You tối thiểu mới bắt đầu tính thưởng. Chương trình chỉ mở ở một số quốc gia."}],
  facebook:[{label:"Facebook Stars",items:[["Follower",500,"followers"]],
     note:"Cần giữ đủ 500 follower trong 30 ngày liên tiếp. Content Monetization là chương trình theo lời mời, Meta không công bố mốc follower; bật Chế độ chuyên nghiệp và kiểm tra mục Kiếm tiền trong Meta Business Suite hằng tháng. Subscriptions cần 5.000 follower."}],
  x:[{label:"Original Content Rewards",items:[["Follower",500,"followers"]],
     note:"Cần thuê bao X Premium và follower là tài khoản thật, đã xác minh. Creator Revenue Sharing cũ đã đóng từ 07/09/2026 và được thay bằng chương trình này; mốc chi tiết xem trong Creator Studio → Original Content Rewards."}],
  threads:[{label:"Chưa có chương trình kiếm tiền công khai",items:[],
     note:"Meta mới thử nghiệm thưởng theo lời mời, chưa công bố điều kiện chung. Vai trò chính của Threads vẫn là kéo khách về Web Shop và nhóm Zalo qua link bio."}]
};

const LS = "ptcm_v1";
const SLOT_TYPES = [
  ["tiktok-content-aff", "tiktok", "Tài khoản doanh nghiệp", "content_aff"],
  ["facebook-content", "facebook", "Hồ sơ cá nhân", "content"],
  ["facebook-chuyen-aff", "facebook", "Trang (Page)", "aff"],
  ["x-content", "x", "Hồ sơ cá nhân", "content"],
  ["youtube-content", "youtube", "Kênh", "content"],
  ["threads-content-aff", "threads", "Hồ sơ cá nhân", "content_aff"]
];
const emptyState = () => ({
  channels: SLOT_TYPES.map(([id, platform, kind, role]) => ({
    id, platform, kind, role, name: P[platform].name + " · " + ROLE[role],
    status: "building", target: 2, connected: false, autoPost: false
  })),
  posts: {}, queue: [], contents: []
});
const uid = prefix => prefix + (globalThis.crypto?.randomUUID?.() ??
  Date.now().toString(36) + Math.random().toString(36).slice(2));
let data = emptyState();
let {channels, posts, queue, contents} = data;
let rawData = null;

function setData(next){
  data = next;
  ({channels, posts, queue, contents} = next);
}
function readData(value){
  const snapshot = JSON.parse(value);
  if (snapshot.version !== undefined && snapshot.version !== 1) throw new Error("Phiên bản bản sao không được hỗ trợ.");
  const validId = id => typeof id === "string" && /^[a-z0-9_-]{1,100}$/i.test(id);
  const recordSets = [
    ["channels", row => Object.hasOwn(P, row.platform) && Object.hasOwn(ROLE, row.role)
      && Object.hasOwn(STATUS, row.status) && typeof row.name === "string"],
    ["queue", row => validId(row.channelId) && Object.hasOwn(QSTATUS, row.status) && typeof row.title === "string"],
    ["contents", row => Object.hasOwn(CSTATUS, row.status) && typeof row.title === "string"]
  ];
  const primitiveFields = row => Object.values(row).every(value =>
    value === null || ["string", "number", "boolean"].includes(typeof value));
  for (const [key, check] of recordSets) {
    const rows = snapshot[key];
    if (!Array.isArray(rows) || !rows.every(row => row && validId(row.id) && primitiveFields(row) && check(row))
        || new Set(rows.map(row => row.id)).size !== rows.length) {
      throw new Error("Dữ liệu không hợp lệ: " + key);
    }
  }
  const {channels, queue, contents, posts} = snapshot;
  if (!posts || typeof posts !== "object" || Array.isArray(posts) ||
      !Object.entries(posts).every(([key, row]) => row && validId(row.channelId) &&
        typeof row.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
        key === row.channelId + "__" + row.date && Number.isSafeInteger(row.count) && row.count >= 0)) {
    throw new Error("Dữ liệu nhật ký không hợp lệ.");
  }
  return {channels, queue, contents, posts};
}
function bannerError(message){
  const banner = $("#stateBanner");
  banner.textContent = message;
  banner.dataset.error = "true";
}
function commit(next){
  try {
    if (localStorage.getItem(LS) !== rawData) {
      throw new Error("Dữ liệu đã thay đổi ở tab khác. Hãy tải lại trang trước khi lưu.");
    }
    const raw = JSON.stringify(next);
    localStorage.setItem(LS, raw);
    rawData = raw;
  } catch (err) {
    bannerError("Không lưu được dữ liệu. " + err.message);
    return false;
  }
  setData(next);
  renderAll();
  return true;
}
function boot(){
  try {
    rawData = localStorage.getItem(LS);
    if (rawData !== null) setData(readData(rawData));
  } catch (err) {
    bannerError("Không đọc được dữ liệu đã lưu. " + err.message);
  }
  renderAll();
}
function upsert(rows, record){
  const index = rows.findIndex(row => row.id === record.id);
  if (index === -1) return [...rows, record];
  const updated = rows.slice();
  updated[index] = record;
  return updated;
}
function put(key, record){
  return commit({...data, [key]: upsert(data[key], record)});
}
function drop(key, id){
  return commit({...data, [key]: data[key].filter(row => row.id !== id)});
}
function updatePosts(channelId, date, count){
  const updated = {...posts};
  const key = channelId + "__" + date;
  if (count > 0) updated[key] = {channelId, date, count};
  else delete updated[key];
  return updated;
}
function setPost(channelId, date, count){
  return commit({...data, posts: updatePosts(channelId, date, count)});
}
const postCount = (channelId, date) => posts[channelId + "__" + date]?.count || 0;

$("#exportData").addEventListener("click", () => {
  const file = new Blob([JSON.stringify({version: 1, ...data}, null, 2)], {type: "application/json"});
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = "patrick-tech-" + today() + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  $("#dataStatus").textContent = "Đã xuất bản sao.";
});
$("#importData").addEventListener("click", () => $("#backupFile").click());
$("#backupFile").addEventListener("change", async event => {
  const input = event.target;
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  const status = $("#dataStatus");
  try {
    if (file.size > 5_000_000) throw new Error("Tệp vượt quá 5 MB.");
    const next = readData(await file.text());
    if (!confirm("Nhập " + next.channels.length + " kênh và " + next.queue.length
      + " bài? Dữ liệu hiện tại trên thiết bị này sẽ được thay bằng bản sao.")) return;
    status.textContent = commit(next) ? "Đã nhập bản sao." : "Chưa lưu được bản sao trên thiết bị.";
  } catch (err) {
    status.textContent = "Không nhập được bản sao. " + err.message;
  }
});
window.addEventListener("storage", event => {
  if (event.key !== LS) return;
  try {
    setData(event.newValue === null ? emptyState() : readData(event.newValue));
    rawData = event.newValue;
    renderAll();
  } catch (err) {
    bannerError("Không đọc được dữ liệu cập nhật. " + err.message);
  }
});

/* ---------- ngày giờ ---------- */
const ZONE_OFFSET = 7 * 60 * 60 * 1000;
function nowLocal(date = new Date()){
  return new Date(date.getTime() + ZONE_OFFSET).toISOString().slice(0, 16);
}
const today = () => nowLocal().slice(0, 10);
function lastDays(count, end = today()){
  const base = Date.parse(end + "T12:00:00Z");
  return Array.from({length: count}, (_, index) =>
    new Date(base - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10));
}
function dLabel(day){
  const date = new Date(day + "T12:00:00Z");
  return ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][date.getUTCDay()] + " "
    + date.getUTCDate() + "/" + (date.getUTCMonth() + 1);
}
function timestamp(value){
  if (typeof value !== "string" || !value) return NaN;
  return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/i.test(value) ? value : value + "+07:00");
}
function whenLabel(value){
  const time = timestamp(value);
  if (!value) return "chưa hẹn giờ";
  if (!Number.isFinite(time)) return value;
  const [day, hour] = nowLocal(new Date(time)).split("T");
  return (day === today() ? "Hôm nay" : dLabel(day)) + " " + hour;
}
const qDate = q => typeof q.scheduledAt === "string" ? q.scheduledAt.slice(0, 10) : "";

/* ---------- định tuyến ---------- */
let current={view:"overview",id:null};
function route(){
  const h=(location.hash||"").replace(/^#/,"");
  if(h.indexOf("ch-")===0)current={view:"channel",id:h.slice(3)};
  else current={view:["overview","channels","schedule","content","money","agent"].indexOf(h)>=0?h:"overview",id:null};
  $$(".view").forEach(v=>v.hidden=true);
  const el=$("#view-"+current.view);if(el)el.hidden=false;
  const act=current.view==="channel"?"channels":current.view;
  $$(".tab").forEach(t=>t.setAttribute("aria-current",String(t.dataset.v===act)));
  window.scrollTo(0,0);
  renderAll();
}
const go=h=>{if(location.hash==="#"+h)route();else location.hash=h};

/* ---------- render ---------- */
let filterP="all", filterS="all", filterR="all", qFilter="open";
function renderAll(){
  if(current.view==="overview"){renderTiles();renderPlatforms();renderMatrix();renderAlerts()}
  else if(current.view==="channels"){renderFilters();renderRows()}
  else if(current.view==="channel")renderDetail();
  else if(current.view==="schedule"){renderQueue();renderLog()}
  else if(current.view==="content")renderContent();
  else if(current.view==="money")renderMoney();
}
const byId=id=>channels.find(c=>c.id===id);
const chTarget=c=>c&&c.target!=null?Number(c.target)||0:2;
const openQ=()=>queue.filter(q=>q.status==="draft"||q.status==="scheduled"||q.status==="posting");

function renderTiles(){
  const act=channels.filter(c=>c.status==="active");
  const fol=channels.reduce((s,c)=>s+(Number(c.followers)||0),0);
  const todayPosts=channels.reduce((s,c)=>s+postCount(c.id,today()),0);
  const target=channels.filter(c=>c.status==="active"||c.status==="building").reduce((s,c)=>s+chTarget(c),0);
  const due=queue.filter(q=>q.status==="scheduled"&&q.scheduledAt&&timestamp(q.scheduledAt)<=new Date()).length;
  const t=[
    {k:"Kênh đang chạy",v:num(act.length),s:num(channels.filter(c=>c.connected).length)+"/"+num(channels.length)+" tài khoản đã đăng nhập"},
    {k:"Tổng follower",v:num(fol),s:"số tự nhập, cập nhật tay"},
    {k:"Bài đăng hôm nay",v:num(todayPosts)+" / "+num(target),s:target&&todayPosts>=target?"đã đạt mục tiêu ngày":"còn thiếu "+num(Math.max(0,target-todayPosts))+" bài"},
    {k:"Bài trong hàng đợi",v:num(openQ().length),s:due?num(due)+" bài đã tới giờ đăng":"không có bài quá hạn"}
  ];
  $("#tiles").innerHTML=t.map(x=>'<div class="tile"><div class="k">'+esc(x.k)+'</div><div class="v">'+x.v+'</div><div class="s">'+esc(x.s)+"</div></div>").join("");
}

function renderPlatforms(){
  $("#pgrid").innerHTML=PO.map(p=>{
    const list=channels.filter(c=>c.platform===p);
    const ids=list.map(c=>c.id);
    const fol=list.reduce((s,c)=>s+(Number(c.followers)||0),0);
    const tp=list.reduce((s,c)=>s+postCount(c.id,today()),0);
    const q=queue.filter(x=>ids.indexOf(x.channelId)>=0&&(x.status==="scheduled"||x.status==="draft")).length;
    return '<div class="pcard" style="--pc:var('+P[p].v+')"><h3><span class="dot"></span>'+esc(P[p].name)+"</h3>"+
      '<div class="prow"><span>Số kênh</span><b>'+num(list.length)+"</b></div>"+
      '<div class="prow"><span>Follower</span><b>'+num(fol)+"</b></div>"+
      '<div class="prow"><span>Bài hôm nay</span><b>'+num(tp)+"</b></div>"+
      '<div class="prow"><span>Đang chờ đăng</span><b>'+num(q)+"</b></div></div>";
  }).join("");
}

function renderMatrix(){
  const cols=[["content"],["content_aff"],["aff"],["business","support"]];
  $("#roleMatrix").innerHTML=PO.map(p=>"<tr><td>"+pb(p)+"</td>"+cols.map(rs=>{
    const list=channels.filter(c=>c.platform===p&&rs.indexOf(c.role)>=0);
    return "<td>"+(list.length?list.map(c=>'<a class="link" href="#ch-'+esc(c.id)+'">'+esc(c.name)+"</a>").join("<br>"):'<span style="color:var(--ink3)">—</span>')+"</td>";
  }).join("")+"</tr>").join("");
}
function renderAlerts(){
  const out=[];
  queue.filter(q=>q.status==="failed").forEach(q=>{const c=byId(q.channelId);
    out.push(["b","Bài <b>"+esc(q.title||"(không tên)")+"</b>"+(c?" trên "+esc(c.name):"")+" báo lỗi khi đăng"+(q.error?": "+esc(String(q.error).slice(0,120)):".")]);});
  queue.filter(q=>q.status==="scheduled"&&q.scheduledAt&&timestamp(q.scheduledAt)<=new Date()).forEach(q=>{const c=byId(q.channelId);
    out.push(["w","Bài <b>"+esc(q.title||"(không tên)")+"</b>"+(c?" ("+esc(c.name)+")":"")+" đã tới giờ đăng lúc "+esc(whenLabel(q.scheduledAt))+"."]);});
  queue.filter(q=>q.affLink&&!q.disclosure&&(q.status==="scheduled"||q.status==="posting")).forEach(q=>{const c=byId(q.channelId);
    out.push(["b","Bài <b>"+esc(q.title||"(không tên)")+"</b>"+(c?" ("+esc(c.name)+")":"")+" có link affiliate nhưng chưa gắn nhãn quảng cáo. Agent sẽ không đăng bài này."]);});
  const nc=channels.filter(c=>!c.connected);
  if(nc.length)out.push(["w",num(nc.length)+" tài khoản chưa đăng nhập: "+nc.map(c=>'<a class="link" href="#ch-'+esc(c.id)+'">'+esc(c.name)+"</a>").join(", ")+". Bấm Sửa ở từng kênh để điền tên, link và đánh dấu đã đăng nhập."]);
  channels.filter(c=>c.status==="limited").forEach(c=>out.push(["b","<b>"+esc(c.name)+"</b> đang bị hạn chế trên "+esc(P[c.platform]?P[c.platform].name:c.platform)+". Kiểm tra thông báo vi phạm và tạm dừng đăng cho tới khi gỡ."]));
  channels.filter(c=>c.status==="active").forEach(c=>{const tg=chTarget(c),got=postCount(c.id,today());
    if(tg>0&&got<tg)out.push(["w","<b>"+esc(c.name)+"</b> hôm nay mới có "+num(got)+"/"+num(tg)+" bài."]);});
  if(!channels.length)out.push(["w","Chưa có kênh nào trong hệ thống. Thêm các kênh đang dùng để bắt đầu theo dõi."]);
  if(!out.length)out.push(["g","Mọi kênh đang chạy đều đạt mục tiêu bài hôm nay, không có bài quá hạn và không kênh nào bị hạn chế."]);
  $("#alerts").innerHTML=out.slice(0,14).map(x=>'<li><span class="ic '+x[0]+'">'+(x[0]==="g"?"✓":x[0]==="b"?"✕":"!")+"</span><span>"+x[1]+"</span></li>").join("");
}

function renderFilters(){
  const f=['<button class="chip" data-f="p" data-val="all" aria-pressed="'+(filterP==="all")+'">Tất cả nền tảng</button>'];
  PO.forEach(p=>f.push('<button class="chip" data-f="p" data-val="'+p+'" aria-pressed="'+(filterP===p)+'">'+esc(P[p].name)+" ("+channels.filter(c=>c.platform===p).length+")</button>"));
  f.push('<span style="width:10px"></span><button class="chip" data-f="s" data-val="all" aria-pressed="'+(filterS==="all")+'">Mọi trạng thái</button>');
  Object.keys(STATUS).forEach(s=>f.push('<button class="chip" data-f="s" data-val="'+s+'" aria-pressed="'+(filterS===s)+'">'+esc(STATUS[s])+"</button>"));
  f.push('<span style="flex-basis:100%;height:0"></span><button class="chip" data-f="r" data-val="all" aria-pressed="'+(filterR==="all")+'">Mọi loại kênh</button>');
  ROLE_O.forEach(r=>f.push('<button class="chip" data-f="r" data-val="'+r+'" aria-pressed="'+(filterR===r)+'">'+esc(ROLE[r])+" ("+channels.filter(c=>c.role===r).length+")</button>"));
  $("#filters").innerHTML=f.join("");
}
function visible(){
  return channels.filter(c=>(filterP==="all"||c.platform===filterP)&&(filterS==="all"||c.status===filterS)&&(filterR==="all"||c.role===filterR))
    .sort((a,b)=>(PO.indexOf(a.platform)-PO.indexOf(b.platform))||String(a.name||"").localeCompare(String(b.name||""),"vi"));
}
const pb=p=>{const x=P[p]||{name:p,v:"--acc"};
  return '<span class="pbadge" style="color:var('+x.v+')"><span class="dot" style="background:var('+x.v+')"></span>'+esc(x.name)+"</span>"};

function renderRows(){
  $("#chEmpty").hidden=channels.length>0;
  $("#rows").innerHTML=visible().map(c=>{
    const tg=chTarget(c), got=postCount(c.id,today());
    const pend=queue.filter(q=>q.channelId===c.id&&(q.status==="scheduled"||q.status==="draft")).length;
    return "<tr>"+
      '<td><a class="link cname" href="#ch-'+esc(c.id)+'">'+esc(c.name)+"</a>"+(c.handle?'<div class="chandle">'+esc(c.handle)+"</div>":"")+"</td>"+
      "<td>"+pb(c.platform)+"</td>"+
      "<td>"+esc(ROLE[c.role]||c.role||"")+(c.autoPost?' <span class="auto">AUTO</span>':"")+(c.connected?"":' <span class="st paused">Chưa đăng nhập</span>')+"</td>"+
      '<td class="num">'+num(c.followers)+'</td><td class="num">'+num(c.views30d)+"</td>"+
      '<td><span class="st '+esc(c.status||"active")+'">'+esc(STATUS[c.status]||c.status||"")+"</span></td>"+
      '<td class="num"><span class="cell"><span class="cnt '+(tg&&got>=tg?"hit":"miss")+'">'+num(got)+"/"+num(tg)+'</span><span class="stepper"><button type="button" data-act="minus" data-id="'+esc(c.id)+'">−</button><button type="button" data-act="plus" data-id="'+esc(c.id)+'">+</button></span></span></td>'+
      '<td class="num">'+num(pend)+"</td>"+
      '<td><span class="acts"><button class="btn sm" data-act="edit" data-id="'+esc(c.id)+'">Sửa</button><button class="btn sm gh" data-act="del" data-id="'+esc(c.id)+'">Xóa</button></span></td>'+
      "</tr>";
  }).join("");
}

/* ----- trang chi tiết kênh ----- */
function spark(chId,days){
  const vals=days.map(d=>postCount(chId,d));
  const max=Math.max(1,...vals), W=100/days.length;
  const bars=vals.map((v,i)=>{
    const h=v/max*74, y=84-h;
    return '<rect class="'+(v?"":"low")+'" x="'+(i*W+W*0.18).toFixed(2)+'" y="'+(v?y.toFixed(1):82)+'" width="'+(W*0.64).toFixed(2)+'" height="'+(v?Math.max(1.5,h).toFixed(1):2)+'" rx="0.6"></rect>';
  }).join("");
  const lab=[0,Math.floor(days.length/2),days.length-1].map(i=>"<span>"+esc(dLabel(days[i]).slice(3))+"</span>").join("");
  return '<svg class="chart" viewBox="0 0 100 86" preserveAspectRatio="none" aria-hidden="true">'+bars+"</svg>"+
    '<div class="chartlab">'+lab+"</div>";
}
function renderDetail(){
  const c=byId(current.id);
  if(!c){$("#chDetail").innerHTML='<div class="card empty">Không tìm thấy kênh này. <a class="link" href="#channels">Về danh sách kênh</a></div>';return}
  const days30=lastDays(30), days7=lastDays(7);
  const sum30=days30.reduce((s,d)=>s+postCount(c.id,d),0);
  const sum7=days7.reduce((s,d)=>s+postCount(c.id,d),0);
  const tg=chTarget(c);
  let streak=0;for(let i=days30.length-1;i>=0;i--){if(tg&&postCount(c.id,days30[i])>=tg)streak++;else break}
  const hitDays=days30.filter(d=>tg&&postCount(c.id,d)>=tg).length;
  const mine=queue.filter(q=>q.channelId===c.id).sort((a,b)=>String(a.scheduledAt||"").localeCompare(String(b.scheduledAt||"")));
  const upcoming=mine.filter(q=>q.status==="draft"||q.status==="scheduled"||q.status==="posting");
  const donePosts=mine.filter(q=>q.status==="posted").slice(-5).reverse();
  const tiers=monetTiers(c);
  const money=tiers.map(t=>{
    if(!t.items.length)return '<div class="kv"><span>'+esc(t.label)+"</span><b>—</b></div>";
    return t.items.map(i=>'<div class="req"><div class="rl"><span>'+esc(i.label)+'</span><b>'+num(i.have)+" / "+num(i.need)+'</b></div><div class="bar"><i class="'+(i.done?"done":"")+'" style="width:'+i.pct.toFixed(1)+'%"></i></div></div>').join("");
  }).join("");
  $("#chDetail").innerHTML=
    '<div class="chead"><div><div class="meta">'+pb(c.platform)+'<span class="st '+esc(c.status)+'">'+esc(STATUS[c.status]||"")+"</span>"+(c.autoPost?'<span class="auto">AUTO</span>':"")+(c.connected?'<span class="st active">Đã đăng nhập</span>':'<span class="st paused">Chưa đăng nhập</span>')+"</div>"+
      "<h1>"+esc(c.name)+'</h1><div class="meta">'+esc(c.kind||"")+" · "+esc(ROLE[c.role]||"")+(c.handle?" · "+esc(c.handle):"")+
      ((c.url||"").indexOf("https://")===0?' · <a class="link" href="'+esc(c.url)+'" target="_blank" rel="noopener">Mở kênh</a>':"")+"</div></div>"+
      '<div class="sp"><a class="btn sm" href="#channels">← Danh sách</a><button class="btn sm" data-act="edit" data-id="'+esc(c.id)+'">Sửa kênh</button><button class="btn pri sm" data-act="qnew" data-ch="'+esc(c.id)+'">Lên lịch bài</button></div></div>'+
    '<div class="tiles" style="margin-bottom:14px">'+
      '<div class="tile"><div class="k">Follower</div><div class="v">'+num(c.followers)+'</div><div class="s">view 30 ngày: '+num(c.views30d)+"</div></div>"+
      '<div class="tile"><div class="k">Bài 30 ngày</div><div class="v">'+num(sum30)+'</div><div class="s">trung bình '+(sum30/30).toFixed(1).replace(".",",")+" bài/ngày</div></div>"+
      '<div class="tile"><div class="k">Bài 7 ngày</div><div class="v">'+num(sum7)+'</div><div class="s">mục tiêu '+num(tg*7)+" bài</div></div>"+
      '<div class="tile"><div class="k">Chuỗi ngày đạt mục tiêu</div><div class="v">'+num(streak)+'</div><div class="s">'+num(hitDays)+"/30 ngày đạt mục tiêu</div></div>"+
    "</div>"+
    '<div class="two"><div class="box"><h3>Nhịp đăng 30 ngày</h3>'+spark(c.id,days30)+
      '<p class="tiny muted" style="margin:8px 0 0">Mỗi cột là một ngày. Cột xám là ngày không đăng bài nào.</p></div>'+
      '<div class="box"><h3>Tiến độ kiếm tiền</h3>'+(money||'<p class="tiny muted">Nền tảng này chưa có chương trình công khai.</p>')+
      '<div class="mnote tiny">'+esc(tiers.map(t=>t.note).join(" "))+"</div></div></div>"+
    '<h2 class="sec">Sắp đăng trên kênh này</h2><div class="tablewrap"><table><thead><tr><th>Thời gian</th><th>Tiêu đề</th><th>Trạng thái</th><th></th></tr></thead><tbody>'+
      (upcoming.length?upcoming.map(qRow).join(""):'<tr><td colspan="4" class="empty">Chưa có bài nào chờ đăng cho kênh này.</td></tr>')+"</tbody></table></div>"+
    (donePosts.length?'<h2 class="sec">Bài đã đăng gần đây</h2><div class="tablewrap"><table><thead><tr><th>Thời gian</th><th>Tiêu đề</th><th>Link</th></tr></thead><tbody>'+
      donePosts.map(q=>"<tr><td class=when>"+esc(whenLabel(q.postedAt||q.scheduledAt))+"</td><td>"+esc(q.title||"")+"</td><td>"+
      ((q.postUrl||"").indexOf("https://")===0?'<a class="link" href="'+esc(q.postUrl)+'" target="_blank" rel="noopener">Mở bài</a>':'<span class="muted tiny">chưa có link</span>')+"</td></tr>").join("")+"</tbody></table></div>":"")+
    (c.note?'<h2 class="sec">Ghi chú</h2><div class="box"><div class="notebox">'+esc(c.note)+"</div></div>":"")+
    (c.bestTimes?'<p class="tiny muted" style="margin-top:12px">Khung giờ đăng ưa thích: '+esc(c.bestTimes)+"</p>":"")+
    (c.credRef?'<p class="tiny muted" style="margin-top:6px">Thông tin đăng nhập lưu tại: '+esc(c.credRef)+"</p>":"");
}

/* ----- hàng đợi ----- */
function qRow(q,showCh){
  const c=byId(q.channelId);
  const over=q.status==="scheduled"&&q.scheduledAt&&timestamp(q.scheduledAt)<=new Date();
  return "<tr>"+
    '<td class="when'+(over?" over":"")+'">'+esc(whenLabel(q.scheduledAt))+"</td>"+
    (showCh?"<td>"+(c?'<a class="link" href="#ch-'+esc(c.id)+'">'+esc(c.name)+"</a> "+pb(c.platform):'<span class="muted">kênh đã xóa</span>')+"</td>":"")+
    '<td><div class="qtitle">'+esc(q.title||"(không tên)")+"</div>"+(q.body?'<div class="qbody">'+esc(String(q.body).replace(/\s+/g," ").slice(0,90))+"</div>":"")+"</td>"+
    '<td><span class="st '+esc(q.status||"draft")+'">'+esc(QSTATUS[q.status]||q.status||"")+"</span>"+(q.autoPost?' <span class="auto">AUTO</span>':"")+(q.affLink?' <span class="auto" style="color:var(--warn);border-color:color-mix(in srgb,var(--warn) 45%,transparent)">AFF</span>':"")+"</td>"+
    '<td><span class="acts">'+
      (q.status==="posted"?"":'<button class="btn sm" data-act="qdone" data-id="'+esc(q.id)+'">Đã đăng</button>')+
      '<button class="btn sm" data-act="qedit" data-id="'+esc(q.id)+'">Sửa</button>'+
      '<button class="btn sm gh" data-act="qdel" data-id="'+esc(q.id)+'">Xóa</button></span></td>'+
    "</tr>";
}
function renderQueue(){
  const f=[["open","Đang chờ"],["posted","Đã đăng"],["failed","Lỗi"],["all","Tất cả"]];
  $("#qfilters").innerHTML=f.map(x=>'<button class="chip" data-qf="'+x[0]+'" aria-pressed="'+(qFilter===x[0])+'">'+esc(x[1])+"</button>").join("")+
    '<button class="btn pri sm" style="margin-left:auto" data-act="qnew">+ Lên lịch bài</button>';
  let list=queue.slice();
  if(qFilter==="open")list=list.filter(q=>q.status==="draft"||q.status==="scheduled"||q.status==="posting");
  else if(qFilter!=="all")list=list.filter(q=>q.status===qFilter);
  list.sort((a,b)=>String(a.scheduledAt||"9999").localeCompare(String(b.scheduledAt||"9999")));
  const now=Date.now();
  const g={over:[],today:[],soon:[],other:[]};
  list.forEach(q=>{
    const d=q.scheduledAt?timestamp(q.scheduledAt):null;
    if(q.status==="posted"||q.status==="failed"||q.status==="skipped")g.other.push(q);
    else if(q.status==="scheduled"&&d&&d<=now)g.over.push(q);
    else if(q.scheduledAt&&qDate(q)===today())g.today.push(q);
    else g.soon.push(q);
  });
  const sec=(title,arr)=>arr.length?'<div class="qgroup"><h3>'+title+" ("+arr.length+')</h3><div class="tablewrap"><table style="min-width:800px"><thead><tr><th>Thời gian</th><th>Kênh</th><th>Bài</th><th>Trạng thái</th><th></th></tr></thead><tbody>'+arr.map(q=>qRow(q,true)).join("")+"</tbody></table></div></div>":"";
  const html=sec("Đã tới giờ, chưa đăng",g.over)+sec("Hôm nay",g.today)+sec("Sắp tới",g.soon)+sec("Đã xử lý",g.other);
  $("#queueGroups").innerHTML=html||'<div class="card empty">Chưa có bài nào trong hàng đợi. Bấm <b>+ Lên lịch bài</b> để thêm.</div>';
}
function renderLog(){
  const list=visible();
  $("#logEmpty").hidden=channels.length>0;
  const end=$("#logDate").value||today(), days=lastDays(7,end);
  $("#logHead").innerHTML="<th>Kênh</th>"+days.map(d=>'<th class="daycol'+(d===today()?" today":"")+'">'+esc(dLabel(d))+"</th>").join("")+'<th class="num">Tổng</th>';
  $("#logRows").innerHTML=list.map(c=>{
    const tg=chTarget(c);let sum=0;
    const cells=days.map(d=>{const n=postCount(c.id,d);sum+=n;
      return '<td class="daycol'+(d===today()?" today":"")+'"><span class="cell"><span class="cnt '+(tg&&n>=tg?"hit":"miss")+'">'+num(n)+'</span><span class="stepper"><button type="button" data-act="dminus" data-id="'+esc(c.id)+'" data-d="'+d+'">−</button><button type="button" data-act="dplus" data-id="'+esc(c.id)+'" data-d="'+d+'">+</button></span></span></td>'}).join("");
    return '<tr><td><a class="link cname" href="#ch-'+esc(c.id)+'">'+esc(c.name)+"</a> "+pb(c.platform)+"</td>"+cells+
      '<td class="num"><b>'+num(sum)+'</b> <span class="tiny" style="color:var(--ink3)">/ '+num(tg*7)+"</span></td></tr>";
  }).join("");
}

/* ----- kho nội dung ----- */
function renderContent(){
  $("#contentEmpty").hidden=contents.length>0;
  $("#contentGrid").innerHTML=contents.slice().sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||""))).map(c=>
    '<div class="cc">'+(c.topic?'<div class="topic">'+esc(c.topic)+"</div>":"")+
    "<h3>"+esc(c.title||"(không tên)")+"</h3>"+
    (c.body?"<p>"+esc(String(c.body).slice(0,240))+(String(c.body).length>240?"…":"")+"</p>":"")+
    '<div class="foot"><span class="st '+esc(c.status||"draft")+'">'+esc(CSTATUS[c.status]||c.status||"")+"</span>"+
    '<span class="acts" style="margin-left:auto"><button class="btn sm pri" data-act="cspread" data-id="'+esc(c.id)+'">Rải lịch</button>'+
    '<button class="btn sm" data-act="cedit" data-id="'+esc(c.id)+'">Sửa</button>'+
    '<button class="btn sm gh" data-act="cdel" data-id="'+esc(c.id)+'">Xóa</button></span></div></div>').join("");
}

/* ----- kiếm tiền ----- */
function monetTiers(c){
  return (MONET[c.platform]||[]).map(t=>{
    const items=t.items.map(x=>{const have=Number(c[x[2]])||0;
      return {label:x[0],need:x[1],have:have,pct:x[1]?Math.min(100,have/x[1]*100):0,done:have>=x[1]}});
    return {label:t.label,note:t.note,items:items,met:items.length>0&&items.every(i=>i.done)};
  });
}
function renderMoney(){
  const list=visible().filter(c=>c.status!=="paused");
  if(!list.length){$("#moneyList").innerHTML='<div class="card empty">Chưa có kênh nào để theo dõi.</div>';return}
  $("#moneyList").innerHTML=list.map(c=>{
    const body=monetTiers(c).map(t=>{
      const reqs=t.items.map(i=>'<div class="req"><div class="rl"><span>'+esc(i.label)+'</span><b>'+num(i.have)+" / "+num(i.need)+'</b></div><div class="bar"><i class="'+(i.done?"done":"")+'" style="width:'+i.pct.toFixed(1)+'%"></i></div></div>').join("");
      return '<div style="margin-top:13px;padding-top:11px;border-top:1px solid var(--line)"><div class="mhead"><h3>'+esc(t.label)+'</h3><span class="flag '+(t.met?"y":"n")+'">'+(t.met?"Đã đủ mốc số liệu":t.items.length?"Chưa đủ":"Chưa mở")+"</span></div>"+reqs+'<div class="mnote">'+esc(t.note)+"</div></div>";
    }).join("");
    return '<div class="mcard"><div class="mhead">'+pb(c.platform)+'<h3><a class="link" href="#ch-'+esc(c.id)+'">'+esc(c.name)+'</a></h3><span class="st '+esc(c.status||"active")+'">'+esc(STATUS[c.status]||"")+"</span></div>"+body+"</div>";
  }).join("");
}

/* ---------- form kênh ---------- */
let editing=null;
function openForm(ch){
  editing=ch||null;
  $("#dlgTitle").textContent=ch?"Sửa kênh":"Thêm kênh";$("#formErr").textContent="";
  const v=(id,val)=>{$(id).value=val==null?"":val};
  v("#f_platform",ch?ch.platform:"facebook");v("#f_kind",ch?ch.kind:"Hồ sơ cá nhân");
  v("#f_name",ch?ch.name:"");v("#f_handle",ch?ch.handle:"");v("#f_url",ch?ch.url:"");
  v("#f_role",ch?ch.role:"content");v("#f_status",ch?ch.status:"building");
  v("#f_followers",ch?(ch.followers||0):0);v("#f_views",ch?(ch.views30d||0):0);
  v("#f_watch",ch?(ch.watchHours||0):0);v("#f_target",ch&&ch.target!=null?ch.target:2);
  v("#f_times",ch?ch.bestTimes:"");v("#f_note",ch?ch.note:"");
  $("#f_auto").checked=!!(ch&&ch.autoPost);
  $("#f_conn").checked=!!(ch&&ch.connected);
  $("#f_cred").value=ch?ch.credRef||"":"";
  $("#ov").hidden=false;setTimeout(()=>$("#f_name").focus(),30);
}
$("#form").addEventListener("submit",async e=>{
  e.preventDefault();
  const name=$("#f_name").value.trim();
  if(!name){$("#formErr").textContent="Nhập tên kênh đã.";return}
  const url=$("#f_url").value.trim();
  if(url&&!/^https:\/\//i.test(url)){$("#formErr").textContent="Đường dẫn phải bắt đầu bằng https://";return}
  if(/(mật khẩu|mat khau|password|pass|mk)\s*[:=]/i.test($("#f_cred").value+" "+$("#f_note").value)){$("#formErr").textContent="Có vẻ anh đang ghi mật khẩu. Chỉ ghi tên nơi lưu thông tin đăng nhập, không ghi mật khẩu vào đây.";return}
  const ch={id:editing?editing.id:uid("c"),platform:$("#f_platform").value,kind:$("#f_kind").value,name:name,
    handle:$("#f_handle").value.trim(),url:url,role:$("#f_role").value,status:$("#f_status").value,
    followers:Number($("#f_followers").value)||0,views30d:Number($("#f_views").value)||0,
    watchHours:Number($("#f_watch").value)||0,target:Number($("#f_target").value)||0,
    bestTimes:$("#f_times").value.trim(),autoPost:$("#f_auto").checked,
    connected:$("#f_conn").checked,credRef:$("#f_cred").value.trim(),
    note:$("#f_note").value.trim(),createdAt:editing&&editing.createdAt?editing.createdAt:today()};
  if (!put("channels", ch)) { $("#formErr").textContent = "Không lưu được kênh."; return; }
  $("#ov").hidden=true;editing=null;
});

/* ---------- form bài đăng ---------- */
let editingQ=null;
function openQForm(q,presetCh){
  editingQ=q||null;$("#qErr").textContent="";
  $("#qTitle").textContent=q?"Sửa bài":"Lên lịch bài";
  const multi=!q;
  $("#qChannelsWrap").hidden=!multi;$("#qChannelOneWrap").hidden=multi;
  if(multi){
    $("#qChannels").innerHTML=channels.length?channels.map(c=>'<label class="pick"><input type="checkbox" value="'+esc(c.id)+'"'+(presetCh===c.id?" checked":"")+">"+esc(c.name)+" <span class=tiny style='color:var("+(P[c.platform]||{v:"--acc"}).v+")'>"+esc((P[c.platform]||{}).name||"")+"</span></label>").join(""):'<span class="tiny muted">Chưa có kênh nào — thêm kênh trước.</span>';
  }else{
    $("#q_channel").innerHTML=channels.map(c=>'<option value="'+esc(c.id)+'"'+(q.channelId===c.id?" selected":"")+">"+esc(c.name)+" · "+esc((P[c.platform]||{}).name||"")+"</option>").join("");
  }
  const ch=presetCh?byId(presetCh):null;
  $("#q_when").value=q?(q.scheduledAt||"").slice(0,16):defaultWhen(ch);
  $("#q_status").value=q?(q.status==="posting"?"scheduled":q.status):"scheduled";
  $("#q_title").value=q?q.title||"":"";
  $("#q_body").value=q?q.body||"":"";
  $("#q_link").value=q?q.link||"":"";
  $("#q_media").value=q?q.media||"":"";
  $("#q_aff").value=q?q.affLink||"":"";
  $("#q_disc").checked=!!(q&&q.disclosure);
  $("#q_auto").checked=!!(q && q.autoPost);
  $("#q_url").value=q?q.postUrl||"":"";
  $("#q_resultWrap").hidden=!(q&&(q.status==="posted"||q.status==="failed"));
  $("#ovQ").hidden=false;setTimeout(()=>$("#q_title").focus(),30);
}
function defaultWhen(ch){
  const localNow = new Date(Date.now() + ZONE_OFFSET);
  const [hours, minutes] = (ch?.bestTimes || "").split(",")[0].trim().split(":").map(Number);
  if (Number.isInteger(hours) && hours >= 0 && hours < 24 && Number.isInteger(minutes) && minutes >= 0 && minutes < 60) {
    const target = new Date(localNow);
    target.setUTCHours(hours, minutes, 0, 0);
    if (target <= localNow) target.setUTCDate(target.getUTCDate() + 1);
    return target.toISOString().slice(0, 16);
  }
  localNow.setUTCHours(localNow.getUTCHours() + 2, 0, 0, 0);
  return localNow.toISOString().slice(0, 16);
}
function affiliateError(post, selectedChannels){
  if (!post.affLink) return "";
  if (selectedChannels.some(channel => !["content_aff", "aff"].includes(channel?.role))) {
    return "Link affiliate chỉ được dùng trên kênh Content + AFF hoặc Chuyên AFF.";
  }
  if (!post.disclosure && ["scheduled", "posted"].includes(post.status)) {
    return "Đánh dấu nhãn quảng cáo trước khi hẹn giờ hoặc ghi nhận bài đã đăng.";
  }
  return "";
}
function recordPosting(post, previous){
  if (post.status !== "posted" || previous?.status === "posted") return {...data, queue: upsert(queue, post)};
  const postedAt = nowLocal();
  const date = postedAt.slice(0, 10);
  return {
    ...data,
    queue: upsert(queue, {...post, postedAt}),
    posts: updatePosts(post.channelId, date, postCount(post.channelId, date) + 1)
  };
}
$("#formQ").addEventListener("submit",async e=>{
  e.preventDefault();
  const title=$("#q_title").value.trim();
  if(!title){$("#qErr").textContent="Nhập tiêu đề hoặc hook của bài.";return}
  const link=$("#q_link").value.trim(), purl=$("#q_url").value.trim();
  if(link&&!/^https:\/\//i.test(link)){$("#qErr").textContent="Link đính kèm phải bắt đầu bằng https://";return}
  const aff=$("#q_aff").value.trim(), disc=$("#q_disc").checked;
  if(aff&&!/^https:\/\//i.test(aff)){$("#qErr").textContent="Link affiliate phải bắt đầu bằng https://";return}
  const ids = editingQ ? [$("#q_channel").value]
    : Array.from($("#qChannels").querySelectorAll("input:checked"), input => input.value);
  if (!ids.length || ids.some(id => !byId(id))) {
    $("#qErr").textContent = "Chọn ít nhất một kênh hiện có.";
    return;
  }
  const base = {
    title, body: $("#q_body").value.trim(), link, media: $("#q_media").value.trim(),
    affLink: aff, disclosure: disc, scheduledAt: $("#q_when").value,
    status: $("#q_status").value, autoPost: $("#q_auto").checked, postUrl: purl
  };
  const error = affiliateError(base, ids.map(byId));
  if (error || (base.status === "scheduled" && !Number.isFinite(timestamp(base.scheduledAt)))) {
    $("#qErr").textContent = error || "Chọn ngày giờ đăng.";
    return;
  }
  let next;
  if (editingQ) {
    next = recordPosting({...editingQ, ...base, channelId: ids[0], updatedAt: nowLocal()}, editingQ);
  } else {
    const entries = ids.map(channelId => ({
      id: uid("q"), channelId, contentId: "", error: "", agent: "", createdAt: nowLocal(), ...base
    }));
    next = {...data, queue: [...queue, ...entries]};
    if (base.status === "posted") {
      const postedAt = nowLocal();
      const date = postedAt.slice(0, 10);
      next.queue = [...queue, ...entries.map(entry => ({...entry, postedAt}))];
      next.posts = {...posts};
      for (const channelId of ids) {
        const key = channelId + "__" + date;
        next.posts[key] = {channelId, date, count: postCount(channelId, date) + 1};
      }
    }
  }
  if (!commit(next)) { $("#qErr").textContent = "Không lưu được bài."; return; }
  $("#ovQ").hidden = true;
  editingQ = null;
});

/* ---------- form nội dung ---------- */
let editingC=null;
function openCForm(c){
  editingC=c||null;$("#cErr").textContent="";
  $("#cTitle").textContent=c?"Sửa nội dung":"Nội dung gốc mới";
  $("#c_title").value=c?c.title||"":"";$("#c_topic").value=c?c.topic||"":"";
  $("#c_status").value=c?c.status||"draft":"draft";$("#c_body").value=c?c.body||"":"";
  $("#ovC").hidden=false;setTimeout(()=>$("#c_title").focus(),30);
}
$("#formC").addEventListener("submit",async e=>{
  e.preventDefault();
  const title=$("#c_title").value.trim();
  if(!title){$("#cErr").textContent="Nhập tiêu đề nội dung.";return}
  const o={id:editingC?editingC.id:uid("n"),title:title,topic:$("#c_topic").value.trim(),
    status:$("#c_status").value,body:$("#c_body").value.trim(),
    createdAt:editingC&&editingC.createdAt?editingC.createdAt:nowLocal()};
  if (!put("contents", o)) { $("#cErr").textContent = "Không lưu được nội dung."; return; }
  $("#ovC").hidden=true;editingC=null;
});

/* rải một nội dung gốc thành bài cho mọi kênh đang chạy */
async function spread(cid){
  const c=contents.find(x=>x.id===cid);if(!c)return;
  const targets=channels.filter(x=>x.status==="active"||x.status==="building");
  if(!targets.length){alert("Chưa có kênh đang chạy để rải lịch.");return}
  if(!confirm('Tạo '+targets.length+' bài nháp từ nội dung "'+c.title+'" cho các kênh đang chạy? Mỗi bài đặt vào khung giờ ưa thích của kênh đó, trạng thái Nháp để anh sửa lại trước khi hẹn giờ.'))return;
  const entries = targets.map(ch => ({
    id: uid("q"), channelId: ch.id, contentId: c.id, title: c.title,
    body: c.body || "", link: "", media: "", affLink: "", disclosure: false,
    scheduledAt: defaultWhen(ch), status: "draft", autoPost: false,
    postUrl: "", error: "", agent: "", createdAt: nowLocal()
  }));
  if (commit({...data, queue: [...queue, ...entries]})) go("schedule");
}

/* ---------- sự kiện ---------- */
document.addEventListener("click",async e=>{
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.close){$("#ov").hidden=true;editing=null;return}
  if(b.dataset.closeq){$("#ovQ").hidden=true;editingQ=null;return}
  if(b.dataset.closec){$("#ovC").hidden=true;editingC=null;return}
  if(b.classList.contains("tab")){go(b.dataset.v);return}
  if(b.dataset.qf){qFilter=b.dataset.qf;renderQueue();return}
  if(b.classList.contains("chip")&&b.dataset.f){
    if(b.dataset.f==="p")filterP=b.dataset.val;else if(b.dataset.f==="r")filterR=b.dataset.val;else filterS=b.dataset.val;
    renderAll();return;
  }
  const act=b.dataset.act, id=b.dataset.id;
  if(act==="edit"){const c=byId(id);if(c)openForm(c);return}
  if(act==="del"){const c=byId(id);if(c&&confirm('Xóa kênh "'+c.name+'"? Bài trong hàng đợi của kênh vẫn còn, anh nên xóa riêng.')){await drop("channels",id);if(current.view==="channel")go("channels")}return}
  if(act==="plus"||act==="minus"){await setPost(id,today(),postCount(id,today())+(act==="plus"?1:-1));return}
  if(act==="dplus"||act==="dminus"){const d=b.dataset.d;await setPost(id,d,postCount(id,d)+(act==="dplus"?1:-1));return}
  if(act==="qnew"){openQForm(null,b.dataset.ch||null);return}
  if(act==="qedit"){const q=queue.find(x=>x.id===id);if(q)openQForm(q);return}
  if(act==="qdel"){if(confirm("Xóa bài này khỏi hàng đợi?"))await drop("queue",id);return}
  if (act === "qdone") {
    const q = queue.find(post => post.id === id);
    if (!q || q.status === "posted") return;
    const posted = {...q, status: "posted"};
    const error = affiliateError(posted, [byId(q.channelId)]);
    if (error) { bannerError(error); return; }
    commit(recordPosting(posted, q));
    return;
  }
  if(act==="cedit"){const c=contents.find(x=>x.id===id);if(c)openCForm(c);return}
  if(act==="cdel"){if(confirm("Xóa nội dung này?"))await drop("contents",id);return}
  if(act==="cspread"){await spread(id);return}

});
$("#addBtn").addEventListener("click",()=>openForm(null));
$("#addPostBtn").addEventListener("click",()=>openQForm(null,current.view==="channel"?current.id:null));
$("#addContentBtn").addEventListener("click",()=>openCForm(null));
[["#ov",()=>{editing=null}],["#ovQ",()=>{editingQ=null}],["#ovC",()=>{editingC=null}]].forEach(([sel,fn])=>{
  $(sel).addEventListener("mousedown",e=>{if(e.target===$(sel)){$(sel).hidden=true;fn()}});
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){["#ov","#ovQ","#ovC"].forEach(s=>{$(s).hidden=true});editing=editingQ=editingC=null}});
$("#logDate").value=today();
$("#logDate").addEventListener("change",renderLog);
$("#todayBtn").addEventListener("click",()=>{$("#logDate").value=today();renderLog()});
$("#themeBtn").addEventListener("click",()=>{
  const cur=document.documentElement.getAttribute("data-t");
  const dark=window.matchMedia("(prefers-color-scheme: dark)").matches;
  const next=cur?(cur==="dark"?"light":"dark"):(dark?"light":"dark");
  document.documentElement.setAttribute("data-t",next);
  try{localStorage.setItem("ptcm_theme",next)}catch(e){}
});
try{const t=localStorage.getItem("ptcm_theme");if(t)document.documentElement.setAttribute("data-t",t)}catch(e){}
window.addEventListener("hashchange",route);
route();
boot();
})();
