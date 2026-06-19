/**
 * Web Audio Vowel Synthesizer (Interactive)
 * 
 * 모음 프리셋 버튼 및 F1, F2 주파수 슬라이더만을 제어하도록 간소화한 버전입니다.
 * 흑백(Monochromatic) 테마의 미니멀리즘 비주얼라이저가 탑재되어 있습니다.
 * 모든 핵심 코드에는 한국어 주석이 포함되어 있습니다.
 */

// --------------------------------------------------------------------------
// 1. 모음별 포먼트(Formant) 주파수 프리셋 정의
// --------------------------------------------------------------------------
const VOWEL_PRESETS = {
  ah: { f1: 850, f2: 1200 },
  eh: { f1: 570, f2: 1970 },
  ih: { f1: 300, f2: 2300 },
  oh: { f1: 570, f2: 840  },
  uh: { f1: 300, f2: 870  }
};

let currentPreset = 'ah';

// --------------------------------------------------------------------------
// 2. Web Audio API 노드 참조 및 고정 파라미터 상수 정의
// --------------------------------------------------------------------------
let audioCtx = null;
let oscillator = null;
let f1Node = null;
let f2Node = null;
let masterGain = null;
let analyser = null;
let isPlaying = false;
let isHolding = false;

// 고정할 파라미터 값 (기초음 피치, Q값, 부스팅 이득)
const FIXED_PITCH = 110;  // 110Hz 고정 (낮은 남성음 레벨)
const FIXED_Q = 5.0;      // 필터 대역폭 예리도(Q) 5.0 고정
const FIXED_GAIN = 15;    // 각 포먼트 필터 부스팅 이득 15dB 고정

// --------------------------------------------------------------------------
// 3. UI 엘리먼트 참조
// --------------------------------------------------------------------------
const powerBtn = document.getElementById('powerBtn');
const powerBtnText = document.getElementById('powerBtnText');
const presetButtons = document.querySelectorAll('.preset-btn');

const f1FreqSlider = document.getElementById('f1FreqSlider');
const f1FreqVal = document.getElementById('f1FreqVal');

const f2FreqSlider = document.getElementById('f2FreqSlider');
const f2FreqVal = document.getElementById('f2FreqVal');

const canvas = document.getElementById('visualizerCanvas');
const canvasCtx = canvas.getContext('2d');

// 탭 및 XY 패드 엘리먼트 추가 참조
const tabButtons = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');
const xyPad = document.getElementById('xyPad');
const xyPointer = document.getElementById('xyPointer');
const xyF1Val = document.getElementById('xyF1Val');
const xyF2Val = document.getElementById('xyF2Val');
const xyPresetMarkers = document.querySelectorAll('.xy-preset-marker');

// 모드 스위치 및 라벨 엘리먼트 참조
const modeToggle = document.getElementById('modeToggle');
const labelHold = document.getElementById('labelHold');
const labelToggle = document.getElementById('labelToggle');

// --------------------------------------------------------------------------
// 4. 오디오 그래프(Routing Graph) 초기화 및 연결
// --------------------------------------------------------------------------
function initAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  audioCtx = new AudioContextClass();

  // A. 기본 소리원 (Sawtooth Oscillator) - 110Hz 고정
  oscillator = audioCtx.createOscillator();
  oscillator.type = 'sawtooth';
  oscillator.frequency.value = FIXED_PITCH;

  // B. F1 peaking 필터 설정 (주파수만 가변, Q와 Gain은 5.0 / 15dB 고정)
  f1Node = audioCtx.createBiquadFilter();
  f1Node.type = 'peaking';
  f1Node.frequency.value = parseFloat(f1FreqSlider.value);
  f1Node.Q.value = FIXED_Q;
  f1Node.gain.value = FIXED_GAIN;

  // C. F2 peaking 필터 설정 (주파수만 가변, Q와 Gain은 5.0 / 15dB 고정)
  f2Node = audioCtx.createBiquadFilter();
  f2Node.type = 'peaking';
  f2Node.frequency.value = parseFloat(f2FreqSlider.value);
  f2Node.Q.value = FIXED_Q;
  f2Node.gain.value = FIXED_GAIN;

  // D. 마스터 게인 노드 (Master Gain) - 페이드인/아웃으로 클릭 노이즈 방지
  masterGain = audioCtx.createGain();
  masterGain.gain.setValueAtTime(0, audioCtx.currentTime);

  // E. 실시간 흑백 비주얼용 분석 노드 (Analyser)
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 512;

  // F. 전체 연결망 구성
  // Oscillator -> F1 -> F2 -> Master Gain -> Analyser -> Speakers
  oscillator.connect(f1Node);
  f1Node.connect(f2Node);
  f2Node.connect(masterGain);
  masterGain.connect(analyser);
  analyser.connect(audioCtx.destination);

  // 재생 기동
  oscillator.start(0);
}

