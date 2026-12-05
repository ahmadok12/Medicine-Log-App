const paths = {
  pill:'<path d="M6 18a4 4 0 0 1 0-6l6-6a4.25 4.25 0 0 1 6 6l-6 6a4 4 0 0 1-6 0Zm3-9 6 6"/>',
  schedule:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4m8-4v4M3 10h18m-12 5h2m3 0h2"/>',
  history:'<path d="M3 12a9 9 0 1 1 2.5 6.3M3 12V6m0 6h6m3-5v5l3 2"/>',
};
function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';
}
const esc = value => String(value).replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
const key = date => [date.getFullYear(),date.getMonth()+1,date.getDate()].map(x=>String(x).padStart(2,'0')).join('-');
const date = day => new Date(day+'T12:00:00');
const today = key(new Date());
function shift(day, offset) {
  const value = date(day);
  value.setDate(value.getDate()+offset);
  return key(value);
}
const fmt = (day, options) => date(day).toLocaleDateString(undefined,options);
let patients = [
  { name:'Myself', sessions:[
    { name:'First session', start:shift(today,-14) },
    { name:'Previous treatment', start:shift(today,-40), end:shift(today,-33) },
  ] },
  { name:'Sample patient', sessions:[{ name:'First session', start:shift(today,-4) }] },
];
let medicines = [
  {name:'Vitamin B12',quantity:'1 tablet',slots:[{label:'Morning',clock:'08:00'}],patient:0,session:0,start:shift(today,-14),every:1},
  {name:'Vitamin D3',quantity:'1 capsule',slots:[{label:'Afternoon',clock:'13:00'}],patient:0,session:0,start:shift(today,-7),every:7},
  {name:'Magnesium',quantity:'1 tablet',slots:[{label:'Evening',clock:'18:00'}],patient:0,session:0,start:shift(today,-9),every:1},
  {name:'Sample capsule',quantity:'1 capsule',slots:[{label:'Morning',clock:'08:00'}],patient:0,session:1,start:shift(today,-40),days:8,every:1},
  {name:'Sample liquid',quantity:'5 mL',slots:[{label:'After lunch',clock:'14:00'}],patient:1,session:0,start:shift(today,-4),every:1},
];
let taken = new Map([
  ['0:'+today+':0',today+'T08:04'], ['2:'+shift(today,-1)+':0',shift(today,-1)+'T18:02'],
  ['0:'+shift(today,-1)+':0',shift(today,-1)+'T08:04'], ['3:'+shift(today,-38)+':0',shift(today,-38)+'T08:06'],
]);
let patient=0, session=0, selected=today, period=today, length=7, view='schedule', toastTimer;
const main=document.querySelector('#main');
const dialog=document.querySelector('#dialog');
const nav=document.querySelector('#nav');
const toast=document.querySelector('#toast');
const storageNotice=document.querySelector('#storage-notice');
const photoUrls=new Map();
let database;
let releaseDraft=()=>{};
function storageMessage(message='') {
  storageNotice.textContent=message;
  storageNotice.hidden=!message;
}
function openDatabase() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('dosebook-local-preview',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('app');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('Device storage is blocked.'));
  });
}
function readState() {
  return new Promise((resolve,reject)=>{
    const request=database.transaction('app','readonly').objectStore('app').get('state');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
function writeState(nextMedicines=medicines) {
  if(!database) return Promise.reject(new Error('Device storage is unavailable.'));
  return new Promise((resolve,reject)=>{
    const transaction=database.transaction('app','readwrite');
    transaction.oncomplete=()=>resolve();
    transaction.onabort=()=>reject(transaction.error||new Error('Device save interrupted.'));
    transaction.objectStore('app').put({patients,medicines:nextMedicines,taken:[...taken]},'state');
  });
}
function saveLocalChanges() {
  if(!database) return;
  writeState().then(()=>storageMessage(),()=>{
    storageMessage('The latest changes could not be saved on this device.');
  });
}
dialog.addEventListener('close',()=>{if(!dialog.open) releaseDraft();});
document.querySelector('#brandIcon').innerHTML=icon('pill');
const current = () => patients[patient].sessions[session];
const briefDate = day => fmt(day,{month:'short',day:'numeric',year:'numeric'});
const time = value => new Date(value).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit',hour12:true});
const slotLabel = slot => [slot.label,slot.clock ? time('2000-01-01T'+slot.clock) : ''].filter(Boolean).join(' · ');
function active() {
  return medicines.map((m,index)=>({...m,index})).filter(m=>m.patient===patient&&m.session===session);
}
function doses(day) {
  if(day<current().start||(current().end&&day>current().end)) return [];
  return active().flatMap(m=>{
    const offset=Math.round((date(day)-date(m.start))/86400000);
    if(offset<0||(m.days&&offset>=m.days)||offset%m.every) return [];
    return m.slots.map((slot,n)=>({slot,m,day,id:m.index+':'+day+':'+n,n}));
  }).sort((a,b)=>(a.slot.clock||'24:00').localeCompare(b.slot.clock||'24:00'));
}
function status(dose) {
  if(taken.has(dose.id)) return 'Taken';
  if(dose.day>today||(dose.day===today&&dose.slot.clock&&new Date(dose.day+'T'+dose.slot.clock)>new Date())) return 'Upcoming';
  return 'Not logged';
}
const circle = name => '<span class="round">'+icon(name)+'</span>';
function medicineIcon(medicine) {
  const photo=medicine.photo;
  if(!photo) return circle('pill');
  if(!photoUrls.has(photo)) photoUrls.set(photo,URL.createObjectURL(photo));
  return '<span class="round medicine-photo"><img src="'+photoUrls.get(photo)+'" alt="" width="44" height="44"></span>';
}
function releaseUnusedPhotos() {
  const inUse=new Set(medicines.map(item=>item.photo));
  for(const [photo,url] of photoUrls) if(!inUse.has(photo)){
    URL.revokeObjectURL(url);
    photoUrls.delete(photo);
  }
}
const button = (label, action, extra='') => '<button type="button" class="btn '+extra+'" data-action="'+action+'">'+label+'</button>';
function contextStrip() {
  return '<button type="button" class="context-strip" data-action="switch-context" aria-haspopup="dialog"><span class="context-names"><strong>'+
    esc(patients[patient].name)+'</strong><span aria-hidden="true">·</span><span>'+esc(current().name)+
    '</span></span><span class="context-change">Switch</span></button>';
}
function calendar() {
  const start=shift(selected,-((date(selected).getDay()+6)%7));
  const days=Array.from({length:7},(_,i)=>{
    const day=shift(start,i);
    return '<button class="day" data-day="'+day+'" type="button" aria-pressed="'+(day===selected)+'" aria-label="'+fmt(day,{dateStyle:'full'})+
      '"><small>'+fmt(day,{weekday:'short'})+'</small><b>'+date(day).getDate()+'</b></button>';
  });
  return '<section class="calendar" aria-label="Schedule dates"><div class="calhead"><strong>'+fmt(selected,{month:'long',year:'numeric'})+'</strong><div class="actions">'+
    button('Today','today','clear small')+'<button type="button" class="btn light" data-action="prev" aria-label="Previous week">‹</button>'+
    '<button type="button" class="btn light" data-action="next" aria-label="Next week">›</button></div></div><div class="week">'+days.join('')+'</div></section>';
}
function doseCard(dose, priority=false) {
  const logged=taken.get(dose.id);
  const action=logged?'Undo':dose.day>today?'Upcoming':'Mark taken';
  const label=action+' · '+dose.m.name+' · '+slotLabel(dose.slot);
  return '<article class="card'+(priority?' priority-card':'')+'">'+medicineIcon(dose.m)+'<div><h3>'+esc(dose.m.name)+'</h3><p>'+esc(dose.m.quantity)
    +(priority?' · '+esc(slotLabel(dose.slot)):'')+'</p>'+(logged?'<p class="taken-time">✓ Taken at '+esc(time(logged))+'</p>':'')+'</div>'
    +'<button type="button" class="btn '+(logged?'light':'')+'" data-dose="'+dose.id+'" aria-label="'+esc(label)+'"'+(dose.day>today||current().end?' disabled':'')+'>'+action+'</button></article>';
}
function schedule() {
  const all=doses(selected);
  const total=all.length, count=all.filter(d=>taken.has(d.id)).length;
  const next=all.find(d=>!taken.has(d.id));
  const groups=Map.groupBy(all,d=>slotLabel(d.slot));
  const priority=next&&selected===today?'<section class="next-dose" aria-label="Next dose"><h2>Next to log</h2>'+doseCard(next,true)+'</section>':'';
  const list=[...groups].map(([slot,items])=>'<section class="group"><h3 class="time-group">'+esc(slot)+'<small>'+
      items.filter(d=>taken.has(d.id)).length+' / '+items.length+'</small></h3>'+items.map(d=>doseCard(d)).join('')+'</section>').join('');
  return `<div class="layout"><section class="hero" aria-label="Daily progress"><span class="hero-art" aria-hidden="true"></span>
    <div class="hero-copy"><p class="over">Daily progress</p><strong>${count} of ${total}</strong><h2>Doses taken</h2>
    <progress max="${total||1}" value="${count}" aria-label="Doses taken"></progress></div></section>
    ${priority}<aside class="controls">${calendar()}</aside><section class="doses"><h2>${selected===today?'Today’s doses':'Scheduled doses'}</h2>
    ${list||'<p class="panel empty">No doses scheduled on this date.</p>'}</section></div>`;
}
function historyCell(dose) {
  if(!dose) return '<td aria-label="No dose">–</td>';
  const state=status(dose);
  const iconClass=state==='Taken'?'filled':state==='Upcoming'?'upcoming':'';
  const label=[dose.m.name,briefDate(dose.day),slotLabel(dose.slot),state].join(' · ');
  return '<td><button type="button" class="dot-button" data-history-dose="'+dose.id+'" aria-label="'+esc(label)+'">'
    +'<span class="dot '+iconClass+'" aria-hidden="true"></span></button></td>';
}
function history() {
  const days=Array.from({length},(_,i)=>shift(period,i-length+1));
  const rows=new Map();
  for(const day of days) for(const dose of doses(day)){
    const id=dose.m.index+':'+dose.n;
    if(!rows.has(id)) rows.set(id,{name:dose.m.name,slot:slotLabel(dose.slot),days:new Map()});
    rows.get(id).days.set(day,dose);
  }
  const header=days.map(day=>'<th scope="col"'+(day===today?' class="today-col"':'')+' title="'+briefDate(day)+'"><small>'+
    fmt(day,{weekday:'short'})+'</small>'+date(day).getDate()+'</th>').join('');
  const body=[...rows.values()].map(row=>'<tr><th scope="row">'+esc(row.name)+'<small>'+esc(row.slot)+'</small></th>'+
     days.map(day=>historyCell(row.days.get(day))).join('')+'</tr>').join('');
  return '<section class="panel history" aria-label="Dose history"><div class="toolbar"><div class="actions">'+
    [7,15].map(n=>'<button type="button" class="btn '+(length===n?'':'light')+'" data-length="'+n+'" aria-pressed="'+(length===n)+'">'+n+' days</button>').join('')+
    '</div><label class="field">Period ending<input type="date" id="period" min="1901-01-01" value="'+period+'"></label></div>'+
    '<div class="legend"><span><i class="dot filled"></i> Taken</span><span><i class="dot"></i> Not logged</span>'+
    '<span><i class="dot upcoming"></i> Upcoming</span><span>– No dose</span></div>'+
    (rows.size?'<div class="scroll" tabindex="0" role="region" aria-label="Scrollable dose history"><table><thead><tr><th scope="col">Medicine</th>'+
     header+'</tr></thead><tbody>'+body+'</tbody></table></div>':'<p class="empty">No scheduled doses in this period.</p>')+'</section>';
}
function medicineView() {
  return '<div class="cards">'+(active().map(m=>'<article class="card">'+medicineIcon(m)+'<div><h3>'+esc(m.name)+'</h3><p>'+
    esc(m.quantity)+' · '+esc(m.slots.map(slotLabel).join(', '))+'</p></div>'+
    (current().end?'':'<button type="button" class="btn light" data-edit="'+m.index+'">Edit</button>')+'</article>').join('')||
    '<p class="panel empty">No medicines in this session.</p>')+'</div>';
}
function render() {
  const titles={schedule:'Your schedule',medicines:'Your medicines',history:'Dose history'};
  main.innerHTML='<div class="pagehead"><div><p class="over">'+(view==='schedule'?fmt(selected,{weekday:'long',month:'long',day:'numeric'}):
    view==='history'&&current().end?'Past session':esc(patients[patient].name))+'</p><h1>'+titles[view]+'</h1></div>'+
    (view==='history'||current().end?'':button('+ Add medicine','add'))+'</div>'+contextStrip()+
    (view==='schedule'?schedule():view==='medicines'?medicineView():history());
  nav.innerHTML=[['schedule','Schedule','schedule'],['medicines','Medicines','pill'],['history','History','history']].map(([id,label,symbol])=>
    '<button type="button" data-view="'+id+'"'+(id===view?' aria-current="page"':'')+'>'+icon(symbol)+label+'</button>').join('');
  const scroll=main.querySelector('.scroll');
  if(scroll) scroll.scrollLeft=scroll.scrollWidth;
}
function modal(title,body) {
  releaseDraft();
  dialog.innerHTML='<div class="modalhead"><h2 id="dialogTitle">'+title+'</h2><button type="button" class="btn light" data-close aria-label="Close">×</button></div>'+body;
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  if(!dialog.open) dialog.showModal();
}
function selectSession(next) {
  session=next;
  selected=current().end||today;
  period=selected;
  view=current().end?'history':'schedule';
  dialog.close();
  render();
  main.querySelector('.context-strip').focus({preventScroll:true});
}
function openContext() {
  const personOptions=patients.map((item,i)=>'<option value="'+i+'"'+(i===patient?' selected':'')+'>'+esc(item.name)+'</option>').join('');
  const sessions=patients[patient].sessions.map((entry,index)=>({...entry,index}));
  function group(title,entries) {
    if(!entries.length) return '';
    return '<section class="session-group"><h3>'+title+'</h3>'+entries.map(entry=>
      '<button type="button" class="session-option" data-session="'+entry.index+'"'+(entry.index===session?' aria-current="true"':'')+
      '><span><strong>'+esc(entry.name)+'</strong><small>'+briefDate(entry.start)+(entry.end?' – '+briefDate(entry.end):' – Ongoing')+
      '</small></span><span>'+(entry.index===session?'Selected':entry.end?'View history':'Open')+'</span></button>').join('')+'</section>';
  }
  modal('Patient and session','<div class="modalbody"><div class="picker-top"><label class="field">Patient<select id="picker-patient">'+
    personOptions+'</select></label>'+button('+ Add patient','add-patient','light small')+'</div>'+group('Active',sessions.filter(s=>!s.end))+
    group('Past',sessions.filter(s=>s.end))+'<div class="picker-actions">'+button('+ New session','add-session')+
    (current().end?'':button('End selected session','end-session','clear small'))+'</div></div>');
  dialog.querySelector('#picker-patient').onchange=event=>{
    patient=Number(event.target.value);
    const first=patients[patient].sessions.findIndex(item=>!item.end);
    selectSession(first<0?0:first);
    openContext();
    dialog.querySelector('#picker-patient').focus();
  };
  for(const item of dialog.querySelectorAll('[data-session]')) item.onclick=()=>selectSession(Number(item.dataset.session));
  for(const action of ['add-patient','add-session','end-session']){
    const item=dialog.querySelector('[data-action="'+action+'"]');
    if(item) item.onclick=()=>openForm(action);
  }
}
function openDoseDetail(id) {
  const day=id.split(':')[1];
  const dose=doses(day).find(item=>item.id===id);
  if(!dose) return;
  const logged=taken.get(id);
  modal('Dose details','<dl class="modalbody dose-detail"><div><dt>Medicine</dt><dd>'+esc(dose.m.name)+' · '+esc(dose.m.quantity)+
    '</dd></div><div><dt>Date</dt><dd>'+fmt(day,{dateStyle:'full'})+'</dd></div><div><dt>Scheduled time</dt><dd>'+
    esc(slotLabel(dose.slot))+'</dd></div><div><dt>Status</dt><dd>'+status(dose)+(logged?' at '+esc(time(logged)):'')+'</dd></div></dl>');
}
const field = (label,name,value='',attrs='') => '<label class="field">'+label+'<input name="'+name+'" value="'+esc(value)+'" '+attrs+'></label>';
function timeRow(slot={label:'',clock:''}) {
  return '<div class="formrow">'+field('Dose time label','label',slot.label,'placeholder="After lunch" maxlength="40"')+
    field('Clock time','time',slot.clock,'type="time"')+'</div>';
}
const photoFields=`<fieldset class="photo-field">
  <legend>Medicine photo <span>Optional</span></legend>
  <div class="photo-layout">
    <img class="photo-preview" alt="Selected medicine photo" width="80" height="80" hidden>
    <div class="photo-actions">
      <button type="button" class="btn light small" data-photo-picker="camera">Take photo</button>
      <button type="button" class="btn light small" data-photo-picker="gallery">Choose photo</button>
      <button type="button" class="btn clear small" data-remove-photo hidden>Remove</button>
    </div>
  </div>
  <input type="file" accept="image/*" capture="environment" data-photo-input="camera" hidden>
  <input type="file" accept="image/*" data-photo-input="gallery" hidden>
  <p class="form-hint">Saved in this browser on this device.</p>
  <p class="photo-status" role="status"></p>
</fieldset>`;
async function thumbnail(file) {
  if(file.size>25*1024*1024) throw new Error('Choose an image under 25 MB.');
  if(file.type&&!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    image.src=url;
    try{await image.decode();}catch{throw new Error('Could not open this image. Try a JPEG, PNG, or WebP photo.');}
    const scale=Math.min(1,640/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const context=canvas.getContext('2d',{alpha:false});
    context.fillStyle='#fff';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    return await new Promise((resolve,reject)=>canvas.toBlob(
      blob=>blob?resolve(blob):reject(new Error('Could not prepare this photo.')), 'image/jpeg', .82
    ));
  }finally{URL.revokeObjectURL(url);}
}
function wirePhoto(form,initial) {
  const preview=form.querySelector('.photo-preview');
  const status=form.querySelector('.photo-status');
  const remove=form.querySelector('[data-remove-photo]');
  const save=form.querySelector('[type=submit]');
  const pickers=[...form.querySelectorAll('[data-photo-picker]')];
  let photo=initial,url;
  releaseDraft=()=>{
    if(url) URL.revokeObjectURL(url);
    url=undefined;
  };
  function paint() {
    releaseDraft();
    preview.hidden=remove.hidden=!photo;
    if(photo){
      url=URL.createObjectURL(photo);
      preview.src=url;
    }else preview.removeAttribute('src');
  }
  paint();
  for(const picker of pickers){
    const input=form.querySelector('[data-photo-input="'+picker.dataset.photoPicker+'"]');
    picker.disabled=!database;
    picker.onclick=()=>input.click();
    input.onchange=async()=>{
      const file=input.files[0];
      input.value='';
      if(!file) return;
      const lock=busy=>{save.disabled=remove.disabled=busy;for(const item of pickers) item.disabled=busy;};
      lock(true);
      status.textContent='Preparing photo…';
      try{
        const prepared=await thumbnail(file);
        if(!form.isConnected||!dialog.open) return;
        photo=prepared;
        paint();
        status.textContent='Photo ready. Save to keep it on this device.';
      }catch(error){
        status.textContent=error.message||'Could not prepare this photo.';
      }finally{lock(false);}
    };
  }
  remove.onclick=()=>{
    photo=undefined;
    paint();
    status.textContent='Photo removed. Save to apply the change.';
  };
  if(!database) status.textContent='Photo storage is unavailable in this browser.';
  return ()=>photo;
}
function openForm(kind,index) {
  const med=index===undefined?null:medicines[index];
  const title=med?'Edit medicine':({add:'Add medicine','add-patient':'Add patient','add-session':'New session','end-session':'End session'})[kind];
  const parts=med?.quantity.split(' ')||[];
  const initialStart=med?.start||(view==='schedule'&&selected>=current().start?selected:today>=current().start?today:current().start);
  const hasOptions=Boolean(med?.days||med?.every>1||(med&&med.start!==today));
  const medicineFields='<div class="formrow">'+field('Amount','amount',parts[0]||'','required maxlength="30"')+
    field('Unit','unit',parts.slice(1).join(' '),'placeholder="Tablet, mL, scoop" maxlength="35" list="units"')+'</div>'+
    '<datalist id="units"><option>tablet</option><option>capsule</option><option>mL</option><option>drop</option><option>scoop</option></datalist>'+
    '<div class="timings">'+(med?.slots||[{label:'Morning',clock:''}]).map(timeRow).join('')+'</div>'+
    button('+ Add dose time','add-time','light self-start')+photoFields+'<details class="schedule-options"'+(hasOptions?' open':'')+
    '><summary>Schedule options <span>Daily by default</span></summary><div class="option-fields"><div class="formrow">'+
    field('Start date','start',initialStart,'type="date" min="'+current().start+'" required')+
    field('Course days','days',med?.days||'','type="number" min="1" placeholder="Ongoing"')+'</div>'+
    field('Repeat every (days)','every',med?.every||1,'type="number" min="1" required')+'</div></details>';
  const sessionFields=field('Session start','start',today,'type="date" min="1901-01-01" required')+
    '<label class="field">Copy medicines from<select name="copy"><option value="">Start empty</option>'+
    patients[patient].sessions.map((item,n)=>'<option value="'+n+'">'+esc(item.name)+'</option>').join('')+
    '</select></label><p class="form-hint">Copied medicines start fresh, with a separate dose history.</p>';
  const latestLog=active().flatMap(m=>[...taken.keys()].filter(id=>id.split(':')[0]===String(m.index)).map(id=>id.split(':')[1]))
    .sort().at(-1);
  const minimumEnd=latestLog&&latestLog>current().start?latestLog:current().start;
  const endFields='<p>End <strong>'+esc(current().name)+'</strong> and keep its dose history.</p>'+
    field('End date','end',today,'type="date" min="'+minimumEnd+'" max="'+today+'" required');
  const primary=kind==='end-session'?endFields:field(kind==='add'?'Medicine name':kind==='add-patient'?'Patient name':'Session name',
    'name',med?.name||'','required maxlength="100"');
  modal(title,'<form class="modalbody">'+primary+(kind==='add'?medicineFields:kind==='add-session'?sessionFields:'')+
    '<p class="form-error" role="alert" hidden></p><button class="btn" type="submit">'+(kind==='end-session'?'End session':'Save')+'</button></form>');
  const form=dialog.querySelector('form');
  const getPhoto=kind==='add'?wirePhoto(form,med?.photo):null;
  for(const control of form.querySelectorAll('.schedule-options input')){
    control.addEventListener('invalid',()=>{control.closest('details').open=true;});
  }
  const addTime=form.querySelector('[data-action=add-time]');
  if(addTime) addTime.onclick=()=>{
    const timings=form.querySelector('.timings');
    timings.insertAdjacentHTML('beforeend',timeRow());
    timings.lastElementChild.querySelector('input').focus();
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    const data=new FormData(form);
    const name=data.get('name')?.trim();
    const error=form.querySelector('.form-error');
    function showError(message) {error.hidden=false;error.textContent=message;}
    if(kind!=='end-session'&&!name){showError('Enter a name.');return;}
    if(kind==='add-patient'){
      patients.push({name,sessions:[{name:'First session',start:today}]});
      patient=patients.length-1;
      saveLocalChanges();
      selectSession(0);
      return;
    }
    if(kind==='add-session'){
      const source=data.get('copy'),start=data.get('start');
      const next=patients[patient].sessions.length;
      patients[patient].sessions.push({name,start});
      if(source!=='') medicines.push(...medicines.filter(m=>m.patient===patient&&m.session===Number(source)).map(m=>({...m,session:next,start})));
      saveLocalChanges();
      selectSession(next);
      return;
    }
    if(kind==='end-session'){
      current().end=data.get('end');
      saveLocalChanges();
      selectSession(session);
      return;
    }
    const clocks=data.getAll('time');
    const slots=data.getAll('label').map((label,i)=>({label:label.trim(),clock:clocks[i]}));
    if(slots.some(slot=>!slot.label&&!slot.clock)){showError('Give every dose a label, a clock time, or both.');return;}
    const amount=data.get('amount').trim();
    if(!amount){showError('Enter the amount per dose.');return;}
    const entry={name,patient,session,quantity:[amount,data.get('unit').trim()].filter(Boolean).join(' '),
      slots,start:data.get('start'),days:Number(data.get('days')),every:Number(data.get('every')),photo:getPhoto()};
    const updated=[...medicines];
    updated[med?index:updated.length]=entry;
    const save=form.querySelector('[type=submit]');
    if(database){
      save.disabled=true;
      try{await writeState(updated);storageMessage();}
      catch{showError('Could not save on this device. Free some browser storage and try again.');return;}
      finally{save.disabled=false;}
    }
    medicines=updated;
    if(form.isConnected) dialog.close();
    render();
    releaseUnusedPhotos();
  };
}
function dismissToast() {
  clearTimeout(toastTimer);
  toast.hidden=true;
  toast.querySelector('button').hidden=true;
}
function updateLog(id) {
  const dose=doses(selected).find(item=>item.id===id);
  if(!dose||dose.day>today||current().end) return;
  const wasTaken=taken.has(id);
  if(wasTaken) taken.delete(id);
  else taken.set(id,new Date().toISOString());
  saveLocalChanges();
  render();
  const original=main.querySelector('.doses [data-dose="'+id+'"]');
  original?.focus({preventScroll:true});
  clearTimeout(toastTimer);
  toast.hidden=false;
  toast.querySelector('[role=status]').textContent=wasTaken?'Dose log undone.':dose.m.name+' marked taken.';
  const undo=toast.querySelector('button');
  undo.hidden=wasTaken;
  undo.onclick=()=>{
    if(taken.has(id)) updateLog(id);
  };
  toastTimer=setTimeout(dismissToast,7000);
}
main.addEventListener('click',event=>{
  const b=event.target.closest('button');
  if(!b) return;
  const data=b.dataset;
  if(data.action==='switch-context'){dismissToast();openContext();return;}
  if(data.action==='add'){openForm('add');return;}
  if(data.edit!==undefined){openForm('add',Number(data.edit));return;}
  if(data.historyDose){openDoseDetail(data.historyDose);return;}
  if(data.dose){updateLog(data.dose);return;}
  if(data.day) selected=data.day;
  if(data.length) length=Number(data.length);
  if(data.action==='prev') selected=shift(selected,-7);
  if(data.action==='next') selected=shift(selected,7);
  if(data.action==='today') selected=today;
  dismissToast();
  render();
  if(data.length) main.querySelector('[data-length="'+length+'"]').focus({preventScroll:true});
});
main.addEventListener('change',event=>{
  const {id,value,validity}=event.target;
  if(id==='period'&&value&&validity.valid){period=value;render();main.querySelector('#period').focus({preventScroll:true});}
});
nav.addEventListener('click',event=>{
  const b=event.target.closest('button');
  if(!b) return;
  dismissToast();
  view=b.dataset.view;
  render();
  nav.querySelector('[data-view="'+view+'"]').focus({preventScroll:true});
  window.scrollTo(0,0);
});
async function start() {
  try{
    database=await openDatabase();
    const stored=await readState();
    if(stored){
      patients=stored.patients;
      medicines=stored.medicines;
      taken=new Map(stored.taken);
    }
  }catch{
    database?.close();
    database=undefined;
    storageMessage('Device storage is unavailable. Changes in this preview are temporary.');
  }
  render();
}
void start();
