// ========================================
// 주파수 스캔 시 방송 혼합 효과
// ========================================
let scanAudios = [];
let scanInterval = null;
let lastTunedFreq = null;
let originalVolume = 1;
let isDirectTuning = false;
let isScanningActive = false;
let audioContext = null;

function startScan(currentFreq) {
  if (isDirectTuning || isChanging) return;
  isScanningActive = true;

  if (lastTunedFreq && Math.abs(currentFreq - lastTunedFreq) >= 2 && !audio.paused) {
    const fadeOutInterval = setInterval(() => {
      if (audio.volume > 0.05) {
        audio.volume = Math.max(0, audio.volume - 0.15);
      } else {
        audio.pause();
        audio.volume = originalVolume;
        clearInterval(fadeOutInterval);
      }
    }, 30);
  }

  stopScan();

  const flat = channels.flatMap(g => g.list);
  const nearbyStations = flat.filter(ch => Math.abs(ch.freq - currentFreq) <= 2);
  const isIOSDevice = /iPhone|iPad|iPod/i.test(navigator.userAgent);

  if (isIOSDevice) {
    const nearestStation = nearbyStations.reduce((a, b) =>
      Math.abs(b.freq - currentFreq) < Math.abs(a.freq - currentFreq) ? b : a
    , {freq: 0});
    const distanceToNearest = Math.abs(nearestStation.freq - currentFreq);

    if (distanceToNearest <= 1.5 && nearestStation.url) {
      const tempAudio = new Audio(nearestStation.url);
      const volume = Math.max(0, 1 - (distanceToNearest / 1.5));
      tempAudio.volume = volume * 0.25;
      tempAudio.play().catch(() => {});
      scanAudios.push(tempAudio);
    }
    noiseGain.gain.value = Math.min(0.3, distanceToNearest * 0.12);
  } else {
    nearbyStations.forEach(station => {
      const distance = Math.abs(station.freq - currentFreq);
      const volume = Math.max(0, 1 - (distance / 2));
      if (volume > 0.1) {
        const tempAudio = new Audio(station.url);
        tempAudio.volume = volume * 0.4;
        tempAudio.play().catch(() => {});
        scanAudios.push(tempAudio);
      }
    });

    const nearestStation = nearbyStations.reduce((a, b) =>
      Math.abs(b.freq - currentFreq) < Math.abs(a.freq - currentFreq) ? b : a
    , {freq: 0});
    const distanceToNearest = Math.abs(nearestStation.freq - currentFreq);
    noiseGain.gain.value = Math.min(0.2, distanceToNearest * 0.08);
  }
}

function stopScan() {
  console.log('스캔 중지 - 임시 오디오:', scanAudios.length);
  scanAudios.forEach((audio, index) => {
    try {
      audio.pause();
      audio.currentTime = 0;
      audio.src = '';
      audio.load();
    } catch (e) {
      console.log(`임시 오디오 ${index} 정리 오류:`, e);
    }
  });
  scanAudios = [];
  isScanningActive = false;
  noiseGain.gain.value = 0;
}

// ========================================
// 상수 및 전역 변수
// ========================================
const MIN = 87.5, MAX = 108;
const audio = new Audio();
const ctx = new (window.AudioContext || window.webkitAudioContext)();
const noiseGain = ctx.createGain();
noiseGain.gain.value = 0;

let power = false;
let activeGroup = null;
let currentSchedule = null;
let inputTimer = null;
let isChanging = false;
let lastTouchX = null;
let isTouching = false;
let lastTouchEnd = 0;

// 볼륨/뮤트 상태
let fadeTimer = null;
let currentVolume = 1;   // 0~1 (상대 볼륨)
let lastVolumeBeforeMute = 1;
let isMuted = false;

function clearFade() {
  if (fadeTimer) {
    clearInterval(fadeTimer);
    fadeTimer = null;
  }
}

function setVolumeInstant(volume) {
  clearFade();
  audio.volume = Math.max(0, Math.min(1, volume));
}

function fadeToVolume(targetVolume = originalVolume, duration = 800) {
  clearFade();
  targetVolume = Math.max(0, Math.min(1, targetVolume));
  const startVolume = audio.volume;
  const diff = targetVolume - startVolume;
  if (diff === 0) return;
  const steps = 20;
  const stepTime = duration / steps;
  let currentStep = 0;
  fadeTimer = setInterval(() => {
    currentStep++;
    const ratio = currentStep / steps;
    const v = startVolume + diff * ratio;
    audio.volume = Math.max(0, Math.min(1, v));
    if (currentStep >= steps || audio.paused) {
      audio.volume = targetVolume;
      clearFade();
    }
  }, stepTime);
}

function fadeIn(targetVolume = originalVolume, duration = 800) {
  setVolumeInstant(0);
  fadeToVolume(targetVolume, duration);
}

function fadeOut(duration = 500) {
  fadeToVolume(0, duration);
}

// DOM 요소
const range = document.getElementById('freqRange');
const needle = document.getElementById('needle');
const freqText = document.getElementById('freqText');
const stationText = document.getElementById('stationText');
const nowProgram = document.getElementById('nowProgram');
const stereo = document.getElementById('stereoLamp');
const powerBtn = document.getElementById('powerBtn');
const tabs = document.getElementById('tabs');
const channelList = document.getElementById('channelList');
const scale = document.getElementById('scale');
const muteBtn = document.getElementById('muteBtn');

