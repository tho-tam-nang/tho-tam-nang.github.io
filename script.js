
const diaryName='tho-tam-nang:'+location.pathname.replace(/[^/]*$/,'')
let localDB
async function openDiary(){
 if(localDB)return localDB
 return new Promise((resolve,reject)=>{
 const req=indexedDB.open(diaryName,1)
 req.onupgradeneeded=()=>{req.result.createObjectStore('days');req.result.createObjectStore('settings')}
 req.onerror=()=>reject(req.error)
 req.onsuccess=()=>{localDB=req.result;localDB.onversionchange=()=>{localDB.close();localDB=null};resolve(localDB)}
 })
}
async function readDiary(){
 const conn=await openDiary()
 return new Promise((resolve,reject)=>{
 const tx=conn.transaction(['days','settings'],'readonly')
 const meta=tx.objectStore('settings').get('config')
 const days={}
 const cursor=tx.objectStore('days').openCursor()
 cursor.onsuccess=()=>{const c=cursor.result;if(c){days[c.key]=c.value;c.continue()}}
 tx.oncomplete=()=>resolve({days,goals:meta.result?.goals||{water:1800,sleep:8,bed:'23:00',wake:'07:00'},revision:meta.result?.revision||0})
 tx.onabort=()=>reject(tx.error)
 })
}
async function writeDiary(payload,expected){
 const conn=await openDiary()
 return new Promise((resolve,reject)=>{
 const tx=conn.transaction(['days','settings'],'readwrite')
 const settings=tx.objectStore('settings'),days=tx.objectStore('days')
 const req=settings.get('config')
 let conflict=false
 req.onsuccess=()=>{
 if((req.result?.revision||0)!==expected){conflict=true;tx.abort();return}
 if(payload.replace)days.clear()
 else if(payload.remove)days.delete(payload.remove)
 for(const [date,entry] of Object.entries(payload.days))days.put(entry,date)
 settings.put({revision:expected+1,goals:payload.goals},'config')
 }
 tx.oncomplete=()=>resolve(expected+1)
 tx.onabort=()=>reject(new Error(conflict?'Nhật ký vừa thay đổi ở tab khác.':'Không thể lưu. Hãy kiểm tra dung lượng và quyền lưu dữ liệu của trình duyệt.'))
 })
}
const fmt=k=>k.split('-').reverse().join('/')
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const duration=r=>sleep(r)==null?'Chưa ghi':Math.floor(sleep(r))+' giờ '+Math.round(sleep(r)*60%60)+' phút'
const meter=(v,max)=>'<progress value="'+Math.min(v,max)+'" max="'+max+'"></progress>'
const caption=['Tình trạng da','Các bước chăm sóc','Lượng nước đã uống','Giấc ngủ đêm trước','Ảnh theo ngày','Tổng kết tháng','Mục tiêu cá nhân']
const labels=['Nhật ký da','Skincare','Uống nước','Giấc ngủ']
const iconPaths=[
'M12 21C-3 13 8 2 12 9C16 2 27 13 12 21Z',
'M8 8h8v13H8zM10 8V4h4v4M9 4h10',
'M12 2Q5 11 5 14a7 7 0 0 0 14 0Q19 11 12 2M9 14q0 3 3 3',
'M20 16A9 9 0 0 1 9 4A9 9 0 1 0 20 16ZM17 3v6m-3-3h6']
const icon=i=>'<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true"><path d="'+iconPaths[i]+'"/></svg>'
function values(r){
 return [has(r,'d')?(r.d0!=null?r.d0+' mụn mới':'Đã ghi'):'Chưa ghi',doneSteps(r)+' / '+plan(r).flat().length+' bước',water(r)+' ml',duration(r)]
}
function cards(r){
 return values(r).map((v,i)=>'<button class="card tone'+i+'" onclick="go('+i+')"><span class="row">'+icon(i)+'<span class="cardName">'+labels[i]+'</span><span>↗</span></span><b>'+esc(v)+'</b>'+meter([+has(r,'d'),doneSteps(r),water(r),sleep(r)||0][i],[1,plan(r).flat().length,db.goals.water,db.goals.sleep][i])+'</button>').join('')
}
let previous,toastTimer
function remember(){
 previous={key:day,data:structuredClone(current()),goals:{...db.goals}}
 $('undo').hidden=false
}
function undo(){
 if(!previous)return
 const {key,data,goals}=previous
 if(Object.keys(data).length)db.days[key]=data
 else delete db.days[key]
 db.goals=goals;previous=null;$('undo').hidden=true
 save(key);pick(key);toast('Đã hoàn tác')
}
function toast(msg){
 $('toast').textContent=msg;$('toast').hidden=false
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2400)
}
function updateDay(change){
 remember()
 let r=db.days[day]??={}
 change(r)
 if(!Object.keys(r).length)delete db.days[day]
 save();show(tab)
}
function drink(n){
 replayScene()
 updateDay(r=>{
 const extra=water(r)+n-count(r,'w',6)*300
 if(extra)r.wExtra=String(extra);else delete r.wExtra
 })
 celebrate($('percentWater'),true);toast('Đã thêm '+n+' ml · '+fmt(day))
}
function drinks(){
 return '<div class="quick"><b>Thêm nước</b>'+waterGlass()+'<div class="actions">'+[150,250,300,500].map(n=>'<button onclick="drink('+n+')">+ '+n+' ml</button>').join('')+'</div></div>'
}
function home(){
 const days=monthDays().filter(k=>logged(db.days[k])),r=current(),recent=Object.keys(db.days).filter(k=>k<=day&&logged(db.days[k])).sort().reverse().slice(0,5)
 let streak=0,d=parse(day)
 while(logged(db.days[iso(d)]||{})){streak++;d.setDate(d.getDate()-1)}
 return '<div class="grid dashboard"><div><h2>Ghi nhanh</h2>'+drinks()+
 '<h3>Chăm sóc da</h3><div class="actions">'+['Sáng','Tối'].map((x,i)=>'<button onclick="group('+i+')">'+x+' · '+plan(r)[i].filter(x=>r[x.id]).length+'/'+plan(r)[i].length+' · Tích đủ</button>').join('')+'</div><p>Chỉ tích đủ khi bạn đã làm tất cả các bước.</p><a href="skincare.html">Chọn từng bước →</a></div>'+
 '<div><div class="row"><h2>Tháng '+day.slice(5,7)+' / '+day.slice(0,4)+'</h2><a href="anh.html">Ảnh · '+angles.filter(a=>r[a]).length+'/3 →</a></div><div class="check">'+days.length+' ngày đã ghi · '+streak+' ngày liên tiếp đến '+fmt(day).slice(0,5)+'</div>'+weekView()+'<h3>Gần đây</h3>'+
 (recent.map(k=>'<button class="entry" onclick="pick(\''+k+'\')">'+fmt(k)+' <span>'+water(db.days[k])+' ml · '+duration(db.days[k])+'</span></button>').join('')||'<p>Chọn một mục phía trên để bắt đầu. Mọi thay đổi sẽ được tự lưu.</p>')+
 '<div class="row"><a href="lich.html">Mở lịch →</a><a href="thong-ke.html">Xem thống kê →</a></div></div></div>'
}
function copySleep(){
 const k=Object.keys(db.days).filter(k=>k<day&&sleep(db.days[k])!=null).sort().pop()
 if(!k)return toast('Chưa có giờ ngủ trước ngày này')
 updateDay(r=>{r.sBed=db.days[k].sBed;r.sWake=db.days[k].sWake})
 toast('Đã dùng giờ ngủ và dậy của '+fmt(k))
}
function calendarDetail(){
 $('detail').innerHTML='<div class="row"><h2>'+fmt(day)+'</h2><button class="primary" onclick="go(0)">Ghi nhật ký →</button></div><div class="cards">'+cards(current())+'</div>'
}
function score(j){
 return '<fieldset><legend>'+skin[j]+'</legend><div class="ratings">'+[0,1,2,3].map(n=>'<button aria-pressed="'+(current()['d'+j]==n&&current()['d'+j]!=null)+'" onclick="rate('+j+','+n+')">'+n+'</button>').join('')+'</div></fieldset>'
}
function rate(j,n){
 replayScene()
 const key='d'+j
 updateDay(r=>{if(r[key]===String(n))delete r[key];else r[key]=String(n)})
}
function chart(metric='water'){
 replayScene();const last=parse(day);last.setMonth(last.getMonth()+1,0);const num=last.getDate()
 const list=Array.from({length:num},(_,i)=>{
 const r=db.days[day.slice(0,8)+pad(i+1)]||{}
 return metric==='water'?has(r,'w')?water(r):null:metric==='sleep'?sleep(r):r.d0!=null?Number(r.d0):null
 })
 const max=Math.max(1,...list,Number(db.goals[metric]||0)),unit=metric==='water'?' ml':metric==='sleep'?' giờ':' mụn'
 $('bars').innerHTML=list.map((v,i)=>{
 const label='Ngày '+(i+1)+' · '+(v==null?'Chưa ghi':+v.toFixed(2)+unit)
 return '<button title="'+label+'" aria-label="'+label+'" onclick="inspectBar(this)" style="--order:'+i+';--level:'+(v==null?0:Math.max(3,100*v/max))+'%"><i></i><span>'+((i%5===0||i===num-1)?i+1:'')+'</span></button>'
 }).join('')
 $('legend').textContent='Chọn cột để xem từng ngày · Cao nhất trên trục '+(+max.toFixed(2))+unit
}
function inspectBar(el){$('legend').textContent=el.title}

