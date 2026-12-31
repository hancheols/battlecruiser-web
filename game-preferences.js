(() => {
  'use strict';
  const KEY='starfleet-preferences-v1', ID_KEY='starfleet-player-id-v1';
  const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}};
  const clamp=value=>Math.min(1,Math.max(0,Number(value)||0));
  const saved=read(KEY)||{};
  const channel=(value,volume)=>({enabled:value?.enabled!==false,volume:Number.isFinite(value?.volume)?clamp(value.volume):volume});
  let state={music:channel(saved.music,.65),effects:channel(saved.effects,1),language:saved.language==='en'?'en':'ko',accountProvider:['guest','google','apple'].includes(saved.accountProvider)?saved.accountProvider:'guest'};
  let playerId=read(ID_KEY);
  if(typeof playerId!=='string'||!/^SF-[A-F0-9-]{32,36}$/.test(playerId)){
    playerId='SF-'+(crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('')).toUpperCase();
    try{localStorage.setItem(ID_KEY,JSON.stringify(playerId));}catch{}
  }
  const volumeProperty=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'volume');
  const mutedProperty=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'muted');
  const voices=new Set();
  const register=(audio,group,initialVolume=1,initialMuted=false)=>{
    let baseVolume=initialVolume,baseMuted=initialMuted;
    const apply=()=>{
      const preference=state[group];
      volumeProperty.set.call(audio,baseVolume*preference.volume);
      mutedProperty.set.call(audio,baseMuted||!preference.enabled);
    };
    // Engine reads/writes retain the original per-sound mix and priority ducking.
    Object.defineProperties(audio,{
      volume:{configurable:true,get:()=>baseVolume,set:value=>{baseVolume=clamp(value);apply();}},
      muted:{configurable:true,get:()=>baseMuted,set:value=>{baseMuted=Boolean(value);apply();}}
    });
    const clone=audio.cloneNode.bind(audio);
    audio.cloneNode=deep=>register(clone(deep),group,baseVolume,baseMuted);
    audio.applyGameVolume=apply;
    voices.add(new WeakRef(audio));apply();
    return audio;
  };
  window.createGameAudio=(source,group='effects')=>register(new Audio(source),group==='music'?'music':'effects');
  window.gamePreferences={
    playerId,version:'개발 프로토타입 · 2026.10.03',
    get:()=>JSON.parse(JSON.stringify(state)),
    update(patch){
      if(patch.music)state.music=channel({...state.music,...patch.music},.65);
      if(patch.effects)state.effects=channel({...state.effects,...patch.effects},1);
      if(['ko','en'].includes(patch.language))state.language=patch.language;
      if(['guest','google','apple'].includes(patch.accountProvider))state.accountProvider=patch.accountProvider;
      let persisted=true;
      try{localStorage.setItem(KEY,JSON.stringify(state));}catch{persisted=false;}
      for(const ref of voices){const audio=ref.deref();if(audio)audio.applyGameVolume();else voices.delete(ref);}
      window.dispatchEvent(new CustomEvent('game-preferences-changed',{detail:this.get()}));
      return persisted;
    }
  };
  const music=window.createGameAudio('sound/battlecruiser_mainBGM.mp3','music');
  music.preload='none';music.loop=true;music.volume=.35;
  const battleMusic=window.createGameAudio('sound/battle_bgm.mp3','music');
  battleMusic.preload='auto';battleMusic.loop=true;battleMusic.volume=.42;
  const battleBossMusic=window.createGameAudio('sound/battle_boss_bgm.mp3','music');
  battleBossMusic.preload='auto';battleBossMusic.loop=true;battleBossMusic.volume=.48;
  // 챕터별 관문 전투 음악(12/31 PD 선정, Pixabay). 챕터 2 마젠타 · 3 케플러 · 5 넵튠(마지막)은 전용 곡, 4 타파오는 공통 곡.
  // 1/1 PD 지시: 1챕터 태양계(화성·타이탄·오르트구름)는 기존 전투 음악 그대로.
  // 현상수배·광산 토벌·아레나는 기존 전투 음악, 보스 등장 때는 기존 보스 음악 그대로. 음량은 기존 전투 음악과 크기를 맞춘 값.
  const CHAPTER_MUSIC={2:['sound/battle_bgm_magenta.mp3',.7],3:['sound/battle_bgm_kepler.mp3',1],5:['sound/battle_bgm_neptune.mp3',.46],common:['sound/battle_bgm_chapter.mp3',.76]};
  const chapterTracks={};
  const chapterTrack=chapter=>{
    if(!chapter||chapter===1)return null;
    const key=CHAPTER_MUSIC[chapter]?chapter:'common';
    if(!chapterTracks[key]){const [src,volume]=CHAPTER_MUSIC[key];const track=window.createGameAudio(src,'music');track.preload='auto';track.loop=true;track.volume=volume;chapterTracks[key]=track;}
    return chapterTracks[key];
  };
  let unlocked=false;
  let bossBattleMusic=false;
  let battleChapter=0;
  const syncMusic=()=>{
    const battleScreen=document.querySelector('.screen.active')?.id==='battle';
    const selectedMusic=battleScreen?(bossBattleMusic?battleBossMusic:(chapterTrack(battleChapter)||battleMusic)):music;
    [music,battleMusic,battleBossMusic,...Object.values(chapterTracks)].forEach(track=>{if(track!==selectedMusic)track.pause();});
    if(!unlocked||window.__introActive||window.__endingActive||document.hidden||!state.music.enabled||state.music.volume===0){selectedMusic.pause();return;}
    selectedMusic.play().catch(()=>{});
  };
  window.setBattleBossMusic=enabled=>{bossBattleMusic=Boolean(enabled);syncMusic();};
  // 전투 엔진이 전투를 준비할 때 챕터 번호를 알려 준다(0 이면 챕터 곡 없이 기존 전투 음악).
  window.setBattleChapterMusic=chapter=>{const next=Number(chapter)||0;if(next===battleChapter)return;battleChapter=next;const track=chapterTrack(next);if(track)track.currentTime=0;syncMusic();};
  const unlock=()=>{unlocked=true;syncMusic();};
  document.addEventListener('pointerdown',unlock,{once:true});
  document.addEventListener('keydown',unlock,{once:true});
  document.addEventListener('visibilitychange',syncMusic);
  window.addEventListener('game-preferences-changed',syncMusic);
  window.addEventListener('game-screen-changed',syncMusic);
  window.addEventListener('intro-finished',syncMusic);
  window.addEventListener('ending-state',syncMusic);
})();
