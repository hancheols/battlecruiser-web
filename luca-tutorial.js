(()=>{
  'use strict';
  // 에바 튜토리얼이 끝난 뒤 처음 함교에 들어오면 루카가 등장해 상점·멤버십을 안내하고,
  // 연구실에서 탐색드론을 받은 뒤 군체지능과 SSR 보장 기능을 EVA-9가 안내하고,
  // 마지막으로 EVA-9가 화성 6관문 출격(시나리오 시작)까지 이어 줍니다.
  const EVA_KEY='starfleet-eva9-tutorial-v1';
  const LUCA_KEY='starfleet-luca-tutorial-v1';
  const LOOT_KEY='starfleet-exploration-loot-v1';
  const DRONE_FLAG='starfleet-luca-drone-v1';
  const PROFILE_KEY='starfleet-commander-profile-v1';
  const CAMPAIGN_KEY='planet-campaign-v1';
  const SCENARIO_KEY='starfleet-mars-scenario-v1';
  const read=(key,fallback)=>{try{const v=JSON.parse(localStorage.getItem(key)||'null');return v??fallback;}catch{return fallback;}};
  const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
  const isDonna=()=>read(PROFILE_KEY,{}).character==='Donna';
  const meName=()=>isDonna()?'도나':'제이크';
  const callName=()=>isDonna()?'루카 오빠':'루카';

  const SPEAKERS={
    luca:{label:()=>'루카 레예스',image:()=>'luca-reyes-bust.webp?v=20261124-1'},
    me:{label:()=>meName(),image:()=>isDonna()?'captain-donna-scenario-bust.webp?v=20261212-12':'captain-jake-scenario-bust.webp?v=20261212-12'},
    eva:{label:()=>'EVA-9',image:()=>'eva9-tutorial-bust.webp?v=20261124-1'}
  };

  // 루카 대화 (상점 방문 선물, 멤버십 버튼은 누르도록 유도)
  const LUCA_SCRIPT=[
    {who:'luca',text:()=>`야, ${meName()}!`},
    {who:'me',text:()=>`앗, ${callName()}! 여기 와 있었어?`},
    {who:'luca',text:'나도 온 지 얼마 안됐어.'},
    {who:'luca',text:'네가 여기로 배치 받았단 소식을 듣고 왔지.'},
    {who:'me',text:'사관학교 졸업하고 다신 못 볼 줄 알았는데... 정말 반갑다.'},
    {who:'luca',text:'난 여기서 정찰편대를 맡고 있어.'},
    {who:'luca',text:'아, 너 아르카 만나봤어?'},
    {who:'me',text:'이름은 들었는데, 그게 누구야?'},
    {who:'luca',text:'상점에 가보면 볼 수 있어. 물론, 직접 만나는 건 아니지만.'},
    {who:'luca',text:'방문만 해도 선물을 주는 좋은 사람...외계인... 이야',wait:'gift'},
    {who:'me',text:'정말이네! 아르카 장사 수완이 좋구나.'},
    {who:'luca',text:'하루에 한 번씩 와서 선물도 받고 값싸게 살 물건도 있나 살펴봐야 해.'},
    {who:'luca',text:'귀하신 분들은 저기도 가는데 엄청난 물건들을 파는 것 같더라고.',wait:'member'},
    {who:'luca',text:'우리는 들어가는 것 자체가 불가능하지만, 언젠가는 구경해 볼 수 있겠지.',forceHome:true},
    {who:'luca',text:'난 가봐야겠다.'},
    {who:'luca',text:'참, 내가 정찰다니면서 탐색드론을 주워올 때가 있어.'},
    {who:'luca',text:'연구실에 맡겨 놓을 테니 잘 쓰도록 해.'},
    {who:'luca',text:'하루에 한개 정도는 구할 수 있더라고'},
    {who:'me',text:()=>`정말? 고마워 ${callName()}`},
    {who:'luca',text:'그럼 나중에 보자.'}
  ];

  // 연구실 첫 방문 뒤: 탐색드론 안내 → 1회 탐색(무료) → 군체지능·SSR 보장 안내
  const DRONE_SCRIPT=[
    {who:'eva',text:'루카 함장님께서 탐색드론을 맡기고 가셨습니다.'},
    {silent:true,wait:'search'},
    {silent:true,wait:'overlay'},
    {who:'eva',text:'탐색드론은 군체지능 기능이 있어서 탐색을 반복할 때 마다 데이터를 누적합니다.'},
    {who:'eva',text:'그 결과 함장님이 원하시는 함선을 정확히 찾아 낼 수 있게 되죠.'},
    {who:'eva',text:'50회 탐색 할 때 마다 SSR급 함선을 찾도록 프로그램 했습니다.'},
    {who:'eva',text:'원하시는 함선을 미리 지정하시면 받으실 수 있으니 잘 활용하시기 바랍니다.',wait:'guarantee'}
  ];

  // 안내가 모두 끝난 뒤: EVA-9가 시나리오(화성 6관문)로 이어 줍니다.
  const SORTIE_SCRIPT=[
    {who:'eva',text:()=>`${meName()} 함장님, 상점과 연구실 안내를 모두 마쳤습니다. 수고하셨습니다.`},
    {who:'eva',text:'지금 화성의 상황이 심상치 않습니다. 다음 작전 지역은 화성 6관문입니다.'},
    {who:'eva',text:'함교의 [전선 출격]을 눌러 출격해 주세요. 눌러야 할 곳은 화살표로 알려 드리겠습니다.',button:'함교로 이동',goHome:true},
    {silent:true,wait:'sortie'}
  ];
  // 상점 안내는 멤버십 서비스 칸을 확인하고 루카의 설명을 들을 때까지 다른 곳을 누를 수 없습니다.
  const LOCK_UNTIL=LUCA_SCRIPT.findIndex(item=>item.wait==='member')+1;
  const SCRIPTS=[LUCA_SCRIPT,DRONE_SCRIPT,SORTIE_SCRIPT];

  let luca=read(LUCA_KEY,{phase:'idle',index:0});
  let run=null;           // {list,index,onDone}
  let panel=null;
  let pulseEl=null;
  let popSeen=false;      // 멤버십 팝업을 열었는지
  let searchDone=false;   // 1회 탐색이 끝났는지
  let summonOpened=false; // 함선 탐색 탭을 열었는지
  const save=()=>write(LUCA_KEY,luca);
  const current=()=>run?.list[run.index];
  const visible=selector=>[...document.querySelectorAll(selector)].find(el=>el.offsetParent!==null&&getComputedStyle(el).visibility!=='hidden')||null;
  const evaDone=()=>read(EVA_KEY,{}).step==='complete';
  const homeVisible=()=>{const el=document.querySelector('#home');return !!el&&el.offsetParent!==null;};
  // 타이틀 화면이나 소개 영상이 덮고 있는 동안에는 안내를 띄우지 않습니다.
  const covered=()=>['title-screen','intro-video'].some(id=>{const el=document.getElementById(id);return !!el&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';});
  const marsCleared=()=>Number(read(CAMPAIGN_KEY,{}).mars)||0;
  const needsSortie=()=>marsCleared()<6&&!read(SCENARIO_KEY,{}).gate6Done;
  const scenarioOpen=()=>{const el=document.querySelector('.mars-scenario');return !!el&&!el.hidden;};
  const shopOpen=()=>!!document.querySelector('.alien-shop-overlay');
  const closeShop=()=>document.querySelector('.alien-shop-overlay .alien-shop-close')?.click();
  const screenButton=id=>visible(`.fixed-nav [data-screen="${id}"]`);

  const setPulse=el=>{
    window.TutorialArrow?.point('luca',el);
    if(el===pulseEl){if(panel&&el)panel.classList.toggle('luca-top',el.getBoundingClientRect().top>innerHeight*0.5);return;}
    pulseEl?.classList.remove('farah-target-pulse','luca-shop-pulse');
    pulseEl=el;
    el?.classList.add('farah-target-pulse');
    // 상점 버튼은 더 크게 빛나도록 추가 효과를 준다.
    if(el?.getAttribute('aria-label')==='상점')el.classList.add('luca-shop-pulse');
    if(panel)panel.classList.toggle('luca-top',!!el&&el.getBoundingClientRect().top>innerHeight*0.5);
  };

  const paint=()=>{
    if(!panel)return;
    const item=current();
    if(!run||!item||item.silent||covered()){panel.hidden=true;return;}
    const speaker=SPEAKERS[item.who];
    const src=speaker.image();
    const img=panel.querySelector('img');
    if(img.getAttribute('src')!==src)img.setAttribute('src',src);
    panel.querySelector('[data-name]').textContent=speaker.label();
    panel.querySelector('[data-body]').textContent=typeof item.text==='function'?item.text():item.text;
    panel.querySelector('[data-next]').hidden=!!item.wait;
    panel.querySelector('[data-next]').textContent=item.button||'다음';
    panel.dataset.who=item.who;
    panel.hidden=false;
  };

  const finishRun=()=>{const done=run;run=null;setPulse(null);window.TutorialArrow?.point('luca',null);paint();done?.onDone?.();};
  const advance=()=>{
    if(!run)return;
    popSeen=false;summonOpened=false;
    if(run.index<run.list.length-1){
      run.index+=1;
      if(SCRIPTS.includes(run.list)){luca.index=run.index;save();}
      paint();
    }else finishRun();
  };
  const onNext=()=>{
    const item=current();
    // 먼저 다음 대사로 넘어가 잠금을 푼 뒤 상점을 닫는다(잠금 중에는 닫기 누름도 막힌다).
    advance();
    if(item?.forceHome||item?.goHome){closeShop();window.closeCaptainProfile?.();window.show?.('home');}
  };

  const startLuca=(index=0)=>{
    luca.phase='luca';luca.index=index;save();
    run={list:LUCA_SCRIPT,index,onDone:()=>{luca.phase='drone_pending';luca.index=0;save();}};
    paint();
  };

  const grantDrone=()=>{const loot=read(LOOT_KEY,{});loot.scoutTron=(Number(loot.scoutTron)||0)+1;write(LOOT_KEY,loot);};
  const startDrone=()=>{
    luca.phase='drone';luca.index=0;save();
    try{localStorage.setItem(DRONE_FLAG,'1');}catch{}   // 1회 무료 탐색 잠금 해제 (따옴표 없이 '1' 그대로 저장해야 함선 탐색이 읽는다)
    grantDrone();
    run={list:DRONE_SCRIPT,index:0,onDone:afterDrone};
    paint();
  };
  const afterDrone=()=>{luca.phase=needsSortie()?'sortie':'done';luca.index=0;save();};
  const finishSortie=()=>{run=null;setPulse(null);luca.phase='done';luca.index=0;luca.sortieDone=true;save();paint();};
  const startSortie=()=>{
    const index=Math.min(Math.max(0,Number(luca.index)||0),SORTIE_SCRIPT.length-1);
    run={list:SORTIE_SCRIPT,index,onDone:finishSortie};
    paint();
  };

  // 드론 안내 도중 새로고침한 경우 저장된 위치부터 이어서 진행합니다.
  const resumeDrone=()=>{
    const index=Math.min(Math.max(0,Number(luca.index)||0),DRONE_SCRIPT.length-1);
    run={list:DRONE_SCRIPT,index,onDone:afterDrone};
    paint();
  };

  // 진행 중인 단계의 대기 조건을 확인하고, 눌러야 할 요소를 강조합니다.
  const tick=()=>{
    if(!panel)return;
    if(covered()){panel.hidden=true;setPulse(null);return;}
    if(!run){
      if(luca.phase==='idle'&&evaDone()){
        if(homeVisible()){startLuca(0);return;}
        setPulse(screenButton('home'));return;
      }
      if(luca.phase==='luca'){startLuca(luca.index||0);return;}
      if(luca.phase==='sortie'){
        if(!needsSortie()){finishSortie();return;}
        // 함선 선택창이나 탐색 결과를 보고 있으면 닫을 때까지 기다립니다.
        if(!scenarioOpen()&&!document.querySelector('.ssr-guarantee-picker-overlay,#ship-exploration-overlay'))startSortie();
        else setPulse(null);
        return;
      }
      // 루카가 맡긴 탐색드론을 받으러 연구실로 가도록 가리킵니다.
      if(luca.phase==='drone_pending'){setPulse(shopOpen()?visible('.alien-shop-close'):homeVisible()?visible('#command-deck .deck-shortcut.research'):screenButton('summon'));return;}
      setPulse(null);
      return;
    }
    const item=current();
    if(!item){setPulse(null);return;}
    if(panel.hidden&&!item.silent)paint();
    if(item.wait==='gift'){
      // 상점이 열려 있으면 방문 선물 버튼, 아니면 상점 버튼을 강조합니다. 수령하면(버튼이 비활성화되면) 다음으로 넘어갑니다.
      const btn=visible('[data-daily-gift]');
      if(btn&&btn.disabled){advance();return;}
      setPulse(btn||findShopButton());
      return;
    }
    if(item.wait==='member'){
      // 멤버십 서비스 카드를 누르면 다음으로 넘어갑니다(클릭 처리는 아래 리스너).
      setPulse(shopOpen()?visible('.alien-shop-membership-card'):findShopButton());
      return;
    }
    if(item.wait==='search'){
      if(searchDone){setPulse(null);advance();return;}
      // 함선 탐색 탭을 한 번 열어 1회 탐색 버튼이 보이게 합니다.
      if(!summonOpened){summonOpened=true;window.summonTab?.('ship');}
      setPulse(visible('.ship-explore-confirm')||(document.querySelector('#summon.active')?visible('#ship-pool .summon-action:not(.ten):not(.precision-search)'):screenButton('summon')));
      return;
    }
    if(item.wait==='overlay'){
      if(!document.querySelector('#ship-exploration-overlay')){setPulse(null);advance();return;}
      setPulse(null);
      // 결과 카드는 테두리 효과 없이 화살표로만 가리킵니다.
      window.TutorialArrow?.point('luca',visible('.ship-explore-return')||visible('.ship-exploration-card-wrap'));
      return;
    }
    if(item.wait==='guarantee'){
      setPulse(document.querySelector('#summon.active')?visible('.ssr-guarantee-selected'):screenButton('summon'));
      return;
    }
    if(item.wait==='sortie'){
      if(!needsSortie()){finishSortie();return;}
      if(shopOpen()){setPulse(visible('.alien-shop-close'));return;}
      if(document.querySelector('#battle.active')){setPulse(visible('#battle-start'));return;}
      setPulse(homeVisible()?visible('#home .deck-launch'):screenButton('home'));
      return;
    }
    setPulse(null);
  };

  // 상점 버튼 찾기 (함교 상단의 [상점] 버튼)
  const findShopButton=()=>{const button=document.querySelector('button[aria-label="상점"]');return button&&button.offsetParent!==null?button:null;};

  // 1회 무료 탐색 완료 알림
  window.addEventListener('ship-exploration-completed',event=>{
    if(run&&current()?.wait==='search'&&Number(event.detail?.count)===1)searchDone=true;
  });

  // 게임의 기본 알림은 상점 창 뒤에 가려지므로, 막았을 때의 안내는 맨 위에 따로 띄웁니다.
  let hint=null,hintTimer=0;
  const showLockHint=()=>{
    if(!hint){hint=document.createElement('div');hint.className='luca-lock-hint';hint.setAttribute('role','status');document.body.append(hint);}
    hint.textContent=current()?.wait?'화살표가 가리키는 곳을 눌러 주세요.':'대화창의 [다음]을 눌러 주세요.';
    hint.classList.add('show');clearTimeout(hintTimer);hintTimer=setTimeout(()=>hint.classList.remove('show'),1600);
  };
  // 상점 안내 중에는 안내하는 곳만 누를 수 있습니다. (멤버십 서비스 칸 확인 뒤 루카의 설명까지)
  const lockAllows=target=>{
    if(!run||run.list!==LUCA_SCRIPT||run.index>LOCK_UNTIL||covered())return true;
    if(!target.closest('.screen,#persistent-hud,.alien-shop-overlay'))return true;
    const wait=current()?.wait;
    if(!wait)return false;
    if(wait==='gift'){
      if(shopOpen()&&!visible('[data-daily-gift]'))return true;
      return !!target.closest('[data-daily-gift],button[aria-label="상점"]');
    }
    if(wait==='member')return !!target.closest('.alien-shop-membership-card,button[aria-label="상점"]');
    return true;
  };
  document.addEventListener('click',event=>{
    if(lockAllows(event.target))return;
    event.preventDefault();event.stopImmediatePropagation();
    showLockHint();
  },true);

  // 멤버십 서비스 카드를 누르면 다음 대사로, 확정 획득 상자를 누르면 대화를 끝냅니다.
  document.addEventListener('click',event=>{
    if(!run)return;
    const wait=current()?.wait;
    if(wait==='member'&&event.target.closest('.alien-shop-membership-card'))setTimeout(advance,0);
    else if(wait==='guarantee'&&event.target.closest('.ssr-guarantee-selected'))setTimeout(advance,0);
  },true);

  // 연구실(summon 화면)이 열릴 때 탐색드론 안내를 시작합니다. 어떤 버튼으로 들어가도 화면 이벤트는 동일하게 발생합니다.
  window.addEventListener('game-screen-changed',event=>{
    if(event.detail?.screen!=='summon'||run||!panel)return;
    if(luca.phase==='drone_pending')startDrone();
    else if(luca.phase==='drone')resumeDrone();
  });

  // 연구실을 열 때 탐색드론 안내를 시작합니다.
  const wrapOpenLab=()=>{
    const original=window.openResearchLab;
    if(typeof original!=='function'||original.__lucaWrapped)return;
    const wrapped=function(...args){
      const result=original.apply(this,args);
      if(luca.phase==='drone_pending'&&!run)startDrone();
      else if(luca.phase==='drone'&&!run)resumeDrone();
      return result;
    };
    wrapped.__lucaWrapped=true;
    window.openResearchLab=wrapped;
  };

  window.addEventListener('DOMContentLoaded',()=>{
    panel=document.createElement('aside');
    panel.className='luca-tutorial';
    panel.hidden=true;
    panel.setAttribute('aria-label','루카와 EVA-9 안내');
    panel.innerHTML='<img alt=""/><div class="luca-dialogue"><small data-name></small><p data-body></p><button type="button" data-next>다음</button></div>';
    document.body.append(panel);
    panel.querySelector('[data-next]').onclick=onNext;
    wrapOpenLab();
    // 이 안내가 생기기 전에 상점·연구실 안내를 마친 함장도 화성 6관문 전이면 한 번 이어 줍니다.
    if(luca.phase==='done'&&!luca.sortieDone&&evaDone()&&marsCleared()===5&&needsSortie()){luca.phase='sortie';luca.index=0;save();}
    if(luca.phase==='luca')startLuca(luca.index||0);
    setInterval(tick,200);
  });
  window.addEventListener('load',wrapOpenLab);
})();