const angles=['photo','photoLeft','photoRight'],views=['Chính diện','Bên trái','Bên phải']
const validPhoto=x=>typeof x==='string'&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(x)
const imageAt=(r,i)=>validPhoto(r?.[angles[i]])?r[angles[i]]:''
let viewAngle=0
function gallery(){
 const r=current(),days=monthDays().filter(k=>angles.some(a=>db.days[k][a])).reverse()
 const slots=views.map((name,i)=>{
 const src=imageAt(r,i)
 return '<div class="angle"><b>'+name+'</b>'+(src?'<button class="portrait" onclick="zoomPhoto('+i+')" aria-label="Xem lớn ảnh '+name+'"><img alt="'+name+'" src="'+src+'"></button>':'<button class="emptyShot" onclick="choosePhoto('+i+')" aria-label="Thêm ảnh '+name+'">'+portraitGuide(i)+'</button>')+
 '<input hidden id="upload'+i+'" type="file" accept="image/*" onchange="photo(this,'+i+')"><button onclick="choosePhoto('+i+')">'+(src?'Đổi ảnh':'Tải ảnh lên')+'</button>'+(src?'<button onclick="removePhoto('+i+')">Xóa</button>':'')+'</div>'
 }).join('')
 return '<p>'+fmt(day)+' · '+angles.filter(a=>r[a]).length+'/3 ảnh · Ảnh được thu nhỏ và lưu trên máy.</p><div class="shots">'+slots+'</div><hr><h3>So sánh cùng góc chụp</h3><div class="actions">'+views.map((v,i)=>'<button aria-pressed="'+(viewAngle===i)+'" onclick="viewAngle='+i+';show(4)">'+v+'</button>').join('')+'</div>'+comparison()+
 '<hr><div class="row"><h3>Ảnh trong tháng</h3><button onclick="openSearch();document.getElementById(&quot;filter&quot;).value=4;searchDiary()">Tìm ảnh mọi tháng</button></div>'+(days.map(k=>'<button class="album" data-date="'+k+'" onclick="pick(this.dataset.date);document.getElementById(&quot;panel&quot;).scrollIntoView()">'+fmt(k)+'<span class="shots">'+views.map((v,i)=>'<span>'+(imageAt(db.days[k],i)?'<img loading="lazy" alt="'+v+'" src="'+imageAt(db.days[k],i)+'">':'<span class="missing">—</span>')+v+'</span>').join('')+'</span></button>').join('')||'<p>Chưa có ảnh tháng này.</p>')
}
function comparison(){
 const dates=Object.keys(db.days).filter(k=>imageAt(db.days[k],viewAngle)).sort().reverse()
 if(dates.length<2)return '<p>Cần ảnh ở cùng góc chụp vào ít nhất hai ngày để so sánh.</p>'
 const end=dates.includes(day)?day:dates[0]
 const start=dates.find(k=>k<end)||dates[dates.length-2]
 return grid([start,end].sort().map((k,i)=>'<label>Ngày '+(i+1)+'<select onchange="compare(this,'+i+')">'+dates.map(d=>'<option value="'+d+'" '+(d===k?'selected':'')+'>'+fmt(d)+'</option>').join('')+'</select><img id="pic'+i+'" alt="'+views[viewAngle]+'" src="'+imageAt(db.days[k],viewAngle)+'"></label>').join(''))
}
function compare(el,i){$('pic'+i).src=imageAt(db.days[el.value],viewAngle)}
function choosePhoto(i){$('upload'+i).click()}
function zoomPhoto(i){
 const d=document.createElement('dialog')
 d.className='zoom'
 d.innerHTML='<div class="row"><b>'+views[i]+' · '+fmt(day)+'</b><button>Đóng</button></div><img alt="'+views[i]+'" src="'+imageAt(current(),i)+'">'
 d.querySelector('button').onclick=()=>d.close()
 d.onclose=()=>d.remove();document.body.append(d);d.showModal()
}
function exportCSV(){
 const rows=[['Ngày',...skin,'Skincare (bước)','Nước (ml)','Giờ ngủ','Giờ dậy','Thời lượng (giờ)']]
 for(const k of Object.keys(db.days).sort()){
 const r=db.days[k]
 rows.push([k,...skin.map((_,i)=>r['d'+i]),has(r,'c')?doneSteps(r):'',has(r,'w')?water(r):'',r.sBed,r.sWake,sleep(r)?.toFixed(2)])
 }
 const csv=rows.map(row=>row.map(x=>'"'+String(x??'').replace(/^[=+@\-\s]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n')
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));a.download='ThoTamNang-'+today()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}


const $=id=>document.getElementById(id),key='skin-rose-v1',pad=n=>String(n).padStart(2,'0')
const iso=d=>String(d.getFullYear()).padStart(4,'0')+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())
const today=()=>iso(new Date()),parse=s=>new Date(s+'T12:00:00')
let db={days:{},goals:{water:1800,sleep:8,bed:'23:00',wake:'07:00'}},day=today(),tab=Number(document.body.dataset.page)
let revision,queue=Promise.resolve(),pending=0,failed=false,offline=location.protocol==="file:"
const skin=['Mụn mới','Mụn viêm','Mụn ẩn','Thâm đỏ','Thâm nâu','Dầu','Khô','Châm chích','Đỏ rát']
const routine=['SRM SVR','Teen Derm','Toner','Dưỡng','Chống nắng','Serum','Tẩy trang','SRM SVR','Teen Derm','Toner','Dưỡng','Serum']
const times=[7,9,11,14,16,19],names=['Nhật ký da','Skincare','Uống nước','Giấc ngủ','Ảnh','Thống kê','Mục tiêu']
const current=()=>db.days[day]||{},monthDays=()=>Object.keys(db.days).filter(k=>k.slice(0,7)===day.slice(0,7)).sort()
const count=(r,p,n)=>Array.from({length:n},(_,i)=>+!!r[p+i]).reduce((a,b)=>a+b,0)
const water=r=>Math.max(0,count(r,'w',6)*300+Number(r.wExtra||0))
const minutes=t=>+t.slice(0,2)*60 + +t.slice(3)
const sleep=r=>r.sBed&&r.sWake?(minutes(r.sWake)-minutes(r.sBed)+1440)%1440/60:null
const has=(r,p)=>Object.keys(r).some(k=>k.startsWith(p))
function save(k=day,replace=false){
 if(offline||failed)return Promise.resolve(false)
 const payload={goals:{...db.goals},replace,days:replace?structuredClone(db.days):db.days[k]?{[k]:{...db.days[k]}}:{},remove:!db.days[k]?k:null}
 pending++;$('status').textContent='Đang lưu…'
 queue=queue.then(async()=>{
 try{
 if(failed)return false
 revision=await writeDiary(payload,revision);updates?.postMessage(revision)
 if(pending===1)$('status').textContent='Đã lưu trên trình duyệt này'
 return true
 }catch(e){failed=true;if(!$('rescue'))$('status').insertAdjacentHTML('afterend','<button id="rescue" onclick="backup()">Tải bản sao</button>');$('status').textContent='Chưa lưu. Hãy sao lưu trước khi tải lại.';alert(e.message+' Hãy sao lưu rồi mở lại web.');return false}
 finally{pending--}
 })
 return queue
}
window.onbeforeunload=e=>{if(pending||failed){e.preventDefault();e.returnValue=''}}
function go(i){navigate(pages[i]+'?date='+day)}
const pages=["nhat-ky-da.html","skincare.html","uong-nuoc.html","giac-ngu.html","anh.html","thong-ke.html","muc-tieu.html","index.html","lich.html","sao-luu.html"]
async function navigate(url){
 while(pending)await queue
 if(!failed)location.assign(url)
 else alert('Chưa lưu được. Hãy tải bản sao trước khi chuyển trang.')
}
document.addEventListener('click',event=>{
 const link=event.target.closest('a')
 if(!link||event.ctrlKey||event.metaKey||event.shiftKey)return
 event.preventDefault()
 navigate(link.href)
})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
function pick(s){if(!/^\d{4}-\d\d-\d\d$/.test(s)||s.startsWith('0000')||iso(parse(s))!==s)return;day=s;if(tab===8)replayScene();history.replaceState(null,"","?date="+day);show(tab)}
function move(n){let d=parse(day);d.setDate(d.getDate()+n);pick(iso(d))}
function shiftMonth(n){let d=parse(day);d.setDate(1);d.setMonth(d.getMonth()+n);pick(iso(d))}
if($('date'))$('date').onchange=e=>pick(e.target.value)
if($('month'))$('month').onchange=e=>pick(e.target.value+'-01')
function refresh(){
 let r=current(),g=db.goals,m=day.slice(0,7),d=parse(m+'-01'),a=monthDays().filter(k=>logged(db.days[k])),h=sleep(r)
 document.querySelectorAll('a').forEach(a=>a.search='?date='+day)
 if($('date'))$('date').value=day
 if($('month'))$('month').value=m
 $('title').textContent=parse(day).toLocaleDateString('vi-VN',{weekday:'long',day:'numeric',month:'long',year:'numeric'})
 if($('cards'))$('cards').innerHTML=cards(r)
 if($('detail'))calendarDetail()
 if($('liquid'))$('liquid').style.transform='translateY('+(98-98*Math.min(1,water(r)/g.water))+'px)'
 progressDetail();paintGlass()
 if($('steps'))$('steps').textContent=doneSteps(r)+' / '+plan(r).flat().length+' bước'
 if($('calendar')){
 let html='T2 T3 T4 T5 T6 T7 CN'.split(' ').map(x=>'<span>'+x+'</span>').join('')+'<i></i>'.repeat((d.getDay()+6)%7)
 while(iso(d).slice(0,7)===m){
 let k=iso(d),v=db.days[k]||{},n=['d','c','w','s'].filter(p=>has(v,p)).length
 html+='<button class="'+(k===day?'active':n===4?'done':n||angles.some(a=>v[a])?'partial':'')+'" onclick="pick(\''+k+'\')">'+d.getDate()+'</button>';d.setDate(d.getDate()+1)}
 $('calendar').innerHTML=html
 $('summary').textContent=a.length+' ngày đã ghi trong tháng';$('bar').max=d.getDate()===1?Math.round((d-parse(m+'-01'))/86400000):31;$('bar').value=a.length
 }
 if($('hint'))$('hint').textContent=tab===2?'Còn thiếu '+Math.max(0,g.water-water(r))+' ml':h==null?'Nhập giờ ngủ tối trước và giờ dậy hôm nay.':'Đã ngủ '+Math.floor(h)+' giờ '+Math.round(h*60%60)+' phút · '+(h>=g.sleep?'Đạt mục tiêu':'Chưa đạt mục tiêu')
}
const field=(k,l,t='number',attr='min="0"')=>'<label>'+l+'<input data-k="'+k+'" type="'+t+'" '+attr+'></label>'
const check=(k,l)=>'<label class="check"><input type="checkbox" data-k="'+k+'"> '+l+'</label>'
const note=p=>'<label>Ghi chú<textarea rows="3" data-k="'+p+'Note"></textarea></label>'
const grid=s=>'<div class="grid">'+s+'</div>'
function show(i){
 if(i===9){if(!$('archiveInfo'))$('panel').querySelector('h2').insertAdjacentHTML('afterend','<div class="target" id="archiveInfo"></div>');refresh();return}
 if(i===8){refresh();return}
 if(i===7){$('content').innerHTML=home();refresh();return}
 let s='',r=current()
 if(i===0)s='<div class="row"><button onclick="clearSkinDefaults()">Điền 0 cho ô trống</button><button onclick="go(4)">Ảnh ngày này · '+angles.filter(k=>r[k]).length+'/3</button></div><p>Nhập số lượng cho hai mục đầu. Bấm lại điểm đã chọn để bỏ. Các mục còn lại từ 0 (không có) đến 3 (nhiều).</p>'+grid(skin.map((n,j)=>j<2?field('d'+j,n):score(j)).join('')+field('dFeel','Cảm nhận','text','')+check('dPeriod','Kỳ kinh')+check('dPick','Nặn mụn'))+note('d')
 if(i===1)s=skinSteps(r)
 if(i===2)s=drinks()+'<p>Chọn khung giờ hoặc dùng nút cộng ở trên. Hai cách được cộng dồn.</p><span hidden id="hint"></span>'+grid(times.map((t,j)=>check('w'+j,pad(t)+':00 · 300 ml')).join(''))+field('wExtra','Điều chỉnh (± ml)','number','')+note('w')
 if(i===3)s='<button onclick="copySleep()">Dùng giờ ngủ và dậy gần nhất</button>'+grid(field('sBed','Giờ ngủ','time','')+field('sWake','Giờ dậy','time',''))+'<p id="hint"></p><div id="sleepGauge"></div>'+grid(['Ngủ đúng giờ ('+db.goals.bed+')','Dậy đúng giờ ('+db.goals.wake+')','Tắt màn hình','Thư giãn'].map((n,j)=>check('s'+j,n)).join(''))+field('sQuality','Chất lượng giấc ngủ','text','')+note('s')
 if(i===4)s=gallery()
 if(i===5){
 let a=monthDays().map(k=>db.days[k]),avg=v=>v.length?+(v.reduce((x,y)=>x+y,0)/v.length).toFixed(2):'—'
 s='<b>Tháng '+day.slice(5,7)+' / '+day.slice(0,4)+'</b><p>Trung bình chỉ tính những ngày có dữ liệu tương ứng.</p>'+grid([...skin.map((n,j)=>n+' TB · '+avg(a.filter(v=>v['d'+j]!=null).map(v=>+v['d'+j]))),'Nước TB · '+avg(a.filter(v=>has(v,'w')).map(water))+' ml','Ngủ TB · '+avg(a.map(sleep).filter(x=>x!=null))+' giờ','Đủ nước · '+a.filter(v=>water(v)>=db.goals.water).length+' ngày','Đủ ngủ · '+a.filter(v=>sleep(v)>=db.goals.sleep).length+' ngày','Chống nắng · '+a.filter(v=>plan(v).flat().some(x=>v[x.id]&&/chống nắng|spf|sunscreen/i.test(x.name))).length+' ngày'].map(x=>'<div class="check">'+x+'</div>').join(''))}
 if(i===6)s='<div class="target" id="goalGauge"></div><p>Áp dụng cho tất cả các tháng.</p>'+grid(field('water','Nước (ml)','number','min="1" required')+field('sleep','Ngủ (giờ)','number','min="0.1" max="24" step="0.1" required')+field('bed','Giờ ngủ','time','required')+field('wake','Giờ dậy','time','required'))
 if(i===5)s=monthlySummary()+'<label>Biểu đồ theo ngày<select onchange="chart(this.value)"><option value="water">Nước uống</option><option value="sleep">Giấc ngủ</option><option value="skin">Mụn mới</option></select></label><div id="bars"></div><p id="legend"></p><hr>'+s+'<button onclick="exportCSV()">Xuất CSV tất cả các tháng</button>'
 $('content').innerHTML='<h2>'+caption[i]+'</h2>'+s
 if(i===5)chart()
 document.querySelectorAll('[data-k]').forEach(el=>{
 let k=el.dataset.k,v=(i===6?db.goals:r)[k]
 if(el.type==='checkbox')el.checked=!!v;else el.value=v??''
 el.oninput=()=>{
 if(!el.validity.valid){el.reportValidity();$('status').textContent='Ô chưa hợp lệ, chưa lưu';return}
 remember()
 let obj=i===6?db.goals:(db.days[day]??={}),val=el.type==='checkbox'?el.checked:el.value
 if(i===1)obj.plan=JSON.stringify(plan(obj))
 if(val===''||val===false)delete obj[k];else obj[k]=val
 if(i===1&&!has(obj,'c')&&!obj.oneDayPlan)delete obj.plan
 if(!Object.keys(obj).length)delete db.days[day]
 save();refresh();if(i===6||i===3||i===1)replayScene()}
 });refresh()
}

