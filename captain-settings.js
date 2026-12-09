(() => {
  'use strict';
  const paths={
    music:'M9 18V5l11-2v13M9 8l11-2M9 18c0 2-6 3-6 0s6-3 6 0Zm11-2c0 2-6 3-6 0s6-3 6 0Z',
    effects:'M4 9h4l5-4v14l-5-4H4V9Zm12-1c3 2 3 6 0 8m3-11c5 4 5 10 0 14',
    account:'M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM5 20v-2a7 7 0 0 1 14 0v2M16 10h5m-2-2 2 2-2 2',
    language:'M3 5h12M9 3v2m-4 0c0 6 4 9 8 11M13 5c0 5-4 10-10 12m11 3 4-11 4 11m-6-4h4',
    info:'M12 8h.01M12 11v6M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
    coupon:'M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5V14a2 2 0 0 0 0-4V7.5ZM15 6v2m0 3v2m0 3v2',
    doc:'M7 3h7l5 5v13H7V3Zm7 0v5h5M10 13h6m-6 4h6',
    copy:'M9 9h11v11H9V9Zm-5 6V4h11',
    back:'M15 5l-7 7 7 7',
    shield:'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Zm-3 9 2 2 4-4'
  };
  const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]||paths.info}"/></svg>`;
  window.openCaptainSettings=(host,onBack)=>{
    const api=window.gamePreferences;
    const t=(ko,en)=>api.get().language==='en'?en:ko;
    const viewStack=['settings'];
    // 서버에 구글 계정이 연결돼 있으면 계정연동 항목들의 "게스트" 문구를 연결 상태로 바꿔 보여 준다(한 번 조회한 결과는 재사용).
    let linkedGoogle;
    const applyAccountState=()=>{
      if(linkedGoogle===undefined)return;
      // 계정연동 화면 아래 세 칸(구글·Apple·게스트) 중 지금 쓰는 방식을 강조한다. 구글이 연결돼 있으면 구글, 아니면 게스트.
      host.querySelector('[data-settings-view="google"]')?.classList.toggle('is-active',!!linkedGoogle);
      host.querySelector('[data-settings-view="guest"]')?.classList.toggle('is-active',!linkedGoogle);
      const guestRow=host.querySelector('[data-settings-view="guest"] small');
      if(guestRow)guestRow.textContent=linkedGoogle?t('연결 전 사용하던 방식','Used before linking'):t('현재 사용 중','In use');
      // 메인 화면 상단 상태줄: 지금 연결 방식
      const strip=host.querySelector('.cs-status');
      if(strip){strip.dataset.linked=linkedGoogle?'google':'guest';const link=strip.querySelector('[data-cs-link]');if(link)link.textContent=linkedGoogle?t('구글 계정 연동','Google linked'):t('게스트 플레이','Guest play');}
      const accountChip=host.querySelector('[data-settings-view="account"] .cs-chip');
      if(accountChip)accountChip.textContent=linkedGoogle?'GOOGLE':'GUEST';
      if(!linkedGoogle)return;
      const email=linkedGoogle.email||'';
      const summary=host.querySelector('[data-settings-view="account"] small');
      if(summary)summary.textContent=`${t('구글 계정 연결됨','Google linked')}${email?' · '+email:''}`;
      const stateLabel=host.querySelector('.captain-account-state b');
      if(stateLabel)stateLabel.textContent=t('구글 계정으로 연결됨','Linked with Google');
      const googleRow=host.querySelector('[data-settings-view="google"] small');
      if(googleRow)googleRow.textContent=`${t('연결됨','Linked')}${email?' · '+email:''}`;
    };
    async function refreshAccountState(){
      if(linkedGoogle===undefined){
        try{const info=await window.cloudAccount?.info();linkedGoogle=(info?.identities||[]).find(item=>item.provider==='google')||null;}
        catch(_){linkedGoogle=null;}
      }
      applyAccountState();
    }
    // 설정 행: 아이콘 · 제목/설명 · (현재 값 칩) · 화살표. 설명(small)은 계정 상태 갱신 코드가 직접 바꾼다.
    const emblem={guest:'GUEST',google:'G'};
    const row=(view,name,description,symbol=view,value='')=>`<button type="button" class="cs-row" data-settings-view="${view}"><i class="cs-row-icon${emblem[view]?' cs-row-emblem':''}">${emblem[view]||icon(symbol)}</i><span class="cs-row-copy"><b>${name}</b><small>${description}</small></span>${value?`<span class="cs-row-value">${value}</span>`:''}<em aria-hidden="true">›</em></button>`;
    const chip=(text,off=false)=>`<span class="cs-chip${off?' is-off':''}">${text}</span>`;
    const group=(code,label,body)=>`<section class="cs-group"><h3><span>${code}</span>${label}</h3><div class="cs-list">${body}</div></section>`;
    const kickers={settings:'COMMAND SYSTEM · PREFERENCES',sound:'PREFERENCES · AUDIO',account:'PREFERENCES · ACCOUNT',language:'PREFERENCES · LANGUAGE',coupon:'PREFERENCES · REWARD CODE',info:'PREFERENCES · SYSTEM',privacy:'SYSTEM · DOCUMENT',terms:'SYSTEM · DOCUMENT',google:'ACCOUNT · GOOGLE',apple:'ACCOUNT · APPLE',guest:'ACCOUNT · GUEST',delete:'ACCOUNT · DANGER ZONE'};
    const status=message=>{const node=host.querySelector('.captain-setting-status');if(node)node.textContent=message;};
    const save=patch=>{const persisted=api.update(patch);if(!persisted)status(t('이번 실행에 적용했습니다. 기기 저장 공간을 사용할 수 없습니다.','Applied for this session. Device storage is unavailable.'));return persisted;};
    function mount(view='settings'){
      const state=api.get();
      const titles={settings:t('설정','Settings'),sound:t('소리','Sound'),account:t('계정연동','Account linking'),language:t('언어선택','Language'),info:t('정보','Information'),privacy:t('개인정보 처리방침','Privacy policy'),terms:t('서비스 이용약관','Terms of service'),google:'Google',apple:'Apple',guest:t('게스트 계정','Guest account'),delete:t('계정 삭제','Delete account'),coupon:t('쿠폰 입력','Redeem coupon'),blocked:t('차단 목록','Blocked list')};
      let content='';
      if(view==='settings'){
        const audioChips=['music','effects'].map(key=>chip(`${key==='music'?'BGM':'SFX'} ${state[key].enabled?Math.round(state[key].volume*100):'OFF'}`,!state[key].enabled)).join('');
        const [buildStage,buildDate]=String(api.version).split('·').map(part=>part.trim());
        content=`<div class="cs-status" data-linked="guest"><div class="cs-status-link"><span class="cs-dot" aria-hidden="true"></span><span><small>COMMANDER LINK</small><b data-cs-link>${t('게스트 플레이','Guest play')}</b></span></div><div class="cs-status-build"><small>${buildDate?buildStage:'BUILD'}</small><b>${buildDate||buildStage}</b></div></div>`
          +group('ENVIRONMENT',t('작전 환경','Environment'),row('sound',titles.sound,t('배경음악 · 효과음 · 음량','Music · effects · volume'),'effects',audioChips)+row('language',titles.language,t('설정 메뉴 표시 언어','Settings menu language'),'language',chip(state.language==='ko'?'KO':'EN')))
          +group('ACCOUNT',t('계정','Account'),row('account',titles.account,t('현재 기기 · 게스트 플레이','This device · Guest play'),'account',chip('GUEST'))+row('coupon',titles.coupon,t('이벤트·운영 보상 코드 입력','Redeem event and reward codes'),'coupon')+row('blocked',titles.blocked,t('차단한 함장·연합 관리','Manage blocked captains and unions'),'shield',chip(String(window.Moderation?.count?.()||0))))
          +group('SUPPORT',t('정보','Support'),row('info',titles.info,t('플레이어 ID · 버전 · 정책 및 약관','Player ID · Version · Policies'),'info'));
      }else if(view==='sound'){
        const channelCard=(key,label,code,symbol)=>{const on=state[key].enabled,volume=Math.round(state[key].volume*100);return `<div class="cs-channel" data-channel="${key}" data-on="${on}"><div class="cs-channel-head"><i class="cs-row-icon">${icon(symbol)}</i><span><small>${code}</small><b>${label}</b></span><label class="captain-audio-toggle" aria-label="${label} ${t('켜기 또는 끄기','on or off')}"><input type="checkbox" role="switch" data-audio-enabled="${key}" ${on?'checked':''}/><i aria-hidden="true"></i><b data-audio-state="${key}">${on?'ON':'OFF'}</b></label></div><div class="cs-volume"><input type="range" class="cs-range" min="0" max="100" step="5" value="${volume}" style="--fill:${volume}%" data-audio-volume="${key}" aria-label="${label} ${t('음량','volume')}"/><output data-audio-volume-out="${key}">${volume}</output></div></div>`;};
        content=`<div class="cs-channels">${channelCard('music',t('배경음악','Background music'),'BGM','music')}${channelCard('effects',t('효과음','Sound effects'),'SFX','effects')}</div><button type="button" class="cs-ghost" data-preview-sound>${icon('effects')}<span>${t('효과음 미리 듣기','Preview sound effect')}</span></button>`;
      }else if(view==='account'){
        content=`<div class="captain-account-state cs-link-card"><span class="cs-dot" aria-hidden="true"></span><span><small>CURRENT LINK</small><b>${t('게스트로 플레이 중','Playing as guest')}</b></span></div><p class="captain-setting-note">${t('진행 정보는 이 브라우저에 저장되고 서버에도 자동으로 백업됩니다. 구글 계정을 연결하면 기기를 바꿔도 이어서 플레이할 수 있습니다. Apple 연동은 준비 중입니다.','Progress is saved in this browser and backed up to the server automatically. Link a Google account to continue on another device. Apple linking is coming soon.')}</p>${group('SIGN-IN',t('계정 방식','Sign-in method'),['google','apple','guest'].map(provider=>row(provider,titles[provider],state.accountProvider===provider?t('선택한 계정 방식','Preferred method'):t('계정 방식 보기','View sign-in method'),'account')).join(''))}<button type="button" class="captain-danger-link" data-settings-view="delete">${t('계정 삭제','Delete account')}</button>`;
      }else if(view==='delete'){
        const word=t('삭제','DELETE');
        content=`<div class="captain-setting-hero captain-danger-hero"><i>${icon('info')}</i><span>${titles.delete}</span></div><ul class="captain-delete-list"><li>${t('이 계정의 게임 진행 정보(함선, 재화, 클리어 기록 등)가 서버와 이 기기에서 모두 삭제됩니다.','All progress (ships, resources, clear records, etc.) will be deleted from the server and this device.')}</li><li>${t('연결된 구글 계정 정보도 함께 삭제되며, 삭제한 계정은 되돌릴 수 없습니다.','Any linked Google account data is removed too. A deleted account cannot be restored.')}</li><li>${t('삭제 뒤에는 새 게스트 계정으로 처음부터 시작합니다.','Afterwards you will start over with a new guest account.')}</li></ul><label class="captain-delete-label" for="captain-delete-confirm">${t(`계속하려면 아래에 "${word}"를 입력하세요.`,`To continue, type "${word}" below.`)}</label><input id="captain-delete-confirm" class="captain-delete-input" autocomplete="off" autocapitalize="off" spellcheck="false"/><button type="button" class="captain-danger-button" data-delete-confirm disabled>${t('계정 삭제하기','Delete my account')}</button>`;
      }else if(view==='google'){
        content=`<div class="captain-setting-hero"><i>${icon('account')}</i><span>Google</span></div><div class="captain-google-slot" data-google-slot><p class="captain-setting-note">${t('불러오는 중...','Loading...')}</p></div>`;
      }else if(['google','apple','guest'].includes(view)){
        content=`<div class="captain-setting-hero"><i>${icon('account')}</i><span>${titles[view]}</span></div><p class="captain-setting-note">${view==='guest'?t('현재 기기에 진행 정보를 저장합니다. 브라우저 데이터를 삭제하면 진행 정보를 잃을 수 있습니다.','Progress is stored on this device. Clearing browser data can remove your progress.'):t(`${titles[view]} 계정연동은 아직 제공되지 않습니다. 이 선택은 선호 방식만 저장하며 로그인이나 클라우드 저장을 수행하지 않습니다.`,`${titles[view]} linking is not available yet. This saves your preference only; it does not sign you in or enable cloud saves.`)}</p><button type="button" class="captain-save" data-account-choice="${view}">${t('이 계정 방식 선택','Choose this method')}</button>`;
      }else if(view==='language'){
        content=`<div class="cs-langs" role="radiogroup" aria-label="${titles.language}">${[['ko','한국어','KOREAN','KO'],['en','English','ENGLISH','EN']].map(([code,label,subtitle,mark])=>`<label class="cs-lang"><input type="radio" name="captain-language" value="${code}" ${state.language===code?'checked':''}/><span class="cs-lang-mark">${mark}</span><span class="cs-lang-copy"><b>${label}</b><small>${subtitle}</small></span><span class="cs-check" aria-hidden="true"></span></label>`).join('')}</div><p class="captain-setting-note">${t('설정 메뉴 언어가 즉시 변경됩니다. 현재 게임 본문은 한국어로 제공됩니다.','The settings menu language changes immediately. Game content is currently available in Korean.')}</p>`;
      }else if(view==='coupon'){
        content=`<div class="cs-ticket"><div class="cs-ticket-top"><i class="cs-row-icon">${icon('coupon')}</i><span><small>REWARD CODE</small><b>${t('보상 쿠폰','Reward coupon')}</b></span></div><p>${t('이벤트나 운영팀에서 받은 코드를 입력하세요.','Enter a code from an event or the operations team.')}</p><div class="cs-ticket-cut" aria-hidden="true"></div><label class="cs-field-label" for="captain-coupon-code">${t('쿠폰 코드','Coupon code')}</label><input id="captain-coupon-code" class="cs-code-input" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="32" placeholder="${t('코드 입력','Enter code')}"/><button type="button" class="captain-save cs-redeem" data-coupon-redeem>${t('보상 받기','Redeem')}</button></div><ul class="cs-hints"><li>${t('코드마다 한 계정에서 한 번만 사용할 수 있습니다.','Each code can be used once per account.')}</li><li>${t('대소문자와 띄어쓰기는 구분하지 않습니다.','Letter case and spaces are ignored.')}</li><li>${t('보상은 우편함으로 도착합니다. 우편함에서 수령하세요.','Rewards arrive in your mailbox. Collect them there.')}</li></ul>`;
      }else if(view==='blocked'){
        content=`<p class="captain-setting-note">${t('차단한 함장과 연합의 이름·공지는 내 화면에서 가려집니다. 차단을 풀면 다시 보입니다.','Names and notices of blocked captains and unions are hidden on your screen.')}</p>${window.Moderation?window.Moderation.listMarkup():''}`;
      }else if(view==='info'){
        const accountId=window.cloudSync?.status?.().guestId||'';
        const record=(id,label,value,copyAttr,hint)=>`<div class="cs-record"><label for="${id}">${label}</label><div class="cs-record-field"><input id="${id}" readonly value="${value}"/><button type="button" ${copyAttr}>${icon('copy')}<span>${t('복사','Copy')}</span></button></div><small>${hint}</small></div>`;
        const playerRecord=record('captain-player-id',t('플레이어 ID','Player ID'),api.playerId,'data-copy-player',t('현재 브라우저에서 생성된 기기 ID입니다.','A local player ID generated in this browser.'));
        const accountRecord=accountId?record('captain-account-id',t('계정 번호','Account number'),accountId,'data-copy-account',t('계정 삭제를 이메일로 요청할 때 이 번호가 필요합니다. 다른 사람에게 알리지 마세요.','You need this number to request account deletion by email. Do not share it.')):'';
        const docs=row('privacy',titles.privacy,t('문서 열기 · 시행 2026.10.31','Open document · effective 2026-10-31'),'shield')+row('terms',titles.terms,t('문서 열기 · 시행 2026.10.31','Open document · effective 2026-10-31'),'doc');
        content=`<div class="cs-records">${playerRecord}${accountRecord}</div><div class="cs-version"><span>${t('버전','Version')}</span><b>${api.version}</b></div>${group('DOCUMENTS',t('정책 및 약관','Policies'),docs)}`;
      }else{
        const page=view==='privacy'?'privacy.html':'terms.html';
        content=`<div class="captain-setting-hero"><i>${icon('info')}</i><span>${titles[view]}</span></div><p class="captain-setting-note">${t('시행일 2026년 10월 31일. 문서는 새 창에서 열립니다.','Effective October 31, 2026. The document opens in a new tab.')}</p><a class="captain-save captain-doc-link" href="${page}" target="_blank" rel="noopener">${t('문서 열기','Open document')}</a>`;
      }
      const goBack=()=>{if(viewStack.length>1){viewStack.pop();mount(viewStack[viewStack.length-1]);}else onBack();};
      host.dataset.settingsActive='true';
      // 머리말: 하위 화면에서는 왼쪽에 뒤로(‹), 오른쪽 ×는 설정 전체를 닫고 함장 프로필로 돌아간다.
      const backButton=viewStack.length>1?`<button type="button" class="cs-back" data-cs-back aria-label="${t('뒤로','Back')}">${icon('back')}</button>`:'';
      host.innerHTML=`<section class="captain-select-dialog captain-settings-dialog" data-cs-view="${view}" role="dialog" aria-modal="true" aria-labelledby="captain-select-title"><header>${backButton}<div class="cs-head"><small>${kickers[view]||kickers.settings}</small><h2 id="captain-select-title">${titles[view]}</h2></div><button type="button" data-captain-close aria-label="${t('닫기','Close')}">×</button></header><div class="cs-body">${content}</div><p class="captain-setting-status" role="status" aria-live="polite"></p></section>`;
      host.querySelectorAll('[data-settings-view]').forEach(button=>button.onclick=()=>{viewStack.push(button.dataset.settingsView);mount(button.dataset.settingsView);});
      if(view==='blocked')window.Moderation?.bindList(host,()=>mount('blocked'));
      host.querySelector('[data-cs-back]')?.addEventListener('click',event=>{event.stopPropagation();goBack();});
      host.querySelector('[data-captain-close]').onclick=event=>{event.stopPropagation();viewStack.length=1;onBack();};
      host.querySelectorAll('[data-audio-enabled]').forEach(input=>input.addEventListener('change',event=>{
        const key=event.currentTarget.dataset.audioEnabled;
        save({[key]:{enabled:event.target.checked}});
        host.querySelector(`[data-audio-state="${key}"]`).textContent=event.target.checked?'ON':'OFF';
        const card=host.querySelector(`.cs-channel[data-channel="${key}"]`);if(card)card.dataset.on=String(event.target.checked);
      }));
      // 음량: 끌면 바로 적용하고 숫자·채움 막대를 갱신한다(5% 단위).
      host.querySelectorAll('[data-audio-volume]').forEach(range=>range.addEventListener('input',()=>{
        const key=range.dataset.audioVolume,value=Math.max(0,Math.min(100,Number(range.value)||0));
        range.style.setProperty('--fill',`${value}%`);
        const out=host.querySelector(`[data-audio-volume-out="${key}"]`);if(out)out.textContent=value;
        save({[key]:{volume:value/100}});
      }));
      host.querySelector('#captain-coupon-code')?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();host.querySelector('[data-coupon-redeem]')?.click();}});
      host.querySelector('[data-preview-sound]')?.addEventListener('click',()=>{
        const sound=window.createGameAudio('sound/ui_button_click.ogg');sound.volume=.24;sound.play().catch(()=>status(t('소리를 재생할 수 없습니다.','Unable to play sound.')));
      });
      host.querySelector('[data-account-choice]')?.addEventListener('click',event=>{
        if(save({accountProvider:event.currentTarget.dataset.accountChoice}))status(t('계정 방식을 저장했습니다. 현재 로그인 상태는 게스트입니다.','Preference saved. You are still playing as a guest.'));
      });
      host.querySelectorAll('[name="captain-language"]').forEach(input=>input.addEventListener('change',()=>{
        const persisted=save({language:input.value});mount('language');host.querySelector('[name="captain-language"]:checked')?.focus();
        if(!persisted)status(t('이번 실행에만 적용되었습니다.','Applied for this session only.'));
      }));
      // 쿠폰은 서버가 코드·기한·한도·계정당 1회를 확인한다. 보상은 우편함으로 도착한다.
      host.querySelector('[data-coupon-redeem]')?.addEventListener('click',async event=>{
        const button=event.currentTarget,input=host.querySelector('#captain-coupon-code'),code=String(input?.value||'').trim();
        if(!code){status(t('코드를 입력해 주세요.','Please enter a code.'));return;}
        if(!window.cloudSync?.api){status(t('서버에 연결할 수 없어 지금은 쿠폰을 사용할 수 없습니다.','Cannot reach the server, so coupons are unavailable right now.'));return;}
        button.disabled=true;status(t('확인하는 중...','Checking...'));
        try{
          const response=await window.cloudSync.api('/coupon',{method:'POST',body:JSON.stringify({code})});
          const data=await response.json().catch(()=>({}));
          if(response.ok&&data.status==='ok'){
            if(input)input.value='';
            status(t('쿠폰이 적용되었습니다. 우편함에서 보급품을 받으세요.','Coupon redeemed. Collect the supplies from your mailbox.'));
            window.notice?.(t('쿠폰 보상이 우편함에 도착했습니다.','Coupon reward sent to your mailbox.'));
            window.cloudSync.checkGrants?.();
          }else{
            const known={invalid:t('올바르지 않은 코드입니다.','Invalid code.'),used:t('이미 사용한 코드입니다.','This code has already been used.'),expired:t('사용 기간이 지난 코드입니다.','This code has expired.'),'not-started':t('아직 사용할 수 없는 코드입니다.','This code is not active yet.'),exhausted:t('준비된 수량이 모두 소진된 코드입니다.','This code has run out.'),'google-required':t('구글 계정을 연동한 뒤 사용할 수 있는 코드입니다.','Link a Google account to use this code.'),'rate-limited':t('시도가 너무 많습니다. 잠시 뒤 다시 입력해 주세요.','Too many attempts. Please try again later.'),unavailable:t('지금은 쿠폰을 사용할 수 없습니다. 잠시 뒤 다시 시도해 주세요.','Coupons are unavailable right now. Please try again later.')};
            status(known[data.error]||t('사용할 수 없는 코드입니다.','This code cannot be used.'));
          }
        }catch{status(t('서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.','Could not reach the server. Please try again later.'));}
        finally{button.disabled=false;}
      });
      host.querySelector('[data-copy-account]')?.addEventListener('click',async()=>{
        const input=host.querySelector('#captain-account-id');
        try{await navigator.clipboard.writeText(input.value);status(t('계정 번호를 복사했습니다.','Account number copied.'));}
        catch{input.focus();input.select();status(t('선택된 번호를 복사해주세요.','Copy the selected number.'));}
      });
      host.querySelector('[data-copy-player]')?.addEventListener('click',async()=>{
        try{await navigator.clipboard.writeText(api.playerId);status(t('플레이어 ID를 복사했습니다.','Player ID copied.'));}
        catch{const input=host.querySelector('#captain-player-id');if(input){input.focus();input.select();status(t('선택된 ID를 복사해주세요.','Copy the selected ID.'));}}
      });
      if(view==='delete')setupDelete();
      if(view==='google')setupGoogle();
      else if(view==='settings'||view==='account'){applyAccountState();refreshAccountState();}
      host.querySelector('[data-captain-close]').focus();
    }
    // 계정 삭제: 확인 글자를 입력해야 버튼이 켜지고, 서버 삭제가 성공한 뒤에만 기기 데이터를 지우고 화면을 새로 불러온다.
    function setupDelete(){
      const input=host.querySelector('#captain-delete-confirm'),button=host.querySelector('[data-delete-confirm]');
      if(!input||!button)return;
      const word=t('삭제','DELETE');
      input.addEventListener('input',()=>{button.disabled=input.value.trim()!==word;});
      button.addEventListener('click',async()=>{
        if(input.value.trim()!==word)return;
        button.disabled=true;input.disabled=true;
        status(t('삭제하는 중입니다...','Deleting...'));
        const account=window.cloudAccount;
        const result=account?await account.deleteAccount():{status:'error'};
        if(result.status==='deleted'){
          status(t('계정을 삭제했습니다. 잠시 뒤 처음 화면으로 돌아갑니다.','Account deleted. Returning to the start screen.'));
          setTimeout(()=>(window.gameReload||(()=>location.reload()))(),900);
        }else{
          input.disabled=false;button.disabled=false;
          status(result.httpStatus===429?t('요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.','Too many requests. Please try again later.'):t('삭제하지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.','Could not delete. Check your network and try again.'));
        }
      });
    }
    // 구글 연동: 버튼(GIS)이 준 토큰을 서버로 보내 지금 게스트 계정에 연결한다. 이미 다른 계정에 연결된 구글 계정이면 전환할지 묻는다.
    async function setupGoogle(){
      const slot=host.querySelector('[data-google-slot]');
      if(!slot)return;
      const note=text=>`<p class="captain-setting-note">${text}</p>`;
      const account=window.cloudAccount;
      if(!account){slot.innerHTML=note(t('이 환경에서는 계정 연동을 사용할 수 없습니다.','Account linking is unavailable here.'));return;}
      const [cfg,info]=await Promise.all([account.config(),account.info()]);
      if(!host.contains(slot))return;
      const linked=(info.identities||[]).find(item=>item.provider==='google');
      if(linked){
        slot.innerHTML=`<div class="captain-account-state"><span class="captain-status-dot"></span><b>${t('구글 계정 연결됨','Google account linked')}</b></div>${note(`${linked.email} · ${t('진행 정보가 이 계정에 자동으로 백업됩니다. 다른 기기에서 같은 구글 계정으로 연결하면 이어서 플레이할 수 있습니다.','Your progress is backed up to this account. Link the same Google account on another device to continue.')}`)}`;
        return;
      }
      if(!cfg.googleClientId){slot.innerHTML=note(t('구글 계정 연동은 준비 중입니다.','Google linking is coming soon.'));return;}
      slot.innerHTML=note(t('구글 계정을 연결하면 기기를 바꾸거나 브라우저 데이터를 지워도 진행 정보를 되찾을 수 있습니다.','Link a Google account to recover your progress after switching devices or clearing browser data.'))+'<div class="captain-google-button" data-google-button></div>';
      const onCredential=async credential=>{
        status(t('확인하는 중입니다...','Checking...'));
        const result=await account.link(credential);
        if(result.status==='linked'||result.status==='already'){linkedGoogle=undefined;mount('google');status(t('구글 계정을 연결했습니다.','Google account linked.'));return;}
        if(result.status==='exists'){
          slot.innerHTML=note(`${result.email||''} · ${t('이 구글 계정에는 이미 저장된 진행 정보가 있습니다. 전환하면 이 기기의 현재 진행 정보는 저장된 정보로 대체됩니다.','This Google account already has saved progress. Switching replaces the progress on this device with the saved progress.')}`)+`<div class="captain-google-choices"><button type="button" class="captain-save" data-google-switch>${t('저장된 계정으로 전환','Switch to saved account')}</button><button type="button" data-google-cancel>${t('취소','Cancel')}</button></div>`;
          slot.querySelector('[data-google-cancel]').onclick=()=>mount('google');
          slot.querySelector('[data-google-switch]').onclick=async()=>{
            status(t('전환하는 중입니다...','Switching...'));
            const done=await account.switchTo(credential);
            if(done.status==='switched')(window.gameReload||(()=>location.reload()))();
            else status(t('전환하지 못했습니다. 잠시 뒤 다시 시도해 주세요.','Could not switch. Please try again later.'));
          };
          return;
        }
        status(result.httpStatus===429?t('요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.','Too many requests. Please try again later.'):t('연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.','Could not link. Please try again later.'));
      };
      try{
        const google=await account.loadGsi();
        google.accounts.id.initialize({client_id:cfg.googleClientId,callback:response=>onCredential(response.credential)});
        google.accounts.id.renderButton(slot.querySelector('[data-google-button]'),{theme:'outline',size:'large',text:'continue_with',shape:'pill',locale:api.get().language==='en'?'en':'ko'});
      }catch(error){status(t('구글 로그인 도구를 불러오지 못했습니다. 네트워크를 확인해 주세요.','Could not load Google sign-in. Check your network.'));}
    }
    mount();
  };
})();