// --------------------------------------------------------------------------
// 5. 오디오 파라미터 값 부드러운 스무딩 기법
// --------------------------------------------------------------------------
function transitionAudioParam(param, targetValue, duration = 0.1) {
  if (!audioCtx || !param) return;
  const now = audioCtx.currentTime;
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(targetValue, now + duration);
}

// --------------------------------------------------------------------------
// 6. 시작/정지 토글 기능
// --------------------------------------------------------------------------
function toggleSynthesis() {
  if (isHolding) return; // Hold 재생 중일 때는 토글 재생 무시
  if (!isPlaying) {
    if (modeToggle && !modeToggle.checked) return; // 켜려고 할 때 Hold 모드이면 작동 차단
    if (!audioCtx) {
      initAudio();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    // 마스터 음량을 0.05초간 서서히 올려 귀 보호 및 클릭음 방지 (최대 게인 0.25)
    const now = audioCtx.currentTime;
    masterGain.gain.setValueAtTime(0, now);
    masterGain.gain.linearRampToValueAtTime(0.25, now + 0.05);

    isPlaying = true;
    powerBtn.classList.remove('btn-stopped');
    powerBtn.classList.add('btn-playing');
    powerBtnText.textContent = '합성 정지';

    // SVG 재생 아이콘 감추고 정지 아이콘 노출
    document.querySelectorAll('.play-icon').forEach(el => el.style.display = 'none');
    document.querySelectorAll('.stop-icon').forEach(el => el.style.display = 'block');

    drawVisualizer();
  } else {
    if (audioCtx && masterGain) {
      // 0.05초간 음량을 내린 후 일시정지하여 뚝 끊기는 소리 방지
      const now = audioCtx.currentTime;
      masterGain.gain.setValueAtTime(masterGain.gain.value, now);
      masterGain.gain.linearRampToValueAtTime(0, now + 0.05);

      setTimeout(() => {
        if (audioCtx && !isPlaying) {
          audioCtx.suspend();
        }
      }, 60);
    }

    isPlaying = false;
    powerBtn.classList.remove('btn-playing');
    powerBtn.classList.add('btn-stopped');
    powerBtnText.textContent = '합성 시작';

    document.querySelectorAll('.play-icon').forEach(el => el.style.display = 'block');
    document.querySelectorAll('.stop-icon').forEach(el => el.style.display = 'none');
  }
}

powerBtn.addEventListener('click', toggleSynthesis);

// --------------------------------------------------------------------------
// 7. F1, F2 슬라이더 조정 연동
// --------------------------------------------------------------------------
f1FreqSlider.addEventListener('input', (e) => {
  const val = parseFloat(e.target.value);
  f1FreqVal.textContent = `${val} Hz`;
  if (f1Node) {
    transitionAudioParam(f1Node.frequency, val, 0.05);
  }
  updateXyPointerFromValues();
  checkAndRemoveActivePreset();
});

f2FreqSlider.addEventListener('input', (e) => {
  const val = parseFloat(e.target.value);
  f2FreqVal.textContent = `${val} Hz`;
  if (f2Node) {
    transitionAudioParam(f2Node.frequency, val, 0.05);
  }
  updateXyPointerFromValues();
  checkAndRemoveActivePreset();
});

// --------------------------------------------------------------------------
// 8. 모음 프리셋 연동 및 전환 슬라이더 매핑
// --------------------------------------------------------------------------
function applyPreset(presetKey) {
  const preset = VOWEL_PRESETS[presetKey];
  if (!preset) return;

  currentPreset = presetKey;

  presetButtons.forEach(btn => {
    if (btn.dataset.vowel === presetKey) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  // XY 패드 내 마커 상태 업데이트
  xyPresetMarkers.forEach(marker => {
    if (marker.dataset.vowel === presetKey) {
      marker.classList.add('active');
    } else {
      marker.classList.remove('active');
    }
  });

  // 슬라이더 및 표기값 업데이트
  f1FreqSlider.value = preset.f1;
  f1FreqVal.textContent = `${preset.f1} Hz`;
  f2FreqSlider.value = preset.f2;
  f2FreqVal.textContent = `${preset.f2} Hz`;

  // XY 패드 포인터 동기화
  updateXyPointerFromValues();

  // 포먼트 모핑 전환 (재생 중일 때만 부드럽게 전환, 정지 상태일 때는 즉시 변경)
  if (f1Node) {
    if (isPlaying || isHolding) {
      transitionAudioParam(f1Node.frequency, preset.f1, 0.25);
    } else {
      f1Node.frequency.value = preset.f1;
    }
  }
  if (f2Node) {
    if (isPlaying || isHolding) {
      transitionAudioParam(f2Node.frequency, preset.f2, 0.25);
    } else {
      f2Node.frequency.value = preset.f2;
    }
  }
}

presetButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    applyPreset(btn.dataset.vowel);
  });
});