// ========================================
// MUTE 버튼
// ========================================
function updateMuteUI() {
  if (isMuted) {
    muteBtn.classList.add(
      'bg-red-500',
      'shadow',
      'shadow-red-500/80'
    );
    muteBtn.classList.remove(
      'bg-yellow-400/40'
    );
  } else {
    muteBtn.classList.remove(
      'bg-red-500',
      'shadow',
      'shadow-red-500/80'
    );
    muteBtn.classList.add(
      'bg-yellow-400/40'
    );
  }
}
muteBtn.addEventListener('click', () => {
  if (!power) return;
  if (!audio.src) return;

  if (isMuted) {
    isMuted = false;
    audio.muted = false;
    if (lastVolumeBeforeMute <= 0) lastVolumeBeforeMute = 1;
    audio.volume = currentVolume * originalVolume * lastVolumeBeforeMute;
  } else {
    isMuted = true;
    lastVolumeBeforeMute = audio.volume > 0 ? audio.volume / (originalVolume || 1) : currentVolume;
    audio.muted = true;
  }
  updateMuteUI();
});

// ========================================
// 채널 데이터
// ========================================
const channels = [
  {
    group: 'S B S',
    list: [
      {name: 'SBS 파워FM', freq: 107.7, url: 'https://radiolive.sbs.co.kr/powerpc/powerfm.stream/playlist.m3u8?token=eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJleHAiOjE3OTYwMzk2MTUsInBhdGgiOiIvcG93ZXJmbS5zdHJlYW0iLCJkdXJhdGlvbiI6LTEsInVubyI6IjAxZTc1ZjEyLTQ1ZTctNGI5Ny04YWU2LTg4YjYxZTEzMjJjZiIsImlhdCI6MTc5NTk5NjQxNX0.OKp29nQrcnTTD4_MeAOQvUmdv5bfgJZP50hsgpAjmBE', json: 'schedule/sbs-powerfm.json'},
      {name: 'SBS 러브FM', freq: 103.5, url: 'https://radiolive.sbs.co.kr/lovepc/lovefm.stream/playlist.m3u8?token=eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJleHAiOjE3OTYwNDM3ODUsInBhdGgiOiIvbG92ZWZtLnN0cmVhbSIsImR1cmF0aW9uIjotMSwidW5vIjoiZjIxZDZmN2YtODNmYS00MDcyLWE4YTAtZTE2ODQ4ZjFmNzg3IiwiaWF0IjoxNzk2MDAwNTg1fQ.Qfwa-6nQRECcShEDJ9MrvnchTaLSXR5kglQ9FfUNWwg', json: 'schedule/sbs-lovefm.json'},
      {name: 'SBS 고릴라디오M', freq: 88.5, url: 'https://radiolive.sbs.co.kr/sbsdmbpc/sbsdmb.stream/playlist.m3u8?token=eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJleHAiOjE3OTYwNzI1ODcsInBhdGgiOiIvc2JzZG1iLnN0cmVhbSIsImR1cmF0aW9uIjotMSwidW5vIjoiMzE2NzlkMGItZGViMS00N2FmLTk0NmItZjhiODk1NjczZmU5IiwiaWF0IjoxNzk2MDI5Mzg3fQ.Q_zEyb4EmNs063JxdbW1NXspSqsX7pdmmasv71uNOzU', json: 'schedule/sbs-gorillam.json'}
    ]
  },
  {
    group: 'M B C',
    list: [
      {name: 'MBC FM4U', freq: 91.9, url: 'https://minimw.imbc.com/dmfm/_definst_/mfm.stream/playlist.m3u8?_lsu_sa_=60316E18136130F4E04E058532E1B94AC5883265330C929E365043a9F6DD33D650a7839730628745A070301160bE611F061373CF75BA7A775E585E210D48D89E01D892D95973D612527624558E06B33EF3ABF643B00CE2894F110D542891E4146D319D15F63E1867845A1F81B393CADD', json: 'schedule/mbc-fm4u.json'},
      {name: 'MBC 표준FM', freq: 95.9, url: 'https://minisw.imbc.com/dsfm/_definst_/sfm.stream/playlist.m3u8?_lsu_sa_=6A315D1B23393694514FD5CC3251D64F85763CE5F80F72B13FF020aE9688372689a5F3E93172FA4570E53271BBbDE1D8010BAD936D54B7363B34A4E04FBF6FE6611EB6170D6FF78C014C9360BC8396397191095720B29875B43B69169E7370182BE32F3B39E9AAF11B1ACF8817D42152', json: 'schedule/mbc-standardfm.json'},
      {name: 'MBC 올댓뮤직', freq: 100.7, url: 'https://minicw.imbc.com/dchm/_definst_/chm.stream/playlist.m3u8?_lsu_sa_=6FE1F815839F39742E4945B83811304AF5A33875490712713F406Ba3462A323684a213803FC27C41D072348123bA3151CB565A5E5D7F35C16B2B8A23E81C0EDFF72AEE82CD61A800DCAC95997040A69D0E511B2A0A7A4C384D4A94D1C45569AD2E4494F3B21C7050D6DE0D3807942FCB', json: 'schedule/mbc-allthatmusic.json'}
    ]
  },
  {
    group: 'K B S',
    list: [
      {name: 'KBS CoolFM', freq: 89.1, url: 'https://2fm-ad.gscdn.kbs.co.kr/2fm_ad_192_1.m3u8?Policy=eyJTdGF0ZW1lbnQiOlt7IlJlc291cmNlIjoiaHR0cHM6Ly8yZm0tYWQuZ3NjZG4ua2JzLmNvLmtyLyoiLCJDb25kaXRpb24iOnsiRGF0ZUxlc3NUaGFuIjp7IkFXUzpFcG9jaFRpbWUiOjE3OTYxNzg3MDN9fX1dfQ__&Key-Pair-Id=APKAICDSGT3Y7IXGJ3TA&Signature=cD~Xk9nzqfgH7WJ~ZcrrLF7yrwDu75fAYkLlWUB6BOS6IwCuxf5rl8YVb9Xsk52XTRfD2tkuotx9xh3C8P-ihYp4zki~~uJUmYvY7WRJD8IuxjMxS-rxNnE1cKye-EwPOxjjipRzXZ5uN5n9ALreb7xfTavmxoWJL0~ZQz70UWKquzgQx~Rq6cGEEXSjP9-tOBQ1p6XCPlmGE6ROKmkz6zh-fN~23zTwlmigZ0XsuBzUwKUmluw4BK5qu8Yk3SQ3WCwxVHKuyL~~FpDfSIr~pXINHD8XLXEgJx5-Rb0EJSkiCm0Vyj10QA8WchbsTzviWIeWHypaY22j8bOF06x3~g__', json: 'schedule/kbs-coolfm.json'},     // ← 콤마 추가!
      {name: 'KBS HappyFM', freq: 106.1, url: 'https://2radio-ad.gscdn.kbs.co.kr/2radio_ad_192_1.m3u8?Policy=eyJTdGF0ZW1lbnQiOlt7IlJlc291cmNlIjoiaHR0cHM6Ly8ycmFkaW8tYWQuZ3NjZG4ua2JzLmNvLmtyLyoiLCJDb25kaXRpb24iOnsiRGF0ZUxlc3NUaGFuIjp7IkFXUzpFcG9jaFRpbWUiOjE3OTYxNzk3NjF9fX1dfQ__&Key-Pair-Id=APKAICDSGT3Y7IXGJ3TA&Signature=gm~fxUYk6ctLWn756BYlaVqo9xNmTcv9M8khsegiQRpj0v~xUgGZ5pYTNPQUTDiE9zITLjBylLEMAf-S2X-Z-YKx2--JqZdcnoszli0nfPkAyDP693xIB0IL3x6CRHMRF5168oFWSYEDwfIOI~xwtMjkMooL7aTiu5KQEnD25vbznNRQzic4NsL42pbcZkdTqhJPX3ELo7he1BrJYoanUQJsMrHJSVwrzmtKjtv82G62NsHL4GSlb5eKiOXiInGH4Z-L2lS2I7Fa5e7jKzOx2FeQsME4usvmHA0RkrplqTFIBFLEiYcE3KtzWygcyOQ0x3pXUjApu~sLs6mHxXDG2w__', json: 'schedule/kbs-happyfm.json'},
      {name: 'KBS ClassicFM', freq: 93.1, url: 'https://1fm.gscdn.kbs.co.kr/1fm_192_2.m3u8?Policy=eyJTdGF0ZW1lbnQiOlt7IlJlc291cmNlIjoiaHR0cHM6Ly8xZm0uZ3NjZG4ua2JzLmNvLmtyLyoiLCJDb25kaXRpb24iOnsiRGF0ZUxlc3NUaGFuIjp7IkFXUzpFcG9jaFRpbWUiOjE3OTYxNzE5NTZ9fX1dfQ__&Key-Pair-Id=APKAICDSGT3Y7IXGJ3TA&Signature=UnlFyPOrRalxAl3ElfINDEovHmwQe8tP8P9Rl-sWYsL7qitnX9s2IZaZSgKIlokvNMW98n-Sqbs42KRYBtzrXhfKL9ezewHl0rWcoV9fgRNHMvkA6HiUY6SvnHSW0y2yCwASWtZiiFx0tApp9lyB04N-KBQevq3qZJ9uIV9THXdIB3ZL0pjMnbQFHblZrg9n~SaPicsHJw7q-BuVKmIboJsxBhdlksP1xy3gZXIKNyO5G5ZipVEa6TXwkhBYbyOeHAzJ09IxiPoyQqDe9yi~7wwA6jyG5E522F-TA~ZYzgIvtiZYTpjbKtAv2g1lEVu-T0kCAeZUrpuJMeOha52QEA__', json: 'schedule/kbs-classicfm.json'},
      {name: 'KBS 1Radio', freq: 97.3, url: 'https://1radio.gscdn.kbs.co.kr/1radio_192_4.m3u8?Policy=eyJTdGF0ZW1lbnQiOlt7IlJlc291cmNlIjoiaHR0cHM6Ly8xcmFkaW8uZ3NjZG4ua2JzLmNvLmtyLyoiLCJDb25kaXRpb24iOnsiRGF0ZUxlc3NUaGFuIjp7IkFXUzpFcG9jaFRpbWUiOjE3OTYxNjk1NDR9fX1dfQ__&Key-Pair-Id=APKAICDSGT3Y7IXGJ3TA&Signature=Z9lbNcCOMRAJxc-1DRWj6T7KhXRplNLMwtkZHOWvseYNwJeFbV7SwwAK95tRzT7aaEC3AITQoY7mU8ntAJDEf~cNwBKQxmx54m-IDVthlYe6V0tspAZYxWu8bA~7a0g1BsEsUm951Rwb2uBBPPEt4-hOpS6QteYFbr69dxTPSXUzxshAJqzNmOf0dqlyJryQ3nUNcOSPEq6Lf7NDvgPvqXPx9QNrZtqkjSLHoZRiTDstSsz3jHG4GjqRFQswISx7-Ri0EUoHIyXHetrKHWXB60oDERXOBJgQgqj85F-t6AHZHo5xmJoTqgOhugnN0y0-sg2H6iwA33ZRM0~mE2a-qw__', json: 'schedule/kbs-1radio.json'},
      {name: 'KBS 3Radio', freq: 104.9, url: 'https://3radio.gscdn.kbs.co.kr/3radio_192_3.m3u8?Policy=eyJTdGF0ZW1lbnQiOlt7IlJlc291cmNlIjoiaHR0cHM6Ly8zcmFkaW8uZ3NjZG4ua2JzLmNvLmtyLyoiLCJDb25kaXRpb24iOnsiRGF0ZUxlc3NUaGFuIjp7IkFXUzpFcG9jaFRpbWUiOjE3OTYxODQ4MzV9fX1dfQ__&Key-Pair-Id=APKAICDSGT3Y7IXGJ3TA&Signature=kk-MVB1aYg1ncePTP58GvJRkLnXtAhtDPlD-rM9YmYJyVQy0HciBzeumll5xfkoP8-vF~gNbkhkhMevh7UCpOWX5yMwNBqdB-k8L0KRAFLs2C1TIsLAmAuLWM-SYClOpuRHcX~mLLWfOItiG-LOy9qAMMjcSwgD~OcjFJuKexyVgXZAnjpjgnTG8gqgw8MagDRDGVp7XvNMyidqlImt8eSWZGRFOH1~vEzvkK0lqizoAwrNh~9aD0S3GcDWFTor7d~vfyTiUDMn6M7AzvOxQKju8VX9WF9akLdTfKuD5w1nMlf7Q0SuPo4M-9Tu4R99vvqkww3cVwOh2AFoIRFjykg__', json: 'schedule/kbs-3radio.json'}
    ]
  },
  {
    group: 'E T C',  // ← 들여쓰기 맞춤
    list: [
      {name: 'EBS FM', freq: 104.5, url: 'https://liveotu.ebs.co.kr/fm/fm.smil/playlist.m3u8?Policy=eyJTdGF0ZW1lbnQiOiBbeyJSZXNvdXJjZSI6Imh0dHBzOi8vbGl2ZW90dS5lYnMuY28ua3IvZm0vZm0uc21pbC8qIiwiQ29uZGl0aW9uIjp7IkRhdGVMZXNzVGhhbiI6eyJBV1M6RXBvY2hUaW1lIjoxNzk2MTAxMDMzfSwiSXBBZGRyZXNzIjp7IkFXUzpTb3VyY2VJcCI6IjAuMC4wLjAvMCJ9fX1dfQ__&Signature=mmk9E0KZ2yoyct0494J-YA7uxgtJe7DC7iQH49MHKp3djPG8QFVUn-5hAYL2AhWp9gLN8mZyAGyKXFIkRIYtweDavcxrtpySTFRIKzA9tdG6uWad1k~y8BbGYEhxpah3SMAJ3OXkTFTrFgy91fJnQZSvUnM-N39AoTlVMPdzrTE_&Key-Pair-Id=pub_liveotu.ebs.co.kr', json: 'schedule/ebs-fm.json'},
      {name: 'TBS FM', freq: 95.1, url: 'https://cdnfm.tbs.seoul.kr/tbs/_definst_/tbs_fm_web_360.smil/playlist.m3u8'},
      {name: 'TBS eFM', freq: 101.3, url: 'https://cdnefm.tbs.seoul.kr/tbs/_definst_/tbs_efm_web_360.smil/playlist.m3u8'},
      {name: 'CBS 표준FM', freq: 98.1, url: 'https://m-aac.cbs.co.kr/mweb_cbs981/_definst_/cbs981.stream/playlist.m3u8', json: 'schedule/cbs-standardfm.json'},
      {name: 'CBS 음악FM', freq: 93.9, url: 'https://m-aac.cbs.co.kr/mweb_cbs939/_definst_/cbs939.stream/playlist.m3u8', json: 'schedule/cbs-musicfm.json'},
      {name: 'CBS JOY4U', freq: 90.1, url: 'https://m-aac.cbs.co.kr/mweb_cbscmc/_definst_/cbscmc.stream/playlist.m3u8', json: 'schedule/cbs-joy4u.json'}
    ]
  }
];


