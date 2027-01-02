(function(){
  "use strict";
  const app=window.Telegram && window.Telegram.WebApp;
  if(!app || (!app.initData && (!app.platform || app.platform==="unknown"))) return;
  // Mobile panels own their vertical gestures temporarily, not the whole shop.
  // Based on the Mini Apps 7.7+ API; older Telegram and standalone sites keep working.
  const owners=new Set();
  let changed=false,suspended=false;
  function reconcile(){
    const needed=!suspended&&owners.size>0;
    try{
      if(typeof app.disableVerticalSwipes!=="function"||typeof app.enableVerticalSwipes!=="function")return;
      if(typeof app.isVersionAtLeast==="function"&&!app.isVersionAtLeast("7.7"))return;
      if(needed&&!changed&&app.isVerticalSwipesEnabled!==false){
        app.disableVerticalSwipes();changed=true;
      }else if(!needed&&changed){
        app.enableVerticalSwipes();changed=false;
      }
    }catch(_){/* Unsupported or detached bridge: the page's gestures still work. */}
  }
  window.TAIBA_PANEL_GESTURE=(owner,open)=>{
    if(open)owners.add(owner);else owners.delete(owner);
    reconcile();
  };
  window.addEventListener("pagehide",()=>{suspended=true;reconcile();});
  window.addEventListener("pageshow",()=>{suspended=false;reconcile();});
  try {
    if(typeof app.ready==="function") app.ready();
    if(typeof app.expand==="function") app.expand();
  } catch (error) {
    // Older clients can still be expanded manually.
  }
})();