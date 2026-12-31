(function(root){
  "use strict";
  function buildDraft({items,address,currency,formatMoney,recipient,preview=false}){
    const cleanAddress=String(address||"").trim();
    if(!cleanAddress||!Array.isArray(items)||!items.length) return null;
    let sum=0, unknown=false;
    const details=items.map((line,index)=>{
      const name=String(line.name||"Товар").replace(/[\r\n]+/g," ").trim();
      const q=Number(line.quantity);
      if(!Number.isSafeInteger(q)||q<1) throw Error("Некорректное количество");
      if(!Number.isFinite(line.price)){unknown=true;return (index+1)+". "+name+" — "+q+" шт. (цена по запросу)";}
      sum+=line.price*q;
      return (index+1)+". "+name+" — "+q+" шт. × "+formatMoney(line.price)+" = "+formatMoney(line.price*q);
    });
    const total=unknown ? (sum?formatMoney(sum)+" + уточнить":"Уточнить"):formatMoney(sum);
    const text=[preview?"ДЕМО — не реальный заказ":"Здравствуйте! Хочу оформить заказ в магазине Тыба.","","Валюта: "+currency,"",...details,"","Итого: "+total,"","Адрес доставки: "+cleanAddress].join("\n");
    const url="https://t.me/"+recipient+"?text="+encodeURIComponent(text);
    const tooLong=Array.from(text).length>3500||url.length>16000;
    return {text,url,tooLong,total};
  }
  const api={buildDraft};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.TAIBA_ORDER_TRANSFER=api;
})(typeof window==="undefined"?globalThis:window);