// ========================================
// 노이즈 생성
// ========================================
const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
const data = buffer.getChannelData(0);
for (let i = 0; i < data.length; i++) {
  data[i] = (Math.random() * 2 - 1) * 0.5;
}
const noise = ctx.createBufferSource();
noise.buffer = buffer;
noise.loop = true;
noise.connect(noiseGain).connect(ctx.destination);
noise.start();

// ========================================
// UI 생성: FM 눈금
// ========================================
for (let freq = 88; freq <= 108; freq += 0.5) {
  const tick = document.createElement('div');
  if (freq % 4 === 0) {
    tick.className = 'tick major';
    tick.innerHTML = `
      <div class="tick-mark"></div>
      <div class="tick-label">${Math.round(freq)}</div>
    `;
  } else if (freq % 2 === 0) {
    tick.className = 'tick medium';
    tick.innerHTML = `<div class="tick-mark"></div>`;
  } else {
    tick.className = 'tick minor';
    tick.innerHTML = `<div class="tick-mark"></div>`;
  }
  scale.appendChild(tick);
}

// ========================================
// UI 생성: AM 눈금 (장식용)
// ========================================
const amScale = document.createElement('div');
amScale.className = 'am-scale';
[530, 630, 810, 1080, 1350, 1620].forEach(freq => {
  const tick = document.createElement('div');
  tick.className = 'am-tick major';
  tick.innerHTML = `
    <div class="am-tick-label">${freq}</div>
    <div class="am-tick-mark"></div>
  `;
  amScale.appendChild(tick);
});
document.getElementById('dial').insertBefore(amScale, scale);

