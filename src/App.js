import React, { useState, useEffect, useRef } from 'react';
import * as Tone from 'tone';
import { Play, Pause, Mic, Settings, Home } from 'lucide-react';


// (기존 다이아토닉 5도권 keysCircleData 및 romanDegrees, fixedPositionLabels 구조는 통합 유지)
const keysCircleData = [
  { idx: 0, major: "C",  minor: "Am",  roman: "I",   pos: "1st", angle: 0,   sharpFlat: "⚠️ Natural", type: "natural", displaySig: "♮" },
  { idx: 1, major: "G",  minor: "Em",  roman: "V",   pos: "2nd", angle: 30,  sharpFlat: "1 ♯", type: "sharp", displaySig: "1♯" },
  { idx: 2, major: "D",  minor: "Bm",  roman: "II",  pos: "3rd", angle: 60,  sharpFlat: "2 ♯", type: "sharp", displaySig: "2♯" },
  { idx: 3, major: "A",  minor: "F♯m", roman: "VI",  pos: "4th", angle: 90,  sharpFlat: "3 ♯", type: "sharp", displaySig: "3♯" },
  { idx: 4, major: "E",  minor: "C♯m", roman: "III", pos: "5th", angle: 120, sharpFlat: "4 ♯", type: "sharp", displaySig: "4♯" },
  { idx: 5, major: "B",  minor: "G♯m", roman: "VII", pos: "6th", angle: 150, sharpFlat: "5 ♯", type: "sharp", displaySig: "5♯" },
  { idx: 6, major: "G♭", minor: "E♭m", roman: "IV",  pos: "7th", angle: 180, sharpFlat: "6 ♭ / 6 ♯", type: "flat", displaySig: "6♭" },
  { idx: 7, major: "D♭", minor: "Bbm",  roman: "I♭",  angle: 210, sharpFlat: "5 ♭", type: "flat", displaySig: "5♭" }, 
  { idx: 8, major: "A♭", minor: "Fm",  roman: "V♭",  pos: "9th", angle: 240, sharpFlat: "4 ♭", type: "flat", displaySig: "4♭" },
  { idx: 9, major: "E♭", minor: "Cm",  roman: "II♭", pos: "10th", angle: 270, sharpFlat: "3 ♭", type: "flat", displaySig: "3♭" },
  { idx: 10, major: "B♭", minor: "Gm",  roman: "VI♭", pos: "11th", angle: 300, sharpFlat: "2 ♭", type: "flat", displaySig: "2♭" },
  { idx: 11, major: "F",  minor: "Dm",  roman: "III♭", pos: "12th", angle: 330, sharpFlat: "1 ♭", type: "flat", displaySig: "1♭" }
];
const romanDegrees = [
  { text: "I", angle: 0 }, { text: "V", angle: 30 }, { text: "IIm", angle: 60 },
  { text: "VIm", angle: 90 }, { text: "IIIm", angle: 120 }, { text: "VIIdim", angle: 150 },
  { text: "IV", angle: 330 }
];
const fixedPositionLabels = [
  { text: "1st", harmonicaAngle: 0, songAngle: 0 },
  { text: "2nd", harmonicaAngle: 30, songAngle: -30 },
  { text: "12th", harmonicaAngle: -30, songAngle: 30 },
  { text: "3rd", harmonicaAngle: 60, songAngle: -60 },
  { text: "4th", harmonicaAngle: 90, songAngle: -90 },
  { text: "5th", harmonicaAngle: 120, songAngle: -120 }
];

// =========================================================================
// 🎯 [교정 완결] C 하모니카 기준 9번 홀(C5 = 반음 오프셋 12)을 1도로 정렬하는 순수 숫자 도수 연산기
// =========================================================================
const getDegreeLabel = (semi, rootKey) => {
  const baseNoteNames = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  const rootIndex = baseNoteNames.indexOf(rootKey);
  if (rootIndex === -1) return "";

  // 입력받은 반음 절대 오프셋에서 선택한 키의 근음 인덱스를 차감하여 상대 거리 도출
  const relativeSemi = ((semi - rootIndex) % 12 + 12) % 12;
  
  // 🎯 [요청사양 반영] 연주자님의 지시에 따라 글자 '도'를 소각하고 완벽하게 '숫자'로만 맵핑
  const degreeMap = { 0: "1", 2: "2", 4: "3", 5: "4", 7: "5", 9: "6", 11: "7" };
  
  if (degreeMap[relativeSemi] !== undefined) {
    return degreeMap[relativeSemi];
  }
  
  // 반음 사이의 임시 사이값 표기 가드 처리 (예: 1#, 4# 등)
  const prevSemi = relativeSemi - 1;
  if (degreeMap[prevSemi] !== undefined) return degreeMap[prevSemi] + "#";
  return "";
};


// C키(0) 기준 C#, D, D#는 높은 음역대 키로 연산(+1, +2, +3), 나머지는 낮은 음역대로 하향 조율(-1 ~ -8)
const TREMOLO_KEYS = {
  'E': -8, 'F': -7, 'F#': -6, 'G': -5, 'G#': -4, 'A': -3, 'A#': -2, 'B': -1,
  'C': 0, 'C#': 1, 'D': 2, 'D#': 3
};

/// =========================================================================
// 🎯 [교정 완결] 트레몰로 메이저/마이너 베이스 C키 오프셋 듀얼 매트릭스
// =========================================================================
const TREMOLO_BASE_MAJOR = 
  "-5,2,0,5,4,9,7,11,12,14,16,17,19,21,24,23,28,26,31,29,36,33,40,35".split(",").map(n => parseInt(n, 10));

// 💡 연주자님 요청 사양: E3부터 G#6까지 마이너 정밀 음 배열 전격 주입 (C키 오프셋 거리로 치환)
const TREMOLO_BASE_MINOR = 
  "-8,-1,-3,2,0,5,4,8,9,11,12,14,16,17,21,20,24,23,28,26,33,29,36,32".split(",").map(n => parseInt(n, 10));

// =========================================================================
// 🎯 [글로벌 UI 고도화] 마우스 드래그, 텍스트 블록 지정, 롱클릭 전면 차단 고정 가드
// =========================================================================
const GLOBAL_NO_SELECT_STYLE = {
  userSelect: 'none',
  WebkitUserSelect: 'none',
  MozUserSelect: 'none',
  msUserSelect: 'none',
  WebkitTouchCallout: 'none',
  cursor: 'default'
};
// =========================================================================
// 🎨 [신규 개설] 옥타브 기반 글자 및 옥타브 도트 동기화 컬러 맵 매트릭스
// =========================================================================
const getOctaveColor = (noteName) => {
  if (!noteName) return "#ffffff"; // 기본 흰색
  
  // 음이름 문자열에서 숫자(옥타브)만 정밀 추출
  const match = noteName.match(/\d+/);
  if (!match) return "#ffffff";
  
  const octave = parseInt(match, 10);

  // 연주자님 지정 사양 칼같이 매핑 (3옥: 주황, 4옥: 파랑, 5옥: 흰색, 6옥: 빨강, 7옥: 자주)
  switch (octave) {
    case 3: 
      return "#ff9800"; // 주황색 (Orange)
    case 4: 
      return "#3b82f6"; // 파란색 (Blue)
    case 5: 
      return "#ffffff"; // 흰색 (White)
    case 6: 
      return "#ef4444"; // 빨간색 (Red)
    case 7: 
      return "#a855f7"; // 자주색 (Purple)
    default: 
      return "#cbd5e1"; // 예외 음역대 디폴트 연회색
  }
};