async function photo(el,i){
 const file=el.files[0],k=day,id=angles[i]
 if(!file)return
 el.value=''
 if(current()[id]&&!confirm('Thay ảnh '+views[i].toLowerCase()+' ngày '+fmt(k)+'?'))return
 const url=URL.createObjectURL(file)
 try{
 const img=new Image();img.src=url;await img.decode()
 if(day!==k)return toast('Ngày đã thay đổi. Hãy chọn lại ảnh.')
 const canvas=document.createElement('canvas'),scale=Math.min(1,960/Math.max(img.width,img.height))
 canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale))
 const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
 ctx.drawImage(img,0,0,canvas.width,canvas.height)
 const jpeg=canvas.toDataURL('image/jpeg',.83)
 if(!validPhoto(jpeg))throw Error()
 updateDay(r=>r[id]=jpeg);replayScene()
 }catch{alert('Không đọc được ảnh. Hãy thử tệp JPG hoặc PNG.')}
 finally{URL.revokeObjectURL(url)}
}
function removePhoto(i){
 if(confirm('Xóa ảnh '+views[i].toLowerCase()+' ngày '+fmt(day)+'?'))updateDay(r=>delete r[angles[i]])
}
function backup(){replayScene();let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(db)],{type:'application/json'}));a.download='ThoTamNang-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
if($('restore'))$('restore').onchange=async e=>{
 try{let b=JSON.parse(await e.target.files[0].text())
 if(Array.isArray(b.days)||!b.days||!b.goals||!/^\d+$/.test(b.goals.water)||!/^\d+(\.\d+)?$/.test(b.goals.sleep)||![b.goals.bed,b.goals.wake].every(x=>/^\d\d:\d\d$/.test(x))||Object.entries(b.days).some(([k,v])=>!/^\d{4}-\d\d-\d\d$/.test(k)||!v||typeof v!=='object'||Array.isArray(v)||Object.values(v).some(x=>typeof x!=='boolean'&&typeof x!=='string')||angles.some(a=>v[a]!=null&&!validPhoto(v[a]))||[v.sBed,v.sWake].some(x=>x!=null&&typeof x!=='string')))throw Error()
 if(confirm('Bản sao có '+Object.keys(b.days).length+' ngày. Thay toàn bộ dữ liệu hiện tại? Bản hiện tại sẽ được tải xuống trước khi thay.')){backup();let old=db;previous=null;$('undo').hidden=true;db=b;show(tab);if(!await save(day,true)){db=old;show(tab)}else toast('Đã khôi phục bản sao')}
 }catch{alert('File sao lưu không hợp lệ')}e.target.value=''}