// ========================================
// 방송 스케줄 관리
// ========================================
async function loadSchedule(path) {
  try {
    const r = await fetch(path);
    currentSchedule = await r.json();
    updateNowProgram();
  } catch {
    currentSchedule = null;
    nowProgram.textContent = '';
  }
}

function dayKey() {
  const d = new Date().getDay();
  return d === 6 ? 'saturday' : d === 0 ? 'sunday' : 'weekday';
}

function toMin(t) {
  let [h, m] = t.split(":").map(Number);
  if (h < 5) h += 24;
  return h * 60 + m;
}

function updateNowProgram() {
  if (!currentSchedule) return;
  const now = new Date();
  let nowMin = now.getHours() * 60 + now.getMinutes();
  if (now.getHours() < 5) nowMin += 1440;
  const list = currentSchedule.schedule[dayKey()] || currentSchedule.schedule.weekday;
  for (let i = 0; i < list.length; i++) {
    const cur = toMin(list[i].time || list[i].start);
    const next = list[i + 1] ? toMin(list[i + 1].time || list[i + 1].start) : 9999;
    if (nowMin >= cur && nowMin < next) {
      const title = list[i].title || list[i].name || '';
      nowProgram.textContent = title;

      if (power && !audio.paused) {
        const flat = channels.flatMap(g => g.list);
        const currentChannel = flat.find(ch => ch.url === audio.src);
        if (currentChannel) {
          updateMediaSession(currentChannel, title);
          if (title) {
            stationText.textContent = currentChannel.name + ' - ' + title;
          } else {
            stationText.textContent = currentChannel.name;
          }
        }
      }
      return;
    }
  }
  nowProgram.textContent = '';
}

