(()=>{
  'use strict';
  // 작은 화면이나 글자가 크게 나오는 기기에서 글자가 칸 밖으로 밀리거나 잘리지 않게 맞춥니다.
  //  1) 한 줄로 보여야 하는 글자(숫자·이름표)는 칸에 들어갈 때까지 글자 크기를 줄입니다.
  //  2) 기기가 글자만 따로 키우면 그만큼 되돌려 배치와 글자의 비율을 지킵니다.
  const ONE_LINE=[
    '.captain-balances b','.inventory-ticket-tabs button>b','.arena-podium-name','#command-deck .deck-command-copy b','.captain-name .captain-rank-title','.captain-name>span','.captain-profile-actions button>b',
    '.mission-tabs button span','.mission-reset b','.mission-reset span',
    '.owned-library-summary>b','.owned-ship-name','.ct-manual b','.ct-manual em','.inventory-item b','.inventory-resource-badge','.alien-shop-balance-row b'
  ].join(',');
  const MIN=.55;
  let done=new WeakMap();
  const inBattle=()=>!!document.querySelector('#battle.active');
  const over=el=>el.scrollWidth-el.clientWidth;
  const fitAll=()=>{
    if(document.hidden||inBattle())return;
    const todo=[];
    for(const el of document.querySelectorAll(ONE_LINE)){
      const width=el.clientWidth;
      if(!width)continue;
      const key=el.textContent+'|'+(el.parentElement?.clientWidth||0)+'|'+innerWidth;
      if(done.get(el)===key)continue;
      todo.push([el,key]);
    }
    if(!todo.length)return;
    for(const [el] of todo)if(el.style.fontSize)el.style.removeProperty('font-size');
    let active=todo.map(([el])=>({el,over:over(el),base:0,ratio:1})).filter(item=>item.over>0);
    for(const item of active)item.base=parseFloat(getComputedStyle(item.el).fontSize);
    for(let pass=0;pass<4&&active.length;pass+=1){
      for(const item of active)item.ratio=Math.max(MIN,item.ratio*(item.el.clientWidth/item.el.scrollWidth)*.985);
      for(const item of active)item.el.style.setProperty('font-size',(item.base*item.ratio).toFixed(2)+'px','important');
      active=active.filter(item=>over(item.el)>0&&item.ratio>MIN);
    }
    for(const [el,key] of todo)done.set(el,key);
  };
  let timer=0;
  const soon=()=>{if(timer)return;timer=setTimeout(()=>{timer=0;requestAnimationFrame(fitAll);},inBattle()?800:60);};

  // 같은 글꼴·크기의 글자를 화면(DOM)과 캔버스로 재서 비교합니다. 캔버스는 기기의 글자 확대를 받지 않습니다.
  const textScale=()=>{
    const text='MMMMMMMMMMMMMMMMMMMM',probe=document.createElement('span');
    probe.textContent=text;probe.setAttribute('aria-hidden','true');
    probe.style.cssText='position:absolute;left:0;top:-999px;visibility:hidden;white-space:nowrap;letter-spacing:0;font:400 20px Arial,sans-serif';
    document.body.append(probe);
    const shown=probe.getBoundingClientRect().width;probe.remove();
    const context=document.createElement('canvas').getContext('2d');
    if(!context)return 1;
    context.font='400 20px Arial,sans-serif';
    const plain=context.measureText(text).width;
    return plain>0&&shown>0?shown/plain:1;
  };
  const keepTextScale=()=>{
    const root=document.documentElement,scale=textScale();
    if(Math.abs(scale-1)<.03)return;
    const value=(100/scale).toFixed(2)+'%';
    root.style.setProperty('-webkit-text-size-adjust',value);root.style.setProperty('text-size-adjust',value);
    // 원래 크기로 정확히 돌아오지 않는 기기에서는 손대지 않은 상태로 둡니다.
    if(Math.abs(textScale()-1)>.05){root.style.removeProperty('-webkit-text-size-adjust');root.style.removeProperty('text-size-adjust');}
  };

  const start=()=>{
    keepTextScale();
    new MutationObserver(soon).observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden','class']});
    window.addEventListener('resize',soon);
    // 글꼴이 늦게 도착하면 글자 폭이 달라지므로 처음부터 다시 잽니다.
    const again=()=>{done=new WeakMap();soon();};
    document.fonts?.ready.then(again);document.fonts?.addEventListener?.('loadingdone',again);window.refitText=again;
    soon();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
