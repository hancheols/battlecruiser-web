(()=>{
  'use strict';
  // 작은 화면이나 글자가 크게 나오는 기기에서 글자가 칸 밖으로 밀리거나 잘리지 않게 맞춥니다.
  //  1) 한 줄로 보여야 하는 글자(숫자·이름표)는 칸에 들어갈 때까지 글자 크기를 줄입니다.
  //  2) 기기가 글자만 따로 키우면 그만큼 되돌려 배치와 글자의 비율을 지킵니다.
  const ONE_LINE=[
    '.captain-balances b','.inventory-ticket-tabs button>b','.arena-podium-name','#command-deck .deck-command-copy b','.captain-name .captain-rank-title','.captain-name>span','.captain-profile-actions button>b',
    '.mission-tabs button span','.mission-reset b','.mission-reset span','.mission-header h2','.mission-info header small','.mission-claim-card small','.mission-claim-card>b','.mission-reward>small',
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
      if(done.get(el)===key&&(over(el)<=0||el.dataset.fitMin))continue;   // 맞춘 뒤에 기기가 글자를 다시 키웠으면 한 번 더 맞춥니다
      todo.push([el,key]);
    }
    if(!todo.length){fitWords();return;}
    for(const [el] of todo){if(el.style.fontSize)el.style.removeProperty('font-size');delete el.dataset.fitMin;}
    let active=todo.map(([el])=>({el,over:over(el),base:0,ratio:1})).filter(item=>item.over>0);
    for(const item of active)item.base=parseFloat(getComputedStyle(item.el).fontSize);
    for(let pass=0;pass<4&&active.length;pass+=1){
      for(const item of active)item.ratio=Math.max(MIN,item.ratio*(item.el.clientWidth/item.el.scrollWidth)*.985);
      for(const item of active)item.el.style.setProperty('font-size',(item.base*item.ratio).toFixed(2)+'px','important');
      active=active.filter(item=>over(item.el)>0&&item.ratio>MIN);
    }
    for(const item of active)item.el.dataset.fitMin='1';
    for(const [el,key] of todo)done.set(el,key);
    fitWords();
  };
  // 어느 화면이든 숫자나 한 단어가 중간에서 끊기면(5,70/0, DAIL/Y) 한 줄에 들어갈 때까지 그 글자만 줄입니다.
  let words=new WeakMap();
  const shrunk=new WeakSet();
  const lines=node=>{const range=document.createRange();range.selectNodeContents(node);const rects=range.getClientRects();let count=0,last=-1e9;for(const rect of rects){if(rect.width&&rect.top>last+rect.height*.5){count+=1;last=rect.top;}}return count;};
  const fitWords=()=>{
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),broken=[];
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      const text=node.data.trim();
      if(!text||text.length>18||/\s/.test(text))continue;
      const el=node.parentElement;
      if(!el||/^(SCRIPT|STYLE|TEXTAREA|OPTION)$/.test(el.tagName)||!el.getClientRects().length)continue;
      const key=text+'|'+el.offsetWidth+'|'+innerWidth;
      if(words.get(node)===key)continue;
      words.set(node,key);
      if(shrunk.has(el)){el.style.removeProperty('font-size');shrunk.delete(el);}   // 글자가 바뀌면 원래 크기에서 다시 맞춥니다
      if(lines(node)>1)broken.push({node,el,base:parseFloat(getComputedStyle(el).fontSize),ratio:1});
    }
    let active=broken;
    for(let pass=0;pass<7&&active.length;pass+=1){
      for(const item of active){item.ratio*=.93;item.el.style.setProperty('font-size',(item.base*item.ratio).toFixed(2)+'px','important');}
      active=active.filter(item=>lines(item.node)>1);
    }
    for(const item of broken)shrunk.add(item.el);
    for(const item of broken)words.set(item.node,item.node.data.trim()+'|'+item.el.offsetWidth+'|'+innerWidth);
  };
  let timer=0;
  const soon=()=>{if(timer)return;timer=setTimeout(()=>{timer=0;requestAnimationFrame(fitAll);},inBattle()?800:60);};

  // 기기의 글자 확대가 얼마나 걸리는지 잽니다. 안드로이드는 '줄바꿈이 되는 긴 글'에만 확대를 걸기 때문에, 게임 본문과 같은 조건(스크롤 칸 안의 긴 글)을 만들어
  // 화면(DOM) 폭과 캔버스 폭을 비교합니다. 줄바꿈이 없는 짧은 글자로 재면 확대가 잡히지 않습니다.
  const textScale=()=>{
    const word='MMMMMMMMMMMMMMMMMMMM',box=document.createElement('div'),text=document.createElement('div');
    box.setAttribute('aria-hidden','true');
    box.style.cssText='position:absolute;left:0;top:0;width:360px;height:1px;overflow-x:hidden;overflow-y:scroll;visibility:hidden;pointer-events:none';
    text.style.cssText='width:340px;letter-spacing:0;white-space:normal;font:400 10px Arial,sans-serif';
    text.textContent=Array(40).fill(word).join(' ');
    box.append(text);document.body.append(box);
    const range=document.createRange();range.setStart(text.firstChild,0);range.setEnd(text.firstChild,word.length);
    const shown=range.getBoundingClientRect().width;box.remove();
    const context=document.createElement('canvas').getContext('2d');
    if(!context)return 1;
    context.font='400 10px Arial,sans-serif';
    const plain=context.measureText(word).width;
    return plain>0&&shown>0?shown/plain:1;
  };
  // 글자 확대는 화면 파일의 text-scale 표시와 screen-fit.css 에서 먼저 끕니다. 그래도 커지는 기기에서만 그만큼 되돌립니다.
  const keepTextScale=()=>{
    const root=document.documentElement,set=value=>{for(const name of ['-webkit-text-size-adjust','text-size-adjust'])value?root.style.setProperty(name,value):root.style.removeProperty(name);};
    set('');
    const scale=textScale();
    root.dataset.textScale=scale.toFixed(2);
    if(Math.abs(scale-1)<.03)return;
    set((100/scale).toFixed(2)+'%');
    // 원래 크기로 정확히 돌아오지 않는 기기에서는 손대지 않은 상태로 둡니다.
    if(Math.abs(textScale()-1)>.05)set('');
  };

  const start=()=>{
    keepTextScale();
    const again=()=>{done=new WeakMap();words=new WeakMap();soon();};
    new MutationObserver(soon).observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden','class']});
    window.addEventListener('resize',soon);
    // 게임을 내려 두고 기기의 글자 크기 설정을 바꿨다가 돌아온 경우
    document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!inBattle()){keepTextScale();again();}});
    // 글꼴이 늦게 도착하면 글자 폭이 달라지므로 처음부터 다시 잽니다.
    document.fonts?.ready.then(again);document.fonts?.addEventListener?.('loadingdone',again);window.refitText=again;
    soon();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