async function init(){
 document.body.inert=true
 if(offline){document.body.inert=false;document.body.innerHTML='<h2>Hãy mở đường dẫn GitHub Pages của bạn.</h2>';return}
 try{
 const data=await readDiary();revision=data.revision;db={days:data.days,goals:data.goals}
 const selected=new URLSearchParams(location.search).get('date')
 if(/^\d{4}-\d\d-\d\d$/.test(selected)&&!selected.startsWith('0000')&&iso(parse(selected))===selected)day=selected
 show(tab);$('status').textContent='Lưu riêng trên trình duyệt này';document.body.inert=false
 }catch{document.body.innerHTML='<h2>Chưa mở được nhật ký. Kiểm tra quyền lưu dữ liệu của trang rồi tải lại.</h2>'}
}

function originalPlan(){
 return [0,1].map(i=>routine.slice(6*i,6*i+6).map((name,j)=>({name,id:'c'+(i*6+j)})))
}
function readPlan(raw){
 try{
 const p=JSON.parse(raw)
 if(Array.isArray(p)&&p.length===2&&p.every(a=>Array.isArray(a)&&a.every(x=>typeof x.name==='string'&&typeof x.id==='string'&&/^c[a-z0-9]+$/.test(x.id)))&&p.flat().length)return p
 }catch{}
 return originalPlan()
}
function plan(r){
 if(r.plan||has(r,'c'))return readPlan(r.plan)
 const versions=db.goals.routines||{}
 const date=Object.keys(versions).filter(k=>k<=day).sort().pop()
 return readPlan(versions[date])
}
function doneSteps(r){return plan(r).flat().filter(x=>r[x.id]).length}
function group(i){
 const p=plan(current())
 if(!p[i].length)return toast('Chưa có bước nào trong buổi này')
 updateDay(r=>{r.plan=JSON.stringify(p);p[i].forEach(x=>r[x.id]=true)})
 celebrate($('steps')||$('cards'));toast('Đã tích đủ '+p[i].length+' bước')
}
function skinSteps(r){
 return '<div class="row editBar"><b id="steps"></b><button class="primary" onclick="editRoutine()">Chỉnh quy trình</button></div>'+
 '<div id="routineGauge"></div>'+grid(plan(r).map((list,i)=>'<div class="ritual"><div class="row"><b>'+['Buổi sáng','Buổi tối'][i]+'</b>'+(list.length?'<button onclick="group('+i+')">Tích đủ</button>':'')+'</div>'+
 (list.map(x=>check(x.id,esc(x.name))).join('')||'<p>Chưa có bước nào.</p>')+'</div>').join(''))+note('c')
}
let draft
function editRoutine(){
 draft=plan(current())
 if(!$('editor')){
 const dialog=document.createElement('dialog')
 dialog.id='editor'
 dialog.setAttribute('aria-labelledby','editTitle')
 dialog.innerHTML='<div class="row"><h2 id="editTitle">Chỉnh quy trình</h2><button aria-label="Đóng" onclick="cancelRoutine()">×</button></div><p>Đổi tên trực tiếp. Dùng ↑ ↓ để sắp xếp hoặc × để bỏ một bước.</p><div id="editLists"></div><p id="editError" role="alert"></p><div class="row editBottom"><button onclick="cancelRoutine()">Hủy</button><button class="primary" onclick="commitRoutine()">Lưu quy trình</button></div>'
 document.body.append(dialog)
 }
 $('editor').showModal();drawEditor()
}
function cancelRoutine(){$('editor').close()}
function drawEditor(){
 $('editError').textContent=''
 $('editLists').innerHTML=draft.map((list,i)=>'<h3>'+['Buổi sáng','Buổi tối'][i]+'</h3>'+list.map((x,j)=>{
 const pos=i+','+j
 return '<div class="stepRow"><input id="edit'+x.id+'" aria-label="Bước '+(j+1)+' '+(i?'tối':'sáng')+'" placeholder="Tên bước hoặc sản phẩm" maxlength="100" value="'+esc(x.name)+'" oninput="draft['+i+']['+j+'].name=this.value">'+
 '<button aria-label="Đưa lên" '+(!j?'disabled':'')+' onclick="reorder('+pos+',-1)">↑</button><button aria-label="Đưa xuống" '+(j===list.length-1?'disabled':'')+' onclick="reorder('+pos+',1)">↓</button><button aria-label="Bỏ bước" onclick="reorder('+pos+',0)">×</button></div>'
 }).join('')+'<button onclick="addStep('+i+')">+ Thêm bước '+(i?'tối':'sáng')+'</button>').join('')
}
function addStep(i){
 const id='c'+crypto.randomUUID().replaceAll('-','')
 draft[i].push({id,name:''});drawEditor();$('edit'+id).focus()
}
function reorder(i,j,d){
 const item=draft[i].splice(j,1)[0]
 if(d)draft[i].splice(j+d,0,item)
 drawEditor()
 if(d)$('edit'+item.id).focus()
}
function commitRoutine(){
 const list=draft.flat()
 if(!list.length){$('editError').textContent='Hãy giữ ít nhất một bước.';return}
 for(const x of list){
 x.name=x.name.trim()
 if(!x.name){$('editError').textContent='Nhập tên cho bước mới hoặc bỏ bước trống.';$('edit'+x.id).focus();return}
 }
 const old=plan(current()).flat(),removed=old.filter(x=>current()[x.id]&&!list.some(t=>t.id===x.id))
 if(removed.length&&!confirm('Bỏ '+removed.length+' bước đã tích của ngày '+fmt(day)+'?'))return
 const raw=JSON.stringify(draft)
 cancelRoutine()
 updateDay(r=>{
 db.goals.routines={...db.goals.routines,[day]:raw}
 for(const x of removed)delete r[x.id]
 delete r.oneDayPlan
 if(has(r,'c'))r.plan=raw
 else delete r.plan
 })
 toast('Đã cập nhật quy trình')
}


