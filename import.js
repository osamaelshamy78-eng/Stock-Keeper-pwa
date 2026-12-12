window.setupSmartImport=({T,esc,AUTO,ledger,normItem,snapshot,persist})=>{
  const $=id=>document.getElementById(id);
  const dialog=document.createElement('dialog');
  dialog.id='smartDialog';
  document.body.append(dialog);
  const open=document.createElement('button');
  open.id='smartOpen';
  $('addBtn').after(open);
  const title=()=>T('Smart import','استيراد ذكي');
  open.textContent=title();
  $('langBtn').addEventListener('click',()=>open.textContent=title());
  const key='stock.legends.v1:'+location.pathname.replace(/index\.html$/,'');
  const fields={
    company:['Entity','الشركة','company|warehouse|location|اسم الشركة|المخزن|الكيان'],
    name:['Item name','اسم الصنف','item|name|description|material description|product|item description|الصنف|اسم البند|البند|وصف المادة'],
    code:['Item code','كود الصنف','code|sku|barcode|material code|الكود|باركود|رقم الصنف'],
    qty:['Stock quantity','الكمية','balance|qty|stock|quantity|current stock|on hand|الرصيد|الكمية الحالية|المخزون'],
    price:['Unit price','سعر الوحدة','price|cost|unit cost|السعر|التكلفة'],
    vendor:['Supplier','المورد','vendor|vendor name|اسم المورد'],
    date:['Last receipt date','تاريخ آخر استلام','last received|date|receipt date|تاريخ الاستلام|التاريخ'],
    requiredQty:['Required quantity','الكمية المطلوبة','required|required qty|المطلوب']
  };
  const names=Object.keys(fields);
  const label=k=>T(...fields[k]);
  const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toLowerCase();
  const digits=v=>String(v).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).replace(/٫/g,'.').replace(/٬/g,',');
  const fail=msg=>{throw Error(msg)};
  const button=(id,text,primary=false)=>`<button type="button" id="${id}" class="${primary?'primary':''}">${text}</button>`;
  const control=(title,html)=>`<label>${title}${html}</label>`;
  const opt=(value,text)=>`<option value="${esc(value)}">${esc(text)}</option>`;
  let source,rows,book,area,records,original,busy=false,mode,ref,templates;
  function error(msg){$('siError').textContent=msg}
  function screen(html){
    $('siBody').innerHTML=html;
    dialog.scrollTop=0;
    error('');
  }
  async function run(task){
    if(busy)return;
    busy=true;
    $('siBody').inert=true;
    $('siClose').disabled=true;
    error('');
    try{await task()}catch(e){error(e.message||String(e))}
    finally{busy=false;$('siBody').inert=false;$('siClose').disabled=false}
  }
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  dialog.onclose=()=>{
    dialog.replaceChildren();
    source=rows=book=area=records=original=null;
  };
  open.onclick=()=>{
    original=snapshot();
    templates=JSON.parse(localStorage.getItem(key)||'[]');
    dialog.innerHTML=`<div class="siBar siTop"><h2>${title()}</h2>${button('siClose',T('Close','إغلاق'))}</div>
      <section id="siBody"></section><div role="alert" id="siError"></div>`;
    $('siClose').onclick=()=>dialog.close();
    dialog.showModal();
    start();
  };
  function start(){
    book=area=records=null;
    mode='new';ref='';
    screen(`<p>${T('Choose a report. Files are read on this device. Review every row before saving.','اختر التقرير. تتم القراءة على جهازك، وتراجع الصفوف قبل الحفظ.')}</p>
      <div class="siGrid">${button('siExcel',T('Excel workbook','ملف Excel'),true)}
      ${button('siCamera',T('Take a photo','تصوير تقرير'))}${button('siImage',T('Choose image','صورة من الجهاز'))}</div>
      <p>${T('Use .xlsx or .xlsm for best accuracy. Photograph the table straight on in good light.','يفضّل استخدام xlsx أو xlsm للدقة. صوّر الجدول بشكل مستقيم في إضاءة جيدة.')}</p>`);
    for(const id of ['Excel','Image','Camera']){
      const input=document.createElement('input');
      input.type='file';input.hidden=true;input.id='siFile'+id;
      input.accept=id==='Excel'?'.xlsx,.xlsm':'image/*';
      if(id==='Camera')input.setAttribute('capture','environment');
      $('siBody').append(input);
      $('si'+id).onclick=()=>input.click();
      input.onchange=()=>{
        const file=input.files[0];input.value='';
        if(!file)return;
        run(async()=>{
          source=id==='Excel'?'excel':'image';
          if(source==='excel'){
            book=await AUTO.open(await file.arrayBuffer());
            if(!book.sheets.length)fail(T('No sheets found','لم يتم العثور على أوراق'));
            sheetPicker();
          }else{
            const img=await createImageBitmap(file);
            if(!img.width)fail(T('Invalid image','الصورة غير صالحة'));
            editPhoto(img);
          }
        });
      };
    }
  }
  function sheetPicker(){
    screen(control(T('Worksheet','ورقة العمل'),'<select id="siSheet">'+book.sheets.map((s,i)=>opt(i,s.name)).join('')+'</select>')+
      '<div class="siBar siBottom">'+button('siBack',T('Back','رجوع'))+button('siNext',T('Read table','قراءة الجدول'),true)+'</div>');
    $('siBack').onclick=start;
    $('siNext').onclick=()=>run(async()=>{
      rows=await AUTO.sheetRows(book,book.sheets[+$('siSheet').value].name);
      mapping();
    });
  }
  function editPhoto(img){
    screen(`<p>${T('Drag the green edges to crop. Tap between columns to add blue dividers and drag to adjust. Leave empty for automatic detection.','اسحب الإطار الأخضر لتحديد الجدول. المس بين الأعمدة لإضافة فواصل زرقاء واسحب لضبطها. اتركها فارغة للتقسيم التلقائي.')}</p>
      <canvas dir="ltr" id="siCanvas"></canvas><div class="siBar">
      ${button('siUndo',T('Undo divider','حذف آخر فاصل'))}${button('siReset',T('Reset','إعادة ضبط'))}${button('siRotate',T('Rotate','تدوير'))}</div>
      <div class="siGrid"><select id="siLanguage">${opt('eng+ara',T('Arabic + English','عربي وإنجليزي'))}${opt('eng','English')}${opt('ara','العربية')}</select></div>
      <div class="siBar siBottom">${button('siBack',T('Back','رجوع'))}${button('siRead',T('Read image','قراءة الصورة'),true)}</div>`);
    area=documentReader.editor($('siCanvas'),img);
    $('siUndo').onclick=()=>area.undo();
    $('siReset').onclick=()=>area.reset();
    $('siRotate').onclick=()=>area.rotate();
    $('siBack').onclick=start;
    $('siRead').onclick=()=>run(async()=>{
      const btn=$('siRead'),text=btn.textContent;
      btn.textContent=T('Reading…','جاري القراءة…');
      try{
        rows=await documentReader.read(area,$('siLanguage').value,p=>btn.textContent=text+' '+p+'%');
        mapping();
      }finally{btn.textContent=text}
    });
  }
  function mapping(){
    if(!rows?.length)fail(T('No rows detected. Try a clearer report.','لم نكتشف صفوفًا. جرب تقريرًا أوضح.'));
    const columns=[...new Set(rows.flatMap(row=>Object.keys(row.c)))].map(Number).sort((a,b)=>a-b);
    const entities=JSON.parse(original).entities;
    screen(`<p>${T('Pick the header row. Match each field to one column, or choose a single entity for all rows.','حدد صف العناوين واربط كل حقل بعمود، أو اكتب اسم شركة واحدة لكل الصفوف.')}</p>
      <div class="siGrid">${control(T('Header row','صف العناوين'),'<select id="siHeader">'+opt(-1,T('No header','بدون عناوين'))+rows.map((row,n)=>opt(n,row.r+' · '+Object.values(row.c).join(' | ').slice(0,85))).join('')+'</select>')}
      ${control(T('Saved template','قالب محفوظ'),'<select id="siTemplates">'+opt('',T('Auto match','مطابقة تلقائية'))+templates.map((v,i)=>opt(i,v.name)).join('')+'</select>')}</div>
      <div id="siSample" class="siTable" dir="ltr"></div>
      <div class="siGrid" id="siMappings"></div>
      ${control(T('One entity for all rows (overrides column)','شركة لكل الصفوف (بدل عمود الشركة)'),'<input id="siEntity" list="siCompanies" placeholder="Emirates NBD"><datalist id="siCompanies">'+entities.map(e=>opt(e,e)).join('')+'</datalist>')}
      <div class="siGrid"><input id="siTemplateName" placeholder="${T('Template name','اسم القالب')}">${button('siSaveTemplate',T('Save mapping','حفظ المطابقة'))}${button('siDeleteTemplate',T('Delete template','حذف القالب'))}</div>
      ${control(T('If an item already exists','لو الصنف موجود'),`<select id="siMode">${opt('new',T('New items only · skip existing','إضافة الجديد وتجاهل الموجود'))}${opt('adjust',T('Set counted balance','تسوية الرصيد بالعدد الفعلي'))}${opt('in',T('Add received quantity','إضافة الكمية المستلمة'))}</select>`)}
      <div class="siGrid">${control(T('Batch reference (required for receipts)','مرجع الدفعة (إلزامي للوارد)'),'<input id="siRef">')}
      ${control(T('Date order','ترتيب التاريخ'),'<select id="siDateOrder">'+opt('dmy','DD/MM/YYYY')+opt('mdy','MM/DD/YYYY')+'</select>')}</div>
      <div class="siBar siBottom">${button('siBack',T('Back','رجوع'))}${button('siReview',T('Review rows','مراجعة الصفوف'),true)}</div>`);
    const header=() => +$('siHeader').value;
    const heading=n=>String(rows[header()]?.c[n]??'');
    const field=k=>$('siMap'+k);
    function populate(template){
      const data=rows.slice(header()+1,header()+4);
      const choices=columns.map(n=>opt(n,n+' · '+(heading(n)||data[0]?.c[n]||'—'))).join('');
      $('siSample').innerHTML='<table><thead><tr>'+columns.map(n=>'<th>'+n+' · '+esc(heading(n))+'</th>').join('')+'</tr></thead><tbody>'+data.map(row=>'<tr>'+columns.map(n=>'<td>'+esc(row.c[n]??'')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
      $('siMappings').innerHTML=names.map(k=>control(label(k)+(['name','qty'].includes(k)?' *':''),'<select id="siMap'+k+'">'+opt('',T('Ignore','تجاهل'))+choices+'</select>')).join('');
      for(const k of names){
        const aliases=[...fields[k].slice(0,2),...fields[k][2].split('|')].map(norm);
        const saved=template?.map[k];
        const n=columns.find(n=>template?(saved?.title?norm(heading(n))===norm(saved.title):saved?.n===n):aliases.includes(norm(heading(n))));
        field(k).value=n||'';
      }
      $('siEntity').value=template?.company??(field('company').value?'':$('companyFilter').value);
      $('siTemplateName').value=template?.name||'';
      $('siDateOrder').value=template?.order||'dmy';
    }
    $('siHeader').value=0;
    $('siHeader').onchange=()=>{$('siTemplates').value='';populate()};
    $('siTemplates').onchange=()=>populate(templates[$('siTemplates').value]);
    function getMap(){
      const map={};
      const seen=new Set();
      for(const k of names){
        if(k==='company'&&$('siEntity').value.trim())continue;
        const n=+field(k).value;
        if(!n)continue;
        if(seen.has(n))fail(T('A column was assigned twice','تم ربط العمود بأكثر من حقل'));
        seen.add(n);
        map[k]={n,title:heading(n)};
      }
      if(!map.name||!map.qty||(!map.company&&!$('siEntity').value.trim()))fail(T('Choose entity, item name and quantity','حدد الشركة واسم الصنف والكمية'));
      return map;
    }
    $('siSaveTemplate').onclick=()=>run(()=>{
      const name=$('siTemplateName').value.trim();
      if(!name)fail(T('Enter a template name','اكتب اسم القالب'));
      const template={name,map:getMap(),company:$('siEntity').value.trim(),order:$('siDateOrder').value};
      if(templates.some(v=>v.name===name)&&!confirm(T('Replace template?','استبدال القالب؟')))return;
      templates=templates.filter(v=>v.name!==name).concat(template);
      localStorage.setItem(key,JSON.stringify(templates));
      $('siTemplates').innerHTML=opt('',T('Auto match','مطابقة تلقائية'))+templates.map((v,i)=>opt(i,v.name)).join('');
      $('siTemplates').value=templates.length-1;
    });
    $('siDeleteTemplate').onclick=()=>{
      const n=$('siTemplates').value;
      if(n!==''&&confirm(T('Delete template?','حذف القالب؟'))){
        templates.splice(+n,1);localStorage.setItem(key,JSON.stringify(templates));
        $('siTemplates').selectedOptions[0].remove();$('siTemplates').value='';populate();
      }
    };
    $('siMode').value=mode;$('siRef').value=ref;
    $('siBack').onclick=source==='excel'?sheetPicker:start;
    $('siReview').onclick=()=>run(()=>{
      const map=getMap();
      mode=$('siMode').value;ref=$('siRef').value.trim();
      if(mode==='in'&&!ref)fail(T('Enter a unique receipt reference','أدخل مرجعًا فريدًا للاستلام'));
      records=rows.slice(header()+1).map(row=>{
        const values={},low=[];
        for(const k of names){
          const col=map[k]?.n;
          let value=row.c[col]??'';
          if(k==='company'&&!col)value=$('siEntity').value.trim();
          if(k==='date')value=dateValue(value,$('siDateOrder').value);
          values[k]=String(value);
          if(row.low?.includes(col))low.push(k);
        }
        return {row:row.r,values,low,include:true};
      });
      if(!records.length)fail(T('No rows after header','لا توجد بيانات بعد العناوين'));
      review();
    });
    populate();
  }
  function dateValue(value,order){
    if(typeof value==='number' && value>=1 && value<2958466){
      return new Date((Math.floor(value)-(book?.date1904?24107:25569))*86400000).toISOString().slice(0,10);
    }
    const s=digits(value).trim(),m=s.match(/^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})$/);
    if(!m)return s;
    let [,d,month,y]=m;
    if(d.length===4)[d,y]=[y,d];
    else if(order==='mdy')[d,month]=[month,d];
    return [y,month.padStart(2,'0'),d.padStart(2,'0')].join('-');
  }
  function number(k,s){
    if(!s)return k==='qty'?NaN:0;
    const raw=digits(s);
    if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw))return NaN;
    const n=Number(raw.replace(/,/g,''));
    return n<=Number.MAX_SAFE_INTEGER && (k==='price'||Number.isSafeInteger(n))?n:NaN;
  }
  function review(){
    const state=JSON.parse(original);
    const receipt=ref||crypto.randomUUID();
    const existing=new Map();
    const keyFor=(v,k)=>JSON.stringify([norm(v.company),k,norm(v[k])]);
    for(const i of state.items)for(const k of ['name','code']){
      if(!i[k])continue;
      const key=keyFor(i,k);
      existing.set(key,existing.has(key)?null:i);
    }
    screen(`<p>${T('Edit cells or uncheck rows. Match by entity and code, or name if no code. Existing items keep their details. Only stock and supplied receipt dates change.','عدّل الخلايا أو أزل علامة الصف لاستبعاده. المطابقة بالشركة والكود أو الاسم عند غياب الكود. تظل تفاصيل الموجود كما هي ويتغيّر الرصيد وتاريخ الاستلام المحدد فقط.')}</p>
      ${source==='image'?'<p class="warn">'+T('Check the image against every row. Yellow marks uncertain text. Missing rows are possible.','قارن كل صف بالصورة. اللون الأصفر يشير لقراءة غير مؤكدة، وقد تسقط صفوف.')+'</p><details><summary>'+T('View source','عرض الصورة')+'</summary><div id="siOriginal"></div></details>':''}
      <div class="siTable"><table><thead><tr><th><input type="checkbox" id="siAll" checked> #</th><th>${T('Result','النتيجة')}</th>${names.map(k=>'<th>'+label(k)+'</th>').join('')}</tr></thead><tbody id="siRows"></tbody></table></div>
      <p id="siSummary" aria-live="polite"></p>
      <div class="siBar siBottom">${button('siBack',T('Edit mapping','تعديل المطابقة'))}${button('siCommit',T('Import','استيراد'),true)}</div>`);
    if(source==='image')$('siOriginal').append(area.crop().out);
    $('siRows').innerHTML=records.map((v,n)=>`<tr><td><input type="checkbox" checked data-row="${n}"> ${v.row}</td><td></td>${names.map(k=>`<td><input aria-label="${label(k)}" class="${v.low.includes(k)?'warn':''}" data-key="${k}" data-row="${n}" value="${esc(v.values[k])}"></td>`).join('')}</tr>`).join('');
    function check(){
      const seen=new Set(),changes=[];
      let invalid=0,skipped=0;
      records.forEach((rec,n)=>{
        const tr=$('siRows').rows[n];
        const show=(s,bad=false)=>{
          tr.classList.toggle('bad',bad);tr.cells[1].textContent=s;
          if(bad)invalid++;else skipped++;
        };
        if(!rec.include)return show(T('Excluded','مستبعد'));
        const v=Object.fromEntries(names.map(k=>[k,rec.values[k].trim()]));
        const errors=[];
        for(const k of ['company','name'])if(!v[k])errors.push(k);
        for(const k of ['qty','requiredQty','price']){
          v[k]=number(k,v[k]);
          if(!Number.isFinite(v[k]))errors.push(k);
        }
        if(v.date&&(!/^\d{4}-\d\d-\d\d$/.test(v.date)||isNaN(Date.parse(v.date))||new Date(v.date).toISOString().slice(0,10)!==v.date))errors.push('date');
        for(const k of names)tr.cells[2+names.indexOf(k)].firstChild.setAttribute('aria-invalid',errors.includes(k));
        if(errors.length)return show(T('Check ','راجع ')+label(errors[0]),true);
        const code=keyFor(v,'code'),name=keyFor(v,'name');
        const key=v.code?code:name;
        const current=existing.get(key);
        if(current===null || (current&&v.code&&norm(current.name)!==norm(v.name)) ||
           (!current&&v.code&&existing.has(name)))return show(T('Check name/code','راجع الاسم والكود'),true);
        if(seen.has(key)||seen.has(name)||current&&seen.has(current.id))return show(T('Duplicate row','صف مكرر'),true);
        seen.add(key);seen.add(name);
        if(current)seen.add(current.id);
        if(current&&mode==='new')return show(T('Already exists','موجود مسبقًا'));
        if(current?.moves?.some(m=>norm(m.ref)===norm(receipt)))return show(T('Already imported','مستورد سابقًا'));
        if(mode==='in'&&!v.qty)return show(T('Receipt must be positive','الوارد أكبر من صفر'),true);
        const after=current&&mode==='in'?current.qty+v.qty:v.qty;
        if(!Number.isSafeInteger(after))return show(T('Invalid balance','رصيد غير صالح'),true);
        if(current&&after===current.qty&&(!v.date||v.date===current.date))return show(T('Unchanged','بدون تغيير'));
        tr.classList.remove('bad');
        tr.cells[1].textContent=current?T('From ','من ')+current.qty+T(' to ',' إلى ')+after:T('New item','صنف جديد');
        changes.push({v,current});
      });
      $('siSummary').textContent=T('Ready','جاهز')+' '+changes.length+' · '+T('Skipped','مستبعد')+' '+skipped+' · '+T('Check','راجع')+' '+invalid;
      $('siCommit').disabled=invalid>0||!changes.length;
      return changes;
    }
    $('siRows').oninput=e=>{
      const input=e.target,rec=records[input.dataset.row];
      if(input.type==='checkbox')rec.include=input.checked;
      else{rec.values[input.dataset.key]=input.value;input.classList.remove('warn')}
      $('siAll').checked=records.every(v=>v.include);
      check();
    };
    $('siAll').onchange=e=>{
      records.forEach((rec,n)=>{rec.include=$('siRows').rows[n].cells[0].firstChild.checked=e.target.checked});
      check();
    };
    $('siBack').onclick=()=>{
      if(confirm(T('Discard review edits and remap?','تجاهل تعديلات المراجعة وإعادة المطابقة؟')))mapping();
    };
    $('siCommit').onclick=()=>run(async()=>{
      const changes=check();
      if($('siCommit').disabled||!confirm(T('Save these items? ','تأكيد حفظ عدد الأصناف؟ ')+changes.length))return;
      const next=JSON.parse(original);
      const note=T('Smart import','استيراد ذكي');
      for(const {v,current} of changes){
        if(current){
          const i=next.items.findIndex(x=>x.id===current.id);
          const updated=ledger.apply(current,mode,v.qty,receipt,note);
          if(v.date&&v.date!==current.date){
            updated.date=v.date;
            for(const k of ['avail','used','availCards','updatedAt'])delete updated[k];
          }
          next.items[i]=updated;
        }else{
          v.company=next.entities.find(e=>norm(e)===norm(v.company))||v.company;
          if(!next.entities.includes(v.company))next.entities.push(v.company);
          const item=ledger.edit(null,normItem(v));
          Object.assign(item.moves[0],{ref:receipt,note});
          next.items.push(item);
        }
      }
      await persist(original,JSON.stringify(next));
    });
    check();
  }
};