setInterval(updateNowProgram, 60000);

// ========================================
// 바늘 위치 업데이트
// ========================================
function updateNeedle(f) {
  const majorFreqs = [88, 92, 96, 100, 104, 108];
  const ticks = document.querySelectorAll('.tick.major');
  if (ticks.length === 0) {
    needle.style.left = ((f - MIN) / (MAX - MIN) * dial.clientWidth) + 'px';
    freqText.textContent = f.toFixed(1) + ' MHz';
    return;
  }
  let position;
  if (f <= majorFreqs[0]) {
    position = ticks[0].offsetLeft + (ticks[0].offsetWidth / 2);
  } else if (f >= majorFreqs[majorFreqs.length - 1]) {
    position = ticks[ticks.length - 1].offsetLeft + (ticks[ticks.length - 1].offsetWidth / 2);
  } else {
    for (let i = 0; i < majorFreqs.length - 1; i++) {
      if (f >= majorFreqs[i] && f <= majorFreqs[i + 1]) {
        const tick1 = ticks[i].offsetLeft + (ticks[i].offsetWidth / 2);
        const tick2 = ticks[i + 1].offsetLeft + (ticks[i + 1].offsetWidth / 2);
        const ratio = (f - majorFreqs[i]) / (majorFreqs[i + 1] - majorFreqs[i]);
        position = tick1 + (tick2 - tick1) * ratio;
        break;
      }
    }
  }
  needle.style.left = position + 'px';
  freqText.textContent = f.toFixed(1) + ' MHz';
}

// ========================================
// Media Session 업데이트
// ========================================
function updateMediaSession(channel, programTitle) {
  if (!('mediaSession' in navigator)) return;
  const title = programTitle || channel.name;
  const artist = channel.group || 'FM Radio';
  navigator.mediaSession.metadata = new MediaMetadata({
    title,
    artist,
    album: 'FM Radio',
    artwork: [{ src: 'bg-radio.png', sizes: '512x512', type: 'image/png' }]
  });
}