// 주파수 슬라이더를 마우스로 변경하면 선택되어 있던 프리셋 해제
function checkAndRemoveActivePreset() {
  const f1Val = parseFloat(f1FreqSlider.value);
  const f2Val = parseFloat(f2FreqSlider.value);
  const preset = VOWEL_PRESETS[currentPreset];
  if (preset && (f1Val !== preset.f1 || f2Val !== preset.f2)) {
    presetButtons.forEach(btn => btn.classList.remove('active'));
    xyPresetMarkers.forEach(marker => marker.classList.remove('active'));
  }
}

// --------------------------------------------------------------------------
// 9. Canvas 실시간 미니멀리즘 흑백 비주얼라이저 구현
// --------------------------------------------------------------------------
function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * window.devicePixelRatio;
  canvas.height = rect.height * window.devicePixelRatio;
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function drawVisualizer() {
  if (!isPlaying && !isHolding) return;

  requestAnimationFrame(drawVisualizer);

  const width = canvas.width;
  const height = canvas.height;

  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  analyser.getByteFrequencyData(dataArray);

  // 흑백 테마: 연한 회색 배경 위에 옅은 검은색을 덮어 미세 잔상 효과 부여
  canvasCtx.fillStyle = 'rgba(247, 247, 247, 0.2)';
  canvasCtx.fillRect(0, 0, width, height);

  // 얇고 은은한 가로 그리드 라인 (Black 2%)
  canvasCtx.strokeStyle = 'rgba(0, 0, 0, 0.02)';
  canvasCtx.lineWidth = 1;
  const gridRows = 3;
  for (let i = 1; i < gridRows; i++) {
    const y = (height / gridRows) * i;
    canvasCtx.beginPath();
    canvasCtx.moveTo(0, y);
    canvasCtx.lineTo(width, y);
    canvasCtx.stroke();
  }

  // 선 렌더링 시작
  canvasCtx.beginPath();

  // 4000 Hz 대역까지만 정확하게 집중 시각화하도록 동적 범위 계산
  const sampleRate = audioCtx ? audioCtx.sampleRate : 44100;
  const hzPerBin = sampleRate / analyser.fftSize;
  const focusBufferLength = Math.min(bufferLength, Math.round(4000 / hzPerBin));
  
  const sliceWidth = width / focusBufferLength;
  let x = 0;

  for (let i = 0; i < focusBufferLength; i++) {
    const v = dataArray[i] / 255.0;
    const y = height - (v * height * 0.8) - (height * 0.1); // 위아래 여백 고정

    if (i === 0) {
      canvasCtx.moveTo(x, y);
    } else {
      // 큐빅 베지어 연결을 사용해 진폭 파동 곡선을 부드럽게 표현
      const prevX = x - sliceWidth;
      const prevV = dataArray[i - 1] / 255.0;
      const prevY = height - (prevV * height * 0.8) - (height * 0.1);
      const cpX1 = prevX + sliceWidth / 2;
      const cpY1 = prevY;
      const cpX2 = prevX + sliceWidth / 2;
      const cpY2 = y;
      
      canvasCtx.bezierCurveTo(cpX1, cpY1, cpX2, cpY2, x, y);
    }

    x += sliceWidth;
  }

  // 흑백 테마: 완전한 블랙 라인으로 단정하고 모던하게 표현
  canvasCtx.strokeStyle = '#000000';
  canvasCtx.lineWidth = 2.5;
  canvasCtx.lineCap = 'round';
  canvasCtx.lineJoin = 'round';
  canvasCtx.stroke();

  // 스펙트럼 선 밑 영역에 채워질 그라데이션 (매우 연한 블랙 그라데이션)
  canvasCtx.lineTo(width, height);
  canvasCtx.lineTo(0, height);
  canvasCtx.closePath();
  
  const fillGrad = canvasCtx.createLinearGradient(0, 0, 0, height);
  fillGrad.addColorStop(0, 'rgba(0, 0, 0, 0.05)');
  fillGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  canvasCtx.fillStyle = fillGrad;
  canvasCtx.fill();
}

