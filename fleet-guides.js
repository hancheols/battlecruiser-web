(()=>{
  'use strict';
  // 첫 튜토리얼이 끝난 뒤, 때가 되면 한 번씩 나오는 함대 안내.
  // ① 스타 크루저 5성 달성 직후: EVA-9 의 돌파 안내(화살표를 따라 직접 돌파)
  // ② 첫 SSR 이상 함선 획득 후: 파라의 함선 교체·일괄 강화·정렬·함선 도감 안내
  if(new URLSearchParams(location.search).get('tutorial')==='0')return;
  const KEY='starfleet-fleet-guides-v1';
  const STAR_CRUISER='스타 크루저';
  const read=(key,fallback={})=>{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch{return fallback;}};
  let state={breakStep:'',ssrStep:'',ssrShip:'',...read(KEY)};
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(state));}catch{}};
  const pick=selector=>document.querySelector(selector);
  const visible=selector=>[...document.querySelectorAll(selector)].some(element=>!element.hidden&&element.getClientRects().length);
  const variants=name=>window.getShipVariants?.(name)||[];
  const fiveStars=()=>variants(STAR_CRUISER).filter(item=>item.rarity==='SR'&&item.stars>=5).reduce((sum,item)=>sum+item.copies,0);
  // SSR 을 먼저, 없으면 L 을 고른다.
  const topShip=()=>{
    const ships=window.getFleetCatalog?.()||[];
    for(const rarity of ['SSR','L']){
      const found=ships.find(ship=>variants(ship.name).some(item=>item.rarity===rarity&&item.copies>0));
      if(found)return found;
    }
    return null;
  };
  // 다른 안내·대화·연출이 화면에 있으면 기다린다.
  const BUSY='.ascend-overlay,#bulk-enhancement-result,.ship-exploration-overlay,.inventory-overlay,.inventory-item-modal-overlay,.operation-star-reward-overlay,.ssr-guarantee-picker-overlay,.captain-select-overlay,.farah-star-guide,.farah-ship-reveal,.luca-tutorial,.mars-scenario,.farah-tutorial:not(.fleet-guide),.eva9-tutorial:not(.fleet-guide)';
  const tutorialsDone=()=>{
    if(read('starfleet-farah-tutorial-v1').step!=='complete')return false;
    const eva=read('starfleet-eva9-tutorial-v1').step||'';
    if(eva)return eva==='complete';
    // 파라를 마치고 화성 5관문까지 깼다면 EVA-9 안내가 곧 시작된다.
    return Number(read('planet-campaign-v1').mars||0)<5;
  };
  const screenReady=()=>!!pick('#home.active,#collection.active,#summon.active');
  const idle=()=>tutorialsDone()&&screenReady()&&!visible(BUSY);

  // ── 안내 창 ──
  const PANELS={
    eva:{cls:'eva9-tutorial',dialogue:'eva9-dialogue',head:'eva9-dialogue-head',actions:'eva9-actions',who:'SYNTHETIC OPERATOR · EVA-9',image:'eva9-tutorial-bust.webp?v=20261124-1',alt:'EVA-9 흉상'},
    farah:{cls:'farah-tutorial',dialogue:'farah-dialogue',head:'farah-dialogue-head',actions:'farah-actions',who:'CHIEF MECHANIC · FARAH NADIR',image:'farah-nadir-confident.webp?v=20261124-1',alt:'파라 나디르'}
  };
  const panels={};
  const panelFor=kind=>{
    if(panels[kind])return panels[kind];
    const spec=PANELS[kind],element=document.createElement('aside');
    element.className=`${spec.cls} fleet-guide`;element.hidden=true;element.setAttribute('aria-label',`${spec.alt} 함대 안내`);
    element.innerHTML=`<img src="${spec.image}" alt="${spec.alt}"/><div class="${spec.dialogue}"><div class="${spec.head}"><small>${spec.who}</small></div><strong data-guide-title></strong><p data-guide-body></p><div class="${spec.actions}"><button type="button" data-guide-action></button><button type="button" data-guide-secondary></button></div></div>`;
    element.querySelector('[data-guide-action]').onclick=()=>onAction();
    element.querySelector('[data-guide-secondary]').onclick=()=>onSecondary();
    document.body.append(element);
    return panels[kind]=element;
  };

  // ── 화면 조작 대상 ──
  const hangarOpen=()=>!!pick('#collection.active .formation-panel.fleet-hangar-popup:not([hidden])');
  const ownedTab=()=>hangarOpen()&&!!pick('.owned-library-sheet');
  const navFleet=()=>pick('.fixed-nav button[data-screen="collection"]');
  const detail=()=>pick('#ship-detail-modal:not([hidden])');
  const toHangar=()=>{
    if(!pick('#collection.active'))return navFleet();
    if(!hangarOpen())return pick('.formation-actions button[data-panel="hangar"]');
    return null;
  };
  const toOwned=()=>toHangar()||(ownedTab()?null:pick('[data-hangar-tab="owned"]'));
  const closePanels=()=>{
    const modal=detail();if(modal)modal.hidden=true;
    const popup=pick('#collection .formation-panel');if(popup)popup.hidden=true;
  };

  // ── ① 돌파 안내 (EVA-9) ──
  const breakTarget=()=>{
    const modal=detail();
    const dialog=modal?.querySelector('.ship-enhancement-dialog:not([hidden])');
    if(dialog){
      if(dialog.dataset.targetShip!==STAR_CRUISER||!dialog.querySelector('.breakthrough-title'))return dialog.querySelector('.ship-enhancement-cancel');
      if(!dialog.querySelector('.enhancement-material-slot.filled'))return dialog.querySelector('.enhancement-material-option:not([disabled])');
      return dialog.querySelector('.ship-enhancement-confirm:not([disabled])');
    }
    if(modal){
      const button=modal.querySelector('.ship-synthesis .ship-breakthrough-button');
      return modal.dataset.shipName===STAR_CRUISER&&button?button:modal.querySelector('.ship-detail-close');
    }
    return toOwned()||pick(`.owned-ship-choice[data-ship-name="${STAR_CRUISER}"][data-enhancement-stars="5"][data-variant-rarity="SR"]`);
  };
  const breakView=()=>{
    const step=state.breakStep;
    if(step==='intro'){
      const ready=fiveStars()>=2;
      return {kind:'eva',title:'돌파 안내',body:ready
        ?'함장님, 스타 크루저가 5성이 되었습니다. 같은 5성 함선 1대를 재료로 [돌파]하면 한 단계 위인 SSR급이 됩니다. 지금 5성 2대가 있으니 함께 해 보시죠.'
        :'함장님, 스타 크루저가 5성이 되었습니다. 같은 5성 함선이 1대 더 모이면 그 함선을 재료로 [돌파]해 SSR급으로 올릴 수 있습니다.',
        action:ready?'돌파해 보기':'확인',secondary:ready?'나중에':''};
    }
    if(step==='guide'){
      const dialog=detail()?.querySelector('.ship-enhancement-dialog:not([hidden])');
      const body=dialog?.querySelector('.breakthrough-title')
        ?(dialog.querySelector('.enhancement-material-slot.filled')?'재료를 넣었습니다. 아래 확인 버튼을 누르면 돌파합니다.':'아래의 5성 스타 크루저를 눌러 재료로 넣어 주십시오.')
        :detail()?'함선 정보 아래의 [돌파] 버튼을 누르십시오.':'격납고에서 5성 스타 크루저를 열어 주십시오. 화살표로 알려 드리겠습니다.';
      return {kind:'eva',title:'스타 크루저 돌파',body,target:breakTarget(),secondary:'나중에'};
    }
    if(step==='result')return {kind:'eva',title:'돌파 성공',body:'스타 크루저가 SSR급 0성이 되었습니다. 보조기술과 최종기술은 열린 상태로 이어지고, 별을 다시 올리면 더 강해집니다.',action:'확인'};
    return null;
  };
  const endBreak=()=>{state.breakStep='done';save();};

  // ── ② SSR 획득 안내 (파라) ──
  const SLOTS={dreadnought:0,battlecruiser:1,destroyer:2,frigate:3};
  const TYPE_NAMES={dreadnought:'중전함',battlecruiser:'전투순양함',destroyer:'구축함',frigate:'프리깃'};
  const ssrInfo=()=>(window.getFleetCatalog?.()||[]).find(ship=>ship.name===state.ssrShip)||topShip();
  const swapSlot=()=>{
    const ship=ssrInfo(),index=SLOTS[ship?.type];
    const slot=index===undefined?null:pick(`#collection [data-fleet-slot="${index}"]`);
    return slot&&!slot.classList.contains('frigate-locked')?slot:pick('#collection [data-fleet-slot="1"]');
  };
  // 받침에 따라 '을/를', '은/는' 을 붙인다.
  const josa=(word,withFinal,without)=>{const code=word.charCodeAt(word.length-1)-0xAC00;return word+(code>=0&&code<11172&&code%28?withFinal:without);};
  const highRarity=item=>item?.rarity==='SSR'||item?.rarity==='L';
  const SSR_ORDER=['hello','swap','bulk','rbulk','sort','codex','bye'];
  const ssrView=()=>{
    const step=state.ssrStep,ship=ssrInfo(),name=ship?.name||'새 함선';
    if(step==='hello')return {kind:'farah',title:'새 함선 · '+name,body:`와, ${name}! 대단한 함선을 손에 넣었네. 새 함선이 생겼으니 함대를 정비하는 방법을 알려 줄게.`,action:'알려 줘',secondary:'괜찮아'};
    if(step==='swap'){
      const picker=pick('#collection.active .formation-panel.fleet-ship-picker-popup:not([hidden])');
      const assignments=window.getFleetAssignments?.()||[],placedAt=assignments.findIndex(item=>item?.name===name),placed=highRarity(assignments[placedAt]);
      const type=TYPE_NAMES[ship?.type]||'함선';
      let target=null;
      if(!pick('#collection.active'))target=navFleet();
      else if(picker)target=['SSR','L'].map(rarity=>picker.querySelector(`.fleet-ship-choice[data-ship-name="${name}"][data-variant-rarity="${rarity}"]:not([disabled])`)).find(Boolean)||null;
      // 같은 함선의 낮은 등급이 편성돼 있으면 그 자리를 가리킨다.
      else if(!placed)target=placedAt>=0?pick(`#collection [data-fleet-slot="${placedAt}"]`):swapSlot();
      return {kind:'farah',title:'함선 교체',body:placed
        ?`${josa(name,'은','는')} 이미 편성돼 있어. 편성 자리를 누르면 언제든 다른 함선으로 바꿀 수 있어.`
        :`함선은 언제든 바꿀 수 있어. ${type} 자리를 누르고 목록에서 ${josa(name,'을','를')} 골라 봐.`,target,action:'다음'};
    }
    if(step==='bulk')return {kind:'farah',title:'격납고 · 일괄 강화',body:'격납고의 [★ 일괄 강화]는 같은 0성 함선을 2대씩 묶어 한 번에 1성으로 올려 줘. 누르면 재료 함선이 바로 사용돼.',target:toOwned()||pick('.owned-one-star-enhance'),action:'다음'};
    if(step==='rbulk')return {kind:'farah',title:'격납고 · R급 일괄',body:'[R급 일괄]은 같은 R급 2대씩을 낮은 별부터 한 단계 올려. 3성 2대는 SR급 0성으로 돌파되니까 R급 정리에 좋아.',target:toOwned()||pick('.owned-r-two-star-enhance'),action:'다음'};
    if(step==='sort')return {kind:'farah',title:'격납고 · 정렬',body:'이 버튼을 누를 때마다 [등급순 · 이름순]과 [함종별 · 등급순]이 바뀌어. 한번 눌러 봐.',target:toOwned()||pick('.owned-sort-toggle'),action:'다음'};
    if(step==='codex'){
      const open=!!pick('.codex-library-sheet');
      return {kind:'farah',title:'함선 도감',body:open?'여기서 모든 함선의 능력치와 기술을 확인할 수 있어. 함종 버튼을 눌러 둘러봐.':'[함선 도감] 탭을 눌러 봐. 모든 함선의 능력치와 기술을 볼 수 있어.',target:toHangar()||(open?null:pick('[data-hangar-tab="codex"]')),action:'다음'};
    }
    if(step==='bye')return {kind:'farah',title:'정비 안내 끝',body:'필요할 때 격납고에서 다시 확인해. 새 함선과 함께 다음 전투도 힘내!',action:'고마워, Farah'};
    return null;
  };
  const endSsr=()=>{state.ssrStep='done';save();};
  const enterSsr=step=>{
    state.ssrStep=step;save();
    if(step==='swap'){closePanels();window.openFleetManagement?.();}
    else if(step==='bulk'){closePanels();window.openFleetHangar?.();}
    else if(step==='bye')closePanels();
  };

  // ── 진행 ──
  const guide=()=>state.breakStep&&state.breakStep!=='done'?'break':state.ssrStep&&state.ssrStep!=='done'?'ssr':'';
  let shown=null,highlighted=null,waiting=0;
  const clear=()=>{
    for(const element of Object.values(panels))element.hidden=true;
    window.TutorialArrow?.point('guide',null);
    highlighted?.classList.remove('farah-target-pulse');highlighted=null;shown=null;
  };
  const render=view=>{
    const element=panelFor(view.kind);
    for(const other of Object.values(panels))if(other!==element)other.hidden=true;
    const set=(selector,text)=>{const node=element.querySelector(selector);if(node.textContent!==text)node.textContent=text;};
    set('[data-guide-title]',view.title);set('[data-guide-body]',view.body);
    for(const [selector,label] of [['[data-guide-action]',view.action],['[data-guide-secondary]',view.secondary]]){const button=element.querySelector(selector);button.hidden=!label;set(selector,label||'');}
    element.hidden=false;element.dataset.step=`guide-${guide()}`;
    const target=view.target||null;
    if(target!==highlighted){highlighted?.classList.remove('farah-target-pulse');highlighted=target;target?.classList.add('farah-target-pulse');}
    window.TutorialArrow?.point('guide',target);
    // 눌러야 할 곳이 화면 아래쪽이면 안내 창을 위로 올려 가리지 않는다.
    const rect=target?.getBoundingClientRect();
    element.classList.toggle('guide-top',!!rect&&rect.height>0&&rect.top+rect.height/2>innerHeight*.55);
    shown=view;
  };
  const tick=()=>{
    if(!window.getShipVariants||!window.getFleetCatalog)return;
    // 새로 시작할 안내가 있는지: 돌파가 먼저, 그다음 SSR.
    if(!guide()){
      const wantBreak=state.breakStep!=='done'&&fiveStars()>=1;
      const ship=!wantBreak&&state.ssrStep!=='done'?topShip():null;
      if(!(wantBreak||ship)||!idle()){waiting=0;return;}
      // 획득 연출과 알림이 가라앉을 시간을 잠깐 준다.
      if(++waiting<3)return;
      waiting=0;
      if(wantBreak)state.breakStep='intro';
      else{state.ssrStep='hello';state.ssrShip=ship.name;}
      save();
    }
    // 돌파 연출이 끝나기 전에는 안내를 감춘다.
    if(visible(BUSY)||!tutorialsDone()||!screenReady()){clear();return;}
    const view=guide()==='break'?breakView():ssrView();
    if(view)render(view);else clear();
  };
  const onAction=()=>{
    if(guide()==='break'){
      if(state.breakStep==='intro'&&fiveStars()>=2){state.breakStep='guide';save();closePanels();window.openFleetHangar?.();}
      else endBreak();
    }else{
      const next=SSR_ORDER[SSR_ORDER.indexOf(state.ssrStep)+1];
      if(next)enterSsr(next);else endSsr();
    }
    clear();setTimeout(tick,150);
  };
  const onSecondary=()=>{if(guide()==='break')endBreak();else endSsr();clear();};

  // 안내 중에는 가리키는 곳과 그 단계에 필요한 곳만 누를 수 있다.
  const allowed=target=>{
    if(target.closest('.fleet-guide,.ascend-overlay'))return true;
    if(highlighted?.contains(target))return true;
    if(target.closest('#ship-detail-modal .ship-detail-backdrop,#ship-detail-modal .ship-detail-close'))return true;
    if(guide()==='ssr'){
      if(state.ssrStep==='swap')return !!target.closest('#collection .formation-slot,#collection .formation-panel.fleet-ship-picker-popup');
      if(state.ssrStep==='sort')return !!target.closest('.owned-sort-toggle');
      if(state.ssrStep==='codex')return !!target.closest('.codex-library-sheet,[data-hangar-tab],#ship-detail-modal');
    }
    return false;
  };
  document.addEventListener('click',event=>{
    if(!shown||allowed(event.target))return;
    event.preventDefault();event.stopImmediatePropagation();
    window.notice?.('안내 창의 버튼이나 화살표가 가리키는 곳을 눌러 주세요.');
  },true);

  window.addEventListener('fleet-breakthrough-completed',event=>{
    if(event.detail?.ship!==STAR_CRUISER||state.breakStep==='done')return;
    // 안내를 따라 돌파했으면 결과를 알려 주고, 스스로 먼저 해냈으면 안내를 끝낸다.
    state.breakStep=state.breakStep==='guide'?'result':'done';save();clear();
    if(state.breakStep==='result'){const modal=detail();if(modal)modal.hidden=true;}
  });
  window.addEventListener('fleet-slot-assigned',event=>{
    if(state.ssrStep==='swap'&&event.detail?.ship===state.ssrShip)setTimeout(()=>{clear();tick();},150);
  });
  window.addEventListener('DOMContentLoaded',()=>{
    // 앱을 다시 켜면 이어서 보여 준다. 중간 단계였다면 화면은 화살표가 다시 안내한다.
    setInterval(tick,400);
  });
})();
