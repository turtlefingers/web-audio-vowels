/**
 * Raw Web Audio Vowel Synthesizer
 * 
 * 사용자가 제공한 최초 모음(Vowel) 합성 코드의 라우팅 구조와 설정을 그대로 유지하고,
 * 웹 브라우저의 보안 규정(사용자 동작 후 오디오 재생 가능)에 맞춰 재생/정지 토글을 구성한 코드입니다.
 * 모든 핵심 로직에는 한국어로 주석이 포함되어 있습니다.
 */

// 모음별 포먼트 주파수 수치 (Vowel Formant Freq Presets Reference)
// - ah: { f1: 850, f2: 1200 }
// - eh: { f1: 570, f2: 1970 }
// - ih: { f1: 300, f2: 2300 }
// - oh: { f1: 570, f2: 840  }
// - uh: { f1: 300, f2: 870  }

let audioCtx = null;
let oscillator = null;
let f1 = null;
let f2 = null;
let isPlaying = false;

const playBtn = document.getElementById('playBtn');

function startAudio() {
  // 1. 오디오 컨텍스트 생성 (Create the Audio Context)
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();

  // 2. 배음이 풍부한 소리원 생성 (Create a rich raw sound source - sawtooth is best as it's rich in harmonics)
  oscillator = audioCtx.createOscillator();
  oscillator.type = 'sawtooth';
  oscillator.frequency.value = 110; // 피치 설정 (Sets the pitch - e.g., low male voice)

  // 3. 포먼트 필터들 생성 (Create Formant Filters - Using Peaking filters)
  // 제1 포먼트 필터 노드 (F1 Node)
  f1 = audioCtx.createBiquadFilter();
  f1.type = 'peaking';
  f1.frequency.value = 850; // "아(Ah)" 모음의 F1 주파수 값
  f1.Q.value = 5.0; // 대역폭의 날카로운 예리도 (Resonance/Bandwidth)
  f1.gain.value = 15; // 해당 주파수 부스트 (Boost the frequency)

  // 제2 포먼트 필터 노드 (F2 Node)
  f2 = audioCtx.createBiquadFilter();
  f2.type = 'peaking';
  f2.frequency.value = 1200; // "아(Ah)" 모음의 F2 주파수 값
  f2.Q.value = 5.0; 
  f2.gain.value = 15;

  // 4. 오디오 노드 연결 (Connect the routing graph)
  // 소리원 -> 필터 1 -> 필터 2 -> 스피커 (Source -> Filter 1 -> Filter 2 -> Speakers)
  oscillator.connect(f1);
  f1.connect(f2);
  f2.connect(audioCtx.destination);

  // 5. 오디오 시작 (Start the audio)
  oscillator.start();
}

function stopAudio() {
  if (oscillator) {
    oscillator.stop();
  }
  if (audioCtx) {
    audioCtx.close();
  }
  oscillator = null;
  audioCtx = null;
}

playBtn.addEventListener('click', () => {
  if (!isPlaying) {
    startAudio();
    isPlaying = true;
    playBtn.textContent = '소리 정지 (Stop)';
    playBtn.classList.add('playing');
  } else {
    stopAudio();
    isPlaying = false;
    playBtn.textContent = '소리 재생 (Play)';
    playBtn.classList.remove('playing');
  }
});