// 초기 로딩 시 기본적으로 '아(ah)' 모음 프리셋 설정 적용 및 모드 라벨 초기화
applyPreset('ah');
updateModeLabels();

// --------------------------------------------------------------------------
// 10. 탭 전환 제어 및 XY 패드 제어 구현
// --------------------------------------------------------------------------

// 탭 버튼 클릭 이벤트 등록
tabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    const targetTab = btn.dataset.tab;
    
    tabButtons.forEach(b => b.classList.remove('active'));
    tabContents.forEach(c => c.classList.remove('active'));
    
    btn.classList.add('active');
    document.getElementById(targetTab).classList.add('active');

    // 탭 전환 시 XY 패드 포인터 위치 새로고침
    if (targetTab === 'xy-pad') {
      updateXyPointerFromValues();
    }
  });
});

// F1, F2 값에 따라 XY 패드의 포인터 위치와 수치 표기 업데이트
function updateXyPointerFromValues() {
  if (!xyPointer || !f1FreqSlider || !f2FreqSlider) return;

  const f1 = parseFloat(f1FreqSlider.value);
  const f2 = parseFloat(f2FreqSlider.value);

  // X축: F2 (500Hz - 3000Hz)
  const ratioX = (f2 - 500) / (3000 - 500);
  // Y축: F1 (200Hz - 1200Hz), 위가 낮은 주파수이므로 ratioY 사용 (상하 반전)
  const ratioY = (f1 - 200) / (1200 - 200);

  // 백분율 제한 (0% ~ 100%)
  const posX = Math.max(0, Math.min(100, ratioX * 100));
  const posY = Math.max(0, Math.min(100, ratioY * 100));

  xyPointer.style.left = `${posX}%`;
  xyPointer.style.top = `${posY}%`;

  if (xyF1Val) xyF1Val.textContent = `${Math.round(f1)} Hz`;
  if (xyF2Val) xyF2Val.textContent = `${Math.round(f2)} Hz`;
}

