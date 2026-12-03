(()=>{
  'use strict';
  // 기기마다 다른 화면 크기와 비율에 맞춰 배치 크기를 정합니다.
  // viewport 값만 바꾸므로 게임 안의 좌표와 터치 계산은 그대로입니다.
  //  · 좁거나 낮은 화면: 최소 배치 크기(390×720)가 들어가도록 전체를 줄입니다.
  //  · 큰 화면(태블릿·펼친 폴더블): 480×820 을 기준으로 전체를 키웁니다.
  //  · 그 밖의 휴대폰: 기기 크기를 그대로 씁니다.
  const MIN_W=390,MIN_H=720,BIG_W=480,BIG_H=820;
  const BASE='width=device-width,initial-scale=1,viewport-fit=cover';
  const meta=document.querySelector('meta[name="viewport"]');
  if(!meta||!(navigator.maxTouchPoints>0))return;
  const scaleFor=(width,height)=>{
    const small=Math.min(width/MIN_W,height/MIN_H);
    if(small<.999)return small;
    const big=Math.min(width/BIG_W,height/BIG_H);
    return big>1.05?big:1;
  };
  let measured=null,busy=false,timer=0;
  // 배치가 기기 크기(BASE)인 상태에서만 부릅니다.
  const apply=()=>{
    const width=window.innerWidth,height=window.innerHeight;
    if(!width||!height)return false;
    const scale=scaleFor(width,height);
    measured={ratio:width/height,screenWidth:screen.width,screenHeight:screen.height};
    const layout=Math.round(width/scale);
    if(scale!==1)meta.setAttribute('content',`width=${layout},initial-scale=${(width/layout).toFixed(4)},viewport-fit=cover`);
    document.documentElement.dataset.screenFit=scale===1?'device':scale<1?'shrink':'grow';
    return true;
  };
  const remeasure=()=>{
    if(busy)return;
    busy=true;
    meta.setAttribute('content',BASE);
    setTimeout(()=>{apply();setTimeout(()=>{busy=false;},600);},250);
  };
  // 접기·펼치기, 회전, 화면 분할처럼 창 모양이 크게 바뀌면 다시 맞춥니다.
  const changed=()=>{
    if(busy)return;
    if(!measured){if(apply())return;return;}
    if(/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName||''))return;
    const ratio=window.innerWidth/window.innerHeight;
    if(screen.width!==measured.screenWidth||screen.height!==measured.screenHeight||Math.abs(ratio/measured.ratio-1)>.14)remeasure();
  };
  const soon=()=>{clearTimeout(timer);timer=setTimeout(changed,300);};
  apply();
  window.addEventListener('resize',soon);
  window.addEventListener('orientationchange',soon);
  window.addEventListener('load',soon);
})();