function waterGlass(){
 return '<div class="hydration"><svg class="tumbler" aria-hidden="true" viewBox="0 0 148 172">'+
 '<defs><linearGradient id="aqua" x2=".35" y2="1"><stop stop-color="#74e2ef"/><stop offset="1" stop-color="#4194d0"/></linearGradient><linearGradient id="rim"><stop stop-color="#fff" stop-opacity=".9"/><stop offset=".5" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#a3cadd" stop-opacity=".75"/></linearGradient><clipPath id="cupInside"><path d="M24 35L36 139Q37 149 74 149T112 139L124 35Z"/></clipPath></defs>'+
 '<ellipse cx="74" cy="154" rx="54" ry="8" fill="#619ac7" opacity=".18"/><path d="M19 30L32 143Q33 155 74 155T116 143L129 30" fill="url(#rim)" stroke="#80afc8" stroke-width="2"/>'+
 '<g clip-path="url(#cupInside)"><g id="fillWater"><path fill="url(#aqua)" d="M0 39H150V180H0Z"/><g class="ripple"><path fill="#87dff1" d="M-126 38q25-8 50 0t50 0t50 0t50 0t50 0t50 0t50 0v9H-126Z"/><path stroke="#d4fcff" fill="none" stroke-width="2" d="M-126 38q25-8 50 0t50 0t50 0t50 0t50 0t50 0t50 0"/></g></g>'+
 '<g id="fizz" fill="none" stroke="#fff" opacity=".8"><circle cx="53" cy="138" r="3"/><circle cx="92" cy="129" r="2"/><circle cx="74" cy="145" r="4"/></g></g>'+
 '<ellipse cx="74" cy="30" rx="55" ry="8" fill="#fff" fill-opacity=".32" stroke="#82adc8" stroke-width="2"/><path stroke="white" stroke-width="5" stroke-linecap="round" d="M32 46l6 49m1 9 1 7"/>'+
 '<path d="M111 63h-9m7 22h-13m10 22h-9" stroke="#628eab" stroke-width="2" stroke-linecap="round"/>'+
 '<g id="pour"><path d="M74 -10V150" stroke="#74d6f2" stroke-width="10" stroke-linecap="round"/><path d="M72 -10V150" stroke="#d3ffff" stroke-width="2"/></g></svg>'+
 '<div><b id="percentWater"></b><div id="total"></div><span id="waterLeft"></span></div></div>'
}
let glassDay='',lastWater=0
function paintGlass(){
 const el=$('fillWater')
 if(!el)return
 const amount=water(current()),goal=+db.goals.water,p=Math.min(1,amount/goal)
 const y=p?111*(1-p):119
 el.style.visibility=amount?'visible':'hidden'
 const adding=glassDay===day&&amount>lastWater
 const start=glassDay===day?(lastWater?111*(1-Math.min(1,lastWater/goal)):119):119
 $('total').textContent=amount+' / '+goal+' ml'
 $('waterLeft').textContent=amount>=goal?'Đã đạt mục tiêu':'Còn '+(goal-amount)+' ml'
 $('percentWater').textContent=Math.floor(p*100+1e-8)+'%'
 el.style.transform='translateY('+y+'px)'
 $('fizz').style.clipPath='inset('+Math.min(170,44+y)+'px 0 0 0)'
 if(motionOn()&&(start!==y||adding)){
 el.animate([{transform:'translateY('+start+'px)'},{transform:'translateY('+y+'px)'}],{duration:850,easing:'ease-in-out'})
 if(adding){
 const stream=$('pour')
 stream.animate([{opacity:0,transform:'scaleY(0)'},{opacity:1,transform:'scaleY('+Math.min(1,(start+39)/150)+')',offset:.22},{opacity:.85,transform:'scaleY('+((y+39)/150)+')',offset:.8},{opacity:0,transform:'scaleY(0)'}],{duration:930})
 }
 }
 glassDay=day;lastWater=amount
}
function motionOn(){return !document.body.classList.contains('still')&&!matchMedia('(prefers-reduced-motion: reduce)').matches}
function motionSwitch(){
 const btn=$('motion')
 const off=document.body.classList.toggle('still')
 btn.setAttribute('aria-pressed',String(!off))
 btn.textContent=off?'▷ Bật hiệu ứng':'Ⅱ Tắt hiệu ứng'
 if(off)document.getAnimations().forEach(a=>a.cancel())
 try{localStorage.setItem('rose-still',off?'1':'0')}catch{}
}
function celebrate(target,blue=false){
 if(!motionOn()||!target)return
 const rect=target.getBoundingClientRect()
 for(let i=0;i<9;i++){
 const petal=document.createElement('i')
 petal.className='confetti'
 petal.setAttribute('aria-hidden','true')
 petal.style.cssText='left:'+(rect.left+rect.width/2)+'px;top:'+(rect.top+rect.height/2)+'px;background:'+(blue?['#61b6ef','#83e0e4']:['#f2a7b6','#d3799e','#f2be76'])[i%(blue?2:3)]
 document.body.append(petal)
 const angle=i*Math.PI*2/9
 const a=petal.animate([{transform:'scale(.2)',opacity:1},{transform:'translate('+Math.cos(angle)*53+'px,'+(Math.sin(angle)*48-28)+'px) rotate(180deg)',opacity:0}],{duration:680,easing:'ease-out'})
 a.onfinish=a.oncancel=()=>petal.remove()
 }
}
function initMotion(){
 const btn=document.createElement('button')
 btn.id='motion';btn.textContent='Ⅱ Tắt hiệu ứng';btn.onclick=motionSwitch
 btn.setAttribute('aria-pressed','true')
 document.querySelector('header').append(btn)
 try{if(localStorage.getItem('rose-still')==='1')motionSwitch()}catch{}
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)btn.hidden=true
 document.addEventListener('change',e=>{
 if(e.target.matches('input[type=checkbox]')&&e.target.checked)celebrate(e.target)
 })
}
initMotion()


