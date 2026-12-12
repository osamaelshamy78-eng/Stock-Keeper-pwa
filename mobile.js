window.jardMobile=(()=>{
  const $=id=>document.getElementById(id);
  const scope=new URL('.',location.href).pathname;
  let db, revision=0, installEvent;
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    installEvent=event;
  });
  function open(){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open('jard-inventory:'+scope,1);
      request.onupgradeneeded=()=>request.result.createObjectStore('inventory');
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>resolve(request.result);
    });
  }
  async function invoke(command,args={}){
    if(!db)db=await open();
    return new Promise((resolve,reject)=>{
      const write=command==='persist';
      const tx=db.transaction('inventory',write?'readwrite':'readonly');
      const store=tx.objectStore('inventory');
      const req=store.get(command==='previous'?'previous':'current');
      let result, conflict=false;
      req.onsuccess=()=>{
        const current=req.result;
        if(!write){
          if(command==='start'){
            revision=current?.revision||0;
            result={data:current?.data};
          }else result=current?.data;
          return;
        }
        if((current?.revision||0)!==revision){
          conflict=true;
          tx.abort();
          return;
        }
        if(args.restore)store.put(current||{data:JSON.stringify({format:'Jard/1',entities:['Main'],items:[],types:[]})},'previous');
        store.put({data:args.data,revision:revision+1},'current');
      };
      tx.oncomplete=()=>{if(write)revision++;resolve(result)};
      tx.onabort=()=>reject(conflict?'تغير المخزون في نافذة أخرى. أعد تحميل الصفحة / Reload after edits in another tab':tx.error);
    });
  }
  function mount({setLang,T,canUpdate}){
    $('tools').insertAdjacentHTML('beforeend','<button id="install"></button><button id="upgrade" hidden></button>');
    $('search').insertAdjacentHTML('afterend','<button type="button" id="scan"></button>');
    $('code').insertAdjacentHTML('afterend','<button type="button" id="scanCode"></button>');
    document.body.insertAdjacentHTML('beforeend','<dialog id="camera"><video id="preview" playsinline muted></video><button id="closeCamera"></button></dialog>');
    let offlineReady=false;
    function labels(){
      $('storageState').textContent=offlineReady?T('Offline ready','جاهز بدون إنترنت'):T('On device','على الجهاز');
      $('exportData').textContent=T('Backup','نسخة احتياطية');
      $('chooseBackup').textContent=T('Restore','استعادة');
      $('previous').textContent=T('Undo restore','استرجاع السابق');
      $('install').textContent=T('Install','تثبيت');
      $('upgrade').textContent=T('Update app','تحديث التطبيق');
      $('scan').textContent=$('scanCode').textContent=T('Scan barcode','مسح الباركود');
      $('closeCamera').textContent=T('Close','إغلاق');
      $('updateBtn').textContent=T('Printing usage','استهلاك الطباعة');
      for(const [n,th] of [...document.querySelectorAll('#invTable th')].entries()){
        $('invTable').style.setProperty('--col'+(n+1),JSON.stringify(th.textContent));
      }
    }
    if((localStorage.jardLang||'ar')==='ar')setLang();
    $('langBtn').addEventListener('click',()=>{localStorage.jardLang=document.documentElement.lang;labels()});
    labels();
    $('install').hidden=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
    window.addEventListener('appinstalled',()=>{$('install').hidden=true});
    $('install').onclick=async()=>{
      if(installEvent){
        await installEvent.prompt();
        installEvent=null;
      }else alert(T('iPhone: Share → Add to Home Screen. Android: browser menu → Install app.','على آيفون اختر مشاركة ثم إضافة إلى الشاشة الرئيسية. على أندرويد افتح قائمة المتصفح واختر تثبيت التطبيق.'));
    };
    document.addEventListener('click',()=>navigator.storage?.persist?.().catch(()=>{}),{once:true});
    let reader;
    function stop(){
      reader?.reset();
      reader=null;
      $('preview').srcObject?.getTracks().forEach(t=>t.stop());
      $('preview').srcObject=null;
    }
    $('camera').onclose=stop;
    $('closeCamera').onclick=()=>$('camera').close();
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden && $('camera').open)$('camera').close();
    });
    async function scan(target){
      $('camera').showModal();
      try{
        const active=reader=new ZXing.BrowserMultiFormatReader();
        await active.decodeFromConstraints({video:{facingMode:{ideal:'environment'}}},$('preview'),result=>{
          if(!result||reader!==active)return;
          $(target).value=result.getText();
          $(target).dispatchEvent(new Event('input',{bubbles:true}));
          $('camera').close();
        });
        if(reader!==active)active.reset();
      }catch{
        $('camera').close();
        alert(T('Camera unavailable. Enter the code manually.','تعذر فتح الكاميرا. أدخل الكود يدويًا.'));
      }
    }
    $('scan').onclick=()=>scan('search');
    $('mvScan').onclick=()=>scan('mvQuery');
    $('scanCode').onclick=()=>scan('code');
    if(!document.querySelector('link[rel=manifest]')){offlineReady=true;labels();$('install').hidden=true;return;}
    if(!('serviceWorker' in navigator))return;
    const sw=navigator.serviceWorker;
    sw.ready.then(()=>{offlineReady=true;labels()});
    sw.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
      const offer=worker=>{
        if(!worker||!sw.controller)return;
        $('upgrade').hidden=false;
        $('upgrade').onclick=async()=>{
          if(!await canUpdate())return;
          if(!confirm(T('Update and restart?','تحديث التطبيق وإعادة تشغيله؟')))return;
          document.body.inert=true;
          sw.addEventListener('controllerchange',()=>location.reload(),{once:true});
          worker.postMessage('apply');
        };
      };
      offer(reg.waiting);
      reg.onupdatefound=()=>{
        const worker=reg.installing;
        worker.onstatechange=()=>{if(worker.state==='installed')offer(worker)};
      };
      document.addEventListener('visibilitychange',()=>{
        if(!document.hidden && navigator.onLine)reg.update().catch(()=>{});
      });
    }).catch(()=>{$('storageState').textContent=T('Offline setup failed','تعذر تجهيز العمل بدون إنترنت')});
  }
  return {invoke,mount};
})();