// ========================================
// 채널 튜닝
// ========================================
async function snapTo(freq) {
  console.log('=== snapTo 호출 ===', freq);
  isDirectTuning = true;
  stopScan();
  const isIOSDevice = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (audio.src) {
    audio.pause();
    audio.currentTime = 0;
  }
  await new Promise(resolve => setTimeout(resolve, isIOSDevice ? 50 : 30));
  const flat = channels.flatMap(g => g.list);
  const nearest = flat.reduce((a, b) =>
    Math.abs(b.freq - freq) < Math.abs(a.freq - freq) ? b : a
  );
  console.log('선택된 채널:', nearest.name, nearest.freq);
  range.value = nearest.freq;
  updateNeedle(nearest.freq);
  stationText.textContent = nearest.name;

  if (nearest.json) {
    loadSchedule(nearest.json);
  } else {
    currentSchedule = null;
    nowProgram.textContent = '';
  }

  if (!power) {
    stereo.classList.remove('on');
    isDirectTuning = false;
    noiseGain.gain.value = 0;
    return;
  }

  noiseGain.gain.value = 0;
  stereo.classList.remove('on');

  if (audio.src === nearest.url && !audio.paused && audio.readyState >= 2) {
    console.log('✅ 같은 채널 유지');
    stationText.textContent = nearest.name;
    stereo.classList.add('on');
    lastTunedFreq = nearest.freq;
    isDirectTuning = false;
    return;
  }

  console.log("🔄 새 채널 로드:", nearest.url);
  stationText.textContent = nearest.name + ' 연결 중...';

  try {
    audio.pause();
    audio.src = '';
    audio.currentTime = 0;
    await new Promise(resolve => setTimeout(resolve, isIOSDevice ? 80 : 50));
    audio.src = nearest.url;
    audio.volume = currentVolume * originalVolume;
    audio.load();

    console.log('⏳ 스트림 로드 대기...');
    const readyPromise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('스트림 로드 타임아웃 (6초)'));
      }, 6000);

      const onCanPlay = () => {
        console.log('✅ canplay 이벤트, readyState:', audio.readyState);
        clearTimeout(timeout);
        audio.removeEventListener('canplay', onCanPlay);
        audio.removeEventListener('loadeddata', onLoadedData);
        audio.removeEventListener('error', onError);
        resolve();
      };

      const onLoadedData = () => {
        console.log('✅ loadeddata 이벤트, readyState:', audio.readyState);
        if (audio.readyState >= 2) {
          clearTimeout(timeout);
          audio.removeEventListener('canplay', onCanPlay);
          audio.removeEventListener('loadeddata', onLoadedData);
          audio.removeEventListener('error', onError);
          resolve();
        }
      };

      const onError = () => {
        clearTimeout(timeout);
        audio.removeEventListener('canplay', onCanPlay);
        audio.removeEventListener('loadeddata', onLoadedData);
        audio.removeEventListener('error', onError);
        reject(new Error('스트림 로드 에러'));
      };

      audio.addEventListener('canplay', onCanPlay);
      audio.addEventListener('loadeddata', onLoadedData);
      audio.addEventListener('error', onError);

      if (audio.readyState >= 2) {
        clearTimeout(timeout);
        audio.removeEventListener('canplay', onCanPlay);
        audio.removeEventListener('loadeddata', onLoadedData);
        audio.removeEventListener('error', onError);
        resolve();
      }
    });

    await readyPromise;
    console.log('✅ 스트림 준비 완료');

    let retryCount = 0;
    const maxRetries = 3;
    let playSuccess = false;

    while (retryCount < maxRetries && !playSuccess) {
      try {
        console.log(`▶️ 재생 시도 ${retryCount + 1}/${maxRetries}`);
        if (isIOSDevice && retryCount > 0) {
          console.log('🔄 iOS reload');
          audio.load();
          await new Promise(resolve => setTimeout(resolve, 150));
        }
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          await playPromise;
        }
        await new Promise(resolve => setTimeout(resolve, 100));

        if (!audio.paused && audio.readyState >= 2) {
          console.log('✅ 재생 성공!');
          playSuccess = true;
          stationText.textContent = nearest.name;
          stereo.classList.add('on');
          lastTunedFreq = nearest.freq;
          break;
        } else {
          console.log('⚠️ 재생 상태 불안정, paused:', audio.paused, 'readyState:', audio.readyState);
          throw new Error('재생 상태 확인 실패');
        }
      } catch (err) {
        retryCount++;
        console.log(`❌ 재생 실패 ${retryCount}/${maxRetries}:`, err.message);
        if (retryCount >= maxRetries) throw err;
        const waitTime = 100 * retryCount;
        console.log(`⏱️ ${waitTime}ms 대기 후 재시도`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
    }

    if (!playSuccess) throw new Error('최대 재시도 횟수 초과');

  } catch (e) {
    console.error("💥 재생 오류:", e.message);
    stereo.classList.remove("on");
    noiseGain.gain.value = 0;
    stationText.textContent = nearest.name + " - 재생 오류";

    console.log('⏰ 3초 후 자동 재연결 예약');
    setTimeout(async () => {
      if (power && (audio.paused || audio.readyState < 3)) {
        console.log('🔄 자동 재연결 시작');
        stationText.textContent = nearest.name + ' 재연결 중...';
        try {
          audio.pause();
          audio.src = '';
          audio.currentTime = 0;
          await new Promise(resolve => setTimeout(resolve, 150));
          audio.src = nearest.url;
          audio.volume = currentVolume * originalVolume;
          audio.load();
          await new Promise(resolve => setTimeout(resolve, 300));
          await audio.play();
          console.log('✅ 자동 재연결 성공');
          stationText.textContent = nearest.name;
          stereo.classList.add('on');
        } catch (retryErr) {
          console.error('❌ 자동 재연결 실패:', retryErr.message);
          stationText.textContent = nearest.name + " - 방송 불가";
        }
      }
    }, 3000);
  } finally {
    setTimeout(() => {
      isDirectTuning = false;
      console.log('=== snapTo 완료 ===');
    }, 200);
  }
}

// ========================================
// 오디오 이벤트 리스너
// ========================================
audio.addEventListener('loadstart', () => {
  console.log('📡 오디오 로드 시작');
});

audio.addEventListener('canplay', () => {
  console.log('✅ 재생 가능 상태, readyState:', audio.readyState);
});

audio.addEventListener('playing', () => {
  if (!power) return;
  noiseGain.gain.value = 0;
  stereo.classList.add('on');
  console.log('▶️ 방송 재생 중');
  const flat = channels.flatMap(g => g.list);
  const currentChannel = flat.find(ch => ch.url === audio.src);

  if (currentChannel) {
    if (nowProgram.textContent && nowProgram.textContent.trim() !== '') {
      stationText.textContent = currentChannel.name + ' - ' + nowProgram.textContent;
    } else {
      stationText.textContent = currentChannel.name;
    }
    console.log('현재 방송:', stationText.textContent);
  }
});