// Navigation and history
const pageTitles=['Nhật ký da','Skincare','Uống nước','Giấc ngủ','Ảnh','Thống kê','Mục tiêu','Trang chủ','Lịch','Sao lưu']
const normalizeText=x=>String(x??'').toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d')
const hasImages=r=>angles.some(k=>!!r[k])
const logged=r=>['d','c','w','s'].some(p=>has(r,p))||hasImages(r)
function theme(dark){
 document.body.classList.toggle('night',dark)
 $('theme').textContent=dark?'☀ Sáng':'☾ Tối'
 $('theme').setAttribute('aria-pressed',String(dark))
 try{localStorage.setItem('tho-theme',dark?'night':'day')}catch{}
}
function setupLayout(){
 const header=document.querySelector('header')
 header.insertAdjacentHTML('beforeend','<button id="find" onclick="openSearch()">Tìm kiếm</button><button id="theme" onclick="theme(!document.body.classList.contains(\'night\'))">☾ Tối</button>')
 let dark=false
 try{dark=localStorage.getItem('tho-theme')==='night'}catch{}
 theme(dark)
 const symbols=['M3 10l9-7 9 7v11h-6v-7H9v7H3Z','M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 14h2m4 0h2m-8 4h2',...iconPaths,'M3 6h18v14H3zM7 6l2-3h6l2 3M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0','M3 3v18h18M8 16v-5m5 5V5m5 11V8','M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12L21 3m-4 0h4v4','M3 14v6h18v-6M12 3v12m-5-5 5 5 5-5']
 document.querySelectorAll('nav a').forEach((a,i)=>a.insertAdjacentHTML('afterbegin','<svg class="navIcon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+symbols[i]+'"/></svg>'))
 const menu=document.querySelector('.menu')
 menu.textContent='☰ '+pageTitles[tab]+' · Tất cả trang'
 document.body.insertAdjacentHTML('beforeend','<div id="dock">'+[7,0,1,2,3].map(i=>'<a '+(i===tab?'aria-current="page"':'')+' href="'+pages[i]+'">'+(i===7?'<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10l9-7 9 7v11h-6v-7H9v7H3Z"/></svg>':icon(i))+'<span>'+pageTitles[i]+'</span></a>').join('')+'</div>'+
 '<dialog id="searchBox" aria-labelledby="searchLabel"><div class="row"><h2 id="searchLabel">Tìm trong nhật ký</h2><button onclick="document.getElementById(\'searchBox\').close()">Đóng</button></div><input type="search" id="query" placeholder="Tên sản phẩm, ghi chú, ngày…" aria-label="Từ khóa" oninput="searchDiary()"><div class="row"><label>Tháng<input type="month" id="searchMonth" onchange="searchDiary()"></label><label>Mục<select id="filter" onchange="searchDiary()"><option value="all">Tất cả</option>'+pageTitles.slice(0,5).map((n,i)=>'<option value="'+i+'">'+n+'</option>').join('')+'</select></label><button onclick="resetSearch()">Bỏ lọc</button></div><p id="found" role="status"></p><div id="hits"></div></dialog>')
 document.addEventListener('keydown',e=>{
 if(e.key==='/'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!document.querySelector('dialog[open]')&&!e.target.matches('input,select,textarea,[contenteditable]')){
 e.preventDefault();openSearch()
 }
 })
}
function openSearch(){$('searchBox').showModal();$('query').focus();searchDiary()}
function resetSearch(){$('query').value='';$('filter').value='all';$('searchMonth').value='';searchDiary()}
function searchDiary(limit=30){
 const q=normalizeText($('query').value.trim()),filter=$('filter').value,m=$('searchMonth').value
 const hits=[]
 for(const k of Object.keys(db.days).sort().reverse()){
 if(m&&!k.startsWith(m))continue
 const r=db.days[k]
 const info=[
 [r.dFeel,r.dNote,r.d0!=null?r.d0+' mụn mới':'',r.dPeriod?'Kỳ kinh':'',r.dPick?'Nặn mụn':''],
 [r.cNote,...plan(r).flat().filter(x=>r[x.id]).map(x=>x.name)],
 [water(r)+' ml',r.wNote],
 [r.sQuality,r.sNote,r.sBed,r.sWake,duration(r)],
 views.filter((_,j)=>r[angles[j]])]
 for(let i=0;i<5;i++){
 if(filter!=='all'&&Number(filter)!==i)continue
 if(!(i===4?hasImages(r):has(r,'dcws'[i])))continue
 const details=info[i].filter(Boolean).join(' · ')
 if(q&&!normalizeText([k,fmt(k),pageTitles[i],details].join(' ')).includes(q))continue
 hits.push({k,i,details})
 }
 }
 $('found').textContent=hits.length?hits.length+' kết quả · Mới nhất trước':'Không có kết quả. Thử từ khác hoặc bỏ bộ lọc.'
 $('hits').innerHTML=hits.slice(0,limit).map(({k,i,details})=>'<button class="hit" data-url="'+pages[i]+'?date='+k+'" onclick="navigate(this.dataset.url)"><b>'+fmt(k)+' · '+pageTitles[i]+'</b><span>'+esc(details.slice(0,110))+'</span></button>').join('')+(hits.length>limit?'<button onclick="searchDiary('+(limit+30)+')">Xem thêm</button>':'')
}
function clearSkinDefaults(){
 if(skin.every((_,i)=>current()['d'+i]!=null))return toast('Đã có đủ số liệu')
 updateDay(r=>skin.forEach((_,i)=>r['d'+i]??='0'))
 toast('Đã điền 0 vào ô trống')
}
function weekView(){
 const d=parse(day);d.setDate(d.getDate()-6)
 let rows='',n=0
 for(let j=0;j<7;j++,d.setDate(d.getDate()+1)){
 const k=iso(d),r=db.days[k]||{},score=['d','c','w','s'].filter(p=>has(r,p)).length
 if(logged(r))n++
 rows+='<button data-day="'+k+'" onclick="pick(this.dataset.day)" title="'+fmt(k)+'" class="'+(k===day?'chosen':'')+'">'+['CN','T2','T3','T4','T5','T6','T7'][d.getDay()]+'<b>'+d.getDate()+'</b><span>'+score+'/4</span></button>'
 }
 return '<hr><div class="row"><h2>7 ngày gần nhất</h2><b>'+n+'/7 ngày có nhật ký</b></div><div class="week">'+rows+'</div><p>Mỗi ngày có 4 mục theo dõi gồm da, skincare, nước và ngủ. Chọn ngày để xem lại.</p>'
}
function monthlySummary(){
 const rows=monthDays().map(k=>db.days[k])
 return '<div class="grid">'+['Nước','Ngủ'].map((title,i)=>{
 const list=rows.filter(r=>i?sleep(r)!=null:has(r,'w')&&(r.wExtra!=null||count(r,'w',6)>0))
 const met=list.filter(r=>i?sleep(r)>=db.goals.sleep:water(r)>=db.goals.water).length
 return '<div class="target"><b>'+title+'</b><strong>'+(list.length?Math.round(met/list.length*100)+'%':'—')+'</strong>'+meter(met,list.length||1)+'<span>'+met+' / '+list.length+' ngày có số liệu đạt mục tiêu</span></div>'
 }).join('')+'</div>'
}
function progressDetail(){
 const r=current()
 if($('sleepGauge')){
 const hours=sleep(r)
 $('sleepGauge').innerHTML=hours==null?'':meter(hours,db.goals.sleep)+'<p>'+(hours>=db.goals.sleep?'Đã đạt mục tiêu': 'Còn thiếu '+Math.round((db.goals.sleep-hours)*60)+' phút')+' · Mục tiêu '+esc(db.goals.sleep)+' giờ</p>'
 }
 if($('goalGauge'))$('goalGauge').innerHTML='Ngày '+fmt(day)+' · '+water(r)+' ml / '+esc(db.goals.water)+' ml'+meter(water(r),db.goals.water)+duration(r)+' / '+esc(db.goals.sleep)+' giờ'+meter(sleep(r)||0,db.goals.sleep)
 if($('archiveInfo'))$('archiveInfo').textContent=Object.values(db.days).filter(logged).length+' ngày đã ghi · '+Object.values(db.days).reduce((n,r)=>n+angles.filter(a=>r[a]).length,0)+' ảnh'
 if($('routineGauge'))$('routineGauge').innerHTML=meter(doneSteps(r),plan(r).flat().length)
}
const updates=typeof BroadcastChannel==='function'?new BroadcastChannel(diaryName+'-changes'):null
let newer=false,fetching=false
async function syncTab(){
 if(!newer||fetching||pending||failed||document.hidden||document.body.inert||document.querySelector('dialog[open]')||document.activeElement.matches('input,textarea,select'))return
 fetching=true
 const start=revision
 try{
 const fresh=await readDiary()
 if(start!==revision||pending||failed||document.querySelector('dialog[open]')||document.activeElement.matches('input,textarea,select'))return
 if(fresh.revision>revision){
 db={goals:fresh.goals,days:fresh.days};revision=fresh.revision;previous=null;$('undo').hidden=true;show(tab);toast('Đã cập nhật từ cửa sổ khác')
 }
 newer=false
 }catch{}finally{fetching=false}
}
if(updates)updates.onmessage=e=>{if(e.data>revision){newer=true;syncTab()}}
document.addEventListener('visibilitychange',syncTab)
document.addEventListener('focusout',()=>setTimeout(syncTab,0))
window.addEventListener('focus',syncTab)
setupLayout()



// Illustrated surfaces shared by all ten pages
function portraitGuide(i){
 const face=i===0?'<path d="M28 40Q28 9 50 10T72 40Q72 62 50 70Q28 62 28 40ZM39 64V74L17 84M61 64V74L83 84M35 34Q45 33 52 21Q58 34 68 34M36 44h8m12 0h8M46 57q4 3 8 0"/>':
 '<path d="M66 63Q85 14 51 11Q31 9 27 34L20 45L27 47L29 57Q32 64 43 61L42 74L19 85M67 58V74L84 85M31 31Q48 28 53 20Q50 35 57 40Q66 35 63 46Q62 51 57 51M31 38h7M29 52h6"/>'
 return '<svg class="guide" viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" transform="'+(i===2?'translate(100 0) scale(-1 1)':'translate(0 0)')+'">'+face+'</g></svg><span>＋</span>'
}
function garden(){
 const night=tab===3
 const bloom=(x,y,r,c)=>'<g transform="translate('+x+' '+y+') scale('+r+')"><g class="daisy">'+[0,60,120,180,240,300].map(a=>'<ellipse cy="-6" rx="3.4" ry="5.5" transform="rotate('+a+')" fill="'+c+'"/>').join('')+'<circle r="4" fill="#f8ba53"/></g></g>'
 const field=Array.from({length:39},(_,i)=>{
 const x=(i*191)%1010,y=213-(i*13%21)-Math.pow(x/1000,2)*29
 return bloom(x,y,.27+(i%5)*.11,['#fff9ed','#fff','#ffc3ad'][i%3])
 }).join('')
 const sky='<path d="M0 196Q130 172 283 201Q358 216 498 163T866 135Q949 151 1000 103V220H0Z" fill="var(--hill1)"/><path d="M0 197Q105 182 241 205Q370 222 571 184T840 166Q934 173 1000 137V220H0Z" fill="var(--hill2)"/><path d="M0 207Q116 197 246 211Q370 225 549 202T785 190Q919 198 1000 160V220H0Z" fill="var(--hill3)"/>'
 const clouds='<g class="cloudline" fill="#fff" opacity=".66"><path d="M425 74q-1-13 17-14q8-31 39-22q16 4 18 19q27-5 33 17Z"/><path d="M861 47q7-13 22-12q12-27 39-14q9 4 11 14q23-4 26 12Z"/></g>'
 const hero=document.querySelector('.hero')
 hero.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" class="garden" viewBox="0 0 1000 220" preserveAspectRatio="none">'+(night?'':clouds)+sky+(night?'':field)+'</svg>')
 hero.querySelector('h1').insertAdjacentHTML('beforebegin','<div class="eyebrow"><i></i>'+['Làn da','Chăm sóc','Thói quen','Nghỉ ngơi','Kỷ niệm','Tiến độ','Cá nhân','Mỗi ngày','Hành trình','Dữ liệu'][tab]+'</div>')
 const rail=document.querySelector('nav')
 rail.insertAdjacentHTML('beforeend','<div class="railArt" aria-hidden="true" style="overflow:hidden"><svg style="position:static;display:block;width:100%;opacity:1" viewBox="0 0 202 106"><circle cx="105" cy="62" r="47" fill="#ffe2ad"/><path d="M0 76Q31 45 75 68T202 59V106H0" fill="#b6cfad"/><g class="peekHead" fill="#fff9ee" stroke="#865448" stroke-width="2" stroke-linecap="round"><g class="peekEars"><path d="M79 58Q59 5 75 6Q88 6 96 51M107 51Q117 6 130 8Q143 12 122 56"/><path d="M81 25l6 19m37-20-7 20" stroke="#ffb3aa" stroke-width="6"/></g><path d="M63 82C54 29 142 22 140 81Q141 102 102 99Q68 99 63 82"/><path d="M84 67v4m35-4v4" class="peekEyes" stroke-width="3"/><path d="M97 76q2 4 5 0q2 4 5 0" stroke-width="3"/><path d="M75 76h7m39 0h7" stroke="#f4acaa" stroke-width="5"/></g><path d="M0 84Q45 75 91 87T202 78V106H0" fill="#88b396"/>'+bloom(44,84,.9,'#fff')+bloom(158,89,1,'#ffdac8')+bloom(181,73,.7,'#fff')+'<g class="peekHands" fill="#fffaf1" stroke="#865448" stroke-width="2"><ellipse cx="83" cy="87" rx="11" ry="8"/><g class="helloPaw"><ellipse cx="119" cy="88" rx="11" ry="8"/><ellipse cx="119" cy="89" rx="4.5" ry="3" fill="#f3aba5" stroke="none"/></g></g></svg></div>')
 const brand=document.querySelector('header a')
 const holder=document.createElement('div')
 holder.className='brandSlot'
 const desktop=matchMedia('(min-width:1080px)')
 function placeBrand(){
 if(desktop.matches){rail.prepend(holder);holder.append(brand)}
 else{document.querySelector('header').prepend(brand);holder.remove()}
 }
 desktop.addEventListener('change',placeBrand);placeBrand()
 const aside=document.querySelector('aside section')
 if(aside){
 const legend=aside.querySelector('p')
 if(legend)legend.innerHTML='<span class="legendDot"></span>Đã ghi một phần　<span class="legendDot complete"></span>Đủ 4 mục'
 }
}
garden()

function sceneEffects(){
 const rail=document.querySelector('.railArt'),art=document.querySelector('.hero .art')
 function add(parent,html){parent.insertAdjacentHTML('beforeend',html)}
 const heart=(x,y,size)=>'<g transform="translate('+x+' '+y+') scale('+size+')"><path class="tinyHeart" d="M0 6C-19-6-6-14 0-6C6-14 19-6 0 6Z" stroke="none" fill="#e97687"/></g>'
 const spark=(x,y)=>'<g transform="translate('+x+' '+y+')"><path class="glimmer" d="M0-12Q2-1 10 0Q1 2 0 12Q-2 1-10 0Q-2-1 0-12" fill="#fff5bb" stroke="#d69b59" stroke-width="1"/></g>'
 add(rail.querySelector('svg'),'<g class="love">'+heart(150,49,.76)+heart(167,34,.5)+heart(51,42,.56)+'</g>')
 const run=()=>{
 if(!motionOn())return
 rail.getAnimations({subtree:true}).forEach(a=>{if(a.animationName?.startsWith('peek'))a.currentTime=0})
 }
 rail.addEventListener('pointerenter',run)
 rail.addEventListener('click',run)
 if(tab===0)add(art,'<path class="ink" d="M76 174q8-8 12-3t12-4q6 6 16-1" fill="none" stroke="#aa6170"/>')
 if(tab===1)add(art,'<g class="mintSpark">'+spark(74,56)+spark(346,63)+'</g>')
 if(tab===2)add(art,'<path class="dew" d="M151 9q-14 18 0 19q14-1 0-19" fill="#80d1ed" stroke="#5da8c7"/>')
 if(tab===3)add(art,'<g class="comet"><path d="M282 21l-62 30" stroke="#fff6c8" stroke-width="2"/><circle cx="220" cy="51" r="3" stroke="none" fill="white"/></g>')
 if(tab===4)add(art,'<g class="cameraLight">'+spark(24,135)+spark(47,111)+'</g>')
 if(tab===5)art.querySelectorAll('.float rect[width="18"]').forEach((b,i)=>b.style.setProperty('--n',i))
 if(tab===6)add(art,'<circle class="bullseye" cx="150" cy="106" r="15" fill="none" stroke="#ffae59" stroke-width="3"/>')
 if(tab===7)add(art,'<g class="welcome">'+heart(34,86,.85)+heart(53,104,.53)+heart(-27,79,.5)+'</g>')
 if(tab===8)add(art,'<path class="dateTick" d="M159 122l6 6 12-15" fill="none" stroke="#6f3650" stroke-width="4"/>')
 if(tab===9)add(art,'<g class="cloudSpark">'+spark(63,90)+spark(240,60)+'</g>')
}
function replayScene(){
 if(motionOn())document.querySelector('.hero .art').getAnimations({subtree:true}).forEach(a=>{if(a.animationName?.startsWith('scene'))a.currentTime=0})
}
sceneEffects()
init()
