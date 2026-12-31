(function(){
  "use strict";
  const app=window.Telegram && window.Telegram.WebApp;
  if(!app || (!app.initData && (!app.platform || app.platform==="unknown"))) return;
  try {
    if(typeof app.ready==="function") app.ready();
    if(typeof app.expand==="function") app.expand();
  } catch (error) {
    // Older clients can still be expanded manually.
  }
})();