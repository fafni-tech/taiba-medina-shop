(function(){
  "use strict";
  const catalog=document.getElementById("catalog");
  const panel=catalog&&catalog.querySelector(".catalog-toolbar");
  const filters=catalog&&catalog.querySelector("#catalog-filters");
  const start=catalog&&catalog.querySelector(".catalog-preview-meta");
  if(!panel||!filters||!start)return;
  function updateHeight(){catalog.style.setProperty("--catalog-toolbar-height",panel.offsetHeight+"px");}
  updateHeight();
  if(typeof ResizeObserver==="function")new ResizeObserver(updateHeight).observe(panel);
  window.addEventListener("resize",updateHeight,{passive:true});
  function showStart(){
    requestAnimationFrame(function(){
      updateHeight();
      start.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
    });
  }
  filters.addEventListener("click",function(e){
    if(e.target.closest("[data-filter]"))showStart();
  });
  catalog.querySelector("#catalog-grid").addEventListener("click",function(e){
    if(e.target.closest("[data-reset-filter]"))showStart();
  });
})();