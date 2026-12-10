(()=>{
  'use strict';
  // 튜토리얼·안내가 "지금 눌러야 할 곳"을 알려 주면, 그 옆에 통통 튀는 화살표를 띄운다.
  // 사용법: window.TutorialArrow.point('eva', element)  /  안내가 없으면 null 을 넘긴다.
  const ORDER=['farah','eva','luca','guide'];
  const PANELS='.farah-tutorial,.eva9-tutorial,.luca-tutorial';
  const DIALOGUES='.farah-dialogue,.eva9-dialogue,.luca-dialogue';
  const targets={};
  const revealedAt=new WeakMap();
  let arrow=null;

  const rectOf=element=>{
    if(!element?.isConnected)return null;
    const rect=element.getBoundingClientRect();
    if(rect.width<4||rect.height<4)return null;
    return getComputedStyle(element).visibility==='hidden'?null:rect;
  };
  // 화면의 그 지점을 눌렀을 때 대상이 눌리는지 확인한다. 안내 말풍선에 일부 겹친 것은 눌러야 할 곳으로 본다.
  const hits=(element,x,y)=>{
    if(x<0||y<0||x>=innerWidth||y>=innerHeight)return false;
    const top=document.elementFromPoint(x,y);
    if(!top)return false;
    if(element.contains(top)||top.closest(PANELS))return true;
    return top!==document.body&&top!==document.documentElement&&top.contains(element)&&getComputedStyle(element).pointerEvents==='none';
  };
  // 화면 밖이거나 아래 메뉴에 가려진 대상은 스크롤 가능한 영역을 움직여 보이게 한다.
  // (scrollIntoView 는 overflow:hidden 영역까지 밀어 화면이 틀어질 수 있어 쓰지 않는다.)
  const reveal=element=>{
    const now=Date.now();
    if(now-(revealedAt.get(element)||0)<4000)return;
    revealedAt.set(element,now);
    for(let box=element.parentElement;box;box=box.parentElement){
      const isPage=box===document.body||box===document.documentElement;
      if(!isPage&&!/(auto|scroll)/.test(getComputedStyle(box).overflowY))continue;
      const scroller=isPage?document.scrollingElement:box;
      if(scroller.scrollHeight<=scroller.clientHeight+4)continue;
      const rect=element.getBoundingClientRect(),view=isPage?{top:0,height:innerHeight}:box.getBoundingClientRect();
      scroller.scrollBy({top:rect.top+rect.height/2-(view.top+view.height/2),behavior:'smooth'});
      return;
    }
  };
  const pickTarget=()=>{
    for(const source of ORDER){
      const element=targets[source],rect=rectOf(element);
      if(!rect)continue;
      const x=rect.left+rect.width/2;
      const middle=hits(element,x,rect.top+rect.height/2),bottom=hits(element,x,rect.bottom-Math.min(6,rect.height/4));
      if(!middle||!bottom)reveal(element);
      // 편성 칸은 위아래에 빈 공간이 있으므로 발판이 그려진 안쪽을 가리킨다.
      const aim=element.matches('.formation-slot')?new DOMRect(rect.left,rect.top+rect.height*0.2,rect.width,rect.height*0.6):rect;
      if(middle||bottom)return {element,rect:aim};
    }
    return null;
  };
  const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  const place=rect=>{
    const blockers=[...document.querySelectorAll(DIALOGUES)].map(el=>el.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
    const cx=rect.left+rect.width/2,cy=rect.top+rect.height/2,clamp=(v,max)=>Math.max(2,Math.min(max-2,v));
    const spot=dir=>{
      arrow.dataset.dir=dir;
      const w=arrow.offsetWidth,h=arrow.offsetHeight,gap=10;
      let left,top;
      if(dir==='down'){left=clamp(cx-w/2,innerWidth-w);top=rect.top-h-gap;}
      else if(dir==='up'){left=clamp(cx-w/2,innerWidth-w);top=rect.bottom+gap;}
      else if(dir==='right'){left=rect.left-w-gap;top=clamp(cy-h/2,innerHeight-h);}
      else{left=rect.right+gap;top=clamp(cy-h/2,innerHeight-h);}
      return {left,top,right:left+w,bottom:top+h};
    };
    const fits=box=>box.left>=0&&box.top>=0&&box.right<=innerWidth&&box.bottom<=innerHeight;
    let chosen=null;
    // 화면을 크게 차지하는 대상(결과 카드 등)은 대상 위에 겹쳐 아래쪽에서 가리킨다.
    if(rect.height>innerHeight*0.35){
      arrow.dataset.dir='up';
      const w=arrow.offsetWidth,top=Math.min(innerHeight-arrow.offsetHeight-4,rect.top+rect.height*0.7);
      chosen={dir:'up',left:clamp(cx-w/2,innerWidth-w),top};
    }else{
      for(const avoid of [true,false]){
        // 화면 위쪽의 대상은 아래에서 가리켜야 상단 정보창을 덜 가린다.
        for(const dir of rect.top<innerHeight*0.28?['up','right','left','down']:['down','up','right','left']){
          const box=spot(dir);
          if(fits(box)&&(!avoid||!blockers.some(blocker=>overlaps(box,blocker)))){chosen={dir,...box};break;}
        }
        if(chosen)break;
      }
      if(!chosen){const box=spot('down');chosen={dir:'down',left:box.left,top:Math.max(2,box.top)};}
    }
    arrow.dataset.dir=chosen.dir;
    arrow.style.left=`${Math.round(chosen.left)}px`;
    arrow.style.top=`${Math.round(chosen.top)}px`;
  };
  const render=()=>{
    if(!arrow)return;
    const found=pickTarget();
    arrow.classList.toggle('is-on',!!found);
    if(found)place(found.rect);
  };
  window.TutorialArrow={
    point(source,element){targets[source]=element||null;},
    refresh:render
  };
  window.addEventListener('DOMContentLoaded',()=>{
    arrow=document.createElement('div');
    arrow.className='tutorial-arrow';
    arrow.setAttribute('aria-hidden','true');
    arrow.innerHTML='<div class="tutorial-arrow-bounce"><b>여기 터치</b><svg viewBox="0 0 48 52"><path d="M16 3h16v22h13L24 49 3 25h13z"/></svg></div>';
    document.body.append(arrow);
    setInterval(render,120);
    // 누른 직후에는 옛 위치의 화살표를 바로 치운다.
    document.addEventListener('click',()=>{arrow.classList.remove('is-on');},true);
  });
})();
