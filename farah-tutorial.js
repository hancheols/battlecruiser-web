(()=>{
  'use strict';
  // 기본적으로 튜토리얼을 진행합니다. 개발 중 건너뛰려면 주소 뒤에 ?tutorial=0 을 붙이세요.
  if(new URLSearchParams(location.search).get('tutorial')==='0')return;
  const KEY='starfleet-farah-tutorial-v1',SHIPS={1:'아틀라스',2:'우라노스',3:'리틀보이',4:'스타 크루저'};
  // 관문 보급 함선을 제자리에 배치하는 안내(획득 카드 → 함대관리 → 자리 → 함선). 편성 자리 번호: 0 중전함, 1 전투순양함, 2 구축함.
  const PLACE={
    atlas:{ship:'아틀라스',gate:1,slot:0,next:'branch'},
    uranus:{ship:'우라노스',gate:2,slot:2,next:'home3'}
  };
  const placeStep=step=>{const match=/^(atlas|uranus)(Reveal|Intro|Nav|Slot|Ship)$/.exec(step||'');return match?{...PLACE[match[1]],key:match[1],phase:match[2]}:null;};
  const placedAlready=spec=>(window.getFleetAssignments?.()||[]).some(item=>item?.name===spec.ship);
  const COLLAPSED_KEY='starfleet-farah-dialogue-collapsed-v1';
  const read=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'{}')||{};}catch{return {};}};
  let state={grants:{},step:'',...read()};state.grants=state.grants||{};
  let dialogueCollapsed=false;
  try{dialogueCollapsed=localStorage.getItem(COLLAPSED_KEY)==='true';}catch{}
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(state));}catch{}};
  const active=()=>!!state.step&&state.step!=='complete';
  // 강화 연습: 스타 크루저 3대와 레이저포 골조 2개를 주고 3성까지 올려 본다.
  const STAR_CRUISER='스타 크루저',FRAME='frameLaser',KIT={ships:3,frames:2};
  const variants=()=>window.getShipVariants?.(STAR_CRUISER)||[];
  const shipTotal=()=>variants().reduce((sum,item)=>sum+item.copies,0);
  const frameCount=()=>Number(window.getExplorationLootInventory?.()?.[FRAME])||0;
  const shipMaterial=stars=>({kind:'ship',stars}),frameMaterial={kind:'frame'};
  // 지금 가진 재료로 다음에 할 강화. 재료가 모자라면 null.
  const enhancePlan=()=>{
    const list=variants(),count=stars=>list.filter(item=>item.stars===stars&&item.rarity==='SR').reduce((sum,item)=>sum+item.copies,0);
    if(list.some(item=>item.stars>=3||item.rarity!=='SR'))return {stage:'done'};
    const zero=count(0),one=count(1),two=count(2),frames=frameCount();
    if(two&&one&&(frames||one>=2))return {stage:'three',target:2,materials:frames?[shipMaterial(1),frameMaterial]:[shipMaterial(1),shipMaterial(1)]};
    if(!two&&one&&(frames||one>=2))return {stage:'two',target:1,materials:[frames?frameMaterial:shipMaterial(1)]};
    if(zero>=2)return {stage:one||two?'spare':'one',target:0,materials:[shipMaterial(0)]};
    return null;
  };
  const materialKey=item=>item.kind==='frame'?'frame':`ship:${item.stars}`;
  const optionKey=option=>option.dataset.materialKind==='frame'?'frame':option.dataset.materialShip===STAR_CRUISER?`ship:${option.dataset.materialStars}`:'other';
  const dialogMatches=(dialog,plan)=>dialog.dataset.targetShip===STAR_CRUISER&&Number(dialog.dataset.targetStars)===plan?.target;
  const neededCount=(plan,key)=>(plan?.materials||[]).filter(item=>materialKey(item)===key).length;
  // 재료 버튼을 눌러도 되는지: 빼는 것은 언제나 되고, 넣는 것은 이번 강화에 필요한 재료만 된다.
  const materialAllowed=option=>{
    const dialog=option.closest('.ship-enhancement-dialog'),plan=enhancePlan();
    const used=Number(option.dataset.materialUsed)||0,copies=Number(option.dataset.materialCopies)||0;
    const slots=dialog.querySelectorAll('.enhancement-material-slot').length,filled=dialog.querySelectorAll('.enhancement-material-slot.filled').length;
    if(!(used<copies&&filled<slots))return true;
    return dialogMatches(dialog,plan)&&used<neededCount(plan,optionKey(option));
  };
  const enhanceTarget=()=>{
    if(pick('.ascend-overlay,#bulk-enhancement-result'))return null;
    const plan=enhancePlan();if(!plan||plan.stage==='done')return null;
    const dialog=pick('#ship-detail-modal:not([hidden]) .ship-enhancement-dialog:not([hidden])');
    if(dialog){
      if(!dialogMatches(dialog,plan))return dialog.querySelector('.ship-enhancement-cancel');
      for(const option of dialog.querySelectorAll('.enhancement-material-option:not([disabled])')){
        if((Number(option.dataset.materialUsed)||0)<neededCount(plan,optionKey(option)))return option;
      }
      return dialog.querySelector('.ship-enhancement-confirm:not([disabled])');
    }
    const modal=pick('#ship-detail-modal:not([hidden])');
    if(modal){
      const button=modal.querySelector('.ship-synthesis button:not([disabled])');
      return modal.dataset.shipName===STAR_CRUISER&&Number(modal.dataset.shipStars)===plan.target&&button?button:modal.querySelector('.ship-detail-close');
    }
    if(pick('.formation-panel.fleet-hangar-popup:not([hidden])'))return pick(`.owned-ship-choice[data-ship-name="${STAR_CRUISER}"][data-enhancement-stars="${plan.target}"]`);
    return pick('.formation-actions button[data-panel="hangar"]');
  };
  const ENHANCE_LINES={
    one:['스타 크루저 강화 · 1성','연습용으로 스타 크루저 3대와 레이저포 골조 2개를 줄게. 격납고에서 0성 스타 크루저를 열고 같은 함선을 재료로 1성을 만들자.'],
    two:['스타 크루저 강화 · 2성','이번엔 1성 스타 크루저에 함선골조를 재료로 넣어 2성으로 올려 줘.'],
    spare:['재료 함선 만들기','3성에는 같은 1성 함선이 꼭 필요해. 0성 스타 크루저를 열어 1성을 한 대 더 만들자.'],
    three:['스타 크루저 강화 · 3성','마지막이야! 2성 스타 크루저를 열고 1성 스타 크루저와 골조를 넣어 3성으로 올려 줘.']
  };
  // 하단 버튼을 눌러야 하는 단계: 함대관리·함교 메뉴, 출격, 전투 개시
  const TOP_STEP=/^(fleetNav|atlasNav|uranusNav|home[1-5]|sortie[1-5]|prep[1-5]|combat[1-5])$/;
  // 눌러야 할 버튼 위치 (깜빡이는 테두리로 강조)
  const pick=selector=>document.querySelector(selector);
  const targetElement=()=>{
    const step=state.step;
    if(step==='fleetNav')return pick('.fixed-nav button[data-screen="collection"]');
    if(step==='chooseSlot')return pick('#collection [data-fleet-slot="1"]');
    if(step==='chooseShip')return pick('#collection .fleet-ship-choice[data-ship-name="스타 크루저"]');
    const place=placeStep(step);
    if(place?.phase==='Nav')return pick('.fixed-nav button[data-screen="collection"]');
    if(place?.phase==='Slot')return pick(`#collection [data-fleet-slot="${place.slot}"]`);
    if(place?.phase==='Ship')return pick(`#collection .fleet-ship-choice[data-ship-name="${place.ship}"]`);
    if(/^home[1-5]$/.test(step))return pick('.fixed-nav button[data-screen="home"]');
    if(/^sortie[1-5]$/.test(step))return pick('#home .deck-launch');
    if(/^prep[1-5]$/.test(step))return pick('#battle-start');
    if(step==='enhance')return enhanceTarget();
    // 전투에서 졌다면 [재도전] 버튼을 가리킵니다.
    if(/^combat[1-5]$/.test(step))return [...document.querySelectorAll('#battle-result button')].find(button=>button.textContent.trim()==='재도전'&&button.getClientRects().length)||null;
    return null;
  };
  let highlighted=null;
  const highlight=()=>{
    const el=active()?targetElement():null;
    window.TutorialArrow?.point('farah',el);
    if(el===highlighted)return;
    highlighted?.classList.remove('farah-target-pulse');
    highlighted=el;
    el?.classList.add('farah-target-pulse');
  };
  setInterval(highlight,200);
  // 강화 단계: 보급을 챙기고, 재료 상황에 맞춰 안내 문구를 바꾼다.
  let shownStage='';
  const grantEnhanceKit=()=>{
    if(state.grants.enhanceKit)return true;
    if(!window.getShipVariants||!window.acquireFleetShip||!window.grantExplorationLoot)return false;
    while((Number(state.grants.kitShips)||0)<KIT.ships){
      const before=shipTotal();window.acquireFleetShip(STAR_CRUISER);
      if(shipTotal()<=before){window.notice?.('강화 연습 보급을 저장하지 못했습니다.');return false;}
      state.grants.kitShips=(Number(state.grants.kitShips)||0)+1;save();
    }
    if(!state.grants.kitFrames){
      if(!window.grantExplorationLoot(FRAME,KIT.frames)){window.notice?.('강화 연습 보급을 저장하지 못했습니다.');return false;}
      state.grants.kitFrames=true;save();
    }
    state.grants.enhanceKit=true;save();
    window.notice?.('강화 연습 보급 · 스타 크루저 3대와 레이저포 골조 2개를 받았습니다.');
    return true;
  };
  // 플레이어가 스스로 5성 스타 크루저를 만들었을 때만 돌파 연습용 5성을 한 대 더 준다(재료를 계속 나눠 주지 않는다).
  const grantFiveStarShip=()=>{
    if(state.grants.fiveShip)return true;
    if(!window.grantFleetShipAtStars?.(STAR_CRUISER,5,'SR')){window.notice?.('돌파 연습 보급을 저장하지 못했습니다.');return false;}
    state.grants.fiveShip=true;save();
    window.notice?.('돌파 연습 보급 · 5성 스타 크루저 1대를 받았습니다. 5성 2대로 [돌파]할 수 있어요.');
    return true;
  };
  const nextAfterEnhance=()=>{
    if((window.getFleetAssignments?.()||[]).some(Boolean))return 'home5';
    state.resumeGate=5;return 'chooseSlot';
  };
  const closeShipDetail=()=>setTimeout(()=>{const modal=document.querySelector('#ship-detail-modal');if(modal)modal.hidden=true;},0);
  // 3성 달성: 결과 카드를 먼저 보여 주고, 계속할지(5성·돌파) 정한다.
  const finishEnhance=()=>{
    if(state.step!=='enhance')return;
    state.enhancedThree=true;
    window.promoteFleetAssignment?.(STAR_CRUISER);
    state.afterResult=nextAfterEnhance();
    setStep('starResult');
    closeShipDetail();
  };
  const tickEnhance=()=>{
    if(!panel||state.step!=='enhance'){shownStage='';return;}
    if(!grantEnhanceKit())return;
    let plan=enhancePlan();
    // 안내와 다르게 재료를 써서 더 진행할 수 없으면 모자란 재료를 채워 준다.
    for(let tries=0;!plan&&tries<6;tries++){
      if(!frameCount())window.grantExplorationLoot?.(FRAME,1);else window.acquireFleetShip?.(STAR_CRUISER);
      plan=enhancePlan();
    }
    if(plan?.stage==='done'){if(!pick('.ascend-overlay'))finishEnhance();return;}
    if(plan&&plan.stage!==shownStage){shownStage=plan.stage;paint();}
  };
  setInterval(tickEnhance,300);
  // 전투를 지켜보는 동안 파라가 함대 정보를 무작위로 9초씩 알려 줍니다.
  const BATTLE_TIPS=[
    '함선은 중전함, 전투순양함, 구축함 3종류가 있어.',
    '프리깃은 특수 기술을 사용하는 함선이야',
    '함종마다 특징이 다르니 잘 파악해야해.',
    '함종과 무기에 따라 함선을 업그레이드하는 재료로 쓸 수도 있어.',
    '함선골조는 귀한 재료니까 잘 사용해야해.',
    '나중에 \'아르카\'를 찾아가봐, 필요한 물건을 구할 수도 있거든.',
    '토륨은 쓸모가 많은 광물이라 너도나도 갖고싶어하지.',
    '가끔 귀하신 분들은 동전처럼 생긴 증표를 갖고 있던데... 너도 있어?',
    '이따금 전장에서 우주해적을 만날 수도 있어, 그녀석들 꼭 잡아야해!',
    '중전함은 장갑과 실드에 특화되어 있어서 전장에서 생존력이 좋지.',
    '전투순양함은 화력도 좋지만, 다양한 전술기능을 가지고 있어.',
    '구축함은 높은 공격력과 파괴적인 기술을 가지고 있어.',
    '다양한 함선과 무기를 두루두루 갖추고 있으면 좋아.'
  ];
  const tickTips=()=>{
    if(!panel)return;
    const now=Date.now();
    if(!/^combat[1-5]$/.test(state.step)){if(tip){tip=null;paint();}nextTipAt=0;return;}
    if(tip&&now>=tipUntil){tip=null;nextTipAt=now+3000;paint();return;}
    if(!tip&&now>=nextTipAt){
      let index;
      do{index=Math.floor(Math.random()*BATTLE_TIPS.length);}while(BATTLE_TIPS.length>1&&index===lastTip);
      lastTip=index;
      tip={text:BATTLE_TIPS[index]};tipUntil=now+9000;paint();
    }
  };
  setInterval(tickTips,500);
  const profileReady=()=>{try{const p=JSON.parse(localStorage.getItem('starfleet-commander-profile-v1')||'{}');return !!(p.character&&p.lastName?.trim());}catch{return false;}};
  let panel,reveal,chip,currentMood='';
  // 전투 중 함대 정보 안내 상태 (무작위 9초 표시)
  let tip=null,tipUntil=0,nextTipAt=0,lastTip=-1;
  if(state.step&&state.version!==2){
    const old=state.step,map={welcome:'reveal',formation:'fleetNav',formationReady:'chooseSlot',start:'sortie1',gate1:'gate1Won',start2:'home2',gate2:'gate2Won',start3:'home3',gate3:'gate3Won',start4:'home4',enhance:'enhance',enhanced:'home5',mail:'final',labShip:'complete',explore:'complete',weapon:'complete',done:'complete'};
    state.step=map[old]||old;state.version=2;save();
  }
  const lines={
    profile:{mood:'confident',title:'새 함장과의 만남',body:'어? 새로 배치된 함장이야? 반가워! 나는 Farah 라고 해, 너는?'},
    intro:{mood:'confident',title:'첫 함선 · 스타 크루저',body:'너의 첫 함선이야, 멋진 녀석이지! 마침 화성에서 무슨일이 난 것 같던데, 가서 준비하자.',action:'좋아, 준비하자'},
    fleetNav:{mood:'focused',title:'함대관리로 이동',body:'아래 함대관리 버튼을 눌러 편성 화면으로 가자.'},
    chooseSlot:{mood:'focused',title:'전투순양함 자리',body:'스타 크루저는 전투순양함이야. 왼쪽의 빛나는 자리가 전투순양함 자리야. 눌러 줘.'},
    chooseShip:{mood:'focused',title:'스타 크루저 선택',body:'함선 목록에서 스타 크루저 카드를 선택해 전투순양함 자리에 배치하자.'},
    atlasIntro:{mood:'confident',title:'두 번째 함선 · 아틀라스',body:'첫 승리, 잘했어! 아틀라스는 중전함이야. 중전함 자리에 배치해 두자.',action:'좋아, 배치하자'},
    atlasNav:{mood:'focused',title:'함대관리로 이동',body:'아래 함대관리 버튼을 눌러 편성 화면으로 가자.'},
    atlasSlot:{mood:'focused',title:'중전함 자리',body:'맨 위의 빛나는 자리가 중전함 자리야. 눌러 줘.'},
    atlasShip:{mood:'focused',title:'아틀라스 선택',body:'함선 목록에서 아틀라스 카드를 선택해 중전함 자리에 배치하자.'},
    uranusIntro:{mood:'confident',title:'세 번째 함선 · 우라노스',body:'2관문 완료! 우라노스는 구축함이야. 마지막 남은 구축함 자리에 배치하자.',action:'좋아, 배치하자'},
    uranusNav:{mood:'focused',title:'함대관리로 이동',body:'아래 함대관리 버튼을 눌러 편성 화면으로 가자.'},
    uranusSlot:{mood:'focused',title:'구축함 자리',body:'오른쪽의 빛나는 자리가 구축함 자리야. 눌러 줘.'},
    uranusShip:{mood:'focused',title:'우라노스 선택',body:'함선 목록에서 우라노스 카드를 선택해 구축함 자리에 배치하자.'},
    branch:{mood:'confident',title:'튜토리얼을 더 진행할까?',body:'이제 직접 둘러봐도 되고, 내가 화성 5관문과 함선 강화까지 계속 안내해도 돼.',action:'튜토리얼 계속',secondary:'괜찮아'},
    gate3Won:{mood:'confident',title:'3관문 완료',body:'리틀보이를 받았어.',action:'다음'},
    gate3Frigate:{mood:'focused',title:'프리깃 함선',body:'프리깃 함선은 연구 개발이 우선 되어야 쓸 수 있어.',action:'다음'},
    gate3Bridge:{mood:'focused',title:'함교 이동',body:'일단, 함교로 이동하자.',action:'함교로 이동'},
    gate4Won:{mood:'confident',title:'4관문 완료',body:'스타 크루저를 한 대 더 받았어. 연습 재료도 챙겨 줄 테니 함대관리에서 3성까지 강화해 보자.',action:'함대관리로 이동'},
    enhance:{mood:'focused',title:ENHANCE_LINES.one[0],body:ENHANCE_LINES.one[1]},
    final:{mood:'confident',title:'화성 기초 작전 완료'}
  };
  // 마지막 인사는 한 마디씩 넘겨 가며 보여 준다.
  const FINAL_LINES=['수고했어, 여기 분위기가 살벌하네....','몸조심하고, 임무성공 축하 선물이 왔을거야, 메일 꼭 확인해봐.','스타크루저 5성 달성하면 보너스 준다는 거 잊지말고 꼭 챙겨!','나중에 보자고!'];
  const finalIndex=()=>Math.max(0,Math.min(FINAL_LINES.length-1,Number(state.finalIndex)||0));
  for(let gate=1;gate<=5;gate++){
    lines[`home${gate}`]={mood:'focused',title:`화성 ${gate}관문 준비`,body:'아래 함교 버튼을 눌러 돌아가자.'};
    lines[`sortie${gate}`]={mood:'focused',title:`화성 ${gate}관문 출격`,body:'함교의 전선 출격 버튼을 눌러 다음 관문으로 이동해 줘.'};
    lines[`prep${gate}`]={mood:'focused',title:`화성 ${gate}관문 · 전투 준비`,body:'중앙의 전투개시 버튼을 눌러 줘. 전투는 함선이 자동으로 진행해.'};
    lines[`combat${gate}`]={mood:'focused',title:`화성 ${gate}관문 · 교전 중`,body:'함대가 교전 중이야. 전투 결과가 나올 때까지 지켜보자.'};
  }
  window.tutorialAllowsScreen=id=>{
    if(!active())return true;
    if(/^prep[1-5]$|^combat[1-5]$|^gate[34]Won$|^gate3(Frigate|Bridge)$/.test(state.step))return id==='battle';
    const place=placeStep(state.step);
    if(place)return ['Reveal','Intro'].includes(place.phase)?id==='battle'||id==='home':id==='collection';
    if(['chooseSlot','chooseShip','branch','enhance','starGuide','starResult','fleetTransit3'].includes(state.step))return id==='collection';
    if(/^home[1-5]$/.test(state.step))return id==='home';
    if(/^sortie[1-5]$/.test(state.step))return id==='home'||id==='map'||id==='battle';
    if(state.step==='fleetNav')return id==='collection';
    return id==='home';
  };
  window.tutorialAllowsGate=(chapter,region,gate)=>!active()||Number(chapter)===1&&region==='mars'&&['sortie','prep','combat'].some(prefix=>state.step===`${prefix}${gate}`);
  // ── 성장 안내 카드: 스타 크루저 카드를 예시로 별에 따른 수치 증가·기술 개방, 5성 돌파를 보여 준다 ──
  let starCard=null,starCardShown='';
  const fmt=value=>value===null||value===undefined?'-':Number(value).toLocaleString('ko-KR');
  const starRow=(label,cells,cls='')=>`<div class="sg-row ${cls}"><b>${label}</b>${cells.map(cell=>`<span>${cell}</span>`).join('')}</div>`;
  const starCardData=step=>{
    const at=(stars,rarity)=>window.getShipStatPreview?.(STAR_CRUISER,stars,rarity)||{};
    const gain=(from,to)=>from?`+${Math.round((to/from-1)*100)}%`:'';
    if(step==='starGuide'){
      const rows=[0,1,2,3,4,5].map(stars=>{const stat=at(stars,'SR'),open=stars===3?'<em>보조기술</em>':stars===5?'<em>최종기술</em>':'';return starRow(stars+'성',[fmt(stat.durability),fmt(stat.dps),open],stars===3||stars===5?'hot':'');}).join('');
      return {kicker:'FLEET GROWTH GUIDE',title:'별이 오르면 이렇게 강해져요',rarity:'SR',stars:0,
        head:starRow('별',['내구도','DPS','개방'],'head'),rows,
        notes:['별이 하나 오를 때마다 <strong>내구도와 DPS가 20%씩</strong> 올라요.','<strong>3성</strong> 보조기술 · 중광자포: 광자포가 범위 공격으로 바뀌어요.','<strong>5성</strong> 최종기술 · 3연광자포: 주포를 3발 연속 발사해요.','5성이 되면 같은 5성 함선 1대를 재료로 <strong>돌파</strong>해 한 단계 위 등급이 될 수 있어요.'],
        primary:'강화 시작'};
    }
    if(step==='starResult'){
      const a=at(0,'SR'),b=at(3,'SR');
      return {kicker:'STAR UP COMPLETE',title:'3성 달성!',rarity:'SR',stars:3,
        head:starRow('',['0성','3성','변화'],'head'),
        rows:starRow('내구도',[fmt(a.durability),fmt(b.durability),gain(a.durability,b.durability)])+starRow('DPS',[fmt(a.dps),fmt(b.dps),gain(a.dps,b.dps)])+starRow('보조기술',['잠김','<em>중광자포</em>','개방'],'hot'),
        notes:['5성까지 올리면 <strong>최종기술 3연광자포</strong>가 열려요.','5성 함선이 <strong>2대</strong> 있으면 <strong>돌파</strong>로 SSR이 될 수 있어요.','직접 5성을 만들면 돌파 연습용 <strong>5성 스타 크루저를 한 대 더</strong> 드려요.'],
        primary:'확인'};
    }
    return {};
  };
  const paintStarCard=()=>{
    if(!starCard)return;
    const step=state.step,show=['starGuide','starResult'].includes(step)&&!pick('.ascend-overlay');
    if(!show){if(!starCard.hidden)starCard.hidden=true;starCardShown='';return;}
    if(starCardShown===step&&!starCard.hidden)return;
    starCardShown=step;
    const data=starCardData(step),image=window.getFleetCatalog?.().find(ship=>ship.name===STAR_CRUISER)?.image||'';
    starCard.innerHTML=`<div class="farah-star-card" role="dialog" aria-modal="true" aria-label="${data.title}"><small>${data.kicker}</small><h2>${data.title}</h2><div class="sg-ship"><img src="${image}" alt=""/><div><b>${STAR_CRUISER}</b><span class="sg-rar rar-${data.rarity}">${data.rarity}</span><i>${'★'.repeat(data.stars)+'☆'.repeat(5-data.stars)}</i></div></div><div class="sg-table">${data.head}${data.rows}</div><ul class="sg-notes">${data.notes.map(note=>`<li>${note}</li>`).join('')}</ul><div class="sg-actions"><button type="button" data-sg-primary>${data.primary}</button>${data.secondary?`<button type="button" class="ghost" data-sg-secondary>${data.secondary}</button>`:''}</div></div>`;
    starCard.hidden=false;
    const primary=starCard.querySelector('[data-sg-primary]');
    primary.onclick=()=>{
      if(step==='starGuide'){state.starGuideSeen=true;setStep('enhance');}
      else setStep(state.afterResult||'home5');
    };
  };
  setInterval(paintStarCard,250);
  const paint=()=>{
    if(!panel||!reveal)return;
    document.body.classList.toggle('farah-profile-active',state.step==='profile');
    document.body.classList.toggle('farah-enhancing',state.step==='enhance');
    const revealing=placeStep(state.step)?.phase==='Reveal';reveal.hidden=!(state.step==='reveal'||revealing);if(!reveal.hidden)paintReveal();let line=tip?{mood:'focused',title:'함대 정보',body:tip.text}:lines[state.step];
    if(!tip&&state.step==='enhance'){const text=ENHANCE_LINES[enhancePlan()?.stage]||ENHANCE_LINES.one;line={mood:'focused',title:text[0],body:text[1]};}
    if(!tip&&state.step==='final')line={...line,body:FINAL_LINES[finalIndex()],action:finalIndex()<FINAL_LINES.length-1?'다음':'고마워, Farah'};
    if(!tip&&state.step==='branch'&&placedAlready(PLACE.atlas))line={...line,body:'좋아, 중전함 자리까지 채웠어! 이제 직접 둘러봐도 되고, 내가 화성 5관문과 함선 강화까지 계속 안내해도 돼.'};
    if(!tip&&state.step==='home3'&&placedAlready(PLACE.uranus))line={...line,title:'함대 세 자리 완성',body:'중전함·전투순양함·구축함 자리를 모두 채웠어! 아래 함교 버튼을 눌러 돌아가자.'};
    if(!tip&&state.step==='home5'&&state.enhancedThree)line={...line,body:'3성 완성! 광자포가 범위 공격으로 강해졌어. 아래 함교 버튼을 눌러 돌아가자.'};panel.hidden=!line;
    panel.classList.toggle('farah-collapsed',!!line&&dialogueCollapsed);
    // 눌러야 할 버튼이 화면 하단(함교·함대관리 메뉴, 출격·전투 버튼)에 있으면 패널을 상단으로 올려 버튼을 가리지 않게 합니다.
    panel.classList.toggle('farah-top',TOP_STEP.test(state.step));
    chip.hidden=!line||!dialogueCollapsed;
    if(!line)return;
    panel.dataset.step=state.step;
    const portrait=panel.querySelector('img');
    // 표정마다 파일 형식이 다르다(웃는 표정은 용량을 줄인 WebP).
    const portraitSrc=line.mood==='confident'?'farah-nadir-confident.webp?v=20261124-1':'farah-nadir-focused.png';
    if(currentMood&&currentMood!==line.mood){portrait.classList.remove('farah-expression-change');void portrait.offsetWidth;portrait.src=portraitSrc;portrait.classList.add('farah-expression-change');}
    else if(portrait.getAttribute('src')!==portraitSrc)portrait.src=portraitSrc;
    currentMood=line.mood;
    const portraitButton=panel.querySelector('[data-farah-portrait-toggle]');
    portraitButton.textContent='대화창 내리기';
    portraitButton.setAttribute('aria-expanded',String(!dialogueCollapsed));
    panel.querySelector('[data-farah-title]').textContent=line.title;
    panel.querySelector('[data-farah-body]').textContent=line.body;
    for(const [selector,label] of [['[data-farah-action]',line.action],['[data-farah-secondary]',line.secondary]]){const button=panel.querySelector(selector);button.hidden=!label;button.textContent=label||'';}
  };
  // 획득 카드: 스타 크루저와 같은 모양으로 보급 함선의 그림·이름·함종을 보여 준다.
  const TYPE_NAMES={dreadnought:'중전함',battlecruiser:'전투순양함',destroyer:'구축함'};
  const paintReveal=()=>{
    const spec=placeStep(state.step),name=spec?.ship||STAR_CRUISER,ship=window.getFleetCatalog?.().find(item=>item.name===name);
    const art=reveal.querySelector('img');if(ship?.image&&art.getAttribute('src')!==ship.image)art.src=ship.image;art.alt=name;
    reveal.querySelector('small').textContent=spec?'NEW SHIP ACQUIRED':'FIRST FLEET ACQUIRED';
    reveal.querySelector('h2').textContent=`${name} 획득`;
    reveal.querySelector('p').textContent=spec?`${ship?.rarity||'R'}급 ${TYPE_NAMES[ship?.type]||'함선'} · 0성`:'첫 함선 · 0성';
  };
  const setStep=step=>{
    // 이미 배치한 함선이면 배치 안내를 건너뛴다.
    const spec=placeStep(step);if(spec&&['Nav','Slot','Ship'].includes(spec.phase)&&placedAlready(spec))step=spec.next;
    state.step=step;state.version=2;save();if(step==='enhance')grantEnhanceKit();paint();};
  const finish=()=>{const reachedMarsFive=state.step==='final';setStep('complete');window.notice?.('파라의 튜토리얼을 마쳤습니다.');if(reachedMarsFive){window.show?.('home');window.dispatchEvent(new Event('farah-tutorial-completed'));}};
  const grantGateShip=(gate,options)=>{
    const name=SHIPS[gate];if(!name||state.grants[gate])return true;
    if(window.isFrigateOwned?.(name)){state.grants[gate]=true;save();return true;}
    const before=Number(window.getFleetCatalog?.().find(ship=>ship.name===name)?.copies)||0;
    window.acquireFleetShip?.(name,undefined,options);
    const after=Number(window.getFleetCatalog?.().find(ship=>ship.name===name)?.copies)||0;
    if(after<=before){window.notice?.(`${name} 보급을 저장하지 못했습니다.`);return false;}
    state.grants[gate]=true;save();return true;
  };
  const skipRemainingTutorial=()=>{
    // EVA-9 later requires Little Boy in the frigate slot. Skipping Farah must
    // preserve the same ship entitlement without granting duplicates on reload.
    if(!grantGateShip(2)||!grantGateShip(3))return;
    finish();
  };
  const deliverFinalGift=()=>window.deliverCaptainMail?.({id:'farah-mars-5-congratulations-v1',title:'화성 5관문 · 임무 성공 축하 선물',sender:'파라 나디르 · 수석 정비사',body:'첫 다섯 관문을 멋지게 돌파했어! 보급품을 챙기고 다음 출격도 조심해.',rewards:{gold:500,thorium:100,scoutTron:10,researchStaff:10}});
  const openFleet=next=>{setStep(next);window.openFleetManagement?.();};
  const doAction=()=>{
    if(state.step==='intro')setStep('fleetNav');
    else if(placeStep(state.step)?.phase==='Intro'){window.show?.('home');setStep(state.step.replace('Intro','Nav'));}
    else if(state.step==='branch')setStep('home2');
    else if(state.step==='gate3Won')setStep('gate3Frigate');
    else if(state.step==='gate3Frigate')setStep('gate3Bridge');
    else if(state.step==='gate3Bridge'){setStep('home4');window.show?.('home');}
    else if(state.step==='gate4Won')openFleet(state.starGuideSeen?'enhance':'starGuide');
    else if(state.step==='final'){
      if(finalIndex()<FINAL_LINES.length-1){state.finalIndex=finalIndex()+1;save();paint();}else finish();
    }
  };
  const allowClick=target=>{
    if(target.closest('.farah-tutorial,.farah-tutorial-chip,.farah-ship-reveal,.farah-star-guide'))return true;
    // 성급 강화 연출은 어떤 단계에서 끝나도 눌러서 닫을 수 있어야 합니다. (강화가 끝나면 단계가 먼저 바뀌기 때문)
    if(target.closest('.ascend-overlay'))return true;
    // 함선 상세 화면은 뒷배경이나 × 버튼으로 닫을 수 있어야 합니다.
    if(target.closest('#ship-detail-modal .ship-detail-backdrop,#ship-detail-modal .ship-detail-close'))return true;
    const nav=target.closest('.fixed-nav button[data-screen]');
    if(state.step==='profile')return !!target.closest('.captain-select-overlay form')&&!target.closest('[data-captain-close]');
    if(state.step==='fleetNav')return nav?.dataset.screen==='collection';
    if(state.step==='chooseSlot')return !!target.closest('#collection [data-fleet-slot="1"]');
    if(state.step==='chooseShip')return !!target.closest('#collection .fleet-ship-choice[data-ship-name="스타 크루저"]');
    const place=placeStep(state.step);
    if(place?.phase==='Nav')return nav?.dataset.screen==='collection';
    if(place?.phase==='Slot')return !!target.closest(`#collection [data-fleet-slot="${place.slot}"]`);
    if(place?.phase==='Ship')return !!target.closest(`#collection .fleet-ship-choice[data-ship-name="${place.ship}"]`);
    if(/^home[1-5]$/.test(state.step))return nav?.dataset.screen==='home';
    if(/^sortie[1-5]$/.test(state.step))return !!target.closest('#home .deck-launch');
    if(/^prep[1-5]$/.test(state.step))return !!target.closest('#battle-start');
    if(/^combat[1-5]$/.test(state.step))return !!target.closest('.battle-controls')||!!target.closest('#battle-result button')&&target.closest('#battle-result button').textContent.trim()==='재도전';
    // 성급 강화 연출(.ascend-overlay)은 아무 곳이나 눌러서 건너뛰거나 닫을 수 있어야 합니다.
    if(state.step==='enhance'){const option=target.closest('#ship-detail-modal .enhancement-material-option');if(option&&!materialAllowed(option))return false;}
    if(state.step==='enhance')return !!target.closest('#collection,#ship-detail-modal,.ship-upgrade-modal,.ship-enhancement-modal,.owned-library-sheet,#bulk-enhancement-result,.ascend-overlay');
    return false;
  };
  document.addEventListener('click',event=>{if(!active()||allowClick(event.target))return;event.preventDefault();event.stopImmediatePropagation();window.notice?.('파라의 현재 안내 단계를 먼저 완료해 주세요.');},true);
  document.addEventListener('keydown',event=>{if(state.step==='profile'&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();}},true);
  document.addEventListener('click',event=>{
    if(state.step==='chooseSlot'&&event.target.closest('#collection [data-fleet-slot="1"]'))setTimeout(()=>setStep('chooseShip'),0);
    const place=placeStep(state.step);
    if(place?.phase==='Slot'&&event.target.closest(`#collection [data-fleet-slot="${place.slot}"]`))setTimeout(()=>setStep(`${place.key}Ship`),0);
  });
  window.addEventListener('game-screen-changed',event=>{
    const screen=event.detail?.screen;
    const place=placeStep(state.step);
    if(place?.phase==='Nav'&&screen==='collection')setStep(`${place.key}Slot`);
    else if(state.step==='fleetNav'&&screen==='collection')setStep('chooseSlot');
    else if(state.step==='fleetTransit3'&&screen==='collection')setStep('home4');
    else if(/^home[1-5]$/.test(state.step)&&screen==='home')setStep(state.step.replace('home','sortie'));
    else if(/^sortie[1-5]$/.test(state.step)&&screen==='battle')setStep(state.step.replace('sortie','prep'));
  });
  window.addEventListener('fleet-slot-assigned',event=>{const place=placeStep(state.step);if(place?.phase==='Ship'&&event.detail?.slot===place.slot&&event.detail?.ship===place.ship)setStep(place.next);});
  window.addEventListener('fleet-slot-assigned',event=>{if(state.step==='chooseShip'&&event.detail?.slot===1&&event.detail?.ship==='스타 크루저')setStep(`home${Number(state.resumeGate)||1}`);});
  window.addEventListener('tutorial-battle-started',event=>{const gate=Number(event.detail?.operation?.gate);if(state.step===`prep${gate}`)setStep(`combat${gate}`);});
  window.addEventListener('campaign-gate-cleared',event=>{
    const {chapter,region,gate}=event.detail||{};
    if(chapter!==1||region!=='mars'||gate<1||gate>5||state.step!==`combat${gate}`)return;
    // 1·2관문 보급(아틀라스·우라노스)은 플레이어가 직접 배치한다.
    if(gate<=4&&!grantGateShip(gate,gate<=2?{autoAssign:false}:undefined))return;
    if(gate===5)deliverFinalGift();
    setTimeout(()=>setStep(gate===5?'final':gate===1?'atlasReveal':gate===2?'uranusReveal':`gate${gate}Won`),500);
  });
  window.addEventListener('fleet-enhancement-completed',event=>{
    if(event.detail?.ship!==STAR_CRUISER)return;
    const stars=Number(event.detail.stars);
    if(state.step==='enhance'&&stars>=3)finishEnhance();
    // 튜토리얼 중이든 이후든, 직접 5성을 만들면 한 번만 돌파 연습용 5성을 지급한다.
    if(stars>=5&&!state.grants.fiveShip&&variants().some(item=>item.rarity==='SR'&&item.stars>=5))grantFiveStarShip();
  });
  window.addEventListener('captain-profile-created',()=>{window.closeCaptainProfile?.();setStep('reveal');});
  window.addEventListener('DOMContentLoaded',()=>{
    panel=document.createElement('aside');panel.className='farah-tutorial';panel.hidden=true;panel.setAttribute('aria-label','파라 나디르 튜토리얼');
    panel.innerHTML='<img src="farah-nadir-confident.webp?v=20261124-1" alt="웃는 파라 나디르"/><div class="farah-dialogue"><div class="farah-dialogue-head"><small>CHIEF MECHANIC · FARAH NADIR</small><button type="button" data-farah-portrait-toggle aria-expanded="true">대화창 내리기</button></div><strong data-farah-title></strong><p data-farah-body></p><div class="farah-actions"><button type="button" data-farah-action hidden></button><button type="button" data-farah-secondary hidden></button></div></div>';
    chip=document.createElement('button');chip.type='button';chip.className='farah-tutorial-chip';chip.textContent='튜토리얼 보기';chip.hidden=true;chip.setAttribute('aria-label','파라 튜토리얼 보기');
    reveal=document.createElement('div');reveal.className='farah-ship-reveal';reveal.hidden=true;
    reveal.innerHTML='<div class="farah-ship-reveal-card" role="dialog" aria-modal="true" aria-labelledby="farah-ship-title"><small>FIRST FLEET ACQUIRED</small><div class="farah-reveal-art"><img src="star-cruiser-codex-20261007.png" alt="스타 크루저"/></div><h2 id="farah-ship-title">스타 크루저 획득</h2><p>첫 함선 · 0성</p><button type="button" data-farah-reveal-continue>함선 확인</button></div>';
    starCard=document.createElement('div');starCard.className='farah-star-guide';starCard.hidden=true;
    document.body.append(panel,chip,reveal,starCard);
    panel.querySelector('[data-farah-action]').onclick=doAction;
    panel.querySelector('[data-farah-secondary]').onclick=skipRemainingTutorial;
    panel.querySelector('[data-farah-portrait-toggle]').onclick=()=>{dialogueCollapsed=true;try{localStorage.setItem(COLLAPSED_KEY,'true');}catch{}paint();};
    chip.onclick=()=>{dialogueCollapsed=false;try{localStorage.setItem(COLLAPSED_KEY,'false');}catch{}paint();};
    reveal.querySelector('[data-farah-reveal-continue]').onclick=()=>{const spec=placeStep(state.step);setStep(spec?`${spec.key}Intro`:'intro');};
    if(!state.step){state.step=profileReady()?'reveal':'profile';state.version=2;}
    if(/^prep[1-5]$|^combat[1-5]$/.test(state.step))state.step=`sortie${Number(state.step.match(/[1-5]/)?.[0])||1}`;
    // 예전 저장 단계(1·2관문 직후)는 배치 안내로 잇는다.
    if(state.step==='gate1Won')state.step=placedAlready(PLACE.atlas)?'branch':'atlasReveal';
    if(state.step==='gate2Won'||state.step==='fleetTransit2')state.step=placedAlready(PLACE.uranus)?'home3':'uranusReveal';
    const resume=placeStep(state.step);
    if(resume&&resume.phase!=='Reveal'&&placedAlready(resume))state.step=resume.next;
    else if(resume?.phase==='Ship'&&document.querySelector('#collection .formation-panel')?.hidden)state.step=`${resume.key}Slot`;
    if(state.step==='gate3Won')state.step='fleetTransit3';
    if(state.step==='gate4Won')state.step=state.starGuideSeen?'enhance':'starGuide';
    if(state.step==='enhance'&&!state.starGuideSeen&&!state.enhancedThree)state.step='starGuide';
    if(/^home[1-5]$/.test(state.step))state.step=state.step.replace('home','sortie');
    if(/^sortie[1-5]$/.test(state.step)&&!(window.getFleetAssignments?.()||[]).some(Boolean)){state.resumeGate=Number(state.step.match(/[1-5]/)?.[0])||1;state.step='chooseSlot';}
    if(state.step==='chooseShip'&&document.querySelector('#collection .formation-panel')?.hidden)state.step='chooseSlot';
    if(state.step==='profile'&&profileReady())state.step='reveal';
    save();if(state.step==='enhance')grantEnhanceKit();paint();
    if(state.step==='complete'&&state.grants[1]&&(!state.grants[2]||!state.grants[3]))skipRemainingTutorial();
    if(['chooseSlot','atlasSlot','uranusSlot','branch','enhance','starGuide','starResult','fleetTransit3'].includes(state.step))setTimeout(()=>window.openFleetManagement?.(),80);
  });
})();
