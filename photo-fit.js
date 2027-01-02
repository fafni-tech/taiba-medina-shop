(function(){
  "use strict";
  const grid=document.getElementById("catalog-grid");
  if(!grid) return;
  const sampled=new Map();
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=32;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  let pending=0;
  function edgeColors(img){
    if(!ctx||!img.naturalWidth||!img.naturalHeight) return null;
    const key=img.currentSrc||img.src;
    if(sampled.has(key)) return sampled.get(key);
    try{
      ctx.fillStyle="#fff";ctx.fillRect(0,0,32,32);
      ctx.drawImage(img,0,0,32,32);
      const pix=ctx.getImageData(0,0,32,32).data;
      function edge(side){
        const ch=[[],[],[]];
        for(let j=0;j<32;j++)for(let k=0;k<2;k++){
          const x=side==="left"?k:side==="right"?31-k:j;
          const y=side==="top"?k:side==="bottom"?31-k:j;
          const p=(y*32+x)*4;
          for(let c=0;c<3;c++)ch[c].push(pix[p+c]);
        }
        return "rgb("+ch.map(a=>{a.sort((x,y)=>x-y);return Math.round((a[31]+a[32])/2);}).join(",")+")";
      }
      const colors={top:edge("top"),bottom:edge("bottom"),left:edge("left"),right:edge("right")};
      sampled.set(key,colors);
      return colors;
    }catch(e){ sampled.set(key,null);return null; }
  }
  function paint(img){
    if(!img.complete||!img.naturalWidth) return;
    const box=img.closest(".tc-frame")||img.closest(".product-photo");
    if(!box||!box.clientWidth||!box.clientHeight) return;
    const c=edgeColors(img);
    if(!c) return;
    const ratio=img.naturalWidth/img.naturalHeight;
    const stage=box.clientWidth/box.clientHeight;
    const horizontal=ratio<stage;
    const a=horizontal?c.left:c.top,b=horizontal?c.right:c.bottom;
    box.style.background=a===b?a:"linear-gradient("+(horizontal?"90deg":"180deg")+","+a+" 0%,"+a+" 48%,"+b+" 52%,"+b+" 100%)";
    box.dataset.photoMatched="true";
  }
  function refresh(){pending=0;grid.querySelectorAll("img.product-image").forEach(paint);}
  function schedule(){if(!pending)pending=requestAnimationFrame(refresh);}
  grid.addEventListener("load",function(e){if(e.target.matches("img.product-image"))paint(e.target);},true);
  new MutationObserver(schedule).observe(grid,{childList:true,subtree:true});
  if(typeof ResizeObserver==="function")new ResizeObserver(schedule).observe(grid);
  window.addEventListener("resize",schedule,{passive:true});
  schedule();
})();