audio.addEventListener('waiting', () => {
  console.log('⏳ 버퍼링 중...');
  stereo.classList.remove('on');
  if (power && !isScanningActive) {
    if (isDirectTuning || isChanging) {
      noiseGain.gain.value = 0;
    } else {
      noiseGain.gain.value = 0.05;
    }
    const flat = channels.flatMap(g => g.list);
    const currentChannel = flat.find(ch => ch.url === audio.src);
    if (currentChannel) {
      if (isDirectTuning || isChanging) {
        stationText.textContent = currentChannel.name + ' 연결 중...';
      } else {
        stationText.textContent = currentChannel.name + ' - 버퍼링...';
      }
    }
  }
});

audio.addEventListener('stalled', () => {
  console.log('⚠️ 스트림 정체 감지');
  setTimeout(() => {
    if (power && audio.readyState < 3 && !audio.paused) {
      console.log('🔄 정체 해결 시도 중...');
      const currentSrc = audio.src;
      if (currentSrc) {
        audio.load();
        audio.play().catch(err => {
          console.error('정체 해결 실패:', err);
        });
      }
    }
  }, 5000);
});

audio.addEventListener('pause', () => {
  console.log('⏸️ 오디오 일시정지');
  stereo.classList.remove('on');
  if (power && !isScanningActive && !isDirectTuning) {
    noiseGain.gain.value = 0.05;
  }
});

audio.addEventListener('error', () => {
  const errorDetails = audio.error ? {
    code: audio.error.code,
    message: audio.error.message
  } : 'Unknown error';
  console.error('❌ 오디오 에러:', errorDetails);
  stereo.classList.remove('on');
  if (power) {
    if (isDirectTuning || isChanging) {
      noiseGain.gain.value = 0;
    } else {
      noiseGain.gain.value = 0.05;
    }
    const flat = channels.flatMap(g => g.list);
    const currentChannel = flat.find(ch => ch.url === audio.src);
    if (!isDirectTuning && !isChanging) {
      setTimeout(() => {
        if (audio.paused || audio.readyState < 3) {
          if (currentChannel) {
            stationText.textContent = currentChannel.name + ' - 방송 오류';
          } else {
            stationText.textContent = '방송 오류';
          }
        }
      }, 3000);
    }
  }
});

// ========================================
// 주파수 슬라이더 이벤트
// ========================================
let inputDebounceTimer = null;
let lastInputFreq = null;

range.addEventListener('input', () => {
  ctx.resume();
  const currentFreq = +range.value;
  lastInputFreq = currentFreq;
  updateNeedle(currentFreq);
  clearTimeout(inputTimer);
  clearTimeout(inputDebounceTimer);

  if (!power) {
    noiseGain.gain.value = 0;
    stereo.classList.remove('on');
    return;
  }

  const isIOSDevice = /iPhone|iPad|iPod/i.test(navigator.userAgent);

  if (isIOSDevice && isTouching) {
    if (!isChanging && !isDirectTuning) {
      startScan(currentFreq);
    }
    return;
  }

  if (!isChanging && !isDirectTuning) {
    if (isIOSDevice || !isTouching) {
      stationText.textContent = '스캔중...';
      startScan(currentFreq);
    }
  }

  if (!isChanging) {
    stereo.classList.remove('on');
  }

  inputDebounceTimer = setTimeout(() => {
    if (!isChanging && !isDirectTuning) {
      console.log('자동 튜닝 실행:', currentFreq);
      stopScan();
      isChanging = true;
      snapTo(currentFreq).then(() => {
        setTimeout(() => { isChanging = false; }, 100);
      }).catch(err => {
        console.error('자동 튜닝 오류:', err);
        isChanging = false;
      });
    }
  }, 500);

  inputTimer = setTimeout(() => {
    if (!isDirectTuning && !isChanging) {
      stopScan();
    }
  }, 550);
});

range.addEventListener('change', () => {
  const currentFreq = +range.value;
  console.log('change 이벤트 발생:', currentFreq, 'isChanging:', isChanging);
  if (isChanging) {
    console.log('이미 처리 중이므로 무시');
    return;
  }
  clearTimeout(inputDebounceTimer);
  isChanging = true;
  stopScan();
  snapTo(currentFreq).then(() => {
    setTimeout(() => {
      isChanging = false;
      console.log('튜닝 완료');
    }, 100);
  }).catch(err => {
    console.error('튜닝 오류:', err);
    isChanging = false;
  });
});

// ========================================
// 전원 버튼
// ========================================
powerBtn.onclick = () => {
  ctx.resume();
  power = !power;
  powerBtn.classList.toggle('power-on', power);
  if (!power) {
    audio.pause();
    audio.volume = currentVolume * originalVolume;
    stopScan();
    noiseGain.gain.value = 0;
    stereo.classList.remove('on');
    stationText.textContent = '전원 꺼짐';
    nowProgram.textContent = '';
    lastTunedFreq = null;
    isMuted = false;
    audio.muted = false;
    updateMuteUI();
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = null;
    }
  } else {
    stationText.textContent = '예열중...';
    noiseGain.gain.value = 0.05;
    setTimeout(() => snapTo(+range.value), 800);
  }
};

// ========================================
// iOS 터치 최적화
// ========================================
const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
if (isIOS) {
  range.addEventListener('touchstart', e => {
    isTouching = true;
    lastTouchX = e.touches[0].clientX;
    clearTimeout(inputDebounceTimer);
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
  });

  range.addEventListener('touchmove', e => {
    e.preventDefault();
    if (lastTouchX === null) return;
    const x = e.touches[0].clientX;
    const dx = x - lastTouchX;
    lastTouchX = x;
    const sensitivity = 0.07;
    let v = parseFloat(range.value);
    v += dx * sensitivity;
    v = Math.max(MIN, Math.min(MAX, v));
    range.value = v.toFixed(1);
    const inputEvent = new Event('input', {bubbles: true});
    range.dispatchEvent(inputEvent);
  }, {passive: false});

  range.addEventListener('touchend', () => {
    console.log('터치 종료 - 현재 주파수:', +range.value);
    isTouching = false;
    lastTouchX = null;
    clearTimeout(inputTimer);
    clearTimeout(inputDebounceTimer);
    setTimeout(() => {
      const currentFreq = +range.value;
      console.log('터치 종료 후 튜닝 시도:', currentFreq);
      if (!isChanging && !isDirectTuning) {
        stopScan();
        isChanging = true;
        isDirectTuning = true;
        snapTo(currentFreq).then(() => {
          setTimeout(() => {
            isChanging = false;
            console.log('터치 종료 튜닝 완료');
          }, 200);
        }).catch(err => {
          console.error('터치 종료 튜닝 오류:', err);
          isChanging = false;
          isDirectTuning = false;
        });
      }
    }, 150);
  });
}

// ========================================
// 클릭음 및 햅틱
// ========================================
function playClickSound() {
  const clickAudio = new Audio('sound/button.mp3');
  clickAudio.volume = 0.5;
  clickAudio.play().catch(err => {
    console.log('클릭 사운드 재생 실패:', err);
  });
}

function triggerHaptic() {
  if (navigator.vibrate) {
    navigator.vibrate(10);
  }
  if (window.Taptic && window.Taptic.impact) {
    window.Taptic.impact('light');
  }
}

function feedbackOnClick() {
  playClickSound();
  triggerHaptic();
}

// ========================================
// 채널 리스트 UI
// ========================================
function closeList() {
  channelList.style.height = channelList.scrollHeight + 'px';
  requestAnimationFrame(() => {
    channelList.style.height = '0px';
    channelList.classList.remove('open');
  });
}

const buttonColors = ['sbs', 'mbc', 'kbs', 'etc'];

channels.forEach((g, index) => {
  const tab = document.createElement('div');
  tab.className = 'tab';
  const button = document.createElement('div');
  button.className = `tab-button ${buttonColors[index]}`;
  const label = document.createElement('div');
  label.className = 'tab-label';
  label.textContent = g.group;
  tab.appendChild(button);
  tab.appendChild(label);

  tab.onclick = () => {
    feedbackOnClick();
    if (activeGroup === g) {
      closeList();
      activeGroup = null;
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      return;
    }
    activeGroup = g;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    channelList.innerHTML = '';
    g.list.forEach(ch => {
      const d = document.createElement('div');
      d.className = "channel-item flex justify-between bg-neutral-900 rounded-lg p-3 mb-2 cursor-pointer";
      d.innerHTML = `<span>${ch.name}</span><span class="text-xs text-gray-400">${ch.freq.toFixed(1)}</span>`;
      d.onclick = async () => {
        console.log('채널 직접 선택:', ch.name);
        clearTimeout(inputTimer);
        clearTimeout(inputDebounceTimer);
        isDirectTuning = true;
        isChanging = true;
        stopScan();
        const isIOSDevice = /iPhone|iPad|iPod/i.test(navigator.userAgent);
        if (isIOSDevice) {
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        await snapTo(ch.freq);
        closeList();
        activeGroup = null;
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        setTimeout(() => {
          isChanging = false;
        }, 200);
      };
      channelList.appendChild(d);
    });
    channelList.classList.add('open');
    channelList.style.height = '0px';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        channelList.style.height = channelList.scrollHeight + 'px';
      });
    });
  };
  tabs.appendChild(tab);
});

// ========================================
// 현재 시간 표시
// ========================================
function updateTime() {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  document.getElementById('currentTime').textContent = h + ':' + m + ':' + s;
}
updateTime();
setInterval(updateTime, 1000);

// ========================================
// 핀치 줌 및 더블탭 줌 차단
// ========================================
document.addEventListener('touchstart', function(e) {
  if (e.touches.length > 1) {
    e.preventDefault();
  }
}, {passive: false});

document.addEventListener('touchmove', function(e) {
  if (e.touches.length > 1) {
    e.preventDefault();
  }
}, {passive: false});

document.addEventListener('touchend', function(e) {
  const now = Date.now();
  if (now - lastTouchEnd <= 300) {
    e.preventDefault();
  }
  lastTouchEnd = now;
}, {passive: false});

// ========================================
// 데스크톱 마우스 이벤트
// ========================================
let isMouseDown = false;

range.addEventListener('mousedown', () => {
  isMouseDown = true;
  clearTimeout(inputDebounceTimer);
});

range.addEventListener('mouseup', () => {
  console.log('마우스 업 - 현재 주파수:', +range.value);
  isMouseDown = false;
  setTimeout(() => {
    const currentFreq = +range.value;
    console.log('마우스 업 후 튜닝 시도:', currentFreq, 'isChanging:', isChanging);
    if (!isChanging && !isDirectTuning) {
      clearTimeout(inputDebounceTimer);
      stopScan();
      isChanging = true;
      snapTo(currentFreq).then(() => {
        setTimeout(() => {
          isChanging = false;
          console.log('마우스 업 튜닝 완료');
        }, 100);
      }).catch(err => {
        console.error('마우스 업 튜닝 오류:', err);
        isChanging = false;
      });
    }
  }, 50);
});

// ========================================
// 초기화
// ========================================
range.value = 91.9;
updateNeedle(91.9);
stationText.textContent = '전원 꺼짐';
audio.volume = currentVolume * originalVolume;
isMuted = false;
audio.muted = false;
updateMuteUI();
