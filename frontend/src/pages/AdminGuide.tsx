import React from 'react';
import { Navbar } from '../components/Navbar';
import { 
  FolderKanban, 
  Users, 
  FileSpreadsheet, 
  CheckCircle2, 
  Lightbulb, 
  Sparkles, 
  ShieldCheck, 
  AlertTriangle,
  Clock, 
  Cpu, 
  Award,
  ZoomIn,
  EyeOff,
  HardDrive,
  Bell,
  Move,
  Check,
  Flame,
  Sliders,
  Maximize2,
  Lock,
  Activity,
  Laptop,
  Radio,
  Zap,
  Terminal,
  Layers,
  Copy,
  Download,
  ShieldAlert,
  Save,
  FileCode
} from 'lucide-react';

export const AdminGuide: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-[1500px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Page Header */}
        <div className="mb-8 border-b border-slate-800 pb-6">
          <div className="flex items-center space-x-2 text-xs font-bold text-indigo-400 uppercase tracking-wider mb-2">
            <Lightbulb className="w-4 h-4" />
            <span>선생님을 위한 Python Lab 실전 수업 운영 완벽 가이드 (최신 통합본)</span>
          </div>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-white tracking-tight flex items-center gap-3">
            <span>💡 시스템 설명 & 교사용 종합 운영 매뉴얼</span>
            <span className="text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2.5 py-1 rounded-full font-bold">
              v2.5 최신 종합본
            </span>
          </h1>
          <p className="text-sm sm:text-base text-slate-300 mt-3 max-w-4xl leading-relaxed font-medium">
            Python Lab은 교실 내 35명 이상의 학생이 동시에 웹 브라우저에서 파이썬 프로그래밍 및 그래픽을 실습하고, 
            선생님이 <strong>학생 실시간 단계 위치(Live 펄스) 관제, 캔버스 오탐 없는 스마트 탭 이탈 감지, 교사/관리자 탭 닫힘 실시간 피드, 미저장 작업 데이터 유실 방지 가드, 외부 코드 복붙(Ctrl+V) 3중 원천 차단 및 실시간 교사 알림, 시작 코드 주석 감안 유연 채점, 모범 답안 개방 및 비교 학습, 최고 관리자/일반 교사 권한 분리, 활동 원클릭 복제(Deep Copy), 노트북/FHD 최적화 1.2배 UI</strong>를 완벽하게 통제할 수 있는 최고 수준의 코딩 교육 플랫폼입니다.
          </p>
        </div>

        {/* Quick Summary Cards (10 Core Pillars) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-10">
          <a href="#step-1" className="bg-slate-900/90 border border-slate-800 hover:border-indigo-500 rounded-xl p-4 transition shadow-sm group cursor-pointer">
            <div className="flex items-center justify-between mb-2">
              <span className="w-7 h-7 rounded-lg bg-indigo-600/20 text-indigo-400 flex items-center justify-center font-black text-xs group-hover:bg-indigo-600 group-hover:text-white transition">1</span>
              <Users className="w-4 h-4 text-slate-500 group-hover:text-indigo-400" />
            </div>
            <h4 className="text-sm font-bold text-white mb-0.5">학생 & 30초 접속 승인/차단</h4>
            <p className="text-xs text-slate-400">CSV 일괄 등록, 이전 기기 30초 승인/거부 팝업, 교사 화면 IP 숨김 / Admin 정밀 관제, Zero-Trace 영구 파기</p>
          </a>

          <a href="#step-2" className="bg-slate-900/90 border border-slate-800 hover:border-cyan-500 rounded-xl p-4 transition shadow-sm group cursor-pointer">
            <div className="flex items-center justify-between mb-2">
              <span className="w-7 h-7 rounded-lg bg-cyan-600/20 text-cyan-400 flex items-center justify-center font-black text-xs group-hover:bg-cyan-600 group-hover:text-white transition">2</span>
              <FolderKanban className="w-4 h-4 text-slate-500 group-hover:text-cyan-400" />
            </div>
            <h4 className="text-sm font-bold text-white mb-0.5">활동 관리 & 수업 제어</h4>
            <p className="text-xs text-slate-400">수업 시작/중지 실시간 제어, 학급별 대상 그룹 격리 및 활동 원클릭 복제/수정</p>
          </a>

          <a href="#step-3" className="bg-slate-900/90 border border-slate-800 hover:border-rose-500 rounded-xl p-4 transition shadow-sm group cursor-pointer">
            <div className="flex items-center justify-between mb-2">
              <span className="w-7 h-7 rounded-lg bg-rose-600/20 text-rose-400 flex items-center justify-center font-black text-xs group-hover:bg-rose-600 group-hover:text-white transition">3</span>
              <EyeOff className="w-4 h-4 text-slate-500 group-hover:text-rose-400" />
            </div>
            <h4 className="text-sm font-bold text-white mb-0.5">실시간 관제 &amp; 복붙 차단 알림</h4>
            <p className="text-xs text-slate-400">외부 코드 복붙 3중 원천 차단(0초 삭제), 교사 실시간 토스트 경보, 딴짓(탭 이탈 시간) 관제</p>
          </a>

          <a href="#step-4" className="bg-slate-900/90 border border-slate-800 hover:border-sky-500 rounded-xl p-4 transition shadow-sm group cursor-pointer">
            <div className="flex items-center justify-between mb-2">
              <span className="w-7 h-7 rounded-lg bg-sky-600/20 text-sky-400 flex items-center justify-center font-black text-xs group-hover:bg-sky-600 group-hover:text-white transition">4</span>
              <Laptop className="w-4 h-4 text-slate-500 group-hover:text-sky-400" />
            </div>
            <h4 className="text-sm font-bold text-white mb-0.5">기기 진단 &amp; 상시 알림바</h4>
            <p className="text-xs text-slate-400">우측 상시 30초 알림바(접기/열기), UUID, GPU/CPU/RAM 스펙, 배터리, 핑(Latency), 로그인 5건 이력</p>
          </a>

          <a href="#step-5" className="bg-slate-900/90 border border-violet-500 rounded-xl p-4 transition shadow-sm group cursor-pointer">
            <div className="flex items-center justify-between mb-2">
              <span className="w-7 h-7 rounded-lg bg-violet-600/20 text-violet-400 flex items-center justify-center font-black text-xs group-hover:bg-violet-600 group-hover:text-white transition">5</span>
              <ZoomIn className="w-4 h-4 text-slate-500 group-hover:text-violet-400" />
            </div>
            <h4 className="text-sm font-bold text-white mb-0.5">스마트 줌 &amp; 그림 저장</h4>
            <p className="text-xs text-slate-400">외부 클릭 즉시 닫힘 배율 팝업, 교사/학생 고화질 PNG 저장, 투명 배경, DB 스냅샷 업스케일</p>
          </a>

          <a href="#step-6" className="bg-slate-900/90 border border-amber-500 rounded-xl p-4 transition shadow-sm group cursor-pointer">
            <div className="flex items-center justify-between mb-2">
              <span className="w-7 h-7 rounded-lg bg-amber-600/20 text-amber-400 flex items-center justify-center font-black text-xs group-hover:bg-amber-600 group-hover:text-white transition">6</span>
              <Award className="w-4 h-4 text-slate-500 group-hover:text-amber-400" />
            </div>
            <h4 className="text-sm font-bold text-white mb-0.5">유연 채점 &amp; 모범 답안 개방</h4>
            <p className="text-xs text-slate-400">시작 코드 주석 자동 분리 100점 판정, 미통과자 0점 동의 시 자유 열람, 폰트 크기 더블클릭 리셋(15px)</p>
          </a>

          <a href="#step-7" className="bg-slate-900/90 border border-blue-500 rounded-xl p-4 transition shadow-sm group cursor-pointer">
            <div className="flex items-center justify-between mb-2">
              <span className="w-7 h-7 rounded-lg bg-blue-600/20 text-blue-400 flex items-center justify-center font-black text-xs group-hover:bg-blue-600 group-hover:text-white transition">7</span>
              <FileSpreadsheet className="w-4 h-4 text-slate-500 group-hover:text-blue-400" />
            </div>
            <h4 className="text-sm font-bold text-white mb-0.5">50건 5블록 로그 &amp; 백업</h4>
            <p className="text-xs text-slate-400">페이지당 50건, 5단위 블록 페이징, 6개월 보관, Excel 호환 CSV 스트리밍</p>
          </a>

          <a href="#step-8" className="bg-slate-900/90 border border-emerald-500 rounded-xl p-4 transition shadow-sm group cursor-pointer">
            <div className="flex items-center justify-between mb-2">
              <span className="w-7 h-7 rounded-lg bg-emerald-600/20 text-emerald-400 flex items-center justify-center font-black text-xs group-hover:bg-emerald-600 group-hover:text-white transition">8</span>
              <ShieldCheck className="w-4 h-4 text-slate-500 group-hover:text-emerald-400" />
            </div>
            <h4 className="text-sm font-bold text-white mb-0.5">최고 관리자/교사 전용 분리</h4>
            <p className="text-xs text-slate-400">최고 관리자 전용 3대 탭 분리, 우측 [내 IP / 실시간 연결] 상시 노출, 2분 250회 무차별 대입 방어</p>
          </a>

          <a href="#step-9" className="bg-slate-900/90 border border-teal-500 rounded-xl p-4 transition shadow-sm group cursor-pointer">
            <div className="flex items-center justify-between mb-2">
              <span className="w-7 h-7 rounded-lg bg-teal-600/20 text-teal-400 flex items-center justify-center font-black text-xs group-hover:bg-teal-600 group-hover:text-white transition">9</span>
              <Save className="w-4 h-4 text-slate-500 group-hover:text-teal-400" />
            </div>
            <h4 className="text-sm font-bold text-white mb-0.5">미저장 데이터 유실 방지 가드</h4>
            <p className="text-xs text-slate-400">문제/활동 모달 닫기 시 미저장 경고 팝업, 학생 에디터 탭 닫기 방지, 진행 중인 활동 안전 잠금</p>
          </a>

          <a href="#step-10" className="bg-slate-900/90 border border-indigo-500 rounded-xl p-4 transition shadow-sm group cursor-pointer sm:col-span-2 lg:col-span-3">
            <div className="flex items-center justify-between mb-2">
              <span className="w-7 h-7 rounded-lg bg-indigo-600/20 text-indigo-400 flex items-center justify-center font-black text-xs group-hover:bg-indigo-600 group-hover:text-white transition">10</span>
              <Sparkles className="w-4 h-4 text-slate-500 group-hover:text-indigo-400" />
            </div>
            <h4 className="text-sm font-bold text-white mb-0.5">스마트 탭 이탈 무결점, 실시간 Live 관제 &amp; 1.2배 고대비 UI (v2.5)</h4>
            <p className="text-xs text-slate-400">터틀 캔버스 내부 조작 신호 연동(오탐 차단), 교사/관리자 탭 닫힘 4초 실시간 피드, 학생 코드 0ms Live 동기화, 일괄 해제 3대 대상 분리 및 1.2배 UI</p>
          </a>
        </div>

        {/* Detailed Sections (with scroll-mt-28 to prevent sticky navbar overlap) */}
        <div className="space-y-12">
          {/* SECTION 1: 학생 및 그룹 관리 */}
          <section id="step-1" className="scroll-mt-24 sm:scroll-mt-28 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2.5 bg-indigo-600/20 text-indigo-400 rounded-xl border border-indigo-500/30">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-indigo-400 uppercase tracking-wide">STEP 01</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">학생 & 그룹(반) 관리 및 로그인 체계</h2>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-4 text-sm text-slate-300 leading-relaxed font-medium">
              <div className="space-y-4">
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <h4 className="font-bold text-white flex items-center space-x-2 mb-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>5자리 학번 체계 & CSV 일괄 등록</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    학생 등록 시 <strong>5자리 정규 학번</strong>(예: 1학년 3반 15번 &rarr; <code className="text-indigo-300 font-mono">10315</code>)을 검증하여 오입력을 방지합니다. 
                    <strong>[📥 CSV 파일 일괄 등록]</strong>을 통해 학급 명단을 한 번에 등록하거나 엑셀로 내려받을 수 있습니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <h4 className="font-bold text-white flex items-center space-x-2 mb-1.5">
                    <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>실시간 접속 & 실습실 로그인 접근 권한 통제</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    실시간 <strong className="text-emerald-400">🟢 접속 중</strong>과 <strong className="text-slate-400">⚪ 오프라인</strong> 상태를 실시간 동기화하며, 
                    <strong>[🟢 {`{N}`}명 로그인 허용]</strong> 및 <strong>[🔒 {`{N}`}명 로그인 차단(보관)]</strong> 일괄 버튼으로 수업 참여 대상 학생의 접근을 안전하게 제어합니다.
                  </p>
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                <h4 className="font-bold text-amber-300 flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>30초 중복 접속 승인/거부 체계 & 교사/Admin 알림 분리</span>
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  학생이 다른 PC에서 중복 로그인을 시도할 때, 기존 사용자가 영문도 모른 채 갑자기 튕기는 문제를 방지하기 위해 <strong>이전 접속 기기에 [30초 카운트다운 승인/거부 팝업]</strong>이 즉시 표시됩니다.
                </p>
                <div className="bg-slate-900/90 p-3.5 rounded-lg border border-slate-800 text-xs text-slate-300 space-y-1.5">
                  <div className="flex items-center space-x-2 text-indigo-300 font-bold">
                    <span>💡 스마트 세션 보호 & 실시간 관제 포인트</span>
                  </div>
                  <div>• <strong>이전 기기 30초 승인/거부:</strong> 이전 기기에서 [접속 승인]을 누르면 새 기기가 로그인되고 기존 기기는 안전하게 로그아웃되며, [접속 거부]를 누르면 새 기기의 로그인이 차단됩니다.</div>
                  <div>• <strong>30초 타임아웃 자동 차단:</strong> 30초 동안 응답이 없으면 학생 계정 보호를 위해 새 기기의 접속 시도가 자동으로 안전 거부됩니다.</div>
                  <div>• <strong>우측 상시 30초 알림바:</strong> 로그인/세션 알림이 화면 우측에 상시 노출되며, 사용자가 원할 때 언제든 접고 펼칠 수 있습니다.</div>
                  <div>• <strong>교사 vs 최고 관리자(Admin) 알림 분리:</strong> 일반 교사 화면에서는 네트워크 IP나 복잡한 UUID를 숨겨 수업 지도에만 집중할 수 있게 간소화하고, 최고 관리자(Admin) 화면에서만 전체 접속 IP와 UUID를 정밀 표기합니다.</div>
                  <div>• <strong>선택 일괄 제어:</strong> 체크박스로 다중 선택 후 <strong>[🚪 {`{N}`}명 강제 로그아웃]</strong> 가능.</div>
                  <div>• <strong>Zero-Trace 완전 파기:</strong> 학생 계정 삭제 시 DB 정보뿐만 아니라 기기 UUID, 과거 로그, 세션, 메모리 캐시까지 한 톨의 흔적 없이 영구 삭제됩니다.</div>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 2: 수업 활동 및 문제 세팅 */}
          <section id="step-2" className="scroll-mt-24 sm:scroll-mt-28 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2.5 bg-cyan-600/20 text-cyan-400 rounded-xl border border-cyan-500/30">
                <FolderKanban className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-cyan-400 uppercase tracking-wide">STEP 02</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">수업 활동 & 과제 세팅 (GUI 터틀 vs CLI 모드 & 자율 실습)</h2>
              </div>
            </div>

            <div className="mt-4 space-y-6 text-sm text-slate-300">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Mode 1: GUI Turtle Mode */}
                <div className="bg-slate-950 p-5 rounded-xl border border-cyan-900/60 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center space-x-2 text-cyan-300 font-bold mb-2">
                      <span className="text-base">🖥️</span>
                      <span className="text-base font-black">GUI 모드 (파이썬 터틀 그래픽 과제)</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed mb-3">
                      터틀 그래픽을 활용하여 도형, 캐릭터, 프랙탈 등을 그리는 시각적 프로그래밍 과제입니다.
                    </p>
                    <ul className="text-xs text-slate-400 space-y-1.5 list-disc list-inside">
                      <li><strong>기본 코드:</strong> <code className="text-cyan-200">import turtle ...</code> 자동 템플릿 제공</li>
                      <li><strong>정답 코드 (권장):</strong> 정답 실행 시 <strong>정답 캔버스 스크린샷이 자동 캡처</strong>되어 저장</li>
                      <li><strong>학생 화면:</strong> <strong>[🎯 목표 그림 보기]</strong> 팝업을 띄워 완성 결과와 비교하며 실습</li>
                    </ul>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-cyan-400 font-bold">
                    💡 터틀 캔버스와 텍스트 콘솔 출력이 동시에 작동합니다.
                  </div>
                </div>

                {/* Mode 2: CLI Text Mode */}
                <div className="bg-slate-950 p-5 rounded-xl border border-emerald-900/60 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center space-x-2 text-emerald-300 font-bold mb-2">
                      <Terminal className="w-4 h-4 text-emerald-400 inline mr-1" />
                      <span className="text-base font-black">CLI 모드 (텍스트 콘솔 출력 과제)</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed mb-3">
                      <code className="text-emerald-300">print()</code>, <code className="text-emerald-300">input()</code>, 변수, 조건문, 반복문 등 텍스트 입출력 알고리즘 과제입니다.
                    </p>
                    <ul className="text-xs text-slate-400 space-y-1.5 list-disc list-inside">
                      <li><strong>기본 코드:</strong> 기초 콘솔 파이썬 코드 템플릿 제공</li>
                      <li><strong>목표 텍스트 설정:</strong> 목표 출력 문자열을 직접 입력하거나 정답 실행 결과 자동 등록</li>
                      <li><strong>학생 화면:</strong> <strong>[🎯 목표 출력(글) 보기]</strong> 버튼으로 목표 텍스트를 직관적으로 확인</li>
                    </ul>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-emerald-400 font-bold">
                    💡 캔버스 대신 텍스트 터미널 창이 전면 배치되어 집중도를 높입니다.
                  </div>
                </div>
              </div>

              {/* Special Features: Deep Copy & Reordering & Hints */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                <div className="bg-slate-950 border border-cyan-800/80 p-4 rounded-xl shadow-sm">
                  <h4 className="font-bold text-cyan-300 flex items-center space-x-2 text-sm mb-1.5">
                    <Copy className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>📋 활동 원클릭 완전 복제 (Deep Copy)</span>
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    활동 카드의 <strong>[활동 복제]</strong> 버튼 클릭 시 1~10단계의 모든 문제, 시작 코드, 채점 정답 코드, <strong>목표 정답 캔버스 그림</strong>, 힌트, 옵션 설정이 100% 동일한 새 활동(대기 상태)으로 생성됩니다.
                  </p>
                </div>

                <div className="bg-slate-950 border border-indigo-800/80 p-4 rounded-xl shadow-sm">
                  <h4 className="font-bold text-indigo-300 flex items-center space-x-2 text-sm mb-1.5">
                    <Move className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>↕️ 문제 순서 바꾸기 (맨 우측 ▲/▼ 스위치)</span>
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    단계 앞부분의 번잡함을 없애고 카드의 <strong>맨 오른쪽(문제 수정/삭제 옆)</strong>에 깔끔하게 정렬된 <strong>[▲] / [▼]</strong> 스위치로 순서를 맞바꿀 수 있습니다. (수업 진행 중 오작동 방지를 위해 <strong>수업 일시 정지 상태에서만 안전하게 동작</strong>)
                  </p>
                </div>

                <div className="bg-slate-950 border border-slate-800 p-4 rounded-xl">
                  <h4 className="font-bold text-indigo-300 flex items-center space-x-2 text-sm mb-1.5">
                    <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>자율 실습 모드 (정답 미입력 시)</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    선생님이 정답 코드를 비워둔 단계는 학생 화면에서 <strong>[자율 실습 (채점 미지원)]</strong> 상태로 안전하게 전환되어 감점 없이 자유롭게 코딩할 수 있습니다.
                  </p>
                </div>

                <div className="bg-amber-950/30 border border-amber-800/60 p-4 rounded-xl">
                  <h4 className="font-bold text-amber-300 flex items-center space-x-2 text-sm mb-1.5">
                    <Lightbulb className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>💡 단계별 문제 풀이 힌트(Hints)</span>
                  </h4>
                  <p className="text-xs text-amber-200/90 leading-relaxed">
                    스스로 해결하기 어려워하는 학생을 위해 힌트를 제공할 수 있으며, 학생이 <strong>[💡 힌트 보기]</strong>를 누를 때만 펼쳐집니다.
                  </p>
                </div>

                <div className="bg-slate-950 border border-emerald-800/80 p-4 rounded-xl shadow-sm sm:col-span-2 lg:col-span-4">
                  <h4 className="font-bold text-emerald-300 flex items-center space-x-2 text-sm mb-1.5">
                    <Laptop className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>🖥️ 활동 실습 제어 및 자기 주도적 학습 진행 (실전 수업 운영 팁)</span>
                  </h4>
                  <div className="text-xs text-slate-300 leading-relaxed space-y-1.5">
                    <p>
                      • <strong>수업 실시간 제어:</strong> 활동을 [수업 시작(RUNNING)] 상태로 활성화하면 배정된 학생들의 화면에 실시간으로 실습 에디터가 개방됩니다.
                    </p>
                    <p>
                      • <strong>단계별 자기 주도 실습:</strong> 학생은 에디터 상단 툴바에서 각 단계(Lesson)를 확인하며 자신의 속도에 맞추어 문제 해결과 코드 실행을 진행할 수 있습니다.
                    </p>
                    <p>
                      • <strong>수업 대기 화면:</strong> 수업이 중지되거나 대기 상태일 때는 학생 화면이 안전하게 잠기며 실시간 수업 대기 화면이 표시되어 교사의 설명에 집중하도록 유도합니다.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 3: 실시간 관제 & 탭 이탈(딴짓) 감지 시스템 */}
          <section id="step-3" className="scroll-mt-24 sm:scroll-mt-28 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2.5 bg-rose-600/20 text-rose-400 rounded-xl border border-rose-500/30">
                <EyeOff className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-rose-400 uppercase tracking-wide">STEP 03</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">실시간 학생 현황 관제 & 탭 이탈(딴짓) 감지 시스템</h2>
              </div>
            </div>

            <div className="mt-4 space-y-5 text-sm text-slate-300 leading-relaxed font-medium">
              <p>
                <strong>[실시간 현황]</strong> 탭에서는 교실 내 35명 이상 학생의 실습 상태를 웹소켓(WebSocket)으로 <strong>0.1초 미만의 초저지연</strong>으로 추적합니다.
              </p>

              {/* Tab Blur / Focus Core Mechanism Card */}
              <div className="bg-gradient-to-br from-rose-950/40 via-slate-950 to-indigo-950/40 border border-rose-800/60 rounded-xl p-5">
                <div className="flex items-center space-x-2 text-rose-300 font-bold mb-3">
                  <Flame className="w-5 h-5 text-rose-400" />
                  <span className="text-base font-black">실시간 탭 이탈(딴짓 감지) 작동 원리</span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed mb-4">
                  학생이 코딩 실습 창을 벗어나 웹서핑, 유튜브, 게임 등 다른 탭으로 전환하거나 다른 프로그램을 활성화하면 브라우저 이벤트가 서버로 즉시 전송됩니다.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-slate-900/90 p-4 rounded-xl border border-rose-800/60 space-y-1.5">
                    <span className="text-rose-400 font-extrabold flex items-center space-x-1.5 text-xs sm:text-sm">
                      <span>🚨</span>
                      <span>1. 탭 이탈 감지 및 초단위 카운팅</span>
                    </span>
                    <p className="text-slate-200 text-xs sm:text-sm leading-relaxed font-medium">
                      학생 카드에 <strong className="text-rose-300 font-mono font-bold">🚨 탭 이탈 중 (15초)</strong> 배지가 점등되며, 1초마다 실시간으로 누적 시간이 증가합니다.
                    </p>
                  </div>
                  <div className="bg-slate-900/90 p-4 rounded-xl border border-indigo-800/60 space-y-1.5">
                    <span className="text-cyan-300 font-extrabold flex items-center space-x-1.5 text-xs sm:text-sm">
                      <Bell className="w-4 h-4 text-cyan-400 inline mr-1" />
                      <span>2. 교사 실시간 알림 수신</span>
                    </span>
                    <p className="text-slate-200 text-xs sm:text-sm leading-relaxed font-medium">
                      교사 화면 우측 상단에 실시간 경고 토스트와 종(🔔) 알림이 발생하여 어떤 학생이 다른 탭/프로그램을 보고 있는지 즉시 파악할 수 있습니다.
                    </p>
                  </div>
                  <div className="bg-slate-900/90 p-4 rounded-xl border border-emerald-800/60 space-y-1.5">
                    <span className="text-emerald-400 font-extrabold flex items-center space-x-1.5 text-xs sm:text-sm">
                      <span>🟢</span>
                      <span>3. 복귀 시 총 이탈 시간 자동 기록</span>
                    </span>
                    <p className="text-slate-200 text-xs sm:text-sm leading-relaxed font-medium">
                      학생이 복귀하면 <strong className="text-emerald-300 font-bold">🟢 실습 화면 복귀 (1분 23초 이탈 후 복귀)</strong>와 같이 총 이탈 시간이 산출되어 활동 로그에 기록됩니다.
                    </p>
                  </div>
                </div>
              </div>

              {/* Live Monitoring Features */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
                <div className="bg-slate-950 p-4 rounded-xl border border-emerald-800/80 shadow-sm">
                  <span className="text-xs font-black text-emerald-300 flex items-center space-x-1.5 mb-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>🟢 학생 실시간 단계 위치(Live 펄스 & 이중 링)</span>
                  </span>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    학생이 작업 중인 문제 단계에 <strong>초록색 Live 펄스 테두리</strong>와 <strong>[● 학생]</strong> 뱃지가 0초 딜레이로 점등됩니다. 교사 조회 위치와 겹칠 경우 <strong>[동시 조회]</strong> 이중 링으로 강조되며, 상단의 <strong>[🟢 학생 현재 위치 바로보기]</strong> 원클릭 버튼으로 즉시 점프할 수 있습니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-cyan-800/80 shadow-sm">
                  <span className="text-xs font-black text-cyan-300 flex items-center space-x-1.5 mb-1">
                    <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span>⏱️ 실행(RUN) & 저장(SAVE) 시간 2줄 명확 분리</span>
                  </span>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    선생님이 학생의 진행 상황을 한눈에 파악할 수 있도록 <strong>최종 실행(RUN) 시간</strong>과 <strong>최종 저장(SAVE) 시간</strong>을 2줄로 분리하여 표기하며, 실행 횟수와 채점 점수(100점 통과 완료)를 실시간 반영합니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <span className="text-xs font-black text-cyan-300 flex items-center space-x-1.5 mb-1">
                    <Copy className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span>📋 대량 붙여넣기(Ctrl+V) 감지</span>
                  </span>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    학생이 3줄/50자 이상의 외부 코드를 일괄 붙여넣으면 <strong>"📋 [20101 김철수] 4번 문제 대량 붙여넣기 감지"</strong> 알림이 선생님께 즉시 표출되고 로그에 영구 기록됩니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <span className="text-xs font-black text-cyan-400 block mb-1">🔽 유동적 활동 & 그룹 필터</span>
                  <p className="text-xs text-slate-400">
                    활동 및 반 이름이 길어도 잘리지 않고 유연하게 확장되며, 실시간 디바운스 검색 및 'X' 원클릭 검색어 초기화를 지원합니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <span className="text-xs font-black text-emerald-400 block mb-1">▶️ 교사 대리 실행 & 에러 진단</span>
                  <p className="text-xs text-slate-400">
                    학생 카드를 클릭하면 교사 화면에서 학생의 코드를 그대로 실행하여 문법/논리 에러를 즉각 짚어줄 수 있습니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <span className="text-xs font-black text-indigo-400 block mb-1">📜 10초 주기 하이브리드 동기화</span>
                  <p className="text-xs text-slate-400">
                    10초 자동 갱신 카운트다운과 수동 새로고침이 충돌 없이 유기적으로 결합되며 웹소켓 상태(이탈 등)는 항상 실시간으로 유지됩니다.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 4: 학생 기기 & 실습 정밀 진단 시스템 */}
          <section id="step-4" className="scroll-mt-24 sm:scroll-mt-28 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2.5 bg-sky-600/20 text-sky-400 rounded-xl border border-sky-500/30">
                <Laptop className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-sky-400 uppercase tracking-wide">STEP 04</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">학생 기기 & 실습 정밀 진단 시스템</h2>
              </div>
            </div>

            <div className="mt-4 space-y-5 text-sm text-slate-300 leading-relaxed font-medium">
              <p>
                학생 관리 및 실시간 현황에서 학생의 <strong>[기기·실습 정밀 진단 (💻)]</strong> 버튼을 누르면, 학생의 하드웨어 스펙, 사전 핑(Latency) 지연 시간, 스플릿 뷰(화면 분할), 전원 상태 및 최근 접속 5건 이력을 종합적으로 진단할 수 있습니다.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Hardware & Spec Card */}
                <div className="bg-slate-950 p-5 rounded-xl border border-sky-900/60 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-sky-300 flex items-center space-x-2 text-sm">
                      <Cpu className="w-4 h-4 text-sky-400" />
                      <span>하드웨어 사양 & 디스플레이 진단 (DB 영구 보존)</span>
                    </h4>
                    <span className="text-[11px] bg-slate-800 px-2 py-0.5 rounded font-mono text-slate-400">WebGL & Navigator</span>
                  </div>
                  <ul className="text-xs text-slate-300 space-y-2">
                    <li className="flex items-start gap-2">
                      <span className="text-sky-400 font-bold">• 0초 즉시 수집 & 오프라인 보존:</span>
                      <span className="text-slate-300">학생이 접속하는 0초 즉시 하드웨어 스펙을 DB에 기록하므로, 교사가 누르기 전 학생이 퇴장해도 마지막 기기 환경을 언제든 확인 가능</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-sky-400 font-bold">• OS 및 브라우저:</span>
                      <span className="text-slate-300">Windows 10/11, macOS, Linux 등 정확한 OS 및 Google Chrome, MS Edge, Whale 등 브라우저 정밀 식별</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-sky-400 font-bold">• 그래픽 GPU 가속:</span>
                      <span className="text-slate-300">WebGL 렌더러 기반 실제 그래픽 카드(NVIDIA GeForce, Intel Iris, AMD Radeon 등) 감지</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-sky-400 font-bold">• CPU 코어 & 가용 RAM:</span>
                      <span className="text-slate-300">논리 CPU 코어 수 및 브라우저 가용 시스템 메모리(RAM) 확인</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-sky-400 font-bold">• 전원 / 배터리:</span>
                      <span className="text-slate-300">데스크톱 PC(<code className="text-sky-300">🔌 유선 전원</code>)와 노트북 배터리 잔량(<code className="text-emerald-300">🔋 배터리 85%</code>)을 정확히 구분</span>
                    </li>
                  </ul>
                </div>

                {/* Real-time Environment & Login History Card */}
                <div className="bg-slate-950 p-5 rounded-xl border border-indigo-900/60 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-indigo-300 flex items-center space-x-2 text-sm">
                      <Radio className="w-4 h-4 text-indigo-400" />
                      <span>실시간 지표 & 마지막 접속 IP 및 5건 이력</span>
                    </h4>
                    <span className="text-[11px] bg-slate-800 px-2 py-0.5 rounded font-mono text-slate-400">Live Sync</span>
                  </div>
                  <ul className="text-xs text-slate-300 space-y-2">
                    <li className="flex items-start gap-2">
                      <span className="text-indigo-400 font-bold">• 마지막 접속 IP 보존:</span>
                      <span className="text-slate-300">오프라인 상태일 때도 가장 최근에 로그인했던 <code className="text-emerald-300 font-mono">218.235... (마지막 접속 기록)</code> IP를 자동 보존하여 표시</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-indigo-400 font-bold">• 4초 사전 핑(Latency) 측정:</span>
                      <span className="text-slate-300">4초 주기로 왕복 지연 시간(ms)을 사전 측정하여 10초 자동 갱신 시점에 딜레이 없이 신선한 핑 수치 표시</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-indigo-400 font-bold">• 화면 분할(스플릿 뷰) 감지:</span>
                      <span className="text-slate-300">화면 절반에 다른 창을 띄워놓은 경우 <code className="text-amber-400 font-bold">🚨 화면 분할(스플릿 뷰) 감지됨</code> 배지 표시 (30초/resize 주기 동기화)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-indigo-400 font-bold">• 최근 5건 로그인 이력:</span>
                      <span className="text-slate-300">불필요한 로그 없이 오직 <span className="text-emerald-400 font-bold">🟢 로그인</span>, <span className="text-slate-400 font-bold">🚪 접속 종료</span>, <span className="text-rose-400 font-bold">⚠️ 중복 차단</span>만 최신순으로 5개 간결하게 표시</span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 5: 스마트 캔버스 조작 시스템 (Auto-Fit & 15%~250% Zoom & Pan) */}
          <section id="step-5" className="scroll-mt-24 sm:scroll-mt-28 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2.5 bg-violet-600/20 text-violet-400 rounded-xl border border-violet-500/30">
                <ZoomIn className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-violet-400 uppercase tracking-wide">STEP 05</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">터틀 캔버스 스마트 제어 & 고화질 PNG 커스텀 저장 엔진</h2>
              </div>
            </div>

            <div className="mt-4 space-y-4 text-sm text-slate-300 leading-relaxed font-medium">
              <p>
                다양한 모니터 해상도와 복잡한 터틀 그래픽 그림을 학생과 선생님 모두 최적의 시야로 확인할 수 있도록 <strong>통합 스마트 캔버스 제어 엔진</strong>과 <strong>1x~4x 고화질 PNG 저장 모달</strong>이 탑재되었습니다.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <span className="text-xs font-black text-cyan-400 flex items-center space-x-1.5 mb-1.5">
                    <Maximize2 className="w-4 h-4 text-cyan-400" />
                    <span>4방향 여백 균형 자동 맞춤 (Auto-Fit)</span>
                  </span>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    거북이가 캔버스 밖으로 나가거나 큰 그림을 그렸을 때, <strong>[화면 맞춤]</strong> 버튼을 누르면 상하좌우 최소 80px 이상의 넉넉한 여백을 계산하여 화면 정중앙에 시원하게 정렬됩니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-violet-800/80 shadow-sm">
                  <span className="text-xs font-black text-violet-300 flex items-center space-x-1.5 mb-1.5">
                    <Sliders className="w-4 h-4 text-violet-400" />
                    <span>15% ~ 300% 슬라이더 & 외부 클릭 즉시 닫힘</span>
                  </span>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    실시간 드래그 슬라이더와 프리셋 배지 조정이 가능하며, <strong>전체 화면 투명 포털 오버레이</strong>가 적용되어 캔버스나 화면 어디든 클릭하거나 ESC를 누르면 꺾쇠를 다시 누를 필요 없이 즉시 팝업이 닫힙니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <span className="text-xs font-black text-emerald-400 flex items-center space-x-1.5 mb-1.5">
                    <Move className="w-4 h-4 text-emerald-400" />
                    <span>마우스 드래그 & 터치 시점 이동 (Pan)</span>
                  </span>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    캔버스를 마우스 클릭(또는 태블릿 터치)한 채로 드래그하면 상하좌우 어디로든 자유롭게 시점(Pan)을 이동하여 세밀한 그래픽을 쉽게 탐색할 수 있습니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-sky-800/80 shadow-sm">
                  <span className="text-xs font-black text-sky-400 flex items-center space-x-1.5 mb-1.5">
                    <Download className="w-4 h-4 text-sky-400" />
                    <span>🎨 고화질 PNG 그림 저장 & DB 스냅샷 업스케일</span>
                  </span>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    학생 및 교사 실시간 화면에서 <strong>[그림 저장]</strong> 클릭 시 1x~4x 고해상도(최대 2560px), <strong>투명 배경(PNG)</strong>, 현재 뷰/전체 캔버스, 커스텀 파일명을 지정하여 다운로드할 수 있으며, DB 과거 저장본도 단계별 고화질로 변환 저장됩니다.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 6: 실습 자동 채점 & 모범 답안 비교 학습 & 교사 실시간 코드 지도 */}
          <section id="step-6" className="scroll-mt-24 sm:scroll-mt-28 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2.5 bg-amber-600/20 text-amber-400 rounded-xl border border-amber-500/30">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-amber-400 uppercase tracking-wide">STEP 06</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">실습 자동 채점 & 지능형 한글 에러 진단 ("답안과 달라도 인정") 및 교사 원격 코칭</h2>
              </div>
            </div>

            <div className="mt-4 space-y-4 text-sm text-slate-300 leading-relaxed font-medium">
              <p>
                Python Lab은 불필요한 수동 채점 부담 없이, <strong>학생의 자기주도적 문제 해결과 교사의 실시간 원격 학습 코칭</strong>에 초점을 맞추어 설계되었습니다. 특히 학생이 작성한 코드가 선생님의 모범 답안과 다르더라도, 의도한 출력이 정답과 같으면 100점 만점으로 유연하게 인정합니다.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-slate-950 p-5 rounded-xl border border-amber-800/80 flex flex-col justify-between shadow-sm">
                  <div>
                    <h4 className="font-bold text-amber-300 flex items-center space-x-2 text-sm mb-2">
                      <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
                      <span>🔍 지능형 한글 에러 진단 & 줄 이동</span>
                    </h4>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Skulpt/파이썬 실행 에러 발생 시, <strong>[📌 N번째 줄로 이동]</strong> 버튼과 함께 초보자 맞춤 한국어 해설이 제공됩니다. 50여 가지 흔한 오타(`pritn`, `turtel` 등)를 자동 감지하며, <strong>[🔍 오타 찾아보기]</strong>로 Monaco 에디터 라인을 노란색으로 하이라이트합니다.
                    </p>
                  </div>
                </div>

                <div className="bg-slate-950 p-5 rounded-xl border border-emerald-900/60 flex flex-col justify-between">
                  <div>
                    <h4 className="font-bold text-emerald-300 flex items-center space-x-2 text-sm mb-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                      <span>주석 자동 분리 &amp; 유연한 채점</span>
                    </h4>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      시작 코드의 기본 안내 주석(#)이나 학생 메모 주석 유무에 관계없이 순수 파이썬 코드만 정규화하여 <strong>100점 만점</strong>을 공정하게 부여합니다. 터틀 그래픽과 CLI 콘솔을 분리하여 코드 작성 진척도에 따라 <strong>15점 ➜ 45점 ➜ 70점 ➜ 95점 ➜ 100점</strong>으로 실시간 점수가 유동적으로 반영됩니다.
                    </p>
                  </div>
                </div>

                <div className="bg-slate-950 p-5 rounded-xl border border-amber-900/60 flex flex-col justify-between">
                  <div>
                    <h4 className="font-bold text-amber-300 flex items-center space-x-2 text-sm mb-2">
                      <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                      <span>모범 답안 개방 정책 &amp; 재도전 통과</span>
                    </h4>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      문제가 풀리지 않을 때는 <strong>[🔍 정답 코드 비교]</strong>를 통해 <strong>0점 감점 동의 시 언제든 모범 답안을 자유롭게 열람</strong>할 수 있습니다. 이미 통과한 학생은 감점 없이 비교 가능하며, 열람 후에도 코드를 직접 타이핑하여 통과 요건을 충족하면 점수가 정상 반영되고 완료 승인됩니다.
                    </p>
                  </div>
                </div>

                <div className="bg-slate-950 p-5 rounded-xl border border-indigo-900/60 flex flex-col justify-between">
                  <div>
                    <h4 className="font-bold text-indigo-300 flex items-center space-x-2 text-sm mb-2">
                      <Sparkles className="w-5 h-5 text-indigo-400 shrink-0" />
                      <span>교사 실시간 코드 조회 & 코칭</span>
                    </h4>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      실시간 현황에서 <strong>[🔍 문제별 코드 조회]</strong>를 눌러 학생이 작성 중인 코드와 에러를 확인하고, 교사 화면에서 직접 실행해보며 즉각 피드백할 수 있습니다.
                    </p>
                  </div>
                </div>

                <div className="bg-slate-950 p-5 rounded-xl border border-cyan-900/60 flex flex-col justify-between shadow-sm">
                  <div>
                    <h4 className="font-bold text-cyan-300 flex items-center space-x-2 text-sm mb-2">
                      <HardDrive className="w-5 h-5 text-cyan-400 shrink-0" />
                      <span>로컬 자동 임시저장 & 복구</span>
                    </h4>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      브라우저 창을 실수로 닫거나 PC가 꺼져도 작성 중이던 코드가 안전하게 <strong>로컬 스냅샷으로 보존</strong>되며, 재접속 시 <strong>[스마트 원클릭 복구]</strong> 팝업이 제공됩니다.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 7: 실시간 활동 로그 & 50건 5블록 페이징 & 6개월 보관 */}
          <section id="step-7" className="scroll-mt-24 sm:scroll-mt-28 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2.5 bg-blue-600/20 text-blue-400 rounded-xl border border-blue-500/30">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-blue-400 uppercase tracking-wide">STEP 07</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">활동 로그 페이징 & 엑셀 실시간 진행률(%) 다운로드 및 백업</h2>
              </div>
            </div>

            <div className="mt-4 space-y-4 text-sm text-slate-300 leading-relaxed font-medium">
              <div className="bg-slate-950 p-5 rounded-xl border border-blue-900/60 space-y-4">
                <h4 className="font-bold text-blue-300 flex items-center space-x-2 text-base">
                  <Clock className="w-5 h-5 text-blue-400 shrink-0" />
                  <span>50건 단위 5페이지 블록 내비게이션 & 엑셀 스트리밍 진행률 다운로드</span>
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  학생들의 접속, 실행, 제출, 채점, 탭 이탈 및 대량 붙여넣기 경고 로그는 <strong>페이지당 50건씩 끊어서 표시</strong>되며, 
                  종합 엑셀 보고서 다운로드 시 <strong>0% ~ 100% 실시간 프로그레스 바와 취소(Abort) 기능</strong>이 제공됩니다.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 text-xs">
                  <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                    <strong className="text-blue-300 block mb-1">📑 50건 5블록 페이징</strong>
                    <span className="text-slate-400">1~5페이지 블록에서는 [이전] 버튼 비활성화, 5페이지 초과 시 블록 단위 이동</span>
                  </div>
                  <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                    <strong className="text-cyan-300 block mb-1">📊 실시간 진행률(%) 모달</strong>
                    <span className="text-slate-400">대용량 엑셀 생성 시 0~100% 진행률 표시, 브라우저 닫기 방지 안내 및 안전 취소 지원</span>
                  </div>
                  <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                    <strong className="text-emerald-300 block mb-1">📊 문제별 개별 시트 분리</strong>
                    <span className="text-slate-400">통합 요약 시트 및 1~10단계 문제별 독립 시트에 학생 최종 코드가 정확히 분리 저장</span>
                  </div>
                  <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                    <strong className="text-amber-300 block mb-1">🗑️ 6개월 이전 일괄 정리</strong>
                    <span className="text-slate-400">180일이 지난 과거 로그를 원클릭으로 정리하여 DB를 영구적으로 쾌적하게 유지</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 8: 로그인 보안 & 권한 분리 & 비밀번호 변경 감시 */}
          <section id="step-8" className="scroll-mt-24 sm:scroll-mt-28 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2.5 bg-emerald-600/20 text-emerald-400 rounded-xl border border-emerald-500/30">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-emerald-400 uppercase tracking-wide">STEP 08</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">로그인 보안(Lockout) & 교사/Admin 권한 분리 및 비밀번호 변경 실시간 감시</h2>
              </div>
            </div>

            <div className="mt-4 space-y-6 text-sm text-slate-300 leading-relaxed font-medium">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                  <h4 className="font-bold text-amber-300 text-xs flex items-center space-x-1.5">
                    <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>로그인 보호 & 교실 IP 250회 상한 (무차별 대입 방어)</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    학생은 <strong>5회 실패 시 1분 잠금</strong>, 교사는 <strong>3회 실패 시 3분 잠금</strong>이 적용됩니다. 교실 전체는 <strong>최근 2분(120초)당 250회 상한</strong>으로 무차별 공격을 원천 차단하며, 대시보드 하단에서 즉시 원격 해제할 수 있습니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                  <h4 className="font-bold text-emerald-300 text-xs flex items-center space-x-1.5">
                    <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>교사/Admin 권한 분리 & 비밀번호 변경 감시</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    일반 교사는 네트워크 기술 지표(IP/UUID) 없이 수업에 집중하며, 최고 관리자(Admin)만 네트워크 관제와 교사 계정 관리가 가능합니다. <strong>비밀번호 변경 및 초기화 시 실시간 웹소켓 알림</strong>으로 모든 관리자에게 투명하게 공유됩니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                  <h4 className="font-bold text-indigo-300 text-xs flex items-center space-x-1.5">
                    <Radio className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>초저지연 실시간 WebSocket 동기화</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    선택 강제 로그아웃, 이전 기기 30초 승인/거부, 탭 이탈/복귀, 네트워크 핑 측정, 실시간 코드 실행 현황이 1초 미만의 지연으로 즉각 동기화됩니다.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                  <h4 className="font-bold text-cyan-300 text-xs flex items-center space-x-1.5">
                    <Cpu className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>브라우저 분산 실행 0부하 구조</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    학생 코드는 브라우저 내부의 격리된 Skulpt 샌드박스에서 구동되어 서버 CPU/RAM 부하가 전혀 없으며 35명 이상 동시 실습에도 서버가 항상 쾌적하게 작동합니다.
                  </p>
                </div>
              </div>

              {/* Server Storage Q&A */}
              <div className="bg-slate-950 p-5 rounded-xl border border-emerald-900/60 space-y-3">
                <h4 className="font-bold text-emerald-300 flex items-center space-x-2 text-base">
                  <Check className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>Q. 서버 잔여 저장 공간이 적은 편인데 실제 수업 시 안전한가요?</span>
                </h4>
                <div className="text-xs text-slate-300 leading-relaxed space-y-2">
                  <p>
                    <strong className="text-emerald-300 font-bold">결론: 전혀 걱정하실 필요 없습니다. Python Lab은 초경량 텍스트 기반 아키텍처로 설계되어 수천 회 수업도 거뜬히 소화합니다.</strong>
                  </p>
                  <p className="text-slate-400">
                    Python Lab은 동영상이나 무거운 파일을 서버에 저장하지 않고, <strong>순수 파이썬 텍스트 코드와 채점 결과 JSON</strong>만을 경량 DB에 기록합니다. 35명 학급의 2시간 수업 전체 데이터가 1~2MB 미만에 불과합니다.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 9: 수업 안전 잠금 & 최신 운영 보안 체계 */}
          <section id="step-9" className="scroll-mt-24 sm:scroll-mt-28 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2.5 bg-rose-600/20 text-rose-400 rounded-xl border border-rose-500/30">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-rose-400 uppercase tracking-wide">STEP 09</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">수업 안전 잠금 &amp; 최신 운영 보안 체계</h2>
              </div>
            </div>

            <div className="mt-4 space-y-6 text-sm text-slate-300 leading-relaxed font-medium">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                
                {/* 1. 수업 진행 중 활동 수정/복제 안전 잠금 */}
                <div className="bg-slate-950 p-4 rounded-xl border border-rose-800/80 space-y-2">
                  <h4 className="font-bold text-rose-300 text-xs sm:text-sm flex items-center space-x-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>수업 진행 중 활동 수정 &amp; 복제 잠금</span>
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium">
                    수업이 진행 중(<code className="text-emerald-400 font-bold">RUNNING</code>)인 활동은 학생들의 실습 데이터 충돌을 막기 위해 <strong className="text-white font-bold">[활동 수정]</strong> 및 <strong className="text-white font-bold">[활동 복제]</strong>가 🔒 자물쇠 아이콘과 함께 비활성화됩니다.
                  </p>
                  <div className="text-xs sm:text-sm text-slate-200 bg-slate-900/95 p-3 rounded-lg border border-slate-800 space-y-1.5 font-medium leading-relaxed">
                    <div>• 활동 제목, 그룹, 설정을 변경하거나 복제하려면 먼저 <strong className="text-amber-300 font-bold">[수업 중지]</strong>를 클릭해야 합니다.</div>
                    <div>• 수업 시작/중지 변경 알림 배너는 <strong className="text-cyan-300 font-bold">4.5초 뒤 자동으로 사라져</strong> 화면을 깔끔하게 유지합니다.</div>
                  </div>
                </div>

                {/* 2. 외부 복붙 차단 ON/OFF 자율 모드 */}
                <div className="bg-slate-950 p-4 rounded-xl border border-indigo-800/80 space-y-2">
                  <h4 className="font-bold text-indigo-300 text-xs sm:text-sm flex items-center space-x-1.5">
                    <Copy className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>외부 복붙(OCR) 차단 활성 vs 자율 실습 모드</span>
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium">
                    활동 수정 모달에서 <strong className="text-white font-bold">[외부 코드 붙여넣기(OCR) 차단]</strong> 스위치를 끄면 해당 활동은 자율 실습 모드로 전환됩니다.
                  </p>
                  <div className="text-xs sm:text-sm text-slate-200 bg-slate-900/95 p-3 rounded-lg border border-slate-800 space-y-1.5 font-medium leading-relaxed">
                    <div>• <strong className="text-rose-300 font-bold">차단 활성화:</strong> 외부 복사/OCR 붙여넣기 시 0초 즉시 삭제 및 교사 실시간 경보 발송. (에디터 내부 복사는 허용)</div>
                    <div>• <strong className="text-emerald-300 font-bold">차단 비활성화:</strong> 챗GPT, 웹 검색, 메모장 코드 붙여넣기가 전면 허용되어 자율 연구/실습에 적합합니다.</div>
                  </div>
                </div>

                {/* 3. 학생 활동 전환 실시간 알림 & 무한 핑퐁 방지 */}
                <div className="bg-slate-950 p-4 rounded-xl border border-sky-800/80 space-y-2">
                  <h4 className="font-bold text-sky-300 text-xs sm:text-sm flex items-center space-x-1.5">
                    <Zap className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>활동 전환 실시간 관제 &amp; 무한 핑퐁 방지</span>
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium">
                    학생이 상단 활동 탭을 클릭해 다른 활동으로 전환하면 교사 화면에 <strong className="text-cyan-300 font-bold">[📚 활동 전환]</strong> 토스트 알림이 즉시 발생합니다.
                  </p>
                  <div className="text-xs sm:text-sm text-slate-200 bg-slate-900/95 p-3 rounded-lg border border-slate-800 space-y-1.5 font-medium leading-relaxed">
                    <div>• 실시간 학생 현황 테이블의 <strong className="text-white font-bold">`활동`</strong> 열 배지가 새로고침 없이 즉각 실시간 동기화됩니다.</div>
                    <div>• 탭을 빠르게 번갈아 클릭해도 최신 요청만 처리하는 <strong className="text-indigo-300 font-bold">비동기 시퀀스 제어</strong>로 화면이 튀지 않습니다.</div>
                  </div>
                </div>

                {/* 4. 실시간 현황 오프라인 데이터 영구 보존 */}
                <div className="bg-slate-950 p-4 rounded-xl border border-emerald-800/80 space-y-2">
                  <h4 className="font-bold text-emerald-300 text-xs sm:text-sm flex items-center space-x-1.5">
                    <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>실시간 현황 &amp; 오프라인 학생 데이터 보존</span>
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium">
                    학생이 창을 닫아 <strong className="text-slate-300">`• 오프라인`</strong>이 되어도, 마지막까지 실습했던 모든 활동 내역이 DB에 100% 영구 보존됩니다.
                  </p>
                  <div className="text-xs sm:text-sm text-slate-200 bg-slate-900/95 p-3 rounded-lg border border-slate-800 space-y-1.5 font-medium leading-relaxed">
                    <div>• <strong className="text-white font-bold">마지막 접속 시각(`last_seen`):</strong> 맨 왼쪽 오프라인 배지 밑에 언제 퇴장했는지 초단위 기록.</div>
                    <div>• <strong className="text-white font-bold">실행 횟수 &amp; 최종 실행 시각:</strong> 우측에 최종 코드 실행 타임스탬프 유지.</div>
                    <div>• <strong className="text-white font-bold">문제별 코드 조회:</strong> 오프라인 상태에서도 학생이 작성한 코드를 단계별로 언제든 열람·피드백 가능!</div>
                  </div>
                </div>

              </div>

              {/* 5. 1기기 원칙 및 강제 전환 로그인 안내 카드 */}
              <div className="bg-slate-950 p-5 rounded-xl border border-indigo-900/60 space-y-3">
                <h4 className="font-bold text-indigo-300 flex items-center space-x-2 text-base">
                  <ShieldCheck className="w-5 h-5 text-indigo-400 shrink-0" />
                  <span>모든 기기 100% 동일 적용: 1기기 접속 원칙 및 중복 로그인 강제 전환</span>
                </h4>
                <div className="text-xs text-slate-300 leading-relaxed space-y-2">
                  <p>
                    • <strong>교사 및 최고 관리자:</strong> 같은 컴퓨터/브라우저든 다른 PC든 상관없이 이미 로그인 세션이 열려 있다면 무조건 <strong>[중복 로그인 감지]</strong> 모달이 표시됩니다.
                  </p>
                  <p>
                    • <strong>강제 전환 승인:</strong> <strong>[기존 기기 종료 후 로그인 (강제 전환)]</strong>을 누르면 기존 세션이 즉각 강제 로그아웃되고, 현재 화면에서 안전하게 새 세션이 발급됩니다.
                  </p>
                  <p>
                    • <strong>실시간 보안 패널 연동:</strong> 강제 전환 성공 시 최고 관리자 보안 패널의 실시간 로그인 피드와 관리자 알림(Bell)에 <strong className="text-emerald-300">`✅ 새 기기 강제 전환 로그인 성공`</strong> 뱃지가 에메랄드색으로 즉시 등록되어 언제 누가 전환했는지 한눈에 모니터링할 수 있습니다.
                  </p>
                </div>
              </div>

            </div>
          </section>

          {/* SECTION 10: 미저장 유실 방지 가드 & 슬라이드 2단계 방송 & UI/UX 최신화 (v2.3) */}
          <section id="step-10" className="scroll-mt-24 sm:scroll-mt-28 bg-slate-900 border border-teal-500/50 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2.5 bg-teal-600/20 text-teal-400 rounded-xl border border-teal-500/30">
                <Save className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-teal-400 uppercase tracking-wide">STEP 10 (NEW v2.3)</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">미저장 데이터 유실 방지 &amp; 슬라이드 2단계 방송 &amp; 가독성 극대화</h2>
              </div>
            </div>

            <div className="mt-4 space-y-6 text-sm text-slate-300 font-medium">
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                v2.3 업데이트에서는 선생님과 학생이 실수로 창을 닫거나 이동하여 공들여 작성한 코드가 손실되는 일을 100% 방지하고, 
                슬라이드 자료 등록과 방송 과정을 안전하게 분리하며, 학생 화면의 가독성을 최적화하는 편의 기능이 대폭 보강되었습니다.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* 1. 미저장 데이터 보호 가드 */}
                <div className="bg-slate-950 p-4.5 rounded-xl border border-teal-700/60 space-y-2.5">
                  <h4 className="font-bold text-teal-300 text-xs flex items-center space-x-1.5">
                    <Save className="w-4 h-4 text-teal-400 shrink-0" />
                    <span>미저장 변경사항 보호 시스템 (Unsaved Guard)</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    선생님이 문제(실습 단계)를 추가하거나 수정할 때, 코드나 설명·정답·힌트를 입력하다 실수로 <strong>X</strong> 또는 <strong>[취소]</strong> 버튼을 눌러도 즉시 닫히지 않습니다.
                  </p>
                  <div className="text-[11px] text-slate-300 bg-slate-900/90 p-2.5 rounded-lg border border-slate-800 space-y-1">
                    <div>• <strong>14개 입력 필드 실시간 감지:</strong> 초기 상태와 비교하여 변경 사항이 있을 때만 미저장 경고 인앱 확인창이 팝업됩니다.</div>
                    <div>• <strong>활동 및 문제 등록 보호:</strong> 활동 생성/수정 및 실습 문제 작성 중 닫기 시에도 동일하게 보호됩니다.</div>
                    <div>• <strong>학생 에디터 이탈 경고:</strong> 학생이 코드 수정 중 브라우저 탭을 닫거나 새로고침 시 경고창이 작동하며 로컬 백업이 유지됩니다.</div>
                  </div>
                </div>

                {/* 2. 학생 CLI 지문:결과 6.5:3.5 황금 비율 */}
                <div className="bg-slate-950 p-4.5 rounded-xl border border-cyan-700/60 space-y-2.5">
                  <h4 className="font-bold text-cyan-300 text-xs flex items-center space-x-1.5">
                    <Terminal className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>학생 CLI 화면 6.5 : 3.5 황금 비율 뷰</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    텍스트 및 콘솔 출력 기반의 파이썬 문제 풀이 시, 기존 5:5 비율 대신 <strong>문제 지문 영역(65%)과 실행 결과창(35%)</strong>으로 화면 비율을 재조정했습니다.
                  </p>
                  <div className="text-[11px] text-slate-300 bg-slate-900/90 p-2.5 rounded-lg border border-slate-800 space-y-1">
                    <div>• 긴 문제 설명, 복잡한 입력 예시, 표 설명도 스크롤 압박 없이 편안하게 열람할 수 있습니다.</div>
                    <div>• 터미널 출력 창은 결과 확인에 꼭 필요한 최적 면적을 유지하여 코드 작성에 집중할 수 있습니다.</div>
                  </div>
                </div>

                {/* 3. 로그인 요청 취소 시 실시간 알림 즉시 소멸 */}
                <div className="bg-slate-950 p-4.5 rounded-xl border border-amber-700/60 space-y-2.5">
                  <h4 className="font-bold text-amber-300 text-xs flex items-center space-x-1.5">
                    <Bell className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>승인 요청 취소 시 실시간 알림 즉시 소멸</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    학생이 기기 변경 승인 대기 중 마음을 바꿔 <strong>[로그인 취소]</strong>를 누르면, 그 즉시 선생님 화면과 기존 기기의 승인 알림 팝업이 흔적 없이 사라집니다.
                  </p>
                  <div className="text-[11px] text-slate-300 bg-slate-900/90 p-2.5 rounded-lg border border-slate-800 space-y-1">
                    <div>• 교사 화면에 닫히지 않고 남아있는 유령 알림이 완전히 해소되었습니다.</div>
                    <div>• 교사가 승인 또는 거부한 내역도 실시간 웹소켓으로 양방향 전파되어 대기 화면이 즉각 반응합니다.</div>
                  </div>
                </div>

                {/* 4. 중지된 활동 자동 필터링 & 선택 상태 지속 */}
                <div className="bg-slate-950 p-4.5 rounded-xl border border-sky-700/60 space-y-2.5">
                  <h4 className="font-bold text-sky-300 text-xs flex items-center space-x-1.5">
                    <FolderKanban className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>중지 활동 필터링 &amp; 선택 활동 영구 유지</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    학생 실습 화면에서 진행 중(<code className="text-emerald-400 font-bold">RUNNING</code>)인 활동이 존재할 때, 중지된 활동은 화면에서 깔끔하게 숨겨집니다.
                  </p>
                  <div className="text-[11px] text-slate-300 bg-slate-900/90 p-2.5 rounded-lg border border-slate-800 space-y-1">
                    <div>• 단 1개의 활동만 존재하고 중지된 경우에만 친절한 "수업 중지" 안내 화면이 표시됩니다.</div>
                    <div>• 학생이 선택했던 활동 ID는 로컬 스토리지에 격리 저장되어, 새로고침하거나 상단 로고를 눌러도 선택했던 활동 화면이 정확히 유지됩니다.</div>
                  </div>
                </div>

                {/* 5. 문제 관리 UI 호흡감 및 구분선 여백 개선 */}
                <div className="bg-slate-950 p-4.5 rounded-xl border border-violet-700/60 space-y-2.5">
                  <h4 className="font-bold text-violet-300 text-xs flex items-center space-x-1.5">
                    <Sliders className="w-4 h-4 text-violet-400 shrink-0" />
                    <span>문제 순서 이동/삭제 버튼 간 호흡감 개선</span>
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    활동 관리 페이지에서 문제(실습 단계) 순서를 위/아래로 이동하는 버튼과 삭제 버튼 사이에 <strong>충분한 양쪽 여백이 들어간 세로 구분선(<code className="text-slate-400">|</code>)</strong>을 배치했습니다.
                  </p>
                  <div className="text-[11px] text-slate-300 bg-slate-900/90 p-2.5 rounded-lg border border-slate-800 space-y-1">
                    <div>• 버튼들이 빽빽하게 붙어있어 발생하던 오클릭 및 시각적 답답함을 완벽히 해소했습니다.</div>
                    <div>• 쾌적한 간격 배치로 문제 순서 재배열 및 삭제 작업을 편안하게 조작할 수 있습니다.</div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 10: 탭 이탈 무결점 감지, 실시간 Live 관제 & 1.2배 고대비 UI (v2.5 신규 기능) */}
          <section id="step-10" className="scroll-mt-24 sm:scroll-mt-28 bg-slate-900 border border-indigo-700/80 rounded-2xl p-6 sm:p-8 shadow-md ring-1 ring-indigo-500/20">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2.5 bg-indigo-600/20 text-indigo-400 rounded-xl border border-indigo-500/30">
                <Sparkles className="w-6 h-6 text-indigo-400" />
              </div>
              <div>
                <span className="text-xs font-bold text-indigo-400 uppercase tracking-wide">STEP 10 (v2.5 최신 업데이트)</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">무결점 탭 이탈 감지, 실시간 Live 관제 &amp; 노트북 최적화 UI</h2>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-6 font-medium">
              실제 학교 수업 현장에서 발생하던 <strong>거북이 캔버스 조작 시 오탐 탭 이탈, 교사/관리자 탭 닫힘 미반영, 노트북/FHD 화면에서 뭉개져 보이던 작은 글씨</strong>를 완벽히 해결하고, <strong>학생 코드 0ms 무지연 Live 동기화</strong>와 <strong>분산 접속(DDoS) 방어 가이드</strong>를 시스템에 전면 적용했습니다.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs sm:text-sm">
              {/* 1. 무결점 탭 이탈 감지 아키텍처 */}
              <div className="bg-slate-950 p-5 rounded-2xl border border-indigo-700/60 space-y-3">
                <h4 className="font-bold text-indigo-300 text-sm flex items-center space-x-2">
                  <EyeOff className="w-4.5 h-4.5 text-indigo-400 shrink-0" />
                  <span>스마트 탭 이탈(딴짓) 감지 아키텍처</span>
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed font-medium">
                  터틀 샌드박스 캔버스(iframe) 내부를 클릭하거나 확대/축소할 때 윈도우 포커스가 넘어가 '탭 이탈'로 오탐되던 깜빡임 현상을 원천 차단했습니다.
                </p>
                <div className="text-[11px] sm:text-xs text-slate-300 bg-slate-900/95 p-3 rounded-xl border border-slate-800 space-y-1.5 font-medium">
                  <div>• <strong>캔버스 상호작용 신호 연동:</strong> 캔버스 내부 클릭·터치·키 입력 시 부모 창으로 내부 활동 신호(<code className="text-cyan-300">sandbox_interaction</code>)를 전달하여 정상 실습 중 이탈 판정을 방지합니다.</div>
                  <div>• <strong>실제 탭 전환 / 창 최소화:</strong> <code className="text-emerald-400">visibilitychange</code> 이벤트로 <strong>0초(즉각) 즉시 🚨 탭 이탈 감지</strong>합니다.</div>
                  <div>• <strong>외부 창 포커스 아웃:</strong> 2.5초 확인 디바운스를 거쳐 다른 프로그램(디스코드, 카카오톡 등)으로 확실히 벗어났을 때만 안정적으로 이탈 상태로 전환됩니다.</div>
                  <div>• <strong>타이머 보존:</strong> 선생님 화면의 백그라운드 폴링이나 네트워크 재접속 시에도 진행 중인 이탈 타이머가 초기화되지 않고 영구 보존됩니다.</div>
                </div>
              </div>

              {/* 2. 교사 & 최고 관리자 탭 닫힘 실시간 피드 */}
              <div className="bg-slate-950 p-5 rounded-2xl border border-amber-700/60 space-y-3">
                <h4 className="font-bold text-amber-300 text-sm flex items-center space-x-2">
                  <Bell className="w-4.5 h-4.5 text-amber-400 shrink-0" />
                  <span>교사/관리자 탭 닫힘 실시간 알림 &amp; 피드</span>
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed font-medium">
                  교사나 최고 관리자가 로그아웃 버튼을 누르지 않고 브라우저 탭을 닫아 종료하더라도, 다른 관리자 화면에 즉시 알림이 발송되고 보안 패널에 실시간 기록됩니다.
                </p>
                <div className="text-[11px] sm:text-xs text-slate-300 bg-slate-900/95 p-3 rounded-xl border border-slate-800 space-y-1.5 font-medium">
                  <div>• <strong>실시간 토스트 팝업 🔔:</strong> 4초 이내에 <code className="text-amber-300 font-bold">👑 최고 관리자 접속 종료 (탭 닫음)</code> 또는 <code className="text-indigo-300 font-bold">🚪 일반 교사 [선생님] 접속 종료 (탭 닫음)</code> 알림이 발생합니다.</div>
                  <div>• <strong>실시간 로그인 시도 현황 피드:</strong> 보안 패널에 <code className="text-amber-400 bg-amber-950/80 px-1.5 py-0.5 rounded border border-amber-700/60">🚪 탭 닫음</code> 배지와 함께 즉시 자동 등록됩니다.</div>
                  <div>• <strong>F5 새로고침 오탐 방지:</strong> F5 새로고침 시에는 1초 내 자동 재연결로 인식하여 유령 접속 종료 알림이 뜨지 않도록 안전 유예 로직이 작동합니다.</div>
                </div>
              </div>

              {/* 3. 노트북 & FHD 1.2배 고대비 UI */}
              <div className="bg-slate-950 p-5 rounded-2xl border border-cyan-700/60 space-y-3">
                <h4 className="font-bold text-cyan-300 text-sm flex items-center space-x-2">
                  <Laptop className="w-4.5 h-4.5 text-cyan-400 shrink-0" />
                  <span>노트북 &amp; FHD 환경 가독성 1.2배 UI</span>
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed font-medium">
                  1920x1080(FHD) 및 13~15인치 노트북 환경에서 팝업창이 작게 뜨거나 글씨가 뭉개져 보이던 현상을 전수 조사하여 쾌적하게 1.2배 확대했습니다.
                </p>
                <div className="text-[11px] sm:text-xs text-slate-300 bg-slate-900/95 p-3 rounded-xl border border-slate-800 space-y-1.5 font-medium">
                  <div>• <strong>일괄 잠금 해제 창 확대 (580px):</strong> 기존 448px에서 1.25배 확대하고, 다닥다닥 붙어있던 <strong>[🚫 IP 차단, 🔒 학번 잠금, ⏱️ 기기 잠금]</strong> 대상을 3개의 독립 카드로 시원하게 분리하여 시각적 숨통을 확보했습니다.</div>
                  <div>• <strong>전체 공통 모달 1.2배 확대:</strong> 시스템 공통 확인/안내 모달(<code className="text-cyan-300">AppDialogModal</code>), 학생 에디터 알림창, 학생 로그인 비활성화 팝업 등을 모두 1.2배 키우고 선명한 고대비 글꼴을 적용했습니다.</div>
                  <div>• <strong>안내 문구 가독성 개선:</strong> 작아서 식별이 어렵던 10~11px 회색 문구를 13~15px 고대비 스타일로 전면 리뉴얼했습니다.</div>
                </div>
              </div>

              {/* 4. 실시간 학생 코드 0ms Live 동기화 */}
              <div className="bg-slate-950 p-5 rounded-2xl border border-emerald-700/60 space-y-3">
                <h4 className="font-bold text-emerald-300 text-sm flex items-center space-x-2">
                  <Radio className="w-4.5 h-4.5 text-emerald-400 shrink-0" />
                  <span>학생 코드 실시간 0ms Live 동기화</span>
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed font-medium">
                  학생이 코드를 저장하거나 실행할 때마다 웹소켓 양방향 채널을 통해 교사 모니터링 화면에 0ms 지연 없이 실시간 동기화됩니다.
                </p>
                <div className="text-[11px] sm:text-xs text-slate-300 bg-slate-900/95 p-3 rounded-xl border border-slate-800 space-y-1.5 font-medium">
                  <div>• <strong>무지연 코드 &amp; 캔버스 스냅샷 반영:</strong> 학생이 실행/저장한 코드가 교사 검사창에 즉시 업데이트되어 실시간 원격 피드백이 가능합니다.</div>
                  <div>• <strong>검사창 높이 고정 (h-[92vh]):</strong> 문제 탭을 전환하거나 코드가 길어져도 모달창 높이가 줄어들거나 덜컹거리지 않고 고정되어 편안하게 관제할 수 있습니다.</div>
                  <div>• <strong>실행 횟수 카운터 안정화:</strong> 전체 누적 실행과 레슨별 실행을 분리하여 6회 ↔ 61회처럼 숫자가 요동치지 않고 1회씩 안정적으로 정직하게 카운트됩니다.</div>
                </div>
              </div>

              {/* 5. 자동 완성 확대 & 수업 일시정지 친절 안내 */}
              <div className="bg-slate-950 p-5 rounded-2xl border border-teal-700/60 space-y-3">
                <h4 className="font-bold text-teal-300 text-sm flex items-center space-x-2">
                  <Terminal className="w-4.5 h-4.5 text-teal-400 shrink-0" />
                  <span>자동 완성 확장 &amp; 일시정지 친절 안내</span>
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed font-medium">
                  학생들이 코딩할 때 파이썬 문법과 거북이 명령어를 손쉽게 작성할 수 있도록 Monaco Editor IntelliSense를 대폭 풍부화했습니다.
                </p>
                <div className="text-[11px] sm:text-xs text-slate-300 bg-slate-900/95 p-3 rounded-xl border border-slate-800 space-y-1.5 font-medium">
                  <div>• <strong>터틀 그래픽 추천 스니펫 대량 추가:</strong> <code className="text-cyan-300">forward</code>, <code className="text-cyan-300">circle</code>, <code className="text-cyan-300">color</code> 등 거북이 핵심 함수와 기본 파이썬 내장 함수 자동 완성을 풍부하게 표시합니다.</div>
                  <div>• <strong>수업 일시정지 배너:</strong> 교사가 수업을 멈추었을 때 학생 화면에 <strong className="text-amber-300 font-bold">"현재 수업이 잠시 멈췄습니다. 잠시만 기다려주세요"</strong> 문구를 크고 또렷하게 표시하여 학생들의 불필요한 재촉을 방지합니다.</div>
                  <div>• <strong>실행 버튼 UI 단일화:</strong> 실행 버튼 옆 중복 아이콘을 정리하여 둥근 실행 버튼 하나로 심플하고 직관적인 조작감을 제공합니다.</div>
                </div>
              </div>

              {/* 6. 분산 대량 접속(DDoS / IP 변조) 대응 요령 */}
              <div className="bg-slate-950 p-5 rounded-2xl border border-rose-700/60 space-y-3">
                <h4 className="font-bold text-rose-300 text-sm flex items-center space-x-2">
                  <ShieldAlert className="w-4.5 h-4.5 text-rose-400 shrink-0" />
                  <span>분산 접속(DDoS/IP 변조) 방어 가이드</span>
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed font-medium">
                  공인 IP를 변조하며 다중 접속하여 서버를 마비시키는 L7 DDoS / HTTP Flood 공격에 대비한 다층 방어 체계를 갖추고 있습니다.
                </p>
                <div className="text-[11px] sm:text-xs text-slate-300 bg-slate-900/95 p-3 rounded-xl border border-slate-800 space-y-1.5 font-medium">
                  <div>• <strong>Cloudflare 엣지 방어 (무료 권장):</strong> 실제 서버 IP를 외부에 직접 노출하지 않고 Cloudflare 뒤에 배치하면, <strong>Bot Fight Mode</strong>와 <strong>대한민국(KR) IP 허용 Geo-Blocking</strong>만으로 해외 봇넷 트래픽의 95% 이상을 서버 도달 전에 자동 차단합니다.</div>
                  <div>• <strong>기기 식별자(UUID) 기반 방어:</strong> IP를 바꿔가며 접속하더라도 브라우저 핑거프린트(<code className="text-cyan-300">device_id</code>)가 동일하면 동일 기기로 묶어 차단합니다.</div>
                  <div>• <strong>2분 250회 과다 요청 자동 차단:</strong> 비정상적인 폭풍 요청 발생 시 IP/기기를 즉시 임시 차단하며, 관리자 화면에서 원클릭으로 일괄 해제할 수 있습니다.</div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