// XY 패드 드래그 제어
let isDraggingXy = false;

function handleXyMove(e) {
  if (!xyPad) return;
  const rect = xyPad.getBoundingClientRect();
  
  // 터치 이벤트 지원
  let clientX, clientY;
  if (e.touches && e.touches.length > 0) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else {
    clientX = e.clientX;
    clientY = e.clientY;
  }

  // 패드 내 좌표 비율 계산 (0 ~ 1)
  let ratioX = (clientX - rect.left) / rect.width;
  let ratioY = (clientY - rect.top) / rect.height;

  // 범위 제한
  ratioX = Math.max(0, Math.min(1, ratioX));
  ratioY = Math.max(0, Math.min(1, ratioY));

  // 주파수 도메인 매핑
  // X: F2 (500Hz - 3000Hz)
  const f2 = Math.round(500 + ratioX * (3000 - 500));
  // Y: F1 (200Hz - 1200Hz), 위가 저주파이므로 ratioY 사용 (상하 반전)
  const f1 = Math.round(200 + ratioY * (1200 - 200));

  // 슬라이더 및 표기값 업데이트
  f1FreqSlider.value = f1;
  f1FreqVal.textContent = `${f1} Hz`;
  f2FreqSlider.value = f2;
  f2FreqVal.textContent = `${f2} Hz`;

  if (xyF1Val) xyF1Val.textContent = `${f1} Hz`;
  if (xyF2Val) xyF2Val.textContent = `${f2} Hz`;

  // 포인터 위치 업데이트
  xyPointer.style.left = `${ratioX * 100}%`;
  xyPointer.style.top = `${ratioY * 100}%`;

  // Web Audio Node 업데이트
  if (f1Node) transitionAudioParam(f1Node.frequency, f1, 0.02);
  if (f2Node) transitionAudioParam(f2Node.frequency, f2, 0.02);

  // 프리셋 액티브 비활성화 체크
  checkAndRemoveActivePreset();
}

// 이벤트 등록
if (xyPad) {
  xyPad.addEventListener('mousedown', (e) => {
    isDraggingXy = true;
    handleXyMove(e);
  });

  window.addEventListener('mousemove', (e) => {
    if (isDraggingXy) {
      handleXyMove(e);
    }
  });

  window.addEventListener('mouseup', () => {
    isDraggingXy = false;
  });

  // 모바일 터치 이벤트 지원
  xyPad.addEventListener('touchstart', (e) => {
    isDraggingXy = true;
    handleXyMove(e);
    e.preventDefault(); // 스크롤 방지
  }, { passive: false });

  window.addEventListener('touchmove', (e) => {
    if (isDraggingXy) {
      handleXyMove(e);
      e.preventDefault(); // 스크롤 방지
    }
  }, { passive: false });

  window.addEventListener('touchend', () => {
    isDraggingXy = false;
  });
}

// XY 패드 내부 프리셋 마커 클릭/터치 이벤트 등록 (마우스다운 및 터치스타트 전파 차단)
xyPresetMarkers.forEach(marker => {
  // 마우스 클릭 시 패드 드래그 시작 방지
  marker.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    applyPreset(marker.dataset.vowel);
  });

  marker.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  // 터치 시 패드 드래그 시작 방지
  marker.addEventListener('touchstart', (e) => {
    e.stopPropagation();
    e.preventDefault();
    applyPreset(marker.dataset.vowel);
  }, { passive: false });
});

// --------------------------------------------------------------------------
// 11. 단일 버튼 모드 스위칭 & Hold to Play 구현
// --------------------------------------------------------------------------

