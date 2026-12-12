// Coordinates on the editor are fractions of the original image.
window.documentReader=(()=>{
  const canvas=(w,h)=>{
    const el=document.createElement('canvas');
    el.width=w; el.height=h;
    return el;
  };
  function editor(view,image){
    let source=image,edges=[0,0,1,1],cuts=[],drag;
    const ctx=view.getContext('2d');
    function draw(){
      const w=view.width=source.width,h=view.height=source.height;
      const [l,t,r,b]=edges;
      ctx.drawImage(source,0,0);
      ctx.fillStyle='#07173188';
      ctx.beginPath();ctx.rect(0,0,w,h);ctx.rect(l*w,t*h,(r-l)*w,(b-t)*h);ctx.fill('evenodd');
      const px=w/Math.max(260,view.clientWidth);
      ctx.strokeStyle='#008e77';ctx.lineWidth=2*px;
      ctx.strokeRect(l*w,t*h,(r-l)*w,(b-t)*h);
      for(const x of cuts){
        ctx.strokeStyle='#2063f5';
        ctx.beginPath();ctx.moveTo(x*w,t*h);ctx.lineTo(x*w,b*h);ctx.stroke();
      }
      for(const [x,y] of [[l,t],[r,b],[l,b],[r,t],...cuts.map(x=>[x,t])]){
        ctx.fillStyle='#185bc9';ctx.beginPath();ctx.arc(x*w,y*h,7*px,0,7);ctx.fill();
      }
    }
    const point=e=>{
      const rect=view.getBoundingClientRect();
      return [(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height];
    };
    view.onpointerdown=e=>{
      view.setPointerCapture(e.pointerId);
      const [x,y]=point(e), near=(a,b)=>Math.abs(a-b)<16/view.clientWidth;
      const col=cuts.findIndex(c=>near(c,x));
      const xi=near(x,edges[0])?0:near(x,edges[2])?2:-1;
      const yi=Math.abs(y-edges[1])*view.clientHeight<16?1:Math.abs(y-edges[3])*view.clientHeight<16?3:-1;
      if(xi!==-1 || (col===-1 && yi!==-1))drag={xi,yi};
      else if(col!==-1)drag={col};
      else if(x>edges[0]&&x<edges[2]&&y>edges[1]&&y<edges[3]){
        drag={col:cuts.push(x)-1};draw();
      }
    };
    view.onpointermove=e=>{
      if(!drag)return;
      const [x,y]=point(e);
      const {xi,yi,col}=drag;
      if(col!==undefined)cuts[col]=Math.max(edges[0],Math.min(edges[2],x));
      else{
        if(xi===0)edges[0]=Math.max(0,Math.min(x,edges[2]-.05));
        if(xi===2)edges[2]=Math.min(1,Math.max(x,edges[0]+.05));
        if(yi===1)edges[1]=Math.max(0,Math.min(y,edges[3]-.05));
        if(yi===3)edges[3]=Math.min(1,Math.max(y,edges[1]+.05));
      }
      draw();
    };
    view.onpointerup=view.onpointercancel=()=>{
      drag=null;cuts=cuts.filter(x=>x>edges[0]+.005&&x<edges[2]-.005);draw();
    };
    draw();
    return {
      undo(){cuts.pop();draw()},
      reset(){cuts=[];edges=[0,0,1,1];draw()},
      rotate(){
        const rotated=canvas(source.height,source.width),c=rotated.getContext('2d');
        c.translate(rotated.width,0);c.rotate(Math.PI/2);c.drawImage(source,0,0);
        source=rotated;this.reset();
      },
      crop(){
        const [l,t,r,b]=edges,w=source.width,h=source.height;
        const scale=Math.min(2,3000/Math.max((r-l)*w,(b-t)*h));
        const out=canvas((r-l)*w*scale,(b-t)*h*scale),c=out.getContext('2d');
        c.fillStyle='white';c.fillRect(0,0,out.width,out.height);
        c.filter='grayscale(1) contrast(1.45)';
        c.drawImage(source,l*w,t*h,(r-l)*w,(b-t)*h,0,0,out.width,out.height);
        return {out,columns:cuts.map(x=>(x-l)/(r-l)*out.width).sort((a,b)=>a-b)};
      }
    };
  }
  function table(blocks,columns){
    const words=blocks.flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words)))
      .filter(w=>w.text.trim()).map(({bbox:b,text,confidence})=>({
        left:b.x0,right:b.x1,y:(b.y0+b.y1)/2,height:b.y1-b.y0,text,confidence
      })).sort((a,b)=>a.y-b.y);
    if(!words.length)return [];
    const height=words.map(w=>w.height).sort((a,b)=>a-b)[Math.floor(words.length/2)];
    const lines=[];
    for(const w of words){
      let row=lines.at(-1);
      if(!row||w.y-row.y>height*.7){row={y:w.y,words:[]};lines.push(row)}
      row.words.push(w);
    }
    // Prefer vertical whitespace shared by the rows over spaces within item names.
    if(!columns.length){
      const spans=words.slice().sort((a,b)=>a.left-b.left);
      let edge=spans[0].right;
      for(const w of spans){
        if(w.left-edge>height*.85)columns.push((edge+w.left)/2);
        edge=Math.max(edge,w.right);
      }
    }
    return lines.map((line,n)=>{
      const groups={},c={},low=[];
      for(const w of line.words){
        const col=1+columns.filter(x=>x<(w.left+w.right)/2).length;
        (groups[col]??=[]).push(w);
        if(w.confidence<75)low.push(col);
      }
      for(const [key,group] of Object.entries(groups)){
        const rtl=group.some(w=>/[ء-ي]/.test(w.text));
        c[key]=group.sort((a,b)=>(a.left-b.left)*(rtl?-1:1)).map(w=>w.text).join(' ');
      }
      return {r:n+1,c,low};
    });
  }
  async function read(area,language,status){
    const {out,columns}=area.crop();
    const url=name=>new URL(name,location.href).href;
    const worker=await Tesseract.createWorker(language,1,{
      workerPath:url('worker.min.js'),workerBlobURL:false,corePath:url('ocr-core.js'),
      langPath:url('.').replace(/\/$/,''),cacheMethod:'none',
      logger:m=>{if(m.status==='recognizing text')status(Math.round(m.progress*100))}
    });
    try{
      await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
      const result=await worker.recognize(out,{}, {blocks:true});
      return table(result.data.blocks||[],columns);
    }finally{await worker.terminate()}
  }
  return {editor,read};
})();