// =========================================================================
// 🎯 [교정 완결] 제공 이미지 기반 둥근 모서리 정삼각형/역삼각형 가이드 엔진 (회색 테두리 반영)
// =========================================================================
function HarmonicaTriangleArrow({ isOddHole }) {
  // 공통 둥근 정삼각형 패스 (Blow)
  const trianglePath = "M 50,18 L 82,73 A 8,8 0 0,1 75,85 L 25,85 A 8,8 0 0,1 18,73 Z";
  
  // 공통 둥근 역삼각형 패스 (Draw)
  const inversePath = "M 50,82 L 18,27 A 8,8 0 0,1 25,15 L 75,15 A 8,8 0 0,1 82,27 Z";

  return (
    <svg 
      viewBox="0 0 100 100" 
      preserveAspectRatio="xMidYMid meet"
      style={{ width: '65%', height: '65%', overflow: 'visible', pointerEvents: 'none' }}
    >
      {isOddHole ? (
        /* 🔺 1) 홀수 홀 (불기 - Blow) : 검정 삼각형 + 중간 밝기 회색 테두리 */
        <path
          d={trianglePath}
          fill="#000000"       // 내부 알맹이는 순수 검정색
          stroke="#94a3b8"     // 테두리는 눈이 편안한 중간 밝기의 회색 (Slate-400 대역)
          strokeWidth="6"      // 정갈하고 선명하게 도드라지는 최적의 두께
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ) : (
        /* 🔻 2) 짝수 홀 (마시기 - Draw) : 흰색 바탕 둥근 역삼각형 + 검정 테두리선 */
        <path
          d={inversePath}
          fill="#f5f5f5"
          stroke="#000000"
          strokeWidth="5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

// 🎯 [이동 옥타브 완치]: 선택한 스케일 루트 키(BASE_OCTAVE = 5 기준)를 1도로 삼아 1도~7도 단위로 옥타브 점 계산
function calculateAbsoluteOctaveDots(noteName, targetRootKey = 'C') {
  if (!noteName) return { position: 'none', count: 0 };

  // 1. 음이름과 옥타브 숫자 분리 (예: "C#6" -> notePart: "C#", octaveNum: 6)
  const match = noteName.match(/^([A-G][#b]?)(-?\d+)$/);
  if (!match) return { position: 'none', count: 0 };

  const notePart = match[1];
  const octaveNum = parseInt(match[2], 10);

  const semiMap = {
    "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3,
    "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8,
    "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11
  };

  const noteSemi = semiMap[notePart] ?? 0;
  const absoluteMidi = (octaveNum + 1) * 12 + noteSemi;

  // 2. 기존 BASE_OCTAVE = 5 규칙에 맞춰 선택된 스케일 루트의 5옥타브를 1도 기준선으로 설정
  const BASE_OCTAVE = 5;
  const pureRoot = (targetRootKey || 'C').replace('L', '').replace('High ', '').trim();
  const rootSemi = semiMap[pureRoot] ?? 0;
  const baseRootMidi = (BASE_OCTAVE + 1) * 12 + rootSemi;

  // 3. 기준 루트(1도)로부터의 옥타브 차이 계산 (1도 ~ 7도는 0으로 점 없음)
  const octaveDiff = Math.floor((absoluteMidi - baseRootMidi) / 12);

  if (octaveDiff === 0) {
    return { position: 'none', count: 0 };
  } else if (octaveDiff > 0) {
    return { position: 'top', count: Math.min(octaveDiff, 2) };
  } else {
    return { position: 'bottom', count: Math.min(Math.abs(octaveDiff), 2) };
  }
}
// 🎯 [지속음 끊김 방지 + 노이즈 게이트 + C→G 배음 점프 차단 통합 엔진]
let isTunerSustaining = false;

const detectFundamentalPitchYIN = (buffer, sampleRate, sensitivityReduction = 0) => {
  let sumSquares = 0;
  for (let i = 0; i < buffer.length; i++) {
    sumSquares += buffer[i] * buffer[i];
  }
  const rms = Math.sqrt(sumSquares / buffer.length);

  // 🎯 적정 거리(30~50cm) 연주음도 포착하도록 시작 문턱값을 0.0045로 최적화
  // - 기본(0%): 0.0045 (일반 연주 거리에서 편안하게 반응, 조용한 방 소음은 차단)
  // - -40% 설정 시: 0.0205 (주변 소음이 있는 환경에서 차단 강도 상향)
  const startThreshold = 0.0045 + (Number(sensitivityReduction) || 0) * 0.0004;
  const sustainThreshold = startThreshold * 0.45;
  const activeThreshold = isTunerSustaining ? sustainThreshold : startThreshold;

  if (rms < activeThreshold) {
    isTunerSustaining = false;
    return null;
  }
  const minPeriod = Math.floor(sampleRate / 4200);
  const maxPeriod = Math.min(Math.floor(buffer.length / 2), Math.floor(sampleRate / 120));
  const yinBuffer = new Float32Array(maxPeriod);

  for (let tau = 0; tau < maxPeriod; tau++) {
    let sum = 0;
    for (let i = 0; i < maxPeriod; i++) {
      const delta = buffer[i] - buffer[i + tau];
      sum += delta * delta;
    }
    yinBuffer[tau] = sum;
  }

  yinBuffer[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau < maxPeriod; tau++) {
    runningSum += yinBuffer[tau];
    yinBuffer[tau] *= tau / (runningSum || 1);
  }

  // 지속음일 때는 주기 파형 임계값을 조금 더 넓게(0.22) 허용하여 끝까지 추적
  const yinThreshold = isTunerSustaining ? 0.22 : 0.16;
  let tauEstimate = -1;
  for (let tau = minPeriod; tau < maxPeriod; tau++) {
    if (yinBuffer[tau] < yinThreshold) {
      while (tau + 1 < maxPeriod && yinBuffer[tau + 1] < yinBuffer[tau]) {
        tau++;
      }
      tauEstimate = tau;
      break;
    }
  }

  if (tauEstimate === -1) {
    isTunerSustaining = false;
    return null;
  }

  let betterTau = tauEstimate;
  if (tauEstimate > 0 && tauEstimate < maxPeriod - 1) {
    const s0 = yinBuffer[tauEstimate - 1];
    const s1 = yinBuffer[tauEstimate];
    const s2 = yinBuffer[tauEstimate + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (denom !== 0) betterTau += (s2 - s0) / denom;
  }

  isTunerSustaining = true;
  return sampleRate / betterTau;
};

// =========================================================================
// 🎯 [교정] 4대 대메뉴 통합 분기형 마스터 라우터 허브 (Tremolo 전격 추가)
// =========================================================================
export default function SingleFileAppRouter() {
  const [currentPath, setCurrentPath] = useState('/');

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash || '#/';
      setCurrentPath(hash.replace('#', ''));
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // 가상 라우터 상태 스위칭 분기 확장
  if (currentPath === '/diatonic') {
    return <App activeMode="diatonic" onGoHome={() => { window.location.hash = '#/'; setCurrentPath('/'); }} />;
  }
  if (currentPath === '/chromatic') {
    return <App activeMode="chromatic" onGoHome={() => { window.location.hash = '#/'; setCurrentPath('/'); }} />;
  }
  if (currentPath === '/tremolo') { // 🎯 트레몰로 하모니카 트레이닝 센터 경로 신설
    return <App activeMode="tremolo" onGoHome={() => { window.location.hash = '#/'; setCurrentPath('/'); }} />;
  }
  if (currentPath === '/circle-of-fifths') {
    return <NewFeaturePage onRouteClick={() => { window.location.hash = '#/'; setCurrentPath('/'); }} />;
  }
  if (currentPath === '/guide') {
    return <AppGuidePage onRouteClick={() => { window.location.hash = '#/'; setCurrentPath('/'); }} />;
  }

  return (
    <MainMenuHub 
      onSelectMode={(path) => { window.location.hash = `#${path}`; setCurrentPath(path); }} 
    />
  );
}
// =========================================================================
// 🎯 [신규 개설] 트레몰로 하모니카 코스가 내장된 4대 포탈 홈 메뉴
// =========================================================================
function MainMenuHub({ onSelectMode }) {
  const hubStyle = {
    container: { width: '100vw', minHeight: '100vh', backgroundColor: '#050a14', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', fontFamily: '"Noto Sans KR", sans-serif', padding: '40px 20px' },
    title: { fontSize: 'calc(22px + 1.4vw)', fontWeight: '700', color: '#59ff00', marginBottom: '10px', letterSpacing: '-1px', textAlign: 'center' },
    subtitle: { fontSize: '15px', fontWeight: '600', color: '#64748b', marginBottom: '40px', textAlign: 'center' },
    grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px', width: '100%', maxWidth: '1200px', boxSizing: 'border-box' },
    card: { background: '#111827', border: '1px solid #1e293b', borderRadius: '24px', padding: '30px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.2s ease', boxShadow: '0 10px 30px rgba(0,0,0,0.3)', userSelect: 'none' },
    cardTitle: { fontSize: '19px', fontWeight: '700', color: '#ffffff', marginBottom: '12px' },
    cardDesc: { fontSize: '13px', color: '#94a3b8', textAlign: 'center', lineHeight: '1.6' }
  };

  return (
    <div style={hubStyle.container}>
      <h1 style={hubStyle.title}>Harmonica Training Center Home</h1>
      <p style={hubStyle.subtitle}>원하시는 하모니카 트레이닝 코스 선택하세요</p>
      
      <div style={hubStyle.grid}>
        <div style={hubStyle.card} onClick={() => onSelectMode('/diatonic')} onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#59ff00'; e.currentTarget.style.transform = 'translateY(-5px)'; }} onMouseLeave={(e) => { e.currentTarget.style.borderColor = '#1e293b'; e.currentTarget.style.transform = 'translateY(0)'; }}>
          <span style={hubStyle.cardTitle}>Diatonic</span>
          <p style={hubStyle.cardDesc}>다이아토닉 하모니카 트레이닝센터<br />다양한 튜닝과 스케일 모드연습</p>
        </div>

        <div style={hubStyle.card} onClick={() => onSelectMode('/chromatic')} onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#59ff00'; e.currentTarget.style.transform = 'translateY(-5px)'; }} onMouseLeave={(e) => { e.currentTarget.style.borderColor = '#1e293b'; e.currentTarget.style.transform = 'translateY(0)'; }}>
          <span style={hubStyle.cardTitle}>Chromatic</span>
          <p style={hubStyle.cardDesc}>크로매틱 하모니카 트레이닝센터<br />다양한 튜닝과 스케일 모드연습</p>
        </div>

        {/* 🎯 [신규] 트레몰로 하모니카 진입 카드 추가 */}
        <div style={hubStyle.card} onClick={() => onSelectMode('/tremolo')} onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#59ff00'; e.currentTarget.style.transform = 'translateY(-5px)'; }} onMouseLeave={(e) => { e.currentTarget.style.borderColor = '#1e293b'; e.currentTarget.style.transform = 'translateY(0)'; }}>
          <span style={{ ...hubStyle.cardTitle}}>Tremolo</span>
          <p style={hubStyle.cardDesc}>트레몰로 하모니카 트레이닝센터<br />메이저 마이너 스케일</p>
        </div>

        <div style={hubStyle.card} onClick={() => onSelectMode('/circle-of-fifths')} onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#4f46e5'; e.currentTarget.style.transform = 'translateY(-5px)'; }} onMouseLeave={(e) => { e.currentTarget.style.borderColor = '#1e293b'; e.currentTarget.style.transform = 'translateY(0)'; }}>
          <span style={hubStyle.cardTitle}>Circle of Fifths</span>
          <p style={hubStyle.cardDesc}>5도권 서클 트레이닝 센터<br />크로스 포지션 트레이닝</p>
        </div>

        <div style={hubStyle.card} onClick={() => onSelectMode('/guide')} onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#f59e0b'; e.currentTarget.style.transform = 'translateY(-5px)'; }} onMouseLeave={(e) => { e.currentTarget.style.borderColor = '#1e293b'; e.currentTarget.style.transform = 'translateY(0)'; }}>
          <span style={{ ...hubStyle.cardTitle, color: '#f59e0b' }}>Help & Contact</span>
          <p style={hubStyle.cardDesc}>기본사용법 설명과 기능안내<br />Contac Info</p>
        </div>
      </div>
    </div>
  );
}

// 🎯 기존 다이아토닉용 가로 수평 레이아웃 메타데이터 복원
const HARP_LAYOUT = {
  holes: "1,2,3,4,5,6,7,8,9,10".split(',').map(num => parseInt(num, 10)),
  blow: "0,4,7,12,16,19,24,28,31,36".split(',').map(num => parseInt(num, 10)), 
  draw: "2,7,11,14,17,21,23,26,29,33".split(',').map(num => parseInt(num, 10)), 
  topSpecials: [
    [3, null], [8, null], [12, null], [15, null], [18, null], [22, null], [null, null], [27, null], [30, null], [35, 46]
  ],
  bottomSpecials: [
    [1, null, null], [6, 5, null], [10, 9, 8], [13, null, null], [null, null, null], [20, null, null], [25, null, null], [29, null, null], [32, null, null], [37, null, null]
  ]
};

const standardKeys = {
  'C': { semi: 0, oct: 4 }, 'Db': { semi: 1, oct: 4 }, 'D': { semi: 2, oct: 4 },
  'Eb': { semi: 3, oct: 4 }, 'E': { semi: 4, oct: 4 }, 'F': { semi: 5, oct: 4 },
  'F#': { semi: 6, oct: 4 }, 'G': { semi: 7, oct: 3 }, 'Ab': { semi: 8, oct: 3 },
  'A': { semi: 9, oct: 3 }, 'Bb': { semi: 10, oct: 3 }, 'B': { semi: 11, oct: 3 },
  'High G': { semi: 7, oct: 4 }
};
const lowKeys = {
  'LC': { semi: 0, oct: 3 }, 'LDb': { semi: 1, oct: 3 }, 'LD': { semi: 2, oct: 3 },
  'LEb': { semi: 3, oct: 3 }, 'LE': { semi: 4, oct: 3 }, 'LF': { semi: 5, oct: 3 },
  'LGb': { semi: 6, oct: 2 }, 'LG': { semi: 7, oct: 2 }, 'LAb': { semi: 8, oct: 2 },
  'LA': { semi: 9, oct: 2 }, 'LBb': { semi: 10, oct: 2 }, 'LB': { semi: 11, oct: 2 },
  'LLF': { semi: 5, oct: 2 }
};

const TUNING_LAYOUTS = {
    'Richter': {
      blow: [0x00, 0x04, 0x07, 0x0C, 0x10, 0x13, 0x18, 0x1C, 0x1F, 0x24],
      draw: [0x02, 0x07, 0x0B, 0x0E, 0x11, 0x15, 0x17, 0x1A, 0x1D, 0x21],
      topSpecials: [
        [3, null, null, null], [8, null, null, null], [12, null, null, null], [15, null, null, null], [18, null, null, null], [22, null, null, null], [null, null, null, null], [27, null, null, null], [30, null, null, null], [35, 46, null, null]
      ],
      bottomSpecials: [
        [1, null, null], [6, 5, null], [10, 9, 8], [13, null, null], [null, null, null], [20, null, null], [25, null, null], [29, null, null], [32, null, null], [37, null, null]
      ]
    },
    'Country': {
      blow: [0x00, 0x04, 0x07, 0x0C, 0x10, 0x13, 0x18, 0x1C, 0x1F, 0x24],
      draw: [0x02, 0x07, 0x0B, 0x0E, 0x12, 0x15, 0x17, 0x1A, 0x1D, 0x21],
      topSpecials: [
        [3, null, null, null], [8, null, null, null], [12, null, null, null], [15, null, null, null], [19, null, null, null], [22, null, null, null], [null, null, null, null], [27, null, null, null], [30, null, null, null], [35, 46, null, null]
      ],
      bottomSpecials: [
        [1, null, null], [6, 5, null], [10, 9, 8], [13, null, null], [17, null, null], [20, null, null], [25, null, null], [29, null, null], [32, null, null], [37, null, null]
      ]
    },
    'Melody Maker': {
      blow: [0x00, 0x04, 0x09, 0x0C, 0x10, 0x13, 0x18, 0x1C, 0x1F, 0x24],
      draw: [0x02, 0x07, 0x0B, 0x0E, 0x12, 0x15, 0x17, 0x1A, 0x1E, 0x21],
      topSpecials: [
        [3, null, null, null], [8, null, null, null], [12, null, null, null], [15, null, null, null], [19, null, null, null], [22, null, null, null], [null, null, null, null], [27, null, null, null], [null, null, null, null], [35, 34, null, null]
      ],
      bottomSpecials: [
        [1, null, null], [6, 5, null], [10, null, null], [13, null, null], [17, null, null], [20, null, null], [25, null, null], [29, null, null], [32, null, null], [37, null, null]
      ]
    },
    'Natural Minor': {
      blow: [0x00, 0x03, 0x07, 0x0C, 0x0F, 0x13, 0x18, 0x1B, 0x1F, 0x24],
      draw: [0x02, 0x07, 0x0A, 0x0E, 0x11, 0x15, 0x16, 0x1A, 0x1D, 0x21],
      topSpecials: [
        [3, null, null, null], [8, null, null, null], [11, null, null, null], [15, null, null, null], [18, null, null, null], [22, null, null, null], [23, null, null, null], [null, null, null, null], [30, null, null, null], [35, 34, null, null]
      ],
      bottomSpecials: [
        [1, null, null], [18, 17, 16], [9, 8, null], [13, null, null], [16, null, null], [20, null, null], [25, null, null], [28, null, null], [32, null, null], [37, null, null]
      ]
    },
    'Harmonic': {
      blow: [0x00, 0x03, 0x07, 0x0C, 0x0F, 0x13, 0x18, 0x1B, 0x1F, 0x24],
      draw: [0x02, 0x07, 0x0B, 0x0E, 0x11, 0x14, 0x17, 0x1A, 0x1D, 0x20],
      topSpecials: [
        [15, null, null, null], [20, null, null, null], [24, null, null, null], [27, null, null, null], [30, null, null, null], [33, null, null, null], [null, null, null, null], [null, null, null, null], [42, null, null, null], [47, 46, 45, null]
      ],
      bottomSpecials: [
        [13, null, null], [18, 17, 16], [22, 21, 20], [25, null, null], [28, null, null], [null, null, null], [25, null, null], [28, null, null], [32, null, null], [37, null, null]
      ]
    },
    'Diminished': {
      blow: [0x00, 0x03, 0x06, 0x09, 0x0C, 0x0F, 0x12, 0x15, 0x18, 0x1B],
      draw: [0x02, 0x05, 0x08, 0x0B, 0x0E, 0x11, 0x14, 0x17, 0x1A, 0x1D],
      topSpecials: [
        [null, null, null, null], [null, null, null, null], [null, null, null, null],[null, null, null, null], [null, null, null, null], [null, null, null, null], [null, null, null, null], [null, null, null, null], [null, null, null, null], [0x1E, null, null, null] 
      ],
      bottomSpecials: [
        [0x01, null, null], [0x04, null, null], [0x07, null, null], [0x0A, null, null], [0x0D, null, null], [0x10, null, null], [0x13, null, null], [0x16, null, null], [0x19, null, null], [0x1C, null, null]
      ]
    },
    'PowerBender': {
      blow: [0x00, 0x04, 0x07, 0x0C, 0x0E, 0x11, 0x15, 0x18, 0x1C, 0x21],
      draw: [0x02, 0x07, 0x0B, 0x0E, 0x10, 0x13, 0x17, 0x1A, 0x1F, 0x24],
      topSpecials: [
        [0x03, null, null, null], [0x08, null, null, null], [0x0C, null, null, null], [0x0F, null, null, null], [0x11, null, null, null], [0x14, null, null, null], [0x18, null, null, null], [0x1B, null, null, null], [0x20, null, null, null], [0x25, null, null, null]  
      ],
      bottomSpecials: [
        [0x01, null, null],[0x06, 0x05, null], [0x0A, 0x09, 0x08], [0x0D, null, null], [0x0F, null, null], [0x12, null, null], [0x16, null, null], [0x19, null, null], [0x1E, 0x1D, null], [0x23, 0x22, null]
      ]
    },
    'Paddy Richter': {
      blow: [0x00, 0x04, 0x09, 0x0C, 0x10, 0x13, 0x18, 0x1C, 0x1F, 0x24],
      draw: [0x02, 0x07, 0x0B, 0x0E, 0x11, 0x15, 0x17, 0x1A, 0x1D, 0x21],
      topSpecials: [
        [3, null, null, null], [8, null, null, null], [12, null, null, null], [15, null, null, null], [18, null, null, null], [22, null, null, null], [null, null, null, null], [27, null, null, null], [30, null, null, null], [35, 34, null, null]
      ],
      bottomSpecials: [
        [1, null, null], [6, 5, null], [10, null, null], [13, null, null], [null, null, null], [20, null, null], [22, null, null], [29, null, null], [32, null, null], [37, null, null]
      ]
    }
  };

// 🎯 [3대 기종 통합 홀 레이어 튜너 오버레이 생성기]
// 🎯 [완치 패치]: 부모 행(1~N번 홀 전체 컨테이너)의 좌우 끝(left: 0, right: 0)을 1px 오차 없이 채우는 레이어 튜너
const renderHoleLayerTuner = ({ showTunerPanel, tunerDisplayMode, activeNote, centsOff, tolerance, baseFreq = 440, borderRadius = '14px' }) => {
  if (!showTunerPanel || tunerDisplayMode !== 'layer' || !activeNote) return null;

  const activeTol = Math.max(1, Math.min(50, Number(tolerance) || 5));
  const curCents = Math.max(-50, Math.min(50, Number(centsOff) || 0));

  let freqText = '';
  const match = String(activeNote).match(/^([A-G][#b]?)(-?\d+)$/);
  if (match) {
    const semiMap = { "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11 };
    const midi = (parseInt(match[2], 10) + 1) * 12 + (semiMap[match[1]] ?? 0);
    const calcHz = baseFreq * Math.pow(2, ((midi - 69) + (curCents / 100)) / 12);
    freqText = `${activeNote} : ${Math.round(calcHz)}Hz`;
  }

  let barBg = 'rgba(22, 163, 74, 0.75)';
  let barBorder = '1px solid rgba(74, 222, 128, 0.65)';
  if (curCents < -activeTol) {
    barBg = 'rgba(220, 38, 38, 0.75)';
    barBorder = '1px solid rgba(248, 113, 113, 0.65)';
  } else if (curCents > activeTol) {
    barBg = 'rgba(234, 179, 8, 0.75)';
    barBorder = '1px solid rgba(250, 204, 21, 0.65)';
  }

  const needlePercent = Math.max(1, Math.min(99, 50 + curCents));

  return (
    <div style={{
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: barBg,
      border: barBorder,
      borderRadius,
      backdropFilter: 'blur(2px)',
      pointerEvents: 'none',
      zIndex: 30,
      display: 'flex',
      alignItems: 'center',
      boxSizing: 'border-box',
      transition: 'background-color 0.1s ease-out'
    }}>
      {/* 좌측: 표준 피치 */}
      <span style={{ position: 'absolute', left: '16px', color: '#ffffff', fontSize: '15px', fontWeight: '700', textShadow: '0 1px 4px rgba(0,0,0,0.85)', whiteSpace: 'nowrap' }}>
        A4={baseFreq}Hz
      </span>

      {/* 중앙 좌측: 현재 음이름 + 옥타브 */}
      <span style={{ position: 'absolute', right: 'calc(50% + 16px)', color: '#ffffff', fontSize: '34px', fontWeight: '800', textShadow: '0 2px 6px rgba(0,0,0,0.9)', whiteSpace: 'nowrap', letterSpacing: '-0.5px' }}>
        {activeNote}
      </span>

      {/* 중앙 우측: 현재 음 + 주파수 */}
      <span style={{ position: 'absolute', left: 'calc(50% + 16px)', color: '#ffffff', fontSize: '15px', fontWeight: '700', textShadow: '0 1px 4px rgba(0,0,0,0.85)', whiteSpace: 'nowrap' }}>
        {freqText}
      </span>

      {/* 실시간 흰색 세로 바늘 */}
      <div style={{
        position: 'absolute', left: `${needlePercent}%`, top: '2px', bottom: '2px', width: '5px',
        transform: 'translateX(-50%)', backgroundColor: '#ffffff', borderRadius: '2px',
        boxShadow: '0 0 8px rgba(0, 0, 0, 0.8)', transition: 'left 0.06s linear'
      }} />
    </div>
  );
};

const BOX_STYLE = {
  container: { width: '100vw', minHeight: '100vh', backgroundColor: '#050a14', color: '#ffffff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', boxSizing: 'border-box', overflowX: 'hidden', overflowY: 'auto', padding: '2vh 2vw', paddingTop: '10px', fontFamily: '"Noto Sans KR", sans-serif' },
  contentWrapper: { width: '100%', maxWidth: '1200px', display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', alignItems: 'center', boxSizing: 'border-box', gap: '1vh' },
  selectBox: { background: '#1e293b', color: '#2980e3', border: '2px solid #334155', borderRadius: '14px', padding: '6px 16px', fontSize: 'calc(14px + 0.4vmin)', fontWeight: '600', outline: 'none', fontFamily: 'inherit' },
  micBtn: { borderRadius: '14px', color: 'white', fontWeight: '600', cursor: 'pointer', border: 'none', display: 'flex', alignItems: 'center', gap: '10px', fontSize: 'calc(14px + 0.4vmin)', fontFamily: 'inherit' },
  settingsBtn: { backgroundColor: '#1f2937', color: 'white', borderRadius: '14px', cursor: 'pointer', border: '1px solid #374151', display: 'flex', alignItems: 'center', gap: '10px', fontSize: 'calc(14px + 0.4vmin)', fontFamily: 'inherit' },
  circleBtn: { backgroundColor: '#2980e3', color: 'white', borderRadius: '14px', cursor: 'pointer', border: 'none', fontWeight: '600', display: 'flex', alignItems: 'center', fontSize: 'calc(14px + 0.4vmin)', fontFamily: 'inherit' },
  gridContainer: { display: 'flex', gap: '10px', padding: '4px 0', width: '100%', justifyContent: 'space-between', marginBottom: '10px', boxSizing: 'border-box' },
  holeNumber: { width: '100%', height: '54px', border: '2px solid #475569', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '700', fontSize: '24px', color: '#94a3b8', backgroundColor: '#1e293b', margin: '6px 0', userSelect: 'none', flexShrink: 0, fontFamily: 'inherit' }
};
const CIRCLE_STYLE = {
  container: { display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: '4vw', width: '100vw', height: '100vh', boxSizing: 'border-box', backgroundColor: '#050a14', color: 'white', fontFamily: '"Noto Sans KR", sans-serif', padding: '20px', overflow: 'hidden', touchAction: 'none', userSelect: 'none' },
  circleWrapper: { position: 'relative', width: '82vmin', height: '82vmin', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  rotatableWheel: (angle, isDragging) => ({ position: 'absolute', width: '100%', height: '100%', borderRadius: '50%', zIndex: 10, transform: `rotate(${angle}deg)`, cursor: isDragging ? 'grabbing' : 'grab', overflow: 'visible', transition: isDragging ? 'none' : 'transform 0.4s cubic-bezier(0.25, 1, 0.5, 1)' }),
  wheelBg: { width: '100%', height: '100%', borderRadius: '50%', position: 'absolute', background: 'conic-gradient(#e51c23 0deg 30deg, #f57c00 30deg 60deg, #ffb74d 60deg 90deg, #fdd835 90deg 120deg, #aeea00 120deg 150deg, #4caf50 150deg 180deg, #00b0ff 180deg 210deg, #00e5ff 210deg 240deg, #2979ff 240deg 270deg, #3f51b5 270deg 300deg, #673ab7 300deg 330deg, #e91e63 330deg 360deg)', transform: 'rotate(-15deg)', zIndex: 1 },
  innerMask: { position: 'absolute', width: '60%', height: '60%', backgroundColor: '#050a14', borderRadius: '50%', top: '20%', left: '20%', zIndex: 2, boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.45)' }, 
  centerCore: { position: 'absolute', width: '25%', height: '25%', backgroundColor: '#111827', borderRadius: '50%', zIndex: 30, border: '2px solid #374151', boxShadow: '0 4px 10px rgba(0,0,0,0.5)', overflow: 'visible' },
  coreCenterContent: { position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 35, textAlign: 'center', width: '90%' },
  staticCurvedSvgOverlay: { position: 'absolute', top: '-1%', left: '-1%', width: '102%', height: '102%', zIndex: 32 },
  textLayerWrapper: { position: 'absolute', width: '100%', height: '100%', top: 0, left: 0, zIndex: 5 },
  nodeSectorBtn: { position: 'absolute', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, margin: 0, zIndex: 12, fontFamily: 'inherit' },
  btnStyleMaj: { width: '9.5vw', maxWidth: '70px', height: '6.5vw', maxHeight: '50px', fontSize: 'calc(12px + 1.2vmin)', fontWeight: '700', color: '#ffffff', textShadow: '-2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000, 0px 3px 5px rgba(0,0,0,0.9)' },
  btnStyleMin: { width: '8vw', maxWidth: '60px', height: '5vw', maxHeight: '40px', fontSize: 'calc(9px + 0.8vmin)', fontWeight: '600', color: '#a3b8cc', textShadow: '0px 1px 3px rgba(0,0,0,0.8)' },
  signatureTextBadge: (opacity, isSharp, isFlat) => ({ position: 'absolute', zIndex: 11, fontSize: opacity === 1 ? 'calc(14px + 1.5vmin)' : 'calc(11px + 1.2vmin)', fontWeight: '600', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', opacity: opacity, color: isSharp ? '#ef4444' : (isFlat ? '#3b82f6' : '#64748b'), transition: 'opacity 0.15s ease, transform 0.4s', fontFamily: 'inherit' }),
  romanDegreeBadge: { position: 'absolute', zIndex: 8, fontSize: 'calc(12px + 1vmin)', fontWeight: '600', color: '#a3b8cc', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', fontFamily: 'inherit' },
  staticOverlayLayer: { position: 'absolute', width: '100%', height: '100%', top: 0, left: 0, zIndex: 20, pointerEvents: 'none' },
  staticFixedPositionBadge: { position: 'absolute', zIndex: 25, width: '40vmin', height: '4vmin', fontSize: 'calc(10px + 0.8vmin)', fontWeight: '600', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', textShadow: '0px 2px 4px rgba(0, 0, 0, 0.65)', fontFamily: 'inherit' },
  tablePanel: { width: '28vw', maxWidth: '520px', minWidth: '320px', flexShrink: 0 },
  clickablePanelTitle: { fontSize: 'calc(14px + 0.6vmin)', fontWeight: 'bold', marginBottom: '15px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '3px solid #374151', padding: '0 16px', borderRadius: '12px', backgroundColor: '#111827', height: '55px', border: '1px solid #374151', boxSizing: 'border-box', cursor: 'pointer', fontFamily: 'inherit' },
  dynamicTitleValue: (isBlue) => ({ fontSize: 'calc(14px + 0.8vmin)', fontWeight: '600', letterSpacing: '-0.3px', color: isBlue ? '#3b82f6' : '#10b981' }),
  table: { width: '100%', borderCollapse: 'collapse', boxShadow: '0 4px 15px rgba(0,0,0,0.5)' },
  thTd: { border: '1px solid #374151', padding: '1.2vh 1vw', textAlign: 'center', fontSize: 'calc(11px + 0.6vmin)', color: '#cbd5e1', fontFamily: 'inherit' },
  headerTheme: (isGreen) => ({ backgroundColor: isGreen ? '#10b981' : '#2563eb', color: 'white', fontWeight: 'bold', fontSize: 'calc(13px + 0.8vmin)' }),
  bgGray: { backgroundColor: '#1f2937', fontWeight: 'bold', fontSize: 'calc(11px + 0.6vmin)', color: '#94a3b8' }
};

const DASHBOARD_STYLE = {
  inlineDashboard: { width: '100%', display: 'grid', gridTemplateColumns: '1.2fr 0.9fr 0.9fr', gap: '12px', marginTop: '20px', backgroundColor: '#111827', padding: '12px', borderRadius: '24px', border: '1px solid #374151', boxSizing: 'border-box' },
  controlBox: { display: 'flex', alignItems: 'center', gap: '10px', backgroundColor: '#1f2937', padding: '10px 14px', borderRadius: '18px', border: '1px solid #374151', minWidth: 0, boxSizing: 'border-box', width: '100%', height: '100px' },
  playBtn: { border: 'none', backgroundColor: '#22c55e', color: 'white', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  label: { fontSize: '11px', color: '#94a3b8', fontWeight: '700', display: 'block', marginBottom: '2px', fontFamily: '"Noto Sans KR", sans-serif' }
};

// =========================================================================
// 🎯 [교정 완결] AI 전송 필터 우회형 크로마틱 마스터 정수 배열 데이터베이스 주입
// =========================================================================
// =========================================================================
// 🎯 [신규 추가] 16홀 크로마틱 하모니카 전용 마스터 음배열 (업로드 이미지 기준)
// =========================================================================
const CHROMATIC_16_HOLES = ["1*", "2*", "3*", "4*", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];

const CHROMATIC_16_LAYOUT = {
  blow: [-12, -8, -5, 0, 0, 4, 7, 12, 12, 16, 19, 24, 24, 28, 31, 36],
  draw: [-10, -7, -3, -1, 2, 5, 9, 11, 14, 17, 21, 23, 26, 29, 33, 35],
  sliderBlow: [-11, -7, -4, 1, 1, 5, 8, 13, 13, 17, 20, 25, 25, 29, 32, 37],
  sliderDraw: [-9, -6, -2, 0, 3, 6, 10, 12, 15, 18, 22, 24, 27, 30, 34, 38]
};


const CHROMATIC_LAYOUT = {
  // 2행 Blow: C4 E4 G4 C5 | C5 E5 G5 C6 | C6 E6 G6 C7
  blow: JSON.parse('[0, 4, 7, 12, 12, 16, 19, 24, 24, 28, 31, 36]'),
  // 4행 Draw: D4 F4 A4 B4 | D5 F5 A5 B5 | D6 F6 A6 B6
  draw: JSON.parse('[2, 5, 9, 11, 14, 17, 21, 23, 26, 29, 33, 35]'),
  // 1행 Slider Blow: Db4 F4 Ab4 Db5 | Db5 F5 Ab5 Db6 | Db6 F6 Ab6 Db7
  sliderBlow: JSON.parse('[1, 5, 8, 13, 13, 17, 20, 25, 25, 29, 32, 37]'),
  // 5행 Slider Draw: Eb4 Gb4 Bb4 C5 | Eb5 Gb5 Bb5 C6 | Eb6 Gb6 Bb6 D7
  sliderDraw: JSON.parse('[3, 6, 10, 12, 15, 18, 22, 24, 27, 30, 34, 38]')
};

const CHROMATIC_TUNINGS = {
  'Standard': CHROMATIC_LAYOUT,
  'Bebop': {
    blow: JSON.parse('[0, 4, 7, 11, 12, 16, 19, 23, 24, 28, 31, 35]'),
    draw: JSON.parse('[2, 7, 9, 14, 14, 17, 21, 23, 23, 26, 29, 33]'),
    sliderBlow: JSON.parse('[1, 5, 8, 12, 13, 17, 20, 24, 25, 29, 32, 36]'),
    sliderDraw: JSON.parse('[3, 8, 10, 15, 15, 18, 22, 24, 24, 27, 30, 34]')
  },
  'C6': CHROMATIC_LAYOUT,
  'C6 Bebop': CHROMATIC_LAYOUT,
  'Diminished': CHROMATIC_LAYOUT,
  'Augmented': CHROMATIC_LAYOUT,
  'Whole Tone': CHROMATIC_LAYOUT,
  'Orchestra': {
    blow: JSON.parse('[-5, 0, 4, 7, 7, 12, 16, 19, 19, 24, 28, 31]'),
    draw: JSON.parse('[-3, 2, 7, 11, 11, 14, 17, 21, 21, 23, 26, 29]'),
    sliderBlow: JSON.parse('[-4, 1, 5, 8, 8, 13, 17, 20, 20, 25, 29, 32]'),
    sliderDraw: JSON.parse('[-2, 3, 8, 12, 12, 15, 18, 22, 22, 24, 27, 30]')
  }
};
    
// =========================================================================
// 🎯 [완치 개조 완결] 다이아토닉 전용 플랫(b) 도수 매트릭스(2b, 3b, 5b, 6b, 7b) 변환 엔진
// =========================================================================
const getCommonDisplayLabel = (noteName, displayLabelType, isTremoloMode, targetRootKey = 'C') => {
  if (!noteName) return "";
  
  let pureLabel = noteName.replace(/\d+/g, '')
    .replace(/[\u0300-\u036f\u0307\u0308\u0323\u0324]/g, '')
    .normalize('NFC')
    .trim();

  if (!isTremoloMode) {
    if (pureLabel === "C#") pureLabel = "Db";
    if (pureLabel === "D#") pureLabel = "Eb";
    if (pureLabel === "F#") pureLabel = "Gb";
    if (pureLabel === "G#") pureLabel = "Ab";
    if (pureLabel === "A#") pureLabel = "Bb";
  } else {
    if (pureLabel === "Db") pureLabel = "C#";
    if (pureLabel === "Eb") pureLabel = "D#";
    if (pureLabel === "Gb") pureLabel = "F#";
    if (pureLabel === "Ab") pureLabel = "G#";
    if (pureLabel === "Bb") pureLabel = "A#";
  }

  if (displayLabelType === 'DEG') {
    const names = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
    const sharpNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

    let matchedIndex = names.indexOf(pureLabel);
    if (matchedIndex === -1) matchedIndex = sharpNames.indexOf(pureLabel);

    // 🎯 선택된 스케일 루트 키(targetRootKey)를 1도(0)로 계산
    const pureRoot = (targetRootKey || 'C').replace('L', '').replace('High ', '').trim();
    let rootIndex = names.indexOf(pureRoot);
    if (rootIndex === -1) rootIndex = sharpNames.indexOf(pureRoot);
    const safeRootOffset = rootIndex !== -1 ? rootIndex : 0;

    if (matchedIndex !== -1) {
      const relativeIndex = (matchedIndex - safeRootOffset + 12) % 12;

      if (!isTremoloMode) {
        const degreeMap = ["1", "2b", "2", "3b", "3", "4", "5b", "5", "6b", "6", "7b", "7"];
        return degreeMap[relativeIndex];
      } else {
        const degreeMap = ["1", "1#", "2", "2#", "3", "4", "4#", "5", "5#", "6", "6#", "7"];
        return degreeMap[relativeIndex];
      }
    }
  }
  return pureLabel;
};

function NoteBox({ semi, getNote, activeNote, cents, limit, onStart, onStop, isBlowZone, isDrawZone, isTopBb, holeNum, showOverbanding, selectedTuning, scaleNotesResult, useScaleHighlight, isSliderZone, isTremoloMode, tremoloLabelFn, displayLabelType, forceColor,
  scaleRootKey }) {
  const noteName = getNote(semi);
  if (semi === null || !noteName) return <div style={{ width: '100%', height: '100%', margin: '3px 0' }}></div>;
  
  const isActive = activeNote === noteName;
  const rawNoteWithOctave = noteName; 

  let displayLabel = isTremoloMode 
    ? (typeof tremoloLabelFn === 'function' ? tremoloLabelFn(noteName) : getCommonDisplayLabel(noteName, displayLabelType, true, scaleRootKey))
    : getCommonDisplayLabel(noteName, displayLabelType, false, scaleRootKey);

  // 💡 플랫(b) 기호가 포함된 도수 글자('2b', '3b', '5b', '6b', '7b')가 필터에 짤려 유실되지 않도록 정규식 안전 가드 고도화
  const isDegreeMode = /^[1-7][#b]?$/.test(displayLabel.trim());
  if (!isDegreeMode) {
    displayLabel = displayLabel.replace(/\d+/g, '')
      .replace(/[\u0300-\u036f\u0307\u0308\u0323\u0324]/g, '')
      .normalize('NFC')
      .replace(/[Åå]/g, 'A').replace(/[Ėė]/g, 'E').replace(/[Ċċ]/g, 'C')
      .replace(/[Ġġ]/g, 'G').replace(/[Ḃḃ]/g, 'B').replace(/[Ḋḋ]/g, 'D');
  }

  const safeCents = Math.max(-limit, Math.min(limit, cents));
  const indicatorLeft = 50 + (safeCents / limit) * 40;
  
  let bgColor = '#1e293b'; 
  let borderStyle = '1px solid #334155';

  if (isActive) { 
    bgColor = Math.abs(cents) <= limit ? '#22c55e' : (cents > limit ? '#eab308' : '#ef4444'); 
  } else { 
    if (isSliderZone) { bgColor = '#032852'; } 
    else if (isTopBb) { bgColor = '#2980e3'; } 
    else if (isBlowZone) {
      if (holeNum >= 1 && holeNum <= 6 && !isTremoloMode) { bgColor = '#ef4444'; }
      else if ((selectedTuning === 'Natural Minor' || selectedTuning === 'Harmonic' || selectedTuning === 'Harmonic Minor') && holeNum === 7) { bgColor = '#2980e3'; } 
      else if (holeNum >= 8 && holeNum <= 10) { bgColor = '#2980e3'; } 
      else { bgColor = '#1e293b'; }
    } 
    else if (isDrawZone) {
      if (holeNum >= 1 && holeNum <= 6 && !isTremoloMode) { bgColor = '#2980e3'; }
      else if (holeNum >= 7 && holeNum <= 10) { bgColor = '#f59e0b'; } 
      else { bgColor = '#1e293b'; }
    }
  }

  const isScaleComponent = scaleNotesResult && scaleNotesResult.includes(rawNoteWithOctave.replace(/\d+/g, ''));
  const dynamicThemeColor = isTremoloMode ? getOctaveColor(rawNoteWithOctave) : '#ffffff';
  
  let textColor = dynamicThemeColor;
  if (useScaleHighlight && !isActive && isScaleComponent) { textColor = '#facc15'; }

  // 🎯 다이아토닉 및 크로마틱 모드에서도 도수 표시(`DEG`) 작동 시 절대 옥타브 가드 연동 수립
  // 🎯 이 부분만 수정! (scaleRootKey 전달)
  const dotsInfo = (isTremoloMode || displayLabelType === 'DEG') 
    ? calculateAbsoluteOctaveDots(rawNoteWithOctave, scaleRootKey) 
    : { position: 'none', count: 0 };


  const renderOctaveDots = () => {
    if (dotsInfo.position === 'none' || dotsInfo.count === 0) return null;
    const verticalAlignStyle = dotsInfo.position === 'top' ? { top: '3px' } : { bottom: '3px' };
    
    return (
      <div style={{
        position: 'absolute', left: 0, right: 0, ...verticalAlignStyle,
        display: 'flex', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: '4px', height: '8px', pointerEvents: 'none', zIndex: 15
      }}>
        {Array.from({ length: dotsInfo.count }).map((_, dIdx) => (
          <div key={dIdx} style={{ 
            width: '4px', height: '4px', 
            backgroundColor: isTremoloMode ? dynamicThemeColor : '#ffffff', 
            borderRadius: '50%', boxShadow: '0 1px 2px rgba(0,0,0,0.8)' 
          }} />
        ))}
      </div>
    );
  };

  return (
    <div 
      style={{ 
        width: '100%', height: '100%', margin: '2px 0', borderRadius: '12px', border: borderStyle, backgroundColor: bgColor, 
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'visible', cursor: 'pointer', padding: '2px 0', boxSizing: 'border-box', ...GLOBAL_NO_SELECT_STYLE 
      }} 
      onMouseDown={() => onStart(rawNoteWithOctave)} onMouseUp={onStop} onMouseLeave={onStop} onTouchStart={() => onStart(rawNoteWithOctave)} onTouchEnd={onStop}
    >
      {renderOctaveDots()} 
      
      {isTremoloMode ? (
        <svg viewBox="-50 0 200 42" preserveAspectRatio="xMidYMid meet" style={{ width: '160%', height: '80%', overflow: 'visible', pointerEvents: 'none', ...GLOBAL_NO_SELECT_STYLE, marginTop: dotsInfo.position === 'top' ? '4px' : '0px', marginBottom: dotsInfo.position === 'bottom' ? '4px' : '0px' }}>
          <text 
            x="50" y="24" textAnchor="middle" dominantBaseline="middle" 
            style={{ 
              fontWeight: '700', 
              fill: textColor, 
              zIndex: 10, 
              fontFamily: 'system-ui, -apple-system, sans-serif', 
              textShadow: 'none', 
              fontSize: displayLabel.length >= 2 ? '50px' : '54px', 
              ...GLOBAL_NO_SELECT_STYLE 
            }}
          >
            {displayLabel}
          </text> 
        </svg>
      ) : (
        <span style={{ fontWeight: '600', fontSize: '24px', color: textColor, zIndex: 10, pointerEvents: 'none', whiteSpace: 'nowrap', textShadow: 'none', ...GLOBAL_NO_SELECT_STYLE }}>{displayLabel}</span>
      )}
      {isActive && <div style={{ position: 'absolute', left: `${indicatorLeft}%`, width: '4px', height: '100%', backgroundColor: 'rgba(255,255,255,0.9)', zIndex: 5 }} />}
    </div>
  );
} // 👈 💡 [NoteBox 함수 완전 마감 결합 완료]

const MODAL_STYLE = {
  modalOverlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.85)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 2000 },
  modalContent: { backgroundColor: '#111827', width: '600px', maxWidth: '90vw', maxHeight: '80vh', overflowY: 'auto', borderRadius: '28px', padding: '35px', border: '1px solid #374151', color: 'white', boxShadow: '0 20px 50px rgba(0,0,0,0.6)', fontFamily: '"Noto Sans KR", sans-serif' },
  saveBtn: { width: '100%', padding: '16px', borderRadius: '12px', border: 'none', backgroundColor: '#10b981', color: 'black', fontWeight: '700', fontSize: '18px', cursor: 'pointer', marginTop: '12px', fontFamily: 'inherit' }
};

// =========================================================================
// 🎛️ 메인 App 컴포넌트 내부 스코프 진입 구역
// =========================================================================
function App({ activeMode, onGoHome }) {
  const [tDisplayLabelType, setTDisplayLabelType] = useState('ENG'); 
// -----------------------------------------------------------------------
// 🎯 트레몰로 하모니카 4행 레이어 표기 옵션 상태 필드 (기본값: 방향 표시 'ARROW')
// -----------------------------------------------------------------------
const [tFooterDisplayMode, setTFooterDisplayMode] = useState('ARROW'); // 'ARROW' | 'NUMBER' | 'HIDDEN'


  const getTremoloDisplayLabel = (noteName, isTopRow, harpKey = 'C') => {
    if (!noteName) return "";
    
    // 1. 숫자를 제외한 순수 영문 계명 정밀 추출 및 노이즈 기호 전면 청소
    let pureLabel = noteName.replace(/\d+/g, '')
      .replace(/[\u0300-\u036f\u0307\u0308\u0323\u0324]/g, '')
      .normalize('NFC')
      .trim();

    // 🎯 [요청사양 반영] 플랫(b) 기호가 매립된 임시 기호표 음들은 보기 좋은 샵(#) 기호로 완벽하게 선행 일제 변환
    if (pureLabel === "Db") pureLabel = "C#";
    if (pureLabel === "Eb") pureLabel = "D#";
    if (pureLabel === "Gb") pureLabel = "F#";
    if (pureLabel === "Ab") pureLabel = "G#";
    if (pureLabel === "Bb") pureLabel = "A#";

    // 2. 셋팅 메뉴 옵션(tDisplayLabelType)에 따른 최종 다국적 음이름 치환 연산 기동
    if (tDisplayLabelType === 'KOR') {
      const tremoloKoreanMap = {
        "C": "도", "C#": "도#", "D": "레", "D#": "레#", "E": "미", "F": "파", "F#": "파#",
        "G": "솔", "G#": "솔#", "A": "라", "A#": "라#", "B": "시"
      };
      return tremoloKoreanMap[pureLabel] || pureLabel;
    } 
    else if (tDisplayLabelType === 'DEG') {
      const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
      const matchedIndex = names.indexOf(pureLabel);
      if (matchedIndex !== -1) {
        // 🎯 메인 화면에서 선택된 하프 키(harpKey)의 순수 루트를 기준으로 1도 도수 계산
        const pureRoot = (harpKey || tCurrentKey || 'C').replace('L', '').replace('High ', '').trim();
        return getDegreeLabel(matchedIndex, pureRoot);
      }
    }

    // 기본 스탠다드 영문 모드(ENG)
    return pureLabel;
  };

  // -----------------------------------------------------------------------
  // 🅰️ 다이아토닉 전용 독립 상태 필드 (표기 기본값: 영문 음이름 'ENG')
  // -----------------------------------------------------------------------
  const [dCurrentKey, setDCurrentKey] = useState('C');
  const [dIsLowKey, setDIsLowKey] = useState(false);
  const [dSelectedTuning, setDSelectedTuning] = useState('Richter');
  const [dScaleRootKey, setDScaleRootKey] = useState('C');
  const [dSelectedScale, setDSelectedScale] = useState('Major / Ionian');
  const [dBaseFreq, setDBaseFreq] = useState(442);
  const [dTolerance, setDTolerance] = useState(10);
  const [dDisplayLabelType, setDDisplayLabelType] = useState('ENG'); // 💡 [신규 탑재]

  // -----------------------------------------------------------------------
  // 🅱️ 크로마틱 전용 독립 상태 필드 (표기 기본값: 영문 음이름 'ENG')
  // -----------------------------------------------------------------------
  const [cCurrentKey, setCCurrentKey] = useState('C');
  const [cIsLowKey, setCIsLowKey] = useState(false); 
  const [cHoleCount, setCHoleCount] = useState(12); // 👈 [신규 추가] 12홀 / 16홀 선택 상태 (기본값: 12)
  const [cSelectedTuning, setCSelectedTuning] = useState('Standard');
  const [cScaleRootKey, setCScaleRootKey] = useState('C');
  const [cSelectedScale, setCSelectedScale] = useState('Major / Ionian');
  const [cBaseFreq, setCBaseFreq] = useState(440);
  const [cTolerance, setCTolerance] = useState(10);
  const [cDisplayLabelType, setCDisplayLabelType] = useState('ENG'); // 💡 [신규 탑재]

  // -----------------------------------------------------------------------
  // 🎯 🆃 트레몰로 하모니카 전용 완전히 분리된 독립 상태 필드
  // -----------------------------------------------------------------------
  const [tCurrentKey, setTCurrentKey] = useState('C');
  const [tIsLowKey, setTIsLowKey] = useState(false);
  
  // 💡 [교정 완결]: 앱 초기 구동 시 '메이저#/마이너 하모니카 숨기기'가 적용된 상태에서 2행만 먼저 보이도록 기틀을 잡습니다.
  const [tSelectedTuning, setTSelectedTuning] = useState('HideAll'); 
  
  const [tScaleRootKey, setTScaleRootKey] = useState('C');
  const [tSelectedScale, setTSelectedScale] = useState('Major / Ionian');
  const [tBaseFreq, setTBaseFreq] = useState(442);
  const [tTolerance, setTTolerance] = useState(10);


  // -----------------------------------------------------------------------
  // 🔄 활성화된 모드(Diatonic / Chromatic / Tremolo)에 따른 런타임 변수 마스터 바인딩
  // -----------------------------------------------------------------------
  const isChrom = activeMode === 'chromatic';
  const isTremolo = activeMode === 'tremolo';
  
  const currentKey = isTremolo ? tCurrentKey : (isChrom ? cCurrentKey : dCurrentKey);
  const isLowKey = isTremolo ? tIsLowKey : (isChrom ? cIsLowKey : dIsLowKey); 
  const selectedTuning = isTremolo ? tSelectedTuning : (isChrom ? cSelectedTuning : dSelectedTuning);
  const scaleRootKey = isTremolo ? tScaleRootKey : (isChrom ? cScaleRootKey : dScaleRootKey);
  const selectedScale = isTremolo ? tSelectedScale : (isChrom ? cSelectedScale : dSelectedScale);
  const baseFreq = isTremolo ? tBaseFreq : (isChrom ? cBaseFreq : dBaseFreq);
  const tolerance = isTremolo ? tTolerance : (isChrom ? cTolerance : dTolerance);
  // 💡 [신규 탑재]: 현재 활성화된 모드(다이아토닉/크로마틱/트레몰로)에 따라 표기 방식 상태를 마스터 바인딩합니다.
  const displayLabelType = isTremolo ? tDisplayLabelType : (isChrom ? cDisplayLabelType : dDisplayLabelType);
  // eslint-disable-next-line
  const setDisplayLabelType = isTremolo ? setTDisplayLabelType : (isChrom ? setCDisplayLabelType : setDDisplayLabelType);

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🎯 [교정 완결]: 다이아토닉 및 크로마틱 모드까지 커버하는 전 기종 통합 도수 선법 변환 엔진
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // eslint-disable-next-line
  const getCommonDisplayLabel = (noteName) => {
    if (!noteName) return "";
    
    let pureLabel = noteName.replace(/\d+/g, '')
      .replace(/[\u0300-\u036f\u0307\u0308\u0323\u0324]/g, '')
      .normalize('NFC')
      .trim();

    if (pureLabel === "C#") pureLabel = "Db";
    if (pureLabel === "D#") pureLabel = "Eb";
    if (pureLabel === "F#") pureLabel = "Gb";
    if (pureLabel === "G#") pureLabel = "Ab";
    if (pureLabel === "A#") pureLabel = "Bb";
        if (displayLabelType === 'DEG') {
      const names = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
      const enharmonicMap = { "C#": "Db", "D#": "Eb", "F#": "Gb", "G#": "Ab", "A#": "Bb" };
      
      // 1. 현재 음정의 인덱스(0~11) 찾기 (F# 등 샵 표기 호환 가드 포함)
      const normalizedNote = enharmonicMap[pureLabel] || pureLabel;
      const matchedIndex = names.indexOf(normalizedNote);

      if (matchedIndex !== -1) {
        // 2. 현재 활성화된 모드의 선택된 하프 키 추출
        const currentKeyStr = isTremolo 
          ? (typeof tCurrentKey !== 'undefined' ? tCurrentKey : 'C')
          : isChrom 
            ? (typeof cCurrentKey !== 'undefined' ? cCurrentKey : 'C') 
            : (typeof dCurrentKey !== 'undefined' ? dCurrentKey : 'C');
        
        // 'LC', 'High G' 등 접두사 제거 후 순수 루트 음이름 추출
        const rawRoot = currentKeyStr.replace('L', '').replace('High ', '');
        const normalizedRoot = enharmonicMap[rawRoot] || rawRoot;
        const rootIndex = names.indexOf(normalizedRoot);
        const safeRootOffset = rootIndex !== -1 ? rootIndex : 0;

        // 3. 선택된 키의 루트를 1도(인덱스 0)로 맞춘 상대 반음 거리 계산
        const relativeIndex = (matchedIndex - safeRootOffset + 12) % 12;
        const degreeMap = ["1", "2b", "2", "3b", "3", "4", "5b", "5", "6b", "6", "7b", "7"];
        return degreeMap[relativeIndex];
      }
    }
    return pureLabel;
  };


  // 상태 변경용 통합 매핑 핸들러 라우팅
  const setCurrentKey = isTremolo ? setTCurrentKey : (isChrom ? setCCurrentKey : setDCurrentKey);
  const setIsLowKey = isTremolo ? setTIsLowKey : (isChrom ? setCIsLowKey : setDIsLowKey);
  const setSelectedTuning = isTremolo ? setTSelectedTuning : (isChrom ? setCSelectedTuning : setDSelectedTuning);
  const setScaleRootKey = isTremolo ? setTScaleRootKey : (isChrom ? setCScaleRootKey : setDScaleRootKey);
  const setSelectedScale = isTremolo ? setTSelectedScale : (isChrom ? setCSelectedScale : setDSelectedScale);
  const setBaseFreq = isTremolo ? setTBaseFreq : (isChrom ? setCBaseFreq : setDBaseFreq);
  const setTolerance = isTremolo ? setTTolerance : (isChrom ? setCTolerance : setDTolerance);

  // -----------------------------------------------------------------------
  // 🎛️ 오디오 공통 하드웨어 및 기능 상태 필드
  // -----------------------------------------------------------------------
  const [activeNote, setActiveNote] = useState(null);
  const [centsOff, setCentsOff] = useState(0);
  const [isListening, setIsListening] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showRecordPanel, setShowRecordPanel] = useState(false); 
  const [showTunerPanel, setShowTunerPanel] = useState(false);
  const [showTunerSettings, setShowTunerSettings] = useState(false);
  const [tunerDisplayMode, setTunerDisplayMode] = useState('gauge'); // 'gauge'(각도기 튜너) | 'layer'(홀 레이어 튜너)
  const [isMonitoring, setIsMonitoring] = useState(true); // 실시간 리버브 모니터링 ON/OFF 상태
  const monitorGain = useRef(null);    
  const [isPlaying, setIsPlaying] = useState(false);
  /* eslint-disable-next-line no-unused-vars */
  const [fileName, setFileName] = useState("No file");
  /* eslint-disable-next-line no-unused-vars */
  const [showOverbanding, setShowOverbanding] = useState(true);

  // 3초 카운트다운 및 하이라이트 제어 상태 세트
  const [countdown, setCountdown] = useState(null); 
  const [useScaleHighlight, setUseScaleHighlight] = useState(false);
  const [sensitivityReduction, setSensitivityReduction] = useState(0);

  // 배킹 트랙 속도 및 반음 키 전조 제어용 상태
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [pitchKeyOffset, setPitchKeyOffset] = useState(0);
  // 볼륨 및 공간계 설정 상태
  const [mrVolume, setMrVolume] = useState(0.4);
  const [micVolume, setMicVolume] = useState(0.8);
  const [synthVolume, setSynthVolume] = useState(0.5);
  const [useReverb, setUseReverb] = useState(true);
  // eslint-disable-next-line
  const [reverbMode, setReverbMode] = useState('standard');
  const [reverbWet, setReverbWet] = useState(0.2);

  // 녹음 트랙 미디어 관리 상태
  const [recordedUrl, setRecordedUrl] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isRecordedPlaying, setIsRecordedPlaying] = useState(false);

  // 오디오 그래프 Refs
  const analyser = useRef(null);
  const synth = useRef(null);
  const trackPlayer = useRef(null);
  const shifter = useRef(null);
  const recorder = useRef(null);
  const mixedBus = useRef(null);
  const mrGain = useRef(null);
  const micGain = useRef(null);
  const synthGain = useRef(null);
  const micInput = useRef(null);
  const stdVerb = useRef(null);
  const springVerb = useRef(null); 
  const springSlap = useRef(null);
  const toneFilter = useRef(null);
  const isListeningRef = useRef(false);
  const animationFrameRef = useRef(null);
  const audioPlaybackRef = useRef(null);

  // 하울링 0% 차단 및 마이크 독립 레코더 그래프 빌드
    useEffect(() => {
    const limiter = new Tone.Limiter(-1).toDestination();
    const recordLimiter = new Tone.Limiter(-1.5);
    mixedBus.current = new Tone.Gain(1).connect(recordLimiter);

    recorder.current = new Tone.Recorder();
    recordLimiter.connect(recorder.current);

    mrGain.current = new Tone.Gain(mrVolume);
    // 음 깨짐 및 울렁거림 방지를 위한 windowSize 최적화
    shifter.current = new Tone.PitchShift({
      pitch: pitchKeyOffset,
      windowSize: 0.08,
      delayTime: 0,
      feedback: 0
    });
    shifter.current.connect(mrGain.current);
    mrGain.current.connect(limiter);
    mrGain.current.connect(mixedBus.current);

    // 🎯 1. 병렬 Send 방식이므로 각 이펙터의 내부 wet은 1.0(100% 잔향만 출력)으로 고정
    stdVerb.current = new Tone.Reverb({ decay: 2.8, wet: 1.0 });
    springVerb.current = new Tone.Reverb({ decay: 3.8, wet: 1.0 });
    springSlap.current = new Tone.FeedbackDelay({ delayTime: "32n", feedback: 0.25, wet: 1.0 });
    toneFilter.current = new Tone.Filter(2800, "highpass");

    // 🎯 2. 리버브 임펄스 응답(IR) 버퍼 즉시 생성 (리버브 무음 버그 방지)
    stdVerb.current.generate().catch(() => {});
    springVerb.current.generate().catch(() => {});

    // 🎯 3. 리버브 효과량(reverbWet)을 독립 제어하는 Send Gain 노드 연결
    const stdSend = new Tone.Gain(useReverb && reverbMode === 'standard' ? reverbWet : 0);
    const springSend = new Tone.Gain(useReverb && reverbMode === 'spring' ? reverbWet : 0);
    stdVerb.current._sendGain = stdSend;
    springVerb.current._sendGain = springSend;

    stdSend.chain(stdVerb.current, mixedBus.current);
    springSend.chain(springSlap.current, toneFilter.current, springVerb.current, mixedBus.current);
    monitorGain.current = new Tone.Gain(isMonitoring ? 1 : 0).connect(limiter);
    stdVerb.current.connect(monitorGain.current);
    springVerb.current.connect(monitorGain.current);


    micGain.current = new Tone.Gain(micVolume);
    micGain.current.connect(mixedBus.current); // 순수 원음(Dry) 녹음 라인
    micGain.current.connect(stdSend);          // Standard 리버브(Wet) 녹음 라인
    micGain.current.connect(springSend);       // Spring 리버브(Wet) 녹음 라인

    synthGain.current = new Tone.Gain(synthVolume).connect(limiter);
    synthGain.current.connect(mixedBus.current);

    return () => {
      cancelAnimationFrame(animationFrameRef.current);
      synth.current?.dispose();
      trackPlayer.current?.dispose();
      shifter.current?.dispose();
      recorder.current?.dispose();
      mrGain.current?.dispose();
      micGain.current?.dispose();
      synthGain.current?.dispose();
      micInput.current?.dispose();
      stdVerb.current?._sendGain?.dispose();
      springVerb.current?._sendGain?.dispose();
      stdVerb.current?.dispose();
      springVerb.current?.dispose();
      springSlap.current?.dispose();
      toneFilter.current?.dispose();
      mixedBus.current?.dispose();
      limiter.dispose();
      recordLimiter.dispose();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 🎯 리버브 ON/OFF, 모드(STANDARD/SPRING), 효과량(reverbWet) 실시간 반영
  useEffect(() => {
    if (!stdVerb.current || !springVerb.current) return;
    const activeWet = useReverb ? reverbWet : 0;
    const stdSend = stdVerb.current._sendGain;
    const springSend = springVerb.current._sendGain;

    if (stdSend && springSend) {
      if (reverbMode === 'standard') {
        stdSend.gain.rampTo(activeWet, 0.1);
        springSend.gain.rampTo(0, 0.1);
      } else {
        stdSend.gain.rampTo(0, 0.1);
        springSend.gain.rampTo(activeWet, 0.1);
      }
    }
  }, [useReverb, reverbMode, reverbWet]);

  useEffect(() => {
    if (monitorGain.current) monitorGain.current.gain.rampTo(isMonitoring ? 1 : 0, 0.05);
  }, [isMonitoring]);
  useEffect(() => { if (mrGain.current) mrGain.current.gain.rampTo(mrVolume, 0.1); }, [mrVolume]);
  useEffect(() => { if (micGain.current) micGain.current.gain.rampTo(micVolume, 0.1); }, [micVolume]);
  useEffect(() => { if (synthGain.current) synthGain.current.gain.rampTo(synthVolume, 0.1); }, [synthVolume]);
  // 🎯 배속(0.3x~3.0x) 변경 시 원음 피치가 변하지 않도록 자동 보정 + 피치 오프셋 통합 적용
  useEffect(() => {
    if (trackPlayer.current) {
      trackPlayer.current.playbackRate = playbackRate;
    }
    if (shifter.current) {
      const ratePitchCompensation = -12 * Math.log2(playbackRate || 1);
      shifter.current.pitch = pitchKeyOffset + ratePitchCompensation;
    }
  }, [playbackRate, pitchKeyOffset]);

  // 1. 설정창 내부 스위치 토글 및 하프 키 변경 전조 마스터 핸들러 선언
  const handleHarpKeyChange = (newKey) => {
    setCurrentKey(newKey);
    const targetRootKey = newKey.replace('L', '').replace('High ', '');
    setScaleRootKey(targetRootKey);            
    setSelectedScale('Major / Ionian');        
  };

  // 2. 가상돔 고속 라우팅 스위칭용 함수 정의
  // eslint-disable-next-line no-unused-vars
  const navigateToCircle = () => { 
    window.location.hash = '#/circle-of-fifths';
  };

  // 3. 다이아토닉 튜닝 동적 바인딩 가드 락
  const ACTIVE_LAYOUT = TUNING_LAYOUTS[selectedTuning] || TUNING_LAYOUTS[selectedTuning.replace(' Minor', '')] || TUNING_LAYOUTS['Richter'];

  // 4. 실시간 화성학 스케일 연산 엔진 
  const baseNoteNames = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  const scaleDefinitions = {
    'Major / Ionian': "0,2,4,5,7,9,11,12",
    'Dorian': "0,2,3,5,7,9,10,12",
    'Phrygian': "0,1,3,5,7,8,10,12",
    'Lydian': "0,2,4,6,7,9,11,12",
    'Mixolydian': "0,2,4,5,7,9,10,12",
    'Aeolian / Natural Minor': "0,2,3,5,7,8,10,12",
    'Harmonic Minor': "0,2,3,5,7,8,11,12", 
    'Locrian': "0,1,3,5,6,8,10,12",
    'Major Pentatonic': "0,2,4,7,9,12",
    'Major Blues': "0,2,3,4,7,9,12",
    'Minor Pentatonic': "0,3,5,7,10,12",
    'Minor Blues': "0,3,5,6,7,10,12"
  };

  const calculateScaleNotes = () => {
    const rootIndex = baseNoteNames.indexOf(scaleRootKey);
    if (rootIndex === -1) return [];
    const offsetString = scaleDefinitions[selectedScale] || "0,2,4,5,7,9,11,12";
    const offsets = offsetString.split(',').map(num => parseInt(num, 10));
    return offsets.map(offset => {
      const targetIndex = (rootIndex + offset) % 12;
      return baseNoteNames[targetIndex];
    });
  };

  const scaleNotesResult = calculateScaleNotes();

   // =========================================================================
  // 🔄 [교정 완결] 크로마틱/트레몰로 하프키 전조 시스템 완벽 통합 계명 변환 엔진
  // =========================================================================
  const getNoteName = (semi) => {
    if (semi === null) return null;
    const names = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
    let resultNote = "";
    
    if (isTremolo) {
      // 🆃 트레몰로 전용 독립 하프키 오프셋 연산 기동
      const keyOffset = TREMOLO_KEYS[tCurrentKey] || 0;
      const absoluteSemi = semi + keyOffset + (4 * 12);
      resultNote = names[((absoluteSemi % 12) + 12) % 12] + Math.floor(absoluteSemi / 12);
    } 
    else if (isChrom) {
      // 🎯 [크로마틱 먹통 결함 완치 패치 구역]: 
      // 크로마틱 모드에서도 사용자가 세팅창에서 선택한 하프키 변수(cCurrentKey)를 정밀 파싱하여
      // 반음 주파수 거리를 실시간으로 동적 변조 전조 계산하도록 링크 파이프라인을 정상 연결했습니다!
      const chromaticKeyOffsetMap = {
        'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11
      };
      
      // 세팅창의 크로마틱 베이스 키 데이터를 안정적으로 추출 (기본점 4옥타브 매립)
      const chromOffset = chromaticKeyOffsetMap[cCurrentKey] || 0;
      const absoluteSemi = semi + chromOffset + (4 * 12); // 스탠다드 4옥타브 베이스 축선 수립
      resultNote = names[((absoluteSemi % 12) + 12) % 12] + Math.floor(absoluteSemi / 12);
    } 
    else {
      // 🅰️ 다이아토닉 전용 로직 완벽 보존 가드 (손상 전면 차단)
      const keyData = isLowKey 
        ? (lowKeys[currentKey] || { semi: 0, oct: 3 }) 
        : (standardKeys[currentKey] || { semi: 0, oct: 4 });
      const absoluteSemi = semi + keyData.semi + (keyData.oct * 12);
      resultNote = names[((absoluteSemi % 12) + 12) % 12] + Math.floor(absoluteSemi / 12);
    }

    // 글로벌 합성 노이즈 특수 기호 문자열 강제 세척 가드 유지
    return resultNote
      .replace(/[\u0300-\u036f\u0307\u0308\u0323\u0324]/g, '')
      .normalize('NFC')
      .replace(/[Åå]/g, 'A').replace(/[Ėė]/g, 'E').replace(/[Ċċ]/g, 'C')
      .replace(/[Ġġ]/g, 'G').replace(/[Ḃḃ]/g, 'B').replace(/[Ḋḋ]/g, 'D');
  };


  // =========================================================================
  // 🎯 [트레몰로 상단 2중열 부하 하프 연산] 메이저: 반음 위(+1) / 마이너: 단3도 아래(-3)
  // =========================================================================

  const handleNoteStart = async (note) => {
    if (!note) return;
    if (Tone.context.state !== 'running') await Tone.start();
    if (!synth.current) {
      synth.current = new Tone.MonoSynth({ oscillator: { type: "triangle8" } }).connect(synthGain.current);
    }
    synth.current.triggerAttack(note);
    setActiveNote(note);
  };

  const handleNoteStop = () => {
    if (synth.current) synth.current.triggerRelease();
    if (!isListeningRef.current) setActiveNote(null);
  };
// eslint-disable-next-line no-unused-vars
  function autoCorrelate(buf, sampleRate) {
    let SIZE = buf.length, rms = 0;
    for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
    if (Math.sqrt(rms / SIZE) < 0.0004) return -1;

    let r1 = 0, r2 = SIZE - 1, thres = 0.04; 
    for (let i = 0; i < SIZE / 2; i++) if (Math.abs(buf[i]) < thres) { r1 = i; break; }
    for (let i = 1; i < SIZE / 2; i++) if (Math.abs(buf[SIZE - i]) < thres) { r2 = SIZE - i; break; }
    const sliced = buf.slice(r1, r2);
    if (sliced.length === 0) return -1;

    let c = new Array(sliced.length).fill(0);
    for (let i = 0; i < sliced.length; i++) {
      for (let j = 0; j < sliced.length - i; j++) c[i] = c[i] + sliced[j] * sliced[j + i];
    }
    
    let d = 0; while (c[d] > c[d + 1]) d++;
    let maxval = -1, maxpos = -1;
    for (let i = d; i < sliced.length; i++) {
      if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
    }
    if (maxpos === -1 || maxpos === 0) return -1;
    return sampleRate / maxpos;
  }
  const startMic = async () => {
    try {
      if (Tone.context.state !== 'running') await Tone.start();

      if (!micInput.current) {
        micInput.current = new Tone.UserMedia();
        await micInput.current.open({
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        });
        
        analyser.current = Tone.getContext().createAnalyser();
        analyser.current.fftSize = 2048; 
        
        // 🎯 1. 튜너 분석 전용 프리앰프 (거리를 두고 불어도 인식되도록 분석 신호만 3.5배 증폭)
        const tunerPreAmp = Tone.getContext().createGain();
        tunerPreAmp.gain.value = 3.5;

        // 🎯 2. 튜너 분석 전용 로우패스 필터 (3배음 G 점프 방지)
        const tunerFilter = Tone.getContext().createBiquadFilter();
        tunerFilter.type = 'lowpass';
        tunerFilter.frequency.value = 2400;

        micInput.current.connect(tunerPreAmp);
        tunerPreAmp.connect(tunerFilter);
        tunerFilter.connect(analyser.current);

        // 녹음 및 모니터 라인은 증폭/필터 없이 원본 신호 그대로 유지
        micInput.current.connect(micGain.current);
      }

      setIsListening(true);
      isListeningRef.current = true;

      const updateLoop = () => {
        if (!analyser.current || !isListeningRef.current) return;
        const buf = new Float32Array(analyser.current.fftSize);
        analyser.current.getFloatTimeDomainData(buf);

        const freq = detectFundamentalPitchYIN(buf, Tone.getContext().sampleRate, sensitivityReduction);

        if (freq && freq > 120 && freq < 4200) { 
          const n = 12 * Math.log2(freq / baseFreq) + 69;
          const roundedN = Math.round(n);
          const names = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
          const detectedNoteName = names[(roundedN % 12 + 12) % 12] + (Math.floor(roundedN / 12) - 1);

          setActiveNote(detectedNoteName);
          setCentsOff(Math.floor((n - roundedN) * 100));
        } else {
          if (!synth.current || synth.current.envelope.value === 0) {
            setActiveNote(null);
            setCentsOff(0);
          }
        }
        animationFrameRef.current = requestAnimationFrame(updateLoop);
      };
      updateLoop();
    } catch (err) { 
      alert("Mic access denied."); 
    }
  };
  
  const stopMic = () => {
    cancelAnimationFrame(animationFrameRef.current);
    if (micInput.current) { micInput.current.close(); micInput.current = null; }
    setIsListening(false);
    isListeningRef.current = false;
    setActiveNote(null);
  };

  const handleBackingTrackLoaded = (fileUrl, name) => {
    setFileName(name);
    if (trackPlayer.current) {
      try { trackPlayer.current.dispose(); } catch (e) { console.log("Player dispose ignored", e); }
    }
    
    const targetOutput = (shifter.current && typeof shifter.current.connect === 'function') 
      ? shifter.current 
      : Tone.getDestination();

    trackPlayer.current = new Tone.Player({ 
      url: fileUrl, fadeIn: 0.1, fadeOut: 0.1, playbackRate: playbackRate 
    }).connect(targetOutput);
  };

  const toggleTrack = async () => {
    if (!trackPlayer.current) return alert("Upload MR file first!");
    await Tone.start();
    if (isPlaying) { 
      trackPlayer.current.stop(); 
      setIsPlaying(false); 
    } else { 
      trackPlayer.current.start(); 
      setIsPlaying(true); 
    }
  };

  const toggleRecording = async () => {
    await Tone.start();
    if (!isRecording) {
      setRecordedUrl(null);
      const beepSynth = new Tone.Oscillator(1000, "sine").toDestination();
      let count = 3;
      setCountdown(count);
      beepSynth.start().stop("+0.5");

      const intervalId = setInterval(() => {
        count -= 1;
        if (count > 0) {
          setCountdown(count);
          const nextBeep = new Tone.Oscillator(1000, "sine").toDestination();
          nextBeep.start().stop("+0.5");
        } else {
          clearInterval(intervalId);
          setCountdown(null);
          if (mrGain.current && mrGain.current.gain) {
            mrGain.current.gain.setValueAtTime(mrVolume, Tone.getContext().currentTime);
          }
          if (micGain.current && micGain.current.gain) {
            const boostedMicVolume = Math.min(2.5, micVolume * 2.2); 
            micGain.current.gain.setValueAtTime(boostedMicVolume, Tone.getContext().currentTime);
          }
          recorder.current.start();
          setIsRecording(true);
        }
      }, 1000);
    } else {
      const recordedBlob = await recorder.current.stop();
      const blobUrl = URL.createObjectURL(recordedBlob);
      setRecordedUrl(blobUrl);
      setIsRecording(false);
      if (audioPlaybackRef.current) audioPlaybackRef.current.src = blobUrl;
    }
  };

  const toggleRecordedPlayback = () => {
    if (!recordedUrl) return alert("No recorded track found!");
    if (!audioPlaybackRef.current) {
      audioPlaybackRef.current = new Audio(recordedUrl);
      audioPlaybackRef.current.onended = () => setIsRecordedPlaying(false);
    }
    if (isRecordedPlaying) {
      audioPlaybackRef.current.pause();
      setIsRecordedPlaying(false);
    } else {
      audioPlaybackRef.current.play();
      setIsRecordedPlaying(true);
    }
  };
 
  // -----------------------------------------------------------------------
  // 💡 [여기서부터 바인딩] 이 return ( 문장 바로 아랫줄부터 Part 3 소스코드가 직관적으로 연결됩니다!
  // -----------------------------------------------------------------------
  return (
    <div style={{ ...BOX_STYLE.container, position: 'relative' }}>
      <div style={BOX_STYLE.contentWrapper}>

        {/* 🛠️ 최상단 제어 툴바 (좌측 Harp Key / 우측 5개 버튼 정렬) */}
        <div style={{ 
          width: '100%', 
          maxWidth: (!isChrom && !isTremolo) ? '1000px' : ((isTremolo || (isChrom && cHoleCount === 16)) ? '100%' : '1200px'),
          margin: '0 auto 1.5vh auto', 
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          boxSizing: 'border-box', 
          flexShrink: 1,                    
          fontSize: 'calc(10px + 0.4vmin)',
          position: 'relative',
          zIndex: 400
        }}>

          {/* 좌측: Harp Key 선택 영역 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ fontSize: '18px', fontWeight: '900', color: '#94a3b8', whiteSpace: 'nowrap' }}>
              Harp Key
            </span>
            <select 
              style={{ ...BOX_STYLE.selectBox, height: '45px', padding: '0 14px', display: 'flex', alignItems: 'center', flexShrink: 0, pointerEvents: 'auto', cursor: 'pointer' }} 
              value={isTremolo ? tCurrentKey : (isChrom ? cCurrentKey : currentKey)} 
              onChange={(e) => {
                const val = e.target.value;
                if (isTremolo) {
                  setTCurrentKey(val);
                  setTScaleRootKey(val);
                } else if (isChrom) {
                  const pureRootKey = val.replace('L', '').replace('High ', '');
                  setCCurrentKey(val);
                  setCScaleRootKey(pureRootKey);
                  setCSelectedScale('Major / Ionian');
                } else {
                  handleHarpKeyChange(val);
                }
              }}
              disabled={false} 
            >
              {isTremolo ? (
                ["E", "F", "F#", "G", "G#", "A", "A#", "B", "C", "C#", "D", "D#"].map(k => (
                  <option key={k} value={k}>{k}</option>
                ))
              ) : isChrom ? (
                ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"].map(k => (
                  <option key={k} value={k}>{k}</option>
                ))
              ) : (
                !isLowKey ? Object.keys(standardKeys).map(k => <option key={k} value={k}>{k}</option>) : Object.keys(lowKeys).map(k => <option key={k} value={k}>{k}</option>)
              )}
            </select>
          </div>

          {/* 우측: [Home] - [RECORD] - [TUNNER] - [Mic] - [Settings] 버튼 그룹 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button onClick={onGoHome} style={{ ...BOX_STYLE.settingsBtn, height: '45px', padding: '0 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#1e293b', borderColor: '#475569', borderRadius: '12px', flexShrink: 0 }} title="Return to Main Portal Hub">
              <Home size={18} style={{ color: '#10b981' }} />
            </button>

            <button onClick={() => setShowRecordPanel(prev => !prev)} style={{ height: '45px', padding: '0 16px', borderRadius: '12px', backgroundColor: showRecordPanel ? '#2563eb' : '#1e293b', border: showRecordPanel ? '1px solid #60a5fa' : '1px solid #475569', color: '#ffffff', fontSize: '13px', fontWeight: '800', letterSpacing: '0.5px', cursor: 'pointer', flexShrink: 0 }}>
              RECORD
            </button>

            <button 
              onClick={() => {
                if (showTunerPanel) {
                  setShowTunerPanel(false);
                  setShowTunerSettings(false);
                } else {
                  setTunerDisplayMode('gauge'); // 기본은 각도기 튜너로 시작
                  setShowTunerPanel(true);
                }
              }} 
              style={{ height: '45px', padding: '0 16px', borderRadius: '12px', backgroundColor: showTunerPanel ? '#2563eb' : '#1e293b', border: showTunerPanel ? '1px solid #60a5fa' : '1px solid #475569', color: '#ffffff', fontSize: '13px', fontWeight: '800', letterSpacing: '0.5px', cursor: 'pointer', flexShrink: 0 }}
            >
              TUNNER
            </button>

            <button onClick={isListening ? stopMic : startMic} style={{ ...BOX_STYLE.micBtn, height: '45px', width: '56px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: isListening ? '#ef4444' : '#2563eb', borderRadius: '12px', flexShrink: 0 }} title={isListening ? 'MIC ACTIVE' : 'START MIC'}>
              <Mic size={20} style={{ color: '#ffffff' }} />
            </button>

            <button onClick={() => setShowSettings(true)} style={{ ...BOX_STYLE.settingsBtn, height: '45px', width: '48px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '12px', flexShrink: 0 }} title="Settings">
              <Settings size={20} />
            </button>
          </div>
        </div>
 
        {/* 🎯 [공통 오버레이 2] TUNNER 대형 반원형 게이지 레이어 (3대 모드 공통 적용) */}
        {/* 🎯 [공통 오버레이 2] TUNNER 대형 반원형 게이지 */}
        {showTunerPanel && tunerDisplayMode === 'gauge' && (() => {
          const activeBaseFreq = (isTremolo ? tBaseFreq : (isChrom ? cBaseFreq : dBaseFreq)) || 442;
          const activeTol = Math.max(1, Math.min(50, Number(tolerance) || 5));
          const isInTune = Boolean(activeNote) && Math.abs(centsOff || 0) <= activeTol;

          // Tolerance 설정값에 맞춰 녹색 허용 구간 각도기 호(Arc) 좌표 동적 계산 (-50~+50 cents = -80°~+80°)
          // const halfAngleDeg = (activeTol / 50) * 80;
          // const rad = (halfAngleDeg * Math.PI) / 180;
          // const arcR = 130;
          // const x1 = (160 - arcR * Math.sin(rad)).toFixed(2);
          // const y1 = (160 - arcR * Math.cos(rad)).toFixed(2);
          // const x2 = (160 + arcR * Math.sin(rad)).toFixed(2);
          // const y2 = (160 - arcR * Math.cos(rad)).toFixed(2);
          // const largeArcFlag = halfAngleDeg > 90 ? 1 : 0;
          // const tolArcPath = `M ${x1} ${y1} A ${arcR} ${arcR} 0 ${largeArcFlag} 1 ${x2} ${y2}`;

          // 바늘 회전 각도 (-50~+50 cents -> -80°~+80°)
          // const needleDeg = Math.max(-82, Math.min(82, (centsOff || 0) * 1.6));

                    return (
            <div style={{
              position: 'absolute', top: '76px', left: '50%', transform: 'translateX(-50%)',
              width: '94%', maxWidth: '640px', zIndex: 510,
              backgroundColor: isInTune ? 'rgba(16, 48, 32, 0.94)' : 'rgba(26, 30, 38, 0.94)',
              backdropFilter: 'blur(8px)',
              border: isInTune ? '1px solid #15803d' : '1px solid #334155',
              borderRadius: '16px', padding: '20px 24px 0px 24px',
              boxShadow: '0 18px 40px rgba(0, 0, 0, 0.8)',
              display: 'flex', flexDirection: 'column', alignItems: 'center', boxSizing: 'border-box',
              overflow: 'hidden',
              transition: 'background-color 0.15s, border-color 0.15s'
            }}>

              {/* 상단 헤더: 표준 피치 | 측정 음정 및 Hz | 기어 설정 및 닫기 버튼 */}
              <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ color: '#e2e8f0', fontSize: '18px', fontWeight: '600' }}>
                  A4 = {activeBaseFreq}Hz
                </span>

                <span style={{ color: '#fbbf24', fontSize: '16px', fontWeight: '700' }}>
                  {(() => {
                    if (!activeNote) return '--- : 0Hz';
                    const match = String(activeNote).match(/^([A-G][#b]?)(-?\d+)$/);
                    if (!match) return `${activeNote}`;
                    const semiMap = { "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11 };
                    const midi = (parseInt(match[2], 10) + 1) * 12 + (semiMap[match[1]] ?? 0);
                    const calcHz = activeBaseFreq * Math.pow(2, ((midi - 69) + ((centsOff || 0) / 100)) / 12);
                    return `${activeNote} : ${Math.round(calcHz)}Hz`;
                  })()}
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    onClick={() => setShowTunerSettings(prev => !prev)}
                    style={{
                      background: showTunerSettings ? '#2563eb' : 'transparent',
                      border: 'none', borderRadius: '8px', padding: '4px',
                      color: showTunerSettings ? '#ffffff' : '#94a3b8', cursor: 'pointer', display: 'flex', alignItems: 'center'
                    }}
                    title="튜너 세부 설정"
                  >
                    <Settings size={20} />
                  </button>
                  <button
                    onClick={() => { setShowTunerPanel(false); setShowTunerSettings(false); }}
                    style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '18px', fontWeight: 'bold', lineHeight: 1 }}
                    title="튜너 닫기"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* ⚙️ 기어 클릭 시 열리는 튜너 전용 설정 패널 */}
              {showTunerSettings && (
                <div style={{
                  width: '100%', backgroundColor: '#111827', border: '1px solid #334155',
                  borderRadius: '10px', padding: '12px 14px', marginBottom: '12px',
                  display: 'flex', flexDirection: 'column', gap: '10px', boxSizing: 'border-box'
                }}>
                  {/* 🎯 [맨 윗줄에 추가] 각도기 튜너 / 홀 레이어 튜너 전환 스위치 */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #1e293b', paddingBottom: '8px' }}>
                    <span style={{ color: '#cbd5e1', fontSize: '13px', fontWeight: '700' }}>튜너 표시 방식</span>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        onClick={() => setTunerDisplayMode('gauge')}
                        style={{
                          padding: '5px 10px', borderRadius: '6px', border: 'none', fontSize: '12px', fontWeight: '700', cursor: 'pointer',
                          backgroundColor: tunerDisplayMode === 'gauge' ? '#2563eb' : '#334155', color: '#ffffff'
                        }}
                      >
                        각도기 튜너
                      </button>
                      <button
                        onClick={() => { setTunerDisplayMode('layer'); setShowTunerSettings(false); }}
                        style={{
                          padding: '5px 10px', borderRadius: '6px', border: 'none', fontSize: '12px', fontWeight: '700', cursor: 'pointer',
                          backgroundColor: tunerDisplayMode === 'layer' ? '#10b981' : '#334155', color: tunerDisplayMode === 'layer' ? '#050a14' : '#ffffff'
                        }}
                      >
                        홀 레이어 튜너
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: '#cbd5e1', fontSize: '13px', fontWeight: '600' }}>표준 피치 (A4)</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        onClick={() => {
                          const next = Math.max(430, activeBaseFreq - 1);
                          if (isTremolo && typeof setTBaseFreq === 'function') setTBaseFreq(next);
                          else if (isChrom && typeof setCBaseFreq === 'function') setCBaseFreq(next);
                          else if (typeof setDBaseFreq === 'function') setDBaseFreq(next);
                        }}
                        style={{ width: '26px', height: '26px', borderRadius: '6px', border: 'none', backgroundColor: '#334155', color: '#fff', fontWeight: 'bold', cursor: 'pointer' }}
                      >-</button>
                      <span style={{ color: '#60a5fa', fontSize: '14px', fontWeight: '700', minWidth: '52px', textAlign: 'center' }}>{activeBaseFreq}Hz</span>
                      <button
                        onClick={() => {
                          const next = Math.min(450, activeBaseFreq + 1);
                          if (isTremolo && typeof setTBaseFreq === 'function') setTBaseFreq(next);
                          else if (isChrom && typeof setCBaseFreq === 'function') setCBaseFreq(next);
                          else if (typeof setDBaseFreq === 'function') setDBaseFreq(next);
                        }}
                        style={{ width: '26px', height: '26px', borderRadius: '6px', border: 'none', backgroundColor: '#334155', color: '#fff', fontWeight: 'bold', cursor: 'pointer' }}
                      >+</button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: '#cbd5e1', fontSize: '13px', fontWeight: '600' }}>튜너 허용 오차 (Tolerance)</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <input
                        type="range" min="1" max="25" step="1" value={activeTol}
                        onChange={(e) => typeof setTolerance === 'function' && setTolerance(Number(e.target.value))}
                        style={{ width: '100px', height: '4px' }}
                      />
                      <span style={{ color: '#84cc16', fontSize: '13px', fontWeight: '700', minWidth: '46px', textAlign: 'right' }}>±{activeTol}c</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: '#cbd5e1', fontSize: '13px', fontWeight: '600' }}>Tuner Sensitivity Reduction</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <input
                        type="range" min="0" max="100" step="5"
                        value={typeof sensitivityReduction !== 'undefined' ? sensitivityReduction : 50}
                        onChange={(e) => typeof setSensitivityReduction === 'function' && setSensitivityReduction(Number(e.target.value))}
                        style={{ width: '100px', height: '4px' }}
                      />
                      <span style={{ color: '#fbbf24', fontSize: '13px', fontWeight: '700', minWidth: '46px', textAlign: 'right' }}>
                        {typeof sensitivityReduction !== 'undefined' ? sensitivityReduction : 50}%
                      </span>
                    </div>
                  </div>
                </div>
              )}
              {/* 중앙 반원형 아날로그 게이지 (-50/+50 바닥 밀착 + 녹색 허용구간 눈금 정밀 일치) */}
              <svg viewBox="0 0 320 162" style={{ width: '100%', maxWidth: '580px', display: 'block', overflow: 'visible', marginTop: '6px' }}>
                {(() => {
                  const cx = 160;
                  const cy = 162;
                  const rInner = 123;
                  const rOuter = 137;
                  const arcR = 130; // rInner(123)와 rOuter(137)의 정중앙 반지름 (두께 14px -> 123~137 완벽 일치)

                  // ±50 cents = ±90° (좌우 -50, +50 눈금이 바닥선 y=162에 수평으로 딱 닿음)
                  const tolDeg = Math.min(90, (activeTol / 50) * 90);
                  const tolRad = (tolDeg * Math.PI) / 180;
                  const gx1 = (cx - arcR * Math.sin(tolRad)).toFixed(2);
                  const gy1 = (cy - arcR * Math.cos(tolRad)).toFixed(2);
                  const gx2 = (cx + arcR * Math.sin(tolRad)).toFixed(2);
                  const gy2 = (cy - arcR * Math.cos(tolRad)).toFixed(2);
                  const exactTolArc = `M ${gx1} ${gy1} A ${arcR} ${arcR} 0 0 1 ${gx2} ${gy2}`;

                  const fullNeedleDeg = Math.max(-90, Math.min(90, (centsOff || 0) * 1.8));

                  return (
                    <>
                      {/* 1. 허용 오차 범위 진입 시 내부 반원 짙은 녹색 하이라이트 */}
                      {isInTune && (
                        <path d={`M ${cx - arcR} ${cy} A ${arcR} ${arcR} 0 0 1 ${cx + arcR} ${cy} Z`} fill="rgba(21, 128, 61, 0.35)" />
                      )}

                      {/* 2. 동적 Tolerance 허용 구간 녹색 호 (눈금선과 1px 오차 없이 밀착) */}
                      <path
                        d={exactTolArc}
                        fill="none"
                        stroke={isInTune ? '#15803d' : '#84cc16'}
                        strokeWidth="14"
                        strokeLinecap="butt"
                      />

                      {/* 3. 10 단위 주 눈금(굵기 2.6) & 사이 세부 눈금(1/2 굵기 1.3) */}
                      {Array.from({ length: 51 }).map((_, idx) => {
                        const cent = -50 + idx * 2; // -50 ~ +50 (2센트 간격)
                        // 녹색 영역 안쪽 눈금은 비우고, 경계선(±activeTol)부터 바깥쪽 눈금은 빈틈없이 출력
                        if (Math.abs(cent) < activeTol) return null;

                        const isMajor = cent % 10 === 0;
                        const angleRad = ((cent / 50) * 90 * Math.PI) / 180;

                        const tx1 = (cx + rInner * Math.sin(angleRad)).toFixed(2);
                        const ty1 = (cy - rInner * Math.cos(angleRad)).toFixed(2);
                        const tx2 = (cx + rOuter * Math.sin(angleRad)).toFixed(2);
                        const ty2 = (cy - rOuter * Math.cos(angleRad)).toFixed(2);

                        return (
                          <line
                            key={cent}
                            x1={tx1}
                            y1={ty1}
                            x2={tx2}
                            y2={ty2}
                            stroke={isMajor ? '#cbd5e1' : '#64748b'}
                            strokeWidth={isMajor ? '2.6' : '1.3'}
                            strokeLinecap="butt"
                          />
                        );
                      })}

                      {/* 4. 눈금 숫자 (-50 ~ +50: 눈금 바깥쪽 원호에 겹침 없이 정렬) */}
                      {[-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50].map((val) => {
                        const rad = ((val / 50) * 90 * Math.PI) / 180;
                        const rText = 149;
                        const lx = (cx + rText * Math.sin(rad)).toFixed(1);
                        // -50, +50 숫자는 바닥에서 잘리지 않도록 살짝 위(y=157)에 배치
                        const ly = Math.abs(val) === 50 ? 157 : (cy - rText * Math.cos(rad) + 3).toFixed(1);

                        return (
                          <text
                            key={val}
                            x={lx}
                            y={ly}
                            fill={val === 0 ? (isInTune ? '#22c55e' : '#84cc16') : '#94a3b8'}
                            fontSize={val === 0 ? '12' : '10.5'}
                            fontWeight={val === 0 ? 'bold' : '600'}
                            textAnchor="middle"
                            style={{ userSelect: 'none' }}
                          >
                            {val}
                          </text>
                        );
                      })}

                      {/* 5. 각도기 내부 공간 대형 음이름 + 옥타브 표시 */}
                      <text
                        x={cx}
                        y="124"
                        textAnchor="middle"
                        fill={isInTune ? '#22c55e' : '#64748b'}
                        fontSize="74"
                        fontWeight="800"
                        style={{ fontFamily: 'system-ui, -apple-system, sans-serif', userSelect: 'none' }}
                      >
                        {activeNote || '--'}
                      </text>

                      {/* 6. 빨간색 튜너 바늘 (피벗이 바닥 정중앙 160, 162에 밀착) */}
                      <g transform={`translate(${cx}, ${cy}) rotate(${fullNeedleDeg})`}>
                        <polygon points="-2.8,0 2.8,0 1.1,-140 -1.1,-140" fill="#ef4444" />
                      </g>
                    </>
                  );
                })()}
              </svg>
            </div>
          );
        })()}  {/*  👈 반드시 '})()}' 형태로 괄호가 2번 닫혀야 합니다! */}

        


   
                {/* ----------------------------------------------------------------------- */}
        {/* 🅰️ [파트 1/2 완치본] 다이아토닉 모드 전용 10홀 그리드 렌더링 엔진 분기 */}
        {/* ----------------------------------------------------------------------- */}
        {!isChrom && !isTremolo && (
          <div style={{ 
            display: 'flex', gap: '8px', padding: '4px 0', width: '100%', maxWidth: '1000px', margin: '0 auto 2.5vh auto', justifyContent: 'space-between', boxSizing: 'border-box', position: 'relative'
          }}>       
            {HARP_LAYOUT.holes.map((h, i) => {
              return (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', width: '7.4vw', maxWidth: '80px' }}>
                  
                  {/* 1. 상단 오버 존 스택 구역 (하모닉 튜닝 10번 홀 3칸까지 모두 가려짐 없이 표시) */}
                  <div style={{ display: 'flex', flexDirection: 'column-reverse', gap: '6px', height: 'calc(13.8vw + 12px)', maxHeight: '156px', width: '100%', justifyContent: 'start', alignItems: 'center', boxSizing: 'border-box', marginBottom: '6px' }}>
                    {ACTIVE_LAYOUT.topSpecials[i]?.slice(0, 3).map((semiVal, tIdx) => (
                      <div key={tIdx} style={{ width: '100%', height: '4.6vw', maxHeight: '48px', visibility: semiVal === null ? 'hidden' : 'visible', flexShrink: 0, overflow: 'hidden' }}>
                        <NoteBox semi={semiVal} getNote={getNoteName} activeNote={activeNote} cents={centsOff} limit={tolerance} onStart={handleNoteStart} onStop={handleNoteStop} isBlowZone={true} holeNum={h} showOverbanding={showOverbanding} selectedTuning={selectedTuning} scaleNotesResult={scaleNotesResult} useScaleHighlight={useScaleHighlight} displayLabelType={displayLabelType} harpKey={dCurrentKey} />
                      </div>
                    ))}
                  </div>

                  {/* 2. 표준 블로우 행 */}
                  <div style={{ width: '100%', height: '4.6vw', maxHeight: '48px', flexShrink: 0, marginBottom: '6px', overflow: 'hidden' }}>
                    <NoteBox semi={ACTIVE_LAYOUT.blow[i]} getNote={getNoteName} activeNote={activeNote} cents={centsOff} limit={tolerance} onStart={handleNoteStart} onStop={handleNoteStop} showOverbanding={showOverbanding} scaleNotesResult={scaleNotesResult} useScaleHighlight={useScaleHighlight} displayLabelType={displayLabelType} harpKey={dCurrentKey} />
                  </div>
                  
                                    {/* 3. 중앙 가이드 홀 번호 행 + 통합 레이어 튜너 */}
                  <div style={{ ...BOX_STYLE.holeNumber, height: '4.6vw', maxHeight: '48px', margin: '0 0 6px 0', position: 'relative', width: '100%', boxSizing: 'border-box', overflow: 'visible' }}>
              
                    <span style={{ position: 'relative', zIndex: 25, color: (showTunerPanel && tunerDisplayMode === 'layer' && activeNote) ? '#ffffff' : '#94a3b8' }}>
                      {h}
                    </span>

                    {/* 레이어 튜너 켜졌을 때 10번 홀 우측 상단에 깔끔한 '각도기 튜너' 복귀 버튼 배치 */}
                    {showTunerPanel && tunerDisplayMode === 'layer' && h === 10 && (
                      <div style={{
                        position: 'absolute',
                        top: 'max(-145px, calc(-9.2vw - 12px))',
                        right: '0px',
                        zIndex: 300,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        backgroundColor: 'rgba(15, 23, 42, 0.9)',
                        border: '1px solid #334155',
                        borderRadius: '10px',
                        padding: '4px 10px',
                        whiteSpace: 'nowrap'
                      }}>
                        <span style={{ color: '#fbbf24', fontSize: '12px', fontWeight: '700' }}>
                          {activeNote ? `${activeNote} (${centsOff > 0 ? `+${centsOff}` : centsOff}c)` : `±${tolerance}c`}
                        </span>
                        <button
                          onClick={() => setTunerDisplayMode('gauge')}
                          style={{ background: '#2563eb', border: 'none', borderRadius: '6px', color: '#fff', padding: '3px 8px', fontSize: '11px', fontWeight: '700', cursor: 'pointer', whiteSpace: 'nowrap' }}
                        >
                          각도기 튜너
                        </button>
                      </div>
                    )}


                     {i === 0 && (
                      <div style={{ 
                        width: '650px', display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'flex-start', gap: '14px', position: 'absolute', 
                        top: 'max(-155px, calc(-15.2vw - 12px))', // 👈 10번 홀 두 번째 줄(Bb) 높이와 수평 정렬
                        left: '0px', zIndex: 300, backgroundColor: 'transparent', backdropFilter: 'none', border: 'none', padding: 0, boxSizing: 'border-box', pointerEvents: 'none', boxShadow: 'none', overflow: 'hidden' 
                      }}>

                        <div style={{ display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                          <span style={{ fontSize: '18px', fontWeight: '600', color: '#2980e3', letterSpacing: '-0.3px', whiteSpace: 'nowrap', textShadow: '0 2px 4px rgba(0,0,0,0.9)', fontFamily: 'inherit' }}>
                            {scaleRootKey} {selectedScale}
                          </span>
                          <span style={{ fontSize: '18px', color: '#475569', fontWeight: '600', letterSpacing: '0.5px', whiteSpace: 'nowrap', fontFamily: 'inherit' }}>
                            SCALE NOTES
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', gap: '10px', flex: 1, overflowX: 'hidden' }}>
                          {scaleNotesResult.map((note, idx) => (
                            <span key={idx} style={{ fontSize: '22px', fontWeight: '600', color: idx === 0 || idx === scaleNotesResult.length - 1 ? '#2980e3' : '#cbd5e1', textShadow: '0 2px 5px rgba(0,0,0,1)', userSelect: 'none', whiteSpace: 'nowrap', letterSpacing: '-0.5px', flexShrink: 0, fontFamily: 'inherit' }}>
                              {note}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 4. 표준 드로우 행 */}
                  <div style={{ width: '100%', height: '4.6vw', maxHeight: '48px', flexShrink: 0, marginBottom: '6px', overflow: 'hidden' }}>
                    <NoteBox semi={ACTIVE_LAYOUT.draw[i]} getNote={getNoteName} activeNote={activeNote} cents={centsOff} limit={tolerance} onStart={handleNoteStart} onStop={handleNoteStop} showOverbanding={showOverbanding} scaleNotesResult={scaleNotesResult} useScaleHighlight={useScaleHighlight} displayLabelType={displayLabelType} harpKey={dCurrentKey} />
                  </div>

                  {/* 5. 하단 벤딩 존 스택 구역 (마시는 음 4칸 높이 고정으로 크레딧 바닥선 기준 확보) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', height: 'calc(18.4vw + 18px)', maxHeight: '210px', width: '100%', justifyContent: 'start', alignItems: 'center' }}>
                    {ACTIVE_LAYOUT.bottomSpecials[i]?.map((semiVal, sIdx) => (
                      <div key={sIdx} style={{ width: '100%', height: '4.6vw', maxHeight: '48px', visibility: semiVal === null ? 'hidden' : 'visible', flexShrink: 0, overflow: 'hidden' }}>
                        <NoteBox semi={semiVal} getNote={getNoteName} activeNote={activeNote} cents={centsOff} limit={tolerance} onStart={handleNoteStart} onStop={handleNoteStop} isDrawZone={true} holeNum={h} showOverbanding={showOverbanding} scaleNotesResult={scaleNotesResult} useScaleHighlight={useScaleHighlight} displayLabelType={displayLabelType} harpKey={dCurrentKey} />
                      </div>
                    ))}
                  </div>

                  {/* 다이아토닉 푸터 저작권 바인딩 (마시는 음 4번째 칸 하단 라인 일치 + 10번 홀 우측 끝선 기준 10px 여백 정렬) */}
                                    {/* 다이아토닉 푸터 저작권 바인딩 (3번 홀 3번째 칸 'Ab' 하단 라인에 정확히 일치) */}
                    {h === 10 && (
                    <div style={{ 
                      position: 'absolute', 
                      bottom: 'min(calc(4.6vw + 6px), 54px)', // 👈 빈 4번째 칸 높이만큼 위로 올려 3번 홀 'Ab' 바닥선과 일치
                      right: '10px', width: '58%', maxWidth: '520px', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', pointerEvents: 'none', zIndex: 10, fontFamily: 'inherit', lineHeight: '1.3' 
                    }}>

                      <div style={{ fontSize: '16px', fontWeight: '600', color: '#64748b', marginBottom: '2px', whiteSpace: 'nowrap' }}>
                        [ {selectedTuning.toUpperCase()} TUNING | SCALE : {selectedScale.toUpperCase()} ]
                      </div>
                      <div style={{ fontSize: 'calc(18px + 0.8vw)', fontWeight: '600', color: '#10b981', marginBottom: '3px', letterSpacing: '-0.3px', whiteSpace: 'nowrap' }}>
                        Diatonic Harmonica Training Center
                      </div>
                      <div style={{ color: '#475569', fontSize: '12px', fontWeight: '600', whiteSpace: 'nowrap' }}>
                        Copyright ⓒ 2026 CoffeeBada Lee, ChoongKoo All Rights Reserved.
                      </div>
                    </div>
                  )}

                </div>
              );
            })}
{/* 🎯 다이아토닉 홀 번호 행(1~10번 전체 폭)에 1px 오차 없이 겹치는 레이어 트랙 */}
            <div style={{
              position: 'absolute',
              top: 'calc(min(13.8vw + 12px, 156px) + min(4.6vw, 48px) + 16px)',
              left: 0,
              right: 0,
              height: '4.6vw',
              maxHeight: '48px',
              pointerEvents: 'none',
              zIndex: 30
            }}>
              {renderHoleLayerTuner({ showTunerPanel, tunerDisplayMode, activeNote, centsOff, tolerance, baseFreq: dBaseFreq || 440, borderRadius: '14px' })}
            </div>            
          </div>
        )}

        {/* ----------------------------------------------------------------------- */}
        {/* 🅱️ [파트 2/2 완치본] 크로마틱 모드 전용 12홀 5행 그리드 렌더링 엔진 분기 */}
        {/* ----------------------------------------------------------------------- */}
        {isChrom && (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '2vh', boxSizing: 'border-box', ...GLOBAL_NO_SELECT_STYLE }}>
            
            {/* [투명 텍스트 가이드 행] */}
            <div style={{ width: '100%', display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'flex-start', gap: '10px', padding: '8px 0', backgroundColor: 'transparent', border: 'none', boxSizing: 'border-box', marginBottom: '1vh', overflow: 'hidden', pointerEvents: 'none', ...GLOBAL_NO_SELECT_STYLE }}>
              <div style={{ display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', gap: '8px', flexShrink: 0, ...GLOBAL_NO_SELECT_STYLE }}>
                {/* [투명 텍스트 가이드 행] 실시간 스케일 정보 명세 */}
                <span style={{ fontSize: '20px', fontWeight: '600', color: '#60a5fa', letterSpacing: '-0.3px', whiteSpace: 'nowrap', textShadow: '0 2px 5px rgba(0,0,0,1)', fontFamily: 'inherit' }}>
                  {cScaleRootKey} {selectedScale}
                </span>

                <span style={{ fontSize: '18px', color: '#475569', fontWeight: '600', letterSpacing: '0.5px', whiteSpace: 'nowrap', fontFamily: 'inherit', ...GLOBAL_NO_SELECT_STYLE }}>
                  SCALE NOTES
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', gap: '18px', flex: 1, overflowX: 'hidden', ...GLOBAL_NO_SELECT_STYLE }}>
                {scaleNotesResult.map((note, idx) => (
                  <span key={idx} style={{ fontSize: '24px', fontWeight: '600', color: idx === 0 || idx === scaleNotesResult.length - 1 ? '#2980e3' : '#cbd5e1', textShadow: '0 2px 5px rgba(0,0,0,1)', userSelect: 'none', whiteSpace: 'nowrap', letterSpacing: '-0.5px', flexShrink: 0, fontFamily: 'inherit', ...GLOBAL_NO_SELECT_STYLE }}>
                    {note}
                  </span>
                ))}
              </div>
            </div>

                        {/* 크로마틱 물리 자판 격자 패널 구역 */}
              <div style={{ ...BOX_STYLE.gridContainer, gap: cHoleCount === 16 ? '6px' : '10px', marginTop: '0px', position: 'relative', ...GLOBAL_NO_SELECT_STYLE }}>
              {Array.from({ length: cHoleCount }).map((_, i) => {
                const h = cHoleCount === 16 ? CHROMATIC_16_HOLES[i] : (i + 1);
                const targetLayout = cHoleCount === 16 
                  ? CHROMATIC_16_LAYOUT 
                  : (CHROMATIC_TUNINGS[selectedTuning] || CHROMATIC_LAYOUT);
                
                const sliderBlowOffsets = targetLayout.sliderBlow;
                const standardBlowOffsets = targetLayout.blow;
                const standardDrawOffsets = targetLayout.draw;
                const sliderDrawOffsets = targetLayout.sliderDraw;

                return (
                  <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', flex: '1 1 0%', minWidth: '0px', maxWidth: '80px', ...GLOBAL_NO_SELECT_STYLE }}>
                    
                    {/* 행 1: [Slider In Blow Zone] */}
                    <div style={{ width: '100%', height: '4.2vw', minHeight: '36px', maxHeight: '80px', flexShrink: 0, marginBottom: '12px', ...GLOBAL_NO_SELECT_STYLE }}>
                      <NoteBox semi={sliderBlowOffsets[i]} getNote={getNoteName} activeNote={activeNote} cents={centsOff} limit={tolerance} onStart={handleNoteStart} onStop={handleNoteStop} showOverbanding={showOverbanding} scaleNotesResult={scaleNotesResult} useScaleHighlight={useScaleHighlight} isSliderZone={true} displayLabelType={displayLabelType} scaleRootKey={cScaleRootKey}/>
                    </div>

                    {/* 행 2: [Standard Blow Zone] */}
                    <div style={{ width: '100%', height: '4.2vw', minHeight: '36px', maxHeight: '80px', flexShrink: 0, marginBottom: '16px', ...GLOBAL_NO_SELECT_STYLE }}>
                      <NoteBox semi={standardBlowOffsets[i]} getNote={getNoteName} activeNote={activeNote} cents={centsOff} limit={tolerance} onStart={handleNoteStart} onStop={handleNoteStop} showOverbanding={showOverbanding} scaleNotesResult={scaleNotesResult} useScaleHighlight={useScaleHighlight} displayLabelType={displayLabelType} scaleRootKey={cScaleRootKey} />
                    </div>
                    
                    {/* 행 3: [중앙 가이드 홀 번호 행 + 통합 레이어 튜너] */}
                    <div style={{ ...BOX_STYLE.holeNumber, width: '100%', height: '48px', margin: '0 0 8px 0', fontSize: cHoleCount === 16 ? '17px' : '20px', color: '#94a3b8', position: 'relative', overflow: 'visible', ...GLOBAL_NO_SELECT_STYLE }}>
                      <span style={{ position: 'relative', zIndex: 25, color: (showTunerPanel && tunerDisplayMode === 'layer' && activeNote) ? '#ffffff' : '#94a3b8' }}>
                        {h}
                      </span>
                    </div>


                    {/* 행 4: [Standard Draw Zone] */}
                    <div style={{ width: '100%', height: '4.2vw', minHeight: '36px', maxHeight: '80px', flexShrink: 0, marginBottom: '12px', ...GLOBAL_NO_SELECT_STYLE }}>
                      <NoteBox semi={standardDrawOffsets[i]} getNote={getNoteName} activeNote={activeNote} cents={centsOff} limit={tolerance} onStart={handleNoteStart} onStop={handleNoteStop} showOverbanding={showOverbanding} scaleNotesResult={scaleNotesResult} useScaleHighlight={useScaleHighlight} displayLabelType={displayLabelType} scaleRootKey={cScaleRootKey}/>
                    </div>

                    {/* 행 5: [Slider In Draw Zone] */}
                    <div style={{ width: '100%', height: '4.2vw', minHeight: '36px', maxHeight: '80px', flexShrink: 0, marginBottom: '10px', ...GLOBAL_NO_SELECT_STYLE }}>
                      <NoteBox semi={sliderDrawOffsets[i]} getNote={getNoteName} activeNote={activeNote} cents={centsOff} limit={tolerance} onStart={handleNoteStart} onStop={handleNoteStop} showOverbanding={showOverbanding} scaleNotesResult={scaleNotesResult} useScaleHighlight={useScaleHighlight} isSliderZone={true} displayLabelType={displayLabelType} scaleRootKey={cScaleRootKey}/>
                    </div>

                  </div>
                );
              })}
             {/* 🎯 크로마틱 홀 번호 행(12홀/16홀 전체 폭)에 1px 오차 없이 겹치는 레이어 트랙 */}
              <div style={{
                position: 'absolute',
                top: 'calc(clamp(36px, 4.3vw, 80px) * 2 + 32px)',
                left: 0,
                right: 0,
                height: '48px',
                pointerEvents: 'none',
                zIndex: 50
              }}>
                {renderHoleLayerTuner({
                  showTunerPanel,
                  tunerDisplayMode,
                  activeNote,
                  centsOff,
                  tolerance,
                  baseFreq: (typeof cBaseFreq !== 'undefined' ? cBaseFreq : baseFreq) || 440,
                  borderRadius: '14px'
                })}
              </div>  
              
            </div>
          </div>
        )}
        
        {/* [크로마틱 전용] 푸터 저작권 마감 */}
        {isChrom && (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', pointerEvents: 'none', zIndex: 10, fontFamily: 'inherit', lineHeight: '1.3', marginTop: '1vh', ...GLOBAL_NO_SELECT_STYLE }}>
            <div style={{ fontSize: 'calc(11px + 0.4vw)', minFontSize: '13px', fontWeight: '600', color: '#64748b', marginBottom: '2px', ...GLOBAL_NO_SELECT_STYLE }}>
              [ MODE : {selectedTuning.toUpperCase()} TUNING | SCALE : {selectedScale.toUpperCase()} ]
            </div>
            <div style={{ fontSize: 'calc(13px + 1.2vw)', minFontSize: '16px', fontWeight: '600', color: '#10b981', marginBottom: '6px', letterSpacing: '-0.5px', whiteSpace: 'nowrap', ...GLOBAL_NO_SELECT_STYLE }}>
              Chromatic Harmonica Training Center
            </div>
            <div style={{ color: '#475569', fontSize: 'calc(8px + 0.4vw)', minFontSize: '11px', fontWeight: '600', whiteSpace: 'nowrap', ...GLOBAL_NO_SELECT_STYLE }}>
              Copyright ⓒ 2026 CoffeeBada Lee, ChoongKoo All Rights Reserved.
            </div>
          </div>
        )}
        
        {/* ----------------------------------------------------------------------- */}
        {/* 🆃 [4줄 개조 완결] 트레몰로 하모니카 모드 전용 24홀 4줄 격자 레이아웃 엔진 */}
        {/* ----------------------------------------------------------------------- */}
        {isTremolo && (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '1vh', boxSizing: 'border-box', ...GLOBAL_NO_SELECT_STYLE }}>
            
            {/* [투명 텍스트 가이드 행] 실시간 스케일 정보 명세 */}
            <div style={{ width: '100%', display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'flex-start', gap: '10px', padding: '4px 0', backgroundColor: 'transparent', border: 'none', boxSizing: 'border-box', marginBottom: '0.5vh', overflow: 'hidden', pointerEvents: 'none', ...GLOBAL_NO_SELECT_STYLE }}>
              <div style={{ display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                <span style={{ fontSize: '18px', fontWeight: '600', color: '#c084fc', letterSpacing: '-0.3px', whiteSpace: 'nowrap', textShadow: '0 2px 5px rgba(0,0,0,1)', fontFamily: 'inherit', ...GLOBAL_NO_SELECT_STYLE }}>
                  {tScaleRootKey} {selectedScale}
                </span>
                <span style={{ fontSize: '16px', color: '#475569', fontWeight: '600', letterSpacing: '0.5px', whiteSpace: 'nowrap', fontFamily: 'inherit', ...GLOBAL_NO_SELECT_STYLE }}>
                  SCALE NOTES
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', gap: '14px', flex: 1, overflowX: 'hidden' }}>
                {scaleNotesResult.map((note, idx) => (
                  <span key={idx} style={{ fontSize: '20px', fontWeight: '600', color: idx === 0 || idx === scaleNotesResult.length - 1 ? '#c084fc' : '#cbd5e1', textShadow: '0 2px 5px rgba(0,0,0,1)', userSelect: 'none', whiteSpace: 'nowrap', letterSpacing: '-0.5px', flexShrink: 0, fontFamily: 'inherit', ...GLOBAL_NO_SELECT_STYLE }}>
                    {note}
                  </span>
                ))}
              </div>
            </div>

                        {/* 🎯 24홀 가변 4개 행 입체 기판 구축 (2행 항시 상주 모드 정합) */}
            <div style={{ 
              display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', justifyContent: 'space-between', alignItems: 'center', gap: '4px', width: '100%', boxSizing: 'border-box', marginTop: '0px', overflow: 'hidden', position: 'relative', ...GLOBAL_NO_SELECT_STYLE
            }}>
              {Array.from({ length: 24 }).map((_, i) => {
                const h = i + 1;
                const isOdd = h % 2 !== 0;

                // 2행 축선: 메이저 연산의 순정 베이스 데이터 (C키 선택 연동)
                const majorBaseSemi = TREMOLO_BASE_MAJOR[i];
                
                // 1행 축선: 항상 2행보다 반음 위(+1)
                const topRowSemi = majorBaseSemi + 1;

                // 3행 축선: 마이너 고유 배열 데이터
                const minorBaseSemi = TREMOLO_BASE_MINOR[i];

                return (
                  <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', flex: '1 1 0%', minWidth: '0px', boxSizing: 'border-box', ...GLOBAL_NO_SELECT_STYLE }}>
                    
                    {/* 🎯 1행 : 'Major 메이저' 선택 시에만 독립적으로 잠금 해제되어 표출되는 반음 위 샵(#) 레이어 */}
                    {tSelectedTuning === 'Standard' && (
                      <div style={{ width: '100%', height: '3.6vw', minHeight: '30px', maxHeight: '65px', flexShrink: 0, marginBottom: '6px', position: 'relative', ...GLOBAL_NO_SELECT_STYLE }}>
                        <NoteBox semi={topRowSemi} getNote={getNoteName} activeNote={activeNote} cents={centsOff} limit={tolerance} onStart={handleNoteStart} onStop={handleNoteStop} showOverbanding={showOverbanding} scaleNotesResult={scaleNotesResult} useScaleHighlight={useScaleHighlight} isSliderZone={true} isTremoloMode={true} tremoloLabelFn={(note) => getTremoloDisplayLabel(note, true, tScaleRootKey)}/>
                      </div>
                    )}

                    {/* 🎯 2행 : [연주자님 지침 핵심 반영] 어떠한 모드('HideAll', 'Standard', 'Minor')에서도 조건문 없이 무조건 항시 보이는 기준 줄! */}
                    <div style={{ width: '100%', height: '3.6vw', minHeight: '30px', maxHeight: '65px', flexShrink: 0, marginBottom: '6px', position: 'relative', ...GLOBAL_NO_SELECT_STYLE }}>
                      <NoteBox semi={majorBaseSemi} getNote={getNoteName} activeNote={activeNote} cents={centsOff} limit={tolerance} onStart={handleNoteStart} onStop={handleNoteStop} showOverbanding={showOverbanding} scaleNotesResult={scaleNotesResult} useScaleHighlight={useScaleHighlight} isTremoloMode={true} tremoloLabelFn={(note) => getTremoloDisplayLabel(note, false, tScaleRootKey)}/>
                    </div>

                    {/* 🎯 3행 : 'minor 마이너' 선택 시에만 독립적으로 잠금 해제되어 표출되는 마이너 음정 레이어 */}
                    {tSelectedTuning === 'Minor' && (
                      <div style={{ width: '100%', height: '3.6vw', minHeight: '30px', maxHeight: '65px', flexShrink: 0, marginBottom: '6px', position: 'relative', ...GLOBAL_NO_SELECT_STYLE }}>
                        <NoteBox semi={minorBaseSemi} getNote={getNoteName} activeNote={activeNote} cents={centsOff} limit={tolerance} onStart={handleNoteStart} onStop={handleNoteStop} showOverbanding={showOverbanding} scaleNotesResult={scaleNotesResult} useScaleHighlight={useScaleHighlight} isTremoloMode={true} tremoloLabelFn={(note) => getTremoloDisplayLabel(note, false, tScaleRootKey)}/>
                      </div>
                    )}
                    
                                        {/* 🎯 4행 : 세팅 옵션 연동형 가이드 표시 줄 + 통합 레이어 튜너 */}
                    {(tFooterDisplayMode !== 'HIDDEN' || (showTunerPanel && tunerDisplayMode === 'layer')) && (
                      <div style={{ 
                        width: '100%', height: '3.6vw', minHeight: '30px', maxHeight: '65px', 
                        border: '1px solid #475569', borderRadius: '8px', 
                        display: 'flex', alignItems: 'center', justifyContent: 'center', 
                        backgroundColor: '#1e293b', margin: '0', flexShrink: 0, 
                        position: 'relative', boxSizing: 'border-box', overflow: 'visible', ...GLOBAL_NO_SELECT_STYLE 
                      }}>
                  
                        <div style={{ position: 'relative', zIndex: 25, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {tFooterDisplayMode === 'ARROW' ? (
                            <HarmonicaTriangleArrow isOddHole={isOdd} />
                          ) : tFooterDisplayMode === 'NUMBER' ? (
                            <span style={{ fontWeight: '700', fontSize: 'calc(9px + 0.3vw)', minFontSize: '11px', color: (showTunerPanel && tunerDisplayMode === 'layer' && activeNote) ? '#ffffff' : '#94a3b8', ...GLOBAL_NO_SELECT_STYLE }}>
                              {h}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    )}

                  </div>
                );
              })}

              {/* 🎯 트레몰로 4행 가이드 행(24홀 전체 폭)에 1px 오차 없이 겹치는 레이어 트랙 */}
              <div style={{
                position: 'absolute',
                bottom: '0px',
                left: 0,
                right: 0,
                height: '3.6vw',
                minHeight: '30px',
                maxHeight: '65px',
                pointerEvents: 'none',
                zIndex: 30
              }}>
                {renderHoleLayerTuner({ showTunerPanel, tunerDisplayMode, activeNote, centsOff, tolerance, baseFreq: tBaseFreq || 440, borderRadius: '8px' })}
              </div>

            </div>
          </div>
        )}

        {/* 🎯 [완치 완결]: 자판 박스 및 화살표 가이드라인과의 상하 유기적 대칭 거리를 순정 황금 비율(1.5vh)로 안전 복원합니다! */}
        {isTremolo && (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', pointerEvents: 'none', zIndex: 10, fontFamily: 'inherit', lineHeight: '1.3', marginTop: '0.5vh', ...GLOBAL_NO_SELECT_STYLE }}>
            <div style={{ fontSize: 'calc(14px + 0.4vw)', minFontSize: '12px', fontWeight: '600', color: '#64748b', marginBottom: '2px', ...GLOBAL_NO_SELECT_STYLE }}>
              [ MODE : TREMOLO STANDARD | TUNING : {selectedTuning === 'HideAll' ? 'MAJOR# / MINOR HIDDEN' : (selectedTuning === 'Minor' ? 'MINOR' : 'MAJOR')} ]
            </div>
            <div style={{ fontSize: 'calc(20px + 1.2vw)', minFontSize: '16px', fontWeight: '600', color: '#10b981', marginBottom: '6px', letterSpacing: '-0.5px', whiteSpace: 'nowrap', ...GLOBAL_NO_SELECT_STYLE }}>
              Tremolo Harmonica Training Center
            </div>
            <div style={{ color: '#475569', fontSize: 'calc(10px + 0.4vw)', minFontSize: '11px', fontWeight: '600', whiteSpace: 'nowrap', ...GLOBAL_NO_SELECT_STYLE }}>
              Copyright ⓒ 2026 CoffeeBada Lee, ChoongKoo All Rights Reserved.
            </div>
          </div>
        )}
        {/* 🎙️ [공통 오버레이 1] RECORD 투명 레이어 (3대 모드 공통 적용, 평소 숨김) */}
        {showRecordPanel && (
          <div style={{
            position: 'absolute',
            top: '75px',
            left: '50%',
            transform: 'translateX(-50%)',
            width: '92%',
            maxWidth: (!isChrom && !isTremolo) ? '960px' : '1100px',
            zIndex: 500,
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(71, 85, 105, 0.85)',
            borderRadius: '16px',
            padding: '16px 20px',
            boxShadow: '0 15px 35px rgba(0, 0, 0, 0.7)',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            boxSizing: 'border-box'
          }}>
            
            {/* 🎼 [1층 축: 배킹트랙 MR 및 속도/피치 통합 3등분 라인] */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', width: '100%', gap: '14px', alignItems: 'center', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', backgroundColor: 'rgba(17, 24, 39, 0.9)', padding: '8px 14px', borderRadius: '12px', border: '1px solid #1e293b', height: '48px', boxSizing: 'border-box' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flexShrink: 0 }}>
                  <label style={{ backgroundColor: '#1f2937', color: '#2980e3', fontSize: '14px', fontWeight: '700', padding: '6px 12px', borderRadius: '8px', border: '1px solid #374151', cursor: 'pointer', display: 'inline-block', userSelect: 'none', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
                    File Select
                    <input 
                      type="file" 
                      accept="audio/*" 
                      onChange={(e) => {
                        const file = e.target.files;
                        if (file && file[0]) { handleBackingTrackLoaded(URL.createObjectURL(file[0]), file[0].name); }
                      }} 
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>
                <button onClick={toggleTrack} style={{ ...DASHBOARD_STYLE.playBtn, height: '32px', width: '32px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, backgroundColor: isPlaying ? '#ef4444' : '#10b981' }}>
                  {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                </button>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={DASHBOARD_STYLE.label}>MR VOL ({Math.round(mrVolume * 100)}%)</span>
                  <input type="range" min="0" max="1" step="0.01" value={mrVolume} onChange={(e) => setMrVolume(parseFloat(e.target.value))} style={{ width: '100%', height: '4px' }} />
                </div>
              </div>

              {/* 🎯 SPEED: 글자/숫자 더블클릭 시 1.00x 초기화 (0.30x ~ 3.00x) */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(17, 24, 39, 0.9)', padding: '6px 14px', borderRadius: '12px', border: '1px solid #1e293b', height: '48px', boxSizing: 'border-box', userSelect: 'none' }}>
                <span 
                  onDoubleClick={() => setPlaybackRate(1.0)}
                  title="더블클릭 시 1.00x로 초기화"
                  style={{ fontSize: '14px', fontWeight: '700', color: '#94a3b8', whiteSpace: 'nowrap', cursor: 'pointer', padding: '4px 0' }}
                >
                  SPEED
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button 
                    onClick={() => setPlaybackRate(prev => Math.max(0.3, parseFloat((prev - 0.05).toFixed(2))))} 
                    onDoubleClick={(e) => e.stopPropagation()}
                    style={{ width: '30px', height: '30px', backgroundColor: '#374151', color: '#ffffff', border: 'none', borderRadius: '6px', fontSize: '16px', fontWeight: '700', cursor: 'pointer' }}
                  >-</button>
                  <span 
                    onDoubleClick={() => setPlaybackRate(1.0)}
                    title="더블클릭 시 1.00x로 초기화"
                    style={{ fontSize: '14px', fontWeight: '700', color: '#2980e3', minWidth: '50px', textAlign: 'center', cursor: 'pointer' }}
                  >
                    {playbackRate.toFixed(2)}x
                  </span>
                  <button 
                    onClick={() => setPlaybackRate(prev => Math.min(3.0, parseFloat((prev + 0.05).toFixed(2))))} 
                    onDoubleClick={(e) => e.stopPropagation()}
                    style={{ width: '30px', height: '30px', backgroundColor: '#374151', color: '#ffffff', border: 'none', borderRadius: '6px', fontSize: '16px', fontWeight: '700', cursor: 'pointer' }}
                  >+</button>
                </div>
              </div>

              {/* 🎯 PITCH: 글자/숫자 더블클릭 시 0 초기화 (-6 ~ +6) */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(17, 24, 39, 0.9)', padding: '6px 14px', borderRadius: '12px', border: '1px solid #1e293b', height: '48px', boxSizing: 'border-box', userSelect: 'none' }}>
                <span 
                  onDoubleClick={() => setPitchKeyOffset(0)}
                  title="더블클릭 시 0으로 초기화"
                  style={{ fontSize: '14px', fontWeight: '700', color: '#94a3b8', whiteSpace: 'nowrap', cursor: 'pointer', padding: '4px 0' }}
                >
                  PITCH
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button 
                    onClick={() => setPitchKeyOffset(prev => Math.max(-6, prev - 1))} 
                    onDoubleClick={(e) => e.stopPropagation()}
                    style={{ width: '30px', height: '30px', backgroundColor: '#374151', color: '#ffffff', border: 'none', borderRadius: '6px', fontSize: '16px', fontWeight: '700', cursor: 'pointer' }}
                  >-</button>
                  <span 
                    onDoubleClick={() => setPitchKeyOffset(0)}
                    title="더블클릭 시 0으로 초기화"
                    style={{ fontSize: '14px', fontWeight: '700', color: pitchKeyOffset === 0 ? '#10b981' : (pitchKeyOffset > 0 ? '#fbbf24' : '#fb7171'), minWidth: '36px', textAlign: 'center', cursor: 'pointer' }}
                  >
                    {pitchKeyOffset > 0 ? `+${pitchKeyOffset}` : pitchKeyOffset}
                  </span>
                  <button 
                    onClick={() => setPitchKeyOffset(prev => Math.min(6, prev + 1))} 
                    onDoubleClick={(e) => e.stopPropagation()}
                    style={{ width: '30px', height: '30px', backgroundColor: '#374151', color: '#ffffff', border: 'none', borderRadius: '6px', fontSize: '16px', fontWeight: '700', cursor: 'pointer' }}
                  >+</button>
                </div>
              </div>
            </div>


            {/* 🔴 [2층 축: 레코딩 및 오디오 노드 볼륨 믹싱 밸런서 지점] */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', width: '100%', gap: '14px', alignItems: 'center', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '48px', boxSizing: 'border-box' }}>
                <button onClick={toggleRecording} style={{ flex: 1, height: '100%', borderRadius: '10px', backgroundColor: isRecording ? '#ef4444' : '#1e293b', color: 'white', fontWeight: '700', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', border: '1px solid #374151', fontFamily: 'inherit' }}>
                  <div style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: isRecording ? '#ffffff' : '#ef4444' }} />
                  {isRecording ? 'STOP' : 'RECORD'}
                </button>
                <button onClick={toggleRecordedPlayback} disabled={!recordedUrl} style={{ flex: 1.2, height: '100%', borderRadius: '10px', backgroundColor: isRecordedPlaying ? '#10b981' : '#111827', color: 'white', fontWeight: '700', fontSize: '14px', cursor: recordedUrl ? 'pointer' : 'not-allowed', opacity: recordedUrl ? 1 : 0.4, border: '1px solid #1e293b', fontFamily: 'inherit' }}>
                  {isRecordedPlaying ? 'STOP' : 'PLAY'}
                </button>
                <button onClick={() => { if (!recordedUrl) return; const a = document.createElement('a'); a.href = recordedUrl; a.download = `harmonica_mix_${new Date().toISOString().slice(0,10)}.wav`; a.click(); }} disabled={!recordedUrl} style={{ flex: 1, height: '100%', borderRadius: '10px', backgroundColor: '#4b5563', color: 'white', fontWeight: '700', fontSize: '14px', cursor: recordedUrl ? 'pointer' : 'not-allowed', opacity: recordedUrl ? 1 : 0.3, border: '1px solid #4b5563', fontFamily: 'inherit' }}>
                  SAVE
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', backgroundColor: 'rgba(17, 24, 39, 0.9)', padding: '8px 14px', borderRadius: '12px', border: '1px solid #1e293b', height: '48px', boxSizing: 'border-box' }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                  <span style={{ ...DASHBOARD_STYLE.label, fontSize: '14px', color: '#94a3b8' }}>MIC VOL ({Math.round(micVolume * 100)}%)</span>
                  <input type="range" min="0" max="1" step="0.01" value={micVolume} onChange={(e) => { const newVol = parseFloat(e.target.value); setMicVolume(newVol); if (isRecording && micGain.current) { micGain.current.gain.setValueAtTime(newVol, Tone.getContext().currentTime); } }} style={{ width: '100%', height: '4px' }} />
                </div>
              </div>

              {/* 🎯 MIDI VOL + 실시간 모니터 ON/OFF 버튼 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', backgroundColor: 'rgba(17, 24, 39, 0.9)', padding: '8px 12px', borderRadius: '12px', border: '1px solid #1e293b', height: '48px', boxSizing: 'border-box' }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                  <span style={{ ...DASHBOARD_STYLE.label, fontSize: '13px', color: '#94a3b8' }}>MIDI VOL ({Math.round(synthVolume * 100)}%)</span>
                  <input type="range" min="0" max="1" step="0.01" value={synthVolume} onChange={(e) => setSynthVolume(parseFloat(e.target.value))} style={{ width: '100%', height: '4px' }} />
                </div>
                <button
                  onClick={() => setIsMonitoring(prev => !prev)}
                  title="실시간 리버브 모니터링 ON/OFF"
                  style={{
                    height: '32px', padding: '0 10px', borderRadius: '8px', border: 'none', flexShrink: 0,
                    backgroundColor: isMonitoring ? '#10b981' : '#334155',
                    color: isMonitoring ? '#050a14' : '#94a3b8',
                    fontSize: '11px', fontWeight: '800', cursor: 'pointer', transition: 'all 0.15s'
                  }}
                >
                  {isMonitoring ? 'MON ON' : 'MON OFF'}
                </button>
              </div>
            </div>

          </div>
        )}

        {/* ⚙️ 통합 환경설정 모달창 구역 */}
        {showSettings && (
          <div style={MODAL_STYLE.modalOverlay}>
            <div style={MODAL_STYLE.modalContent}>
              <h2 style={{ fontSize: '24px', fontWeight: '700', color: '#ffffff', marginBottom: '25px', marginTop: 0, borderBottom: '1px solid #374151', paddingBottom: '12px' }}>
                🔧 {isTremolo ? 'Tremolo' : (isChrom ? 'Chromatic' : 'Diatonic')} Settings Menu
              </h2>

{/* 🎯 [신규 추가] 크로마틱 전용 12홀 / 16홀 선택 옵션 메뉴 */}
              {isChrom && (
                <div style={{ marginBottom: '20px' }}>
                  <span style={{ fontSize: '16px', color: '#94a3b8', fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>
                    Chromatic Hole Type (크로마틱 홀 수 선택)
                  </span>
                  <select
                    value={cHoleCount}
                    onChange={(e) => setCHoleCount(parseInt(e.target.value, 10))}
                    style={{ width: '100%', background: '#1e293b', color: '#10b981', border: '1px solid #374151', borderRadius: '12px', padding: '12px', fontSize: '16px', fontWeight: '700', outline: 'none' }}
                  >
                    <option value={12}>12 Holes (48 Chromatic - 기본 12홀)</option>
                    <option value={16}>16 Holes (64 Chromatic - 확장 16홀)</option>
                  </select>
                </div>
              )}

              <div style={{ marginBottom: '20px' }}>
                <span style={{ fontSize: '16px', color: '#94a3b8', fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>Harp Tuning 하프 튜닝</span>
                <select 
                  value={isChrom && cHoleCount === 16 ? 'Standard16' : selectedTuning} 
                  onChange={(e) => setSelectedTuning(e.target.value)} 
                  disabled={isChrom && cHoleCount === 16}
                  style={{ width: '100%', background: '#1e293b', color: isTremolo ? '#c084fc' : '#2980e3', border: '1px solid #374151', borderRadius: '12px', padding: '12px', fontSize: '16px', fontWeight: '700', outline: 'none', opacity: (isChrom && cHoleCount === 16) ? 0.7 : 1 }}
                >
                  {isTremolo ? (
                    [
                      { val: 'HideAll', label: 'Major Key 메이저(장조)키만 보기' },
                      { val: 'Standard', label: 'with Major# Key 메이저(장조)샵 키 같이 보기)' },
                      { val: 'Minor', label: 'with minor Key 마이너(단조)키 같이 보기)' }
                    ].map(opt => <option key={opt.val} value={opt.val}>{opt.label}</option>)
                  ) : (
                    isChrom ? (
                      cHoleCount === 16 ? (
                        <option value="Standard16">16-Hole Standard Tuning (1*~4*, 1~12)</option>
                      ) : (
                        ['Standard', 'Bebop', 'C6', 'C6 Bebop', 'Diminished', 'Augmented', 'Whole Tone', 'Orchestra'].map(t => <option key={t} value={t}>{t} Tuning</option>)
                      )
                    ) : (
                      ['Richter', 'Country', 'Melody Maker', 'Natural Minor', 'Harmonic', 'Diminished', 'PowerBender','Paddy Richter'].map(t => <option key={t} value={t}>{t} Tuning</option>)
                    )
                  )}
                </select>
              </div>

              <div style={{ marginBottom: '20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div>
                  <span style={{ fontSize: '16px', color: '#94a3b8', fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>Select Scale Key 스케일 키 선택</span>
                  <select value={scaleRootKey} onChange={(e) => setScaleRootKey(e.target.value)} style={{ width: '100%', background: '#1e293b', color: '#ffffff', border: '1px solid #374151', borderRadius: '12px', padding: '12px', fontSize: '16px', fontWeight: 'bold', outline: 'none' }}>
                    {["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"].map(k => <option key={k} value={k}>{k}</option>)}
                  </select>
                </div>
                <div>
                  <span style={{ fontSize: '16px', color: '#94a3b8', fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>Select Scale 스케일 선택</span>
                  <select value={selectedScale} onChange={(e) => setSelectedScale(e.target.value)} style={{ width: '100%', background: '#1e293b', color: '#ffffff', border: '1px solid #374151', borderRadius: '12px', padding: '12px', fontSize: '16px', fontWeight: 'bold', outline: 'none' }}>
                    {['Major / Ionian', 'Dorian', 'Phrygian', 'Lydian', 'Mixolydian', 'Aeolian / Natural Minor', 'Harmonic Minor', 'Locrian', 'Major Pentatonic', 'Major Blues', 'Minor Pentatonic', 'Minor Blues'].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

             {/* 💡 [연주자님 지침 완벽 반영]: 트레몰로 전용 장벽을 허물고, 다이아토닉 및 크로마틱 모드에서도 독립 작동하는 도수 제어 옵션 스위치 매립 */}
              <div style={{ marginBottom: '22px' }}>
                <span style={{ fontSize: '16px', color: '#94a3b8', fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>
                  {isTremolo ? 'Notes Label Display Option (음이름 표기 방식 옵션)' : 'Note & Intervals Display Option (음이름 / 도수 표시 옵션)'}
                </span>
                <select 
                  value={isTremolo ? tDisplayLabelType : (isChrom ? cDisplayLabelType : dDisplayLabelType)} 
                  onChange={(e) => {
                  const nextMode = e.target.value;
                  if (isTremolo) {
                    setTDisplayLabelType(nextMode);
                  } else if (isChrom) {
                    setCDisplayLabelType(nextMode);
                  } else {
                    setDDisplayLabelType(nextMode);
                  }
                }}

                  style={{ width: '100%', background: '#1e293b', color: displayLabelType === 'DEG' ? '#10b981' : '#ffffff', border: '1px solid #374151', borderRadius: '12px', padding: '12px', fontSize: '16px', fontWeight: '700', outline: 'none', fontFamily: 'inherit' }}
                >
                  {isTremolo ? (
                    // 🆃 트레몰로 하모니카 전용 3대 인터페이스 옵션 유지
                    [
                      { val: 'ENG', label: 'English Label Mode (영문 표기 : C, D, E...)' },
                      { val: 'KOR', label: 'Korean Label Mode (한글 표기 : 도, 레, 미...)' },
                      { val: 'DEG', label: 'Degree Scale Mode (도수 표기 : 1, 1#, 2...)' }
                    ].map(opt => <option key={opt.val} value={opt.val}>{opt.label}</option>)
                  ) : (
                    // 🅰️ / 🅱️ 다이아토닉 & 크로마틱용 연주자님 전용 2대 깔끔 옵션 (기본값: 음이름 표기)
                    [
                      { val: 'ENG', label: 'Note Names ON (음이름 영문 표시 : C, D, E...)' },
                      { val: 'DEG', label: 'Intervals Mode ON (도수 표시 : 1, 1#, 2...)' }
                    ].map(opt => <option key={opt.val} value={opt.val}>{opt.label}</option>)
                  )}
                </select>
              </div>


              {isTremolo && (
                <div style={{ marginBottom: '22px' }}>
                  <span style={{ fontSize: '16px', color: '#94a3b8', fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>Tremolo 4th Row Display Option (4행 가이드 표기 옵션)</span>
                  <select value={tFooterDisplayMode} onChange={(e) => setTFooterDisplayMode(e.target.value)} style={{ width: '100%', background: '#1e293b', color: '#c084fc', border: '1px solid #374151', borderRadius: '12px', padding: '12px', fontSize: '16px', fontWeight: '700', outline: 'none' }}>
                    <option value="ARROW"> Blow/Draw Directions Mode (블로우 방향 화살표 표시) </option>
                    <option value="NUMBER"> Hole Number Mode (순수 홀 번호 표시) </option>
                    <option value="HIDDEN"> Hide Guide Mode (4행 가이드 숨기기) </option>
                  </select>
                </div>
              )}

              {!isChrom && !isTremolo && (
                <div style={{ marginBottom: '22px' }}>
                  <span style={{ fontSize: '16px', color: '#94a3b8', fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>Select Low Key Harp 로우키 하프 선택</span>
                  <select value={isLowKey ? 'ON' : 'OFF'} onChange={(e) => { const nm = e.target.value === 'ON'; setIsLowKey(nm); setCurrentKey(nm ? 'LF' : 'C'); setScaleRootKey(nm ? 'F' : 'C'); setSelectedScale('Major / Ionian'); }} style={{ width: '100%', background: '#1e293b', color: isLowKey ? '#10b981' : '#ffffff', border: '1px solid #374151', borderRadius: '12px', padding: '12px', fontSize: '16px', fontWeight: '900', outline: 'none' }}>
                    <option value="OFF"> Standard Harp Key Mode </option>
                    <option value="ON"> Low Key Harp Key Mode </option>
                  </select>
                </div>
              )}

              <div style={{ marginBottom: '22px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '16px', color: '#94a3b8', fontWeight: 'bold' }}>Scale Notes Highlight 스케일 노트 하이라이트</span>
                  <div style={{ display: 'flex', backgroundColor: '#111827', padding: '4px', borderRadius: '10px', border: '1px solid #374151' }}>
                    <button onClick={() => setUseScaleHighlight(false)} style={{ padding: '6px 14px', backgroundColor: !useScaleHighlight ? '#ef4444' : 'transparent', border: 'none', color: !useScaleHighlight ? 'white' : '#64748b', borderRadius: '8px', fontWeight: '900', fontSize: '12px', cursor: 'pointer' }}>OFF</button>
                    <button onClick={() => setUseScaleHighlight(true)} style={{ padding: '6px 14px', marginLeft: '4px', backgroundColor: useScaleHighlight ? '#10b981' : 'transparent', border: 'none', color: useScaleHighlight ? 'black' : '#64748b', borderRadius: '8px', fontWeight: '900', fontSize: '12px', cursor: 'pointer' }}>ON</button>
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: '22px' }}>
                <span style={{ fontSize: '16px', color: '#94a3b8', fontWeight: 'bold', display: 'block', marginBottom: '6px' }}>Standard Pitch 표준 피치 설정 : A={baseFreq}Hz</span>
                <input type="range" min="430" max="450" step="1" value={baseFreq} onChange={(e) => setBaseFreq(parseInt(e.target.value))} style={{ width: '100%', height: '6px' }} />
              </div>

              <div style={{ marginBottom: '22px' }}>
                <span style={{ fontSize: '16px', color: '#94a3b8', fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>Tolerance 튜너 허용 오차 (±{tolerance}c)</span>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {['5', '10', '15', '20'].map(val => <button key={val} onClick={() => setTolerance(parseInt(val))} style={{ flex: 1, padding: '12px 0', borderRadius: '10px', border: 'none', backgroundColor: tolerance === parseInt(val) ? '#10b981' : '#374151', color: tolerance === parseInt(val) ? 'black' : 'white', fontWeight: '900', cursor: 'pointer' }}>±{val}</button>)}
                </div>
              </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ color: '#cbd5e1', fontSize: '13px', fontWeight: '600' }}>Tuner Sensitivity Reduction 감도 제어</span>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      {['0', '10', '20', '30', '40'].map(val => (
                        <button
                          key={val}
                          onClick={() => setSensitivityReduction(parseInt(val, 10))}
                          style={{
                            flex: 1, padding: '6px 0', borderRadius: '6px', border: 'none',
                            backgroundColor: sensitivityReduction === parseInt(val, 10) ? '#2563eb' : '#334155',
                            color: '#ffffff', fontSize: '12px', fontWeight: '700', cursor: 'pointer'
                          }}
                        >
                          {val === '0' ? '기본' : `-${val}%`}
                        </button>
                      ))}
                    </div>
                  </div>


              {/*리버브 토글 */}

              <div style={{ marginBottom: '25px', padding: '20px', backgroundColor: '#111827', borderRadius: '18px', border: '1px solid #1e293b', boxSizing: 'border-box' }}>
                
                {/* 메인 타이틀 및 ON/OFF 토글 + STANDARD/SPRING 모드 */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', gap: '12px', flexWrap: 'nowrap' }}>
                  <span style={{ fontSize: '15px', color: '#cbd5e1', fontWeight: '700', fontFamily: 'inherit', letterSpacing: '-0.3px' }}>
                    Reverb Master Control 리버브 설정
                  </span>
                  
                  {/* 통합 캡슐형 컨트롤러 락 */}
                  <div style={{ display: 'flex', backgroundColor: '#050a14', padding: '4px', borderRadius: '12px', border: '1px solid #334155', alignItems: 'center', flexShrink: 0 }}>
                    {/* ON / OFF 스위치 */}
                    <button 
                      onClick={() => setUseReverb(!useReverb)} 
                      style={{ padding: '6px 12px', backgroundColor: useReverb ? '#10b981' : 'transparent', border: 'none', color: useReverb ? '#000000' : '#475569', borderRadius: '8px', fontWeight: '900', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s' }}
                    >
                      {useReverb ? 'ON' : 'OFF'}
                    </button>
                    
                    <div style={{ width: '1px', height: '14px', backgroundColor: '#334155', margin: '0 6px' }} />

                    {/* STANDARD 모드 칩 */}
                    <button 
                      onClick={() => useReverb && setReverbMode('standard')} 
                      disabled={!useReverb}
                      style={{ padding: '6px 12px', backgroundColor: useReverb && reverbMode === 'standard' ? '#2563eb' : 'transparent', border: 'none', color: useReverb && reverbMode === 'standard' ? '#ffffff' : '#475569', borderRadius: '8px', fontWeight: '900', fontSize: '12px', cursor: useReverb ? 'pointer' : 'not-allowed', fontFamily: 'inherit', transition: 'all 0.15s' }}
                    >
                      STANDARD
                    </button>

                    {/* SPRING 모드 칩 */}
                    <button 
                      onClick={() => useReverb && setReverbMode('spring')} 
                      disabled={!useReverb}
                      style={{ padding: '6px 12px', backgroundColor: useReverb && reverbMode === 'spring' ? '#9333ea' : 'transparent', border: 'none', color: useReverb && reverbMode === 'spring' ? '#ffffff' : '#475569', borderRadius: '8px', fontWeight: '900', fontSize: '12px', cursor: useReverb ? 'pointer' : 'not-allowed', fontFamily: 'inherit', transition: 'all 0.15s' }}
                    >
                      SPRING
                    </button>
                  </div>
                </div>

                <div style={{ width: '100%', height: '1px', backgroundColor: '#1e293b', marginBottom: '16px' }} />

                {/* 2층 대시레일: 리버브 효과량 타이틀 및 실시간 퍼센테이지 디스플레이 */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '14px', color: '#94a3b8', fontWeight: '600', fontFamily: 'inherit' }}>
                    Reverb Amount 리버브 효과량(Wet Level)
                  </span>
                  <span style={{ fontSize: '15px', color: useReverb ? '#10b981' : '#475569', fontWeight: '800', fontFamily: 'inherit', transition: 'all 0.15s' }}>
                    {useReverb ? `${Math.round(reverbWet * 100)}%` : '0%'}
                  </span>
                </div>

                {/* 3층 대시레일: 실시간 오디오 믹싱 슬라이더 레일 */}
                <input 
                  type="range" 
                  min="0" 
                  max="1" 
                  step="0.05" 
                  value={reverbWet} 
                  onChange={(e) => setReverbWet(parseFloat(e.target.value))} 
                  disabled={!useReverb} 
                  style={{ 
                    width: '100%', 
                    height: '6px', 
                    cursor: useReverb ? 'pointer' : 'not-allowed',
                    opacity: useReverb ? 1 : 0.3,
                    transition: 'opacity 0.15s'
                  }} 
                />
              </div>
              <button onClick={() => setShowSettings(false)} style={{ ...MODAL_STYLE.saveBtn }}>SAVE & CLOSE</button>
            </div>
          </div>
        )}

                {/* 🎯 녹음 시작 전 카운트다운 팝업 */}
        {countdown !== null && (
          <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(5, 10, 20, 0.88)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
            <div style={{ fontSize: 'calc(80px + 12vw)', fontWeight: '950', color: countdown === 3 ? '#ef4444' : (countdown === 2 ? '#eab308' : '#10b981') }}>{countdown}</div>
            </div>
           )}
      </div>
    </div>
  );
}
// =========================================================================
// 🎯 [15단계] 5도권 서클 트레이닝 룸 (NewFeaturePage) 핵심 알고리즘 제어 구역
// =========================================================================
function NewFeaturePage({ onRouteClick }) {
  const [rotationAngle, setRotationAngle] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [displayMode, setDisplayMode] = useState('harmonica'); 
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const mainWrapperRef = useRef(null);
  const dragStartAngle = useRef(0);
  const baseRotationOnDragStart = useRef(0);

  // 💡 휠 크기 대비 각 요소가 배치되어야 할 화성학적 % 위치 비율
  const majorCircleRadius = 40;    
  const minorCircleRadius = 27;    
  const staffCircleRadius = 54;    
  const romanCircleRadius = 46;    
  const positionCircleRadius = 33; 

  const currentSelectedKey = keysCircleData[activeIndex];

  const getKeyByOffsetIndex = (offsetSlotCount) => {
    return keysCircleData[(activeIndex + offsetSlotCount + 12) % 12];
  };

  const rotateWheelToKey = (item) => {
    const targetBaseAngle = item.angle;
    let currentNormalized = rotationAngle % 360;
    let diff = (-targetBaseAngle - currentNormalized) % 360;
    if (diff > 180) diff -= 360; if (diff < -180) diff += 360;
    const finalAngle = rotationAngle + diff;
    setRotationAngle(finalAngle);
    
    const exactSnappedIndex = (Math.round(-finalAngle / 30) % 12 + 12) % 12;
    setActiveIndex(exactSnappedIndex);
  };

  const getMouseAngle = (clientX, clientY) => {
    if (!mainWrapperRef.current) return 0;
    const rect = mainWrapperRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2; 
    const centerY = rect.top + rect.height / 2;
    let angle = Math.atan2(clientY - centerY, clientX - centerX) * (180 / Math.PI) + 90;
    if (angle < 0) angle += 360; 
    return angle;
  };

  const onDragStart = (e) => {
    if (e.target.tagName === 'BUTTON') return;
    
    const isTouch = e.type.startsWith('touch');
    const clientX = isTouch ? (e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX) : e.clientX;
    const clientY = isTouch ? (e.touches && e.touches[0] ? e.touches[0].clientY : e.clientY) : e.clientY;
    
    setIsDragging(true);
    dragStartAngle.current = getMouseAngle(clientX, clientY);
    baseRotationOnDragStart.current = rotationAngle;
  };
  useEffect(() => {
    const onDragMove = (e) => {
      if (!isDragging) return;
      if (e.cancelable) e.preventDefault(); 

      const isTouch = e.type.startsWith('touch');
      const touchObj = isTouch ? (e.touches && e.touches[0] ? e.touches[0] : (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0] : null)) : null;
      
      const clientX = isTouch ? (touchObj ? touchObj.clientX : e.clientX) : e.clientX;
      const clientY = isTouch ? (touchObj ? touchObj.clientY : e.clientY) : e.clientY;
      
      let angleDifference = getMouseAngle(clientX, clientY) - dragStartAngle.current;
      if (angleDifference > 180) angleDifference -= 360; if (angleDifference < -180) angleDifference += 360;
      const nextAngle = baseRotationOnDragStart.current + angleDifference;
      setRotationAngle(nextAngle);
      
      const currentSnappedIndex = (Math.round(-nextAngle / 30) % 12 + 12) % 12;
      setActiveIndex(currentSnappedIndex);
    };

    const onDragEnd = () => {
      if (!isDragging) return; 
      setIsDragging(false);
      const targetSnapAngle = Math.round(rotationAngle / 30) * 30;
      setRotationAngle(targetSnapAngle);
      
      const finalCalculatedIndex = (Math.round(-targetSnapAngle / 30) % 12 + 12) % 12;
      setActiveIndex(finalCalculatedIndex);
    };

    if (isDragging) {
      window.addEventListener('mousemove', onDragMove); 
      window.addEventListener('mouseup', onDragEnd);
      window.addEventListener('touchmove', onDragMove, { passive: false }); 
      window.addEventListener('touchend', onDragEnd);
    }
    return () => {
      window.removeEventListener('mousemove', onDragMove); 
      window.removeEventListener('mouseup', onDragEnd);
      window.removeEventListener('touchmove', onDragMove); 
      window.removeEventListener('touchend', onDragEnd);
    };
  }, [isDragging, rotationAngle]);

  const toggleDisplayMode = () => setDisplayMode(prev => (prev === 'harmonica' ? 'song' : 'harmonica'));

  return (
    <div style={CIRCLE_STYLE.container}>
      {/* 🎯 [정밀 패치] 창 닫기 버튼을 휠 왼쪽 안전 여백 구역으로 고정 이동하여 겹침 간섭 현상 원천 배제 */}
      <div style={{ position: 'absolute', top: '4vh', left: '4vw', zIndex: 5000, display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <button onClick={onRouteClick} style={{ ...BOX_STYLE.settingsBtn, padding: '12px 20px', fontSize: 'calc(11px + 0.4vmin)', fontWeight: 'bold', backgroundColor: '#1f2937', borderColor: '#3e3e3e', color: '#fbff00', boxShadow: '0 4px 15px rgba(0,0,0,0.5)', whiteSpace: 'nowrap' }} onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#374151'} onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#1f2937'}>
          Home
        </button>
      </div>

      <div ref={mainWrapperRef} style={CIRCLE_STYLE.circleWrapper} onMouseDown={onDragStart} onTouchStart={onDragStart}>
        <div style={CIRCLE_STYLE.rotatableWheel(rotationAngle, isDragging)}>
          <div style={CIRCLE_STYLE.wheelBg}></div>
          <div style={CIRCLE_STYLE.innerMask}></div>
          
          <div style={CIRCLE_STYLE.textLayerWrapper}>
            {keysCircleData.map((item) => {
              const rad = ((item.angle - 90) * Math.PI) / 180;
              const cos = Math.cos(rad); 
              const sin = Math.sin(rad);
              const isTopActiveSlot = item.idx === activeIndex;
              const displayMajorLabel = (displayMode === 'song' && isTopActiveSlot) ? `${item.major} Maj / ${item.major}m` : item.major;
              const isMinorHidden = (displayMode === 'song' && isTopActiveSlot);

              return (
                <React.Fragment key={item.idx}>
                  <button style={{ ...CIRCLE_STYLE.nodeSectorBtn, ...CIRCLE_STYLE.btnStyleMaj, width: (displayMode === 'song' && isTopActiveSlot) ? '250px' : '70px', borderRadius: (displayMode === 'song' && isTopActiveSlot) ? '20px' : '50%', left: `calc(50% + ${majorCircleRadius * cos}%)`, top: `calc(50% + ${majorCircleRadius * sin}%)`, transform: `translate(-50%, -50%) rotate(${-rotationAngle}deg)`, whiteSpace: 'nowrap', zIndex: isTopActiveSlot ? 50 : 12 }} onMouseEnter={() => setHoveredIdx(item.idx)} onMouseLeave={() => setHoveredIdx(null)} onClick={(e) => { e.stopPropagation(); rotateWheelToKey(item); }}>
                    {displayMajorLabel}
                  </button>
                  <button style={{ ...CIRCLE_STYLE.nodeSectorBtn, ...CIRCLE_STYLE.btnStyleMin, left: `calc(50% + ${minorCircleRadius * cos}%)`, top: `calc(50% + ${minorCircleRadius * sin}%)`, transform: `translate(-50%, -50%) rotate(${-rotationAngle}deg)`, display: isMinorHidden ? 'none' : 'flex' }} onMouseEnter={() => setHoveredIdx(item.idx)} onMouseLeave={() => setHoveredIdx(null)} onClick={(e) => { e.stopPropagation(); rotateWheelToKey(item); }}>
                    {item.minor}
                  </button>
                  <div style={{ ...CIRCLE_STYLE.signatureTextBadge(hoveredIdx === item.idx ? 1 : 0, item.type === 'sharp', item.type === 'flat'), left: `calc(50% + ${staffCircleRadius * cos}%)`, top: `calc(50% + ${staffCircleRadius * sin}%)`, transform: `translate(-50%, -50%) rotate(${-rotationAngle}deg)` }}>
                    {item.displaySig}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>
        {/* 크기가 줄어들어도 작은 원(Center Core)이 화면 정중앙에 완벽한 대칭을 유지 */}
        <div style={{ ...CIRCLE_STYLE.centerCore, left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }}>
          <div style={CIRCLE_STYLE.coreCenterContent}>
            <span style={{ fontSize: 'calc(16px + 0.5vmin)', fontWeight: 'bold', marginBottom: '2px', color: displayMode === 'harmonica' ? '#ef4444' : '#00a8ff', whiteSpace: 'nowrap' }}>
              {displayMode === 'harmonica' ? 'Harp Key' : 'Song Key'}
            </span>
            <span style={{ fontWeight: '600', fontSize: 'calc(16px + 1.6vmin)', color: '#3b82f6', whiteSpace: 'nowrap', lineHeight: '1.15', display: 'block', textAlign: 'center' }}>
              {displayMode === 'harmonica' ? (
                currentSelectedKey.major
              ) : (
                <>
                  {currentSelectedKey.major} Maj
                  <br />
                  {currentSelectedKey.major}m
                </>
              )}
            </span>
          </div>

          {/* 🎯 [잘림 현상 완치] 카피라이트 텍스트가 바깥 원 테두리에 가려 끊기지 않도록 가이드 패스 및 viewBox 완벽 확장 */}
          <svg style={CIRCLE_STYLE.staticCurvedSvgOverlay} viewBox="0 0 184 184">
            <defs>
              <path id="core-top-path" d="M 22,92 A 70,70 0 1,1 162,92" />
              <path id="core-bottom-path" d="M 12,92 A 80,80 0 0,0 172,92" /> 
            </defs>
            <text fontSize="16px" fontWeight="900" fill="#f59e0b" fontFamily="system-ui, -apple-system, sans-serif">
              <textPath href="#core-top-path" startOffset="50%" textAnchor="middle">The Circle of Fifths</textPath>
            </text>
            <text fontSize="10.5px" fontWeight="bold" fill="#94a3b8" letterSpacing="-0.2px" fontFamily="system-ui, -apple-system, sans-serif">
              <textPath href="#core-bottom-path" startOffset="50%" textAnchor="middle">Copyright©2026 Coffeebada All Rights Reserved</textPath>
            </text>
          </svg>
        </div>

        {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
        {/* 🎯 [5도권 최종 고정 완치] 회전 변수(rotationAngle) 전면 소각형 절대 위치 고정 엔진 */}
        {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
        <div style={CIRCLE_STYLE.staticOverlayLayer}>
          
          {romanDegrees.map((degree, dIdx) => {
            let targetDegreeAngle = 0;

            if (displayMode === 'harmonica') {
              // 🅰️ [Harmonica Key 모드]: 순정 지정 각도 고정 (원판이 돌아가도 글자는 제자리 고정)
              targetDegreeAngle = degree.angle;
            } else {
              // 🅱️ [Song Key 모드]: 연주자님 지침 절대 지정 각도 좌표 고정!
              // 💡 [완치 완결]: 회전 변수인 rotationAngle을 수식에서 완전히 소각하여, 
              // 키를 바꾸거나 원판을 드래그해도 로마자 도수들이 눈금처럼 절대 움직이지 않고 고정되도록 조율했습니다.
              if (degree.text === 'IV' || dIdx === 11) {
                targetDegreeAngle = 30;    // IV = 30도 절대 고정
              } else {
                switch (dIdx) {
                  case 0:  targetDegreeAngle = 0; break;       // I = 0도 (12시 방향) 절대 고정
                  case 1:  targetDegreeAngle = -30; break;     // V = -30도 절대 고정
                  case 2:  targetDegreeAngle = -60; break;     // IIm = -60도 절대 고정
                  case 3:  targetDegreeAngle = -90; break;     // VIm = -90도 절대 고정
                  case 4:  targetDegreeAngle = -120; break;    // IIIm = -120도 절대 고정
                  case 5:  targetDegreeAngle = -150; break;    // VIIdim = -150도 절대 고정
                  default: targetDegreeAngle = degree.angle;
                }
              }
            }

            // 🎯 [선법 코드 라벨 변환]: Song Key 모드일 때만 마이너(m) 및 디미니쉬(dim) 기호 수평 이식
            let displayDegreeText = degree.text;
            if (displayMode === 'song') {
              if (dIdx === 2) displayDegreeText = 'IIm';
              if (dIdx === 4) displayDegreeText = 'IIIm';
              if (dIdx === 3) displayDegreeText = 'VIm';
              if (dIdx === 5) displayDegreeText = 'VIIdim';
            }

            return (
              <div 
                key={dIdx} 
                style={{ 
                  ...CIRCLE_STYLE.romanDegreeBadge, 
                  left: `calc(50% + ${romanCircleRadius * Math.cos((targetDegreeAngle - 90) * Math.PI / 180)}%)`, 
                  top: `calc(50% + ${romanCircleRadius * Math.sin((targetDegreeAngle - 90) * Math.PI / 180)}%)`, 
                  transform: 'translate(-50%, -50%)', 
                  filter: 'drop-shadow(0px 3px 3px rgba(0, 0, 0, 0.85))', 
                  willChange: 'transform',
                  // 토닉 1도(I) 기호는 형광 연두색 특별 수호, 나머지는 정갈한 회청색
                  color: dIdx === 0 ? '#59ff00' : '#a3b8cc', 
                  fontWeight: '800',
                  pointerEvents: 'none',
                  // 💡 원판 드래그와 무관하게 글자가 따로 돌며 튕기지 않도록 트랜지션 정합 보존
                  transition: 'left 0.4s ease, top 0.4s ease' 
                }}
              >
                {displayDegreeText}
              </div>
            );
          })}

          {/* 💡 포지션 라벨 연동 구역 (기존 순정 로직의 물리 법칙을 완벽히 보존 수호) */}
          {fixedPositionLabels.map((pos, pIdx) => {
            const targetAngle = displayMode === 'harmonica' ? pos.harmonicaAngle : pos.songAngle;
            return (
              <div key={pIdx} style={{ ...CIRCLE_STYLE.staticFixedPositionBadge, left: `calc(50% + ${positionCircleRadius * Math.cos((targetAngle - 90) * Math.PI / 180)}%)`, top: `calc(50% + ${positionCircleRadius * Math.sin((targetAngle - 90) * Math.PI / 180)}%)`, transform: 'translate(-50%, -50%)' }}>
                {pos.text}
              </div>
            );
          })}

        </div>
      </div>

      <div style={CIRCLE_STYLE.tablePanel}>
        <div style={CIRCLE_STYLE.clickablePanelTitle} onClick={toggleDisplayMode}>
          <span style={{ fontWeight: '900', color: '#ffffff' }}>{displayMode === 'harmonica' ? 'Harmonica Key' : 'Song Key'}</span>
          <span style={CIRCLE_STYLE.dynamicTitleValue(displayMode === 'harmonica')}>
            {displayMode === 'harmonica' ? currentSelectedKey.major : `${currentSelectedKey.major} Maj / ${currentSelectedKey.major}m`}
          </span>
        </div>
        <table style={CIRCLE_STYLE.table}>
          <thead>
            <tr>
              <th colSpan="3" style={{ ...CIRCLE_STYLE.thTd, ...CIRCLE_STYLE.headerTheme(displayMode === 'harmonica') }}>
                {displayMode === 'harmonica' ? 'Song Key' : 'Harp Key'}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td rowSpan="3" style={{ ...CIRCLE_STYLE.thTd, ...CIRCLE_STYLE.bgGray, width: '20%' }}>Major</td>
              <td style={{ ...CIRCLE_STYLE.thTd, width: '55%', fontSize: '15px', textAlign: 'left' }}>1st Position / Ionian Mode</td>
              <td style={{ ...CIRCLE_STYLE.thTd, fontWeight: 'bold', color: '#cbd5e1', width: '25%' }}>{getKeyByOffsetIndex(0).major}</td>
            </tr>
            <tr>
              <td style={{ ...CIRCLE_STYLE.thTd, fontSize: '15px', textAlign: 'left' }}>2nd Position / Mixolydian Mode</td>
              <td style={{ ...CIRCLE_STYLE.thTd, fontWeight: 'bold' }}>{displayMode === 'harmonica' ? getKeyByOffsetIndex(1).major : getKeyByOffsetIndex(-1).major}</td>
            </tr>
            <tr>
              <td style={{ ...CIRCLE_STYLE.thTd, fontSize: '15px', textAlign: 'left' }}>12th Position / Lydian Mode</td>
              <td style={{ ...CIRCLE_STYLE.thTd, fontWeight: 'bold' }}>{displayMode === 'harmonica' ? getKeyByOffsetIndex(-1).major : getKeyByOffsetIndex(1).major}</td>
            </tr>
            <tr>
              <td rowSpan="3" style={{ ...CIRCLE_STYLE.thTd, ...CIRCLE_STYLE.bgGray }}>minor</td>
              <td style={{ ...CIRCLE_STYLE.thTd, fontSize: '15px', textAlign: 'left' }}>3rd Position / Dorian Mode</td>
              <td style={{ ...CIRCLE_STYLE.thTd, fontWeight: 'bold', color: '#fb923c' }}>
                {displayMode === 'harmonica' ? `${getKeyByOffsetIndex(2).major}m` : getKeyByOffsetIndex(-2).major}
              </td>
            </tr>
            <tr>
              <td style={{ ...CIRCLE_STYLE.thTd, fontSize: '15px', textAlign: 'left' }}>4th Position / Aeolian Mode</td>
              <td style={{ ...CIRCLE_STYLE.thTd, fontWeight: 'bold', color: '#fb923c' }}>
                {displayMode === 'harmonica' ? `${getKeyByOffsetIndex(3).major}m` : getKeyByOffsetIndex(-3).major}
              </td>
            </tr>
            <tr>
              <td style={{ ...CIRCLE_STYLE.thTd, fontSize: '15px', textAlign: 'left' }}>5th Position / Phrygian Mode</td>
              <td style={{ ...CIRCLE_STYLE.thTd, fontWeight: 'bold', color: '#fb923c' }}>
                {displayMode === 'harmonica' ? `${getKeyByOffsetIndex(4).major}m` : getKeyByOffsetIndex(-4).major}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

/// =========================================================================
// 🎯 [파트 1/2 완치본] AppGuidePage 전반부 인프라 및 트레이닝 기능 설명 명세 구역
// =========================================================================
function AppGuidePage({ onRouteClick }) {
  const gStyle = {
    wrapper: { width: '100vw', minHeight: '100vh', backgroundColor: '#050a14', color: '#cbd5e1', display: 'flex', flexDirection: 'column', alignItems: 'center', boxSizing: 'border-box', fontFamily: '"Noto Sans KR", sans-serif', padding: '4vh 4vw', overflowY: 'auto' },
    content: { width: '100%', maxWidth: '800px', backgroundColor: '#111827', border: '1px solid #1e293b', borderRadius: '28px', padding: '45px', boxSizing: 'border-box', boxShadow: '0 20px 40px rgba(0,0,0,0.4)' },
    header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #334155', paddingBottom: '20px', marginBottom: '35px' },
    mainTitle: { fontSize: '26px', fontWeight: '700', color: '#10b981', margin: 0 },
    backBtn: { backgroundColor: '#1f2937', color: '#f87171', border: '1px solid #ef4444', borderRadius: '12px', padding: '10px 18px', fontSize: '14px', fontWeight: '600', cursor: 'pointer', transition: 'all 0.15s' },
    sectionBox: { width: '100%', marginBottom: '40px', borderBottom: '1px solid #1e293b', paddingBottom: '35px' },
    secTitle: { fontSize: '20px', fontWeight: '600', color: '#60a5fa', marginBottom: '16px', borderLeft: '4px solid #2563eb', paddingLeft: '12px', marginTop: '24px' },
    subGroup: { marginBottom: '18px', paddingLeft: '4px' },
    subTitle: { fontSize: '15px', fontWeight: '400', color: '#f8fafc', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' },
    text: { fontSize: '14px', color: '#94a3b8', lineHeight: '1.8', margin: '0 0 6px 0' },
    boldText: { color: '#ffffff', fontWeight: '300' }
  };

  return (
    <div style={gStyle.wrapper}>
      <div style={gStyle.content}>
        <div style={gStyle.header}>
          <h2 style={gStyle.mainTitle}>📖 하모니카 트레이닝 센터 소개</h2>
          <button onClick={onRouteClick} style={gStyle.backBtn} onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#374151'} onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#1f2937'}>
          🚪 나가기 EXIT
          </button>
        </div>
        
        <div style={gStyle.rowCard}>
          <div>
            <h3 style={gStyle.secTitle}> 하모니카 트레이닝 센터 </h3>
                <div style={gStyle.subTitle}>• 하나의 앱으로 다이아토닉 하모니카, 크로매틱 하모니카, 트레몰로 하모니카 트레이닝이 가능 </div>
                <div style={gStyle.subTitle}>• 다양한 키의 하모니카를 지원하며, 로우키와 하이키 모두 설정해 사용 가능 </div>
                <div style={gStyle.subTitle}>• 다양한 키와 마이너키 트레몰로 하모니카를 지원, 한글 음이름, 도수 등으로 설정해 사용 가능 </div>
                <div style={gStyle.subTitle}>• 다이아토닉 하모니카와 크로매틱 하모니카의 다양한 튜닝모드 설정 가능 </div>
                <div style={gStyle.subTitle}>• 다양한 스케일 모드를 지원하며 스케일 노트를 학습하며 트레이닝 가능 </div>
                <div style={gStyle.subTitle}>• 내장 미디음원을 통해 음정 사각형을 눌러 선택한 음정의 청음이 가능 </div>
            
            <h3 style={gStyle.secTitle}> 리얼타임 정밀 듀얼 튜닝 센서 </h3>
                <div style={gStyle.subTitle}>• 정밀한 인티케이터 튜너 센서를 사용해 음정 연습 트레이닝에 최적화 </div>
                <div style={gStyle.subTitle}>• 컬러를 통해 음정의 정밀도를 시각적으로 인지가 가능한 트레이닝을 지원 </div>
                <div style={gStyle.subTitle}>• 튜너의 정확도를 위해 표준음정 설정 "A4 = Hz" 기능 설정 가능 </div>
                <div style={gStyle.subTitle}>• 음정 허용 수치의 폭을 단계별로 지정하여 단계별 트레이닝이 가능 </div>
                <div style={gStyle.subTitle}>• 마이크의 민감도를 조정해 불필요한 수음을 조정 가능 </div>
            
            <h3 style={gStyle.secTitle}> 배킹트랙과 하모니카 연주 실시간 믹스 녹음기능 </h3>
                <div style={gStyle.subTitle}>• 배킹트랙을 선택해 재생 속도 조절이 가능하고 키 배킹트랙의 키 조정이 가능 </div>
                <div style={gStyle.subTitle}>• 배킹트랙과 마이크의 녹음 음량 크기 설정이 가능 </div>
                <div style={gStyle.subTitle}>• 배킹트랙을 플레이 하면서 하모니카 연주를 믹스해 녹음하는 기능 </div>
                <div style={gStyle.subTitle}>• 녹음한 파일을 바로 확인해 들어 볼 수 있으며, 저장 및 배포 가능 </div>
                <div style={gStyle.subTitle}>• 다양한 스케일 모드를 지원하며 스케일 노트를 학습하며 트레이닝 가능 </div>
             <h3 style={gStyle.secTitle}> 하모니카 연습이 즐거워지길 바랍니다 </h3>
                <div style={gStyle.subTitle}>• 하모니카로 당신의 인생을 연주하세요! 당신의 연주에 담길 당신의 인생을 응원합니다 </div>    
            
            <h3 style={gStyle.secTitle}> Help & Tutorial </h3>
                {/* 🎯 [연주자님 지침 완벽 반영]: 주소를 클릭하면 지정하신 커피바다 웹사이트로 즉시 새 창 이동 처리 */}
                <div 
                  onClick={() => window.open('https://sites.google.com/view/harpclub', '_blank', 'noopener,noreferrer')}
                  style={{ 
                    ...gStyle.subTitle, 
                    color: '#10b981', 
                    cursor: 'pointer', 
                    textDecoration: 'underline',
                    display: 'inline-block',
                    transition: 'color 0.15s ease'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.color = '#34d399'}
                  onMouseLeave={(e) => e.currentTarget.style.color = '#10b981'}
                  title="클릭하시면 커피바다 하모니카 길라잡이 사이트로 새 창 이동합니다."
                >
                   Harmonica Training Center Tutorial 하모니카 트레이닝 센터 사용방법 보기
                </div>
            
            <h3 style={gStyle.secTitle}> Contact </h3>
                <div style={gStyle.subTitle}> 279.lee@gmail.com </div>
             </div>
        </div>  
        
        {/* 🔒 순정 하단 저작권 텍스트 및 정갈한 가로 1줄 마감선 */}
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', borderTop: '1px solid #1e293b', paddingTop: '20px', marginTop: '10px', width: '100%' }}>
          <div style={{ fontSize: '14px', color: '#475569', fontWeight: 'bold', textAlign: 'center' }}>
            Harmonica Training Center since 2026 • Ver 2.0.0
          </div>
        </div>

      </div>
    </div>
  );
} // 👈 💡 [AppGuidePage 컴포넌트 종료 중괄호 완전 정합]