// 모드 선택 상태에 따른 버튼 텍스트 및 라벨 볼드 강조 동기화
function updateModeLabels() {
  if (!modeToggle) return;
  const isToggleMode = modeToggle.checked;
  
  if (isToggleMode) {
    if (labelToggle) labelToggle.classList.add('active');
    if (labelHold) labelHold.classList.remove('active');
    powerBtnText.textContent = isPlaying ? '합성 정지' : '합성 시작';
  } else {
    if (labelHold) labelHold.classList.add('active');
    if (labelToggle) labelToggle.classList.remove('active');
    powerBtnText.textContent = isHolding ? '재생 중...' : '누르고 있기';
  }
}

// 모드 토글 스위치 변경 핸들러
if (modeToggle) {
  modeToggle.addEventListener('change', () => {
    // 안전한 정지 처리 (모드 변경 시 혼선 예방)
    if (isPlaying) {
      toggleSynthesis();
    }
    if (isHolding) {
      stopHoldSynthesis();
    }
    updateModeLabels();
  });
}

function startHoldSynthesis() {
  if (isPlaying || isHolding) return;
  isHolding = true;
  
  if (!audioCtx) {
    initAudio();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  
  const now = audioCtx.currentTime;
  masterGain.gain.setValueAtTime(0, now);
  masterGain.gain.linearRampToValueAtTime(0.25, now + 0.05);
  
  powerBtn.classList.remove('btn-stopped');
  powerBtn.classList.add('btn-playing');
  powerBtnText.textContent = '재생 중...';
  
  // SVG 재생 아이콘 감추고 정지 아이콘 노출
  document.querySelectorAll('.play-icon').forEach(el => el.style.display = 'none');
  document.querySelectorAll('.stop-icon').forEach(el => el.style.display = 'block');
  
  drawVisualizer();
}

function stopHoldSynthesis() {
  if (!isHolding) return;
  isHolding = false;
  
  if (audioCtx && masterGain) {
    const now = audioCtx.currentTime;
    masterGain.gain.setValueAtTime(masterGain.gain.value, now);
    masterGain.gain.linearRampToValueAtTime(0, now + 0.05);
    
    setTimeout(() => {
      if (audioCtx && !isPlaying && !isHolding) {
        audioCtx.suspend();
      }
    }, 60);
  }
  
  powerBtn.classList.remove('btn-playing');
  powerBtn.classList.add('btn-stopped');
  powerBtnText.textContent = '누르고 있기';
  
  document.querySelectorAll('.play-icon').forEach(el => el.style.display = 'block');
  document.querySelectorAll('.stop-icon').forEach(el => el.style.display = 'none');
}

// 단일 버튼(powerBtn)에 Hold(Press) 이벤트 바인딩
if (powerBtn) {
  // 마우스 누를 때
  powerBtn.addEventListener('mousedown', (e) => {
    if (modeToggle && !modeToggle.checked) {
      e.preventDefault();
      startHoldSynthesis();
    }
  });
  
  // 글로벌 마우스 업 발생 시 멈춤 처리
  window.addEventListener('mouseup', () => {
    if (modeToggle && !modeToggle.checked && isHolding) {
      stopHoldSynthesis();
    }
  });
  
  // 마우스가 버튼 밖으로 벗어날 때도 안전하게 멈춤
  powerBtn.addEventListener('mouseleave', () => {
    if (modeToggle && !modeToggle.checked && isHolding) {
      stopHoldSynthesis();
    }
  });
  
  // 모바일 터치 이벤트 연동
  powerBtn.addEventListener('touchstart', (e) => {
    if (modeToggle && !modeToggle.checked) {
      e.preventDefault();
      startHoldSynthesis();
    }
  }, { passive: false });
  
  powerBtn.addEventListener('touchend', (e) => {
    if (modeToggle && !modeToggle.checked && isHolding) {
      e.preventDefault();
      stopHoldSynthesis();
    }
  }, { passive: false });
  
  powerBtn.addEventListener('touchcancel', (e) => {
    if (modeToggle && !modeToggle.checked && isHolding) {
      e.preventDefault();
      stopHoldSynthesis();
    }
  }, { passive: false });
}
