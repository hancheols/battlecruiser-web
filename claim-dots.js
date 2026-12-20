(()=>{
  'use strict';
  // 받을 보상이나 무료 보급이 있는 메뉴·버튼에 붉은 점을 답니다.
  // 새로 "받을 것"이 생기는 기능을 만들면 PENDING 에 조건을, RULES 에 표시할 자리를 추가합니다.
  const safe=fn=>{try{return Number(fn())||0;}catch{return 0;}};
  const PENDING={
    mission:category=>safe(()=>window.getMissionClaimable?.(category)),
    mail:()=>safe(()=>window.getCaptainMailPending?.()),
    gift:()=>safe(()=>window.getShopGiftRemaining?.()),
    scan:()=>safe(()=>window.getFreeSearchRemaining?.()),
    help:()=>safe(()=>window.UnionHelp?.pending?.()),
    dispatch:()=>safe(()=>window.UnionCommand?.claimable?.())
  };
  const always=()=>1;
  // [자리, 조건(요소)]
  const RULES=[
    // 우편: 읽지 않았거나 보급품을 받지 않은 메일
    ['#persistent-hud .captain-profile-open .captain-portrait',PENDING.mail],
    ['.captain-profile-mail-button',PENDING.mail],
    ['[data-mail-claim-all]:not([disabled])',PENDING.mail],
    ['[data-claim-mail]:not([disabled])',always],
    // 미션
    ['#command-deck .mission-button',()=>PENDING.mission()],
    ['.mission-tabs [data-mission-category]',el=>PENDING.mission(el.dataset.missionCategory)],
    ['.mission-claim-all:not([disabled])',always],
    ['[data-mission-claim]:not([disabled])',always],
    ['[data-milestone-claim]:not([disabled])',always],
    // 상점 방문 선물
    ['#command-deck .deck-shortcut.store',PENDING.gift],
    ['.alien-shop-tabs [data-shop-tab="featured"]',PENDING.gift],
    ['[data-daily-gift]:not([disabled])',PENDING.gift],
    // 오늘의 무료 함선 탐색
    ['#command-deck .deck-shortcut.research',PENDING.scan],
    ['.fixed-nav [data-screen="summon"]',PENDING.scan],
    ['.summon-tabs [data-research="ship"]',PENDING.scan],
    ['#ship-pool .summon-actions .summon-action:not(.ten):not(.precision-search)',PENDING.scan],
    // 기술협력소: 아직 협력하지 않은 요청
    ['#earth-union .union-plaque[data-view="tech"]',PENDING.help],
    // 연합 함대파견 보상
    ['.fixed-nav [data-screen="earth-union"]',PENDING.dispatch],
    ['#earth-union .union-plaque[data-view="command"]',PENDING.dispatch],
    ['#earth-union .cmd-cell.cmd-dispatch',PENDING.dispatch],
    ['#earth-union .cmd-region.live',PENDING.dispatch],
    ['#earth-union .cmd-status.ready',PENDING.dispatch],
    ['#earth-union [data-cmd="claim"]',PENDING.dispatch]
  ];
  const mark=(element,on)=>{
    let dot=null;
    for(const child of element.children)if(child.tagName==='CLAIM-DOT'){dot=child;break;}
    if(!on){if(dot){dot.remove();element.classList.remove('has-claim-dot','claim-dot-host');}return;}
    if(dot)return;
    if(getComputedStyle(element).position==='static')element.classList.add('claim-dot-host');
    element.classList.add('has-claim-dot');
    dot=document.createElement('claim-dot');
    dot.setAttribute('role','img');
    dot.setAttribute('aria-label','받을 것이 있습니다');
    element.append(dot);
  };
  const refresh=()=>{
    const marked=new Set();
    const cache=new Map();
    for(const [selector,test] of RULES){
      document.querySelectorAll(selector).forEach(element=>{
        // 같은 조건은 한 번만 계산한다(요소마다 값이 다른 조건은 인자가 있는 함수).
        let value;
        if(test.length){value=test(element);}
        else{if(!cache.has(test))cache.set(test,test());value=cache.get(test);}
        if(value>0){mark(element,true);marked.add(element);}
      });
    }
    // 조건이 사라진 자리의 점은 지운다.
    document.querySelectorAll('.has-claim-dot').forEach(element=>{if(!marked.has(element))mark(element,false);});
  };
  let queued=0;
  const soon=()=>{clearTimeout(queued);queued=setTimeout(refresh,60);};
  window.ClaimDots={refresh,soon};
  window.addEventListener('DOMContentLoaded',()=>{
    ['captain-mail-updated','captain-mail-claimed','game-resources-updated','game-screen-changed'].forEach(name=>window.addEventListener(name,soon));
    document.addEventListener('click',soon,true);
    setInterval(refresh,700);
    setTimeout(refresh,300);
  });
})();
