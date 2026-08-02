/**
 * App.js - Ddakji Pose AI Analyzer Controller
 * 1. 학생용 정석 자세 2D 시뮬레이션 애니메이션 구동
 * 2. 팔을 머리 위로 올릴 때 자동 측정 시작 -> 팔을 바닥으로 내리면 자동 측정 완료
 * 3. "측정이 완료되었습니다" 화면 출력 및 100점 분석 결과 모달 자동 팝업
 */

document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const videoElement = document.getElementById('webcamVideo');
  const canvasElement = document.getElementById('outputCanvas');
  const startOverlay = document.getElementById('startOverlay');
  const btnStartCamera = document.getElementById('btnStartCamera');
  const btnToggleMirror = document.getElementById('btnToggleMirror');
  const btnGuideModal = document.getElementById('btnGuideModal');
  const btnCloseGuide = document.getElementById('btnCloseGuide');
  const guideModal = document.getElementById('guideModal');
  const cameraStatus = document.getElementById('cameraStatus');

  const completionBanner = document.getElementById('completionBanner');
  const liveActionBanner = document.getElementById('liveActionBanner');
  const liveActionText = document.getElementById('liveActionText');
  const visibilityCard = document.getElementById('visibilityCard');

  // Simulation Modal DOM
  const simModal = document.getElementById('simModal');
  const simCanvas = document.getElementById('simCanvas');
  const btnOpenSimHeader = document.getElementById('btnOpenSimHeader');
  const btnOpenSimOverlay = document.getElementById('btnOpenSimOverlay');
  const btnSimModal = document.getElementById('btnSimModal');
  const btnCloseSim = document.getElementById('btnCloseSim');

  // Gauges DOM
  const kneeAngleVal = document.getElementById('kneeAngleVal');
  const kneeEval = document.getElementById('kneeEval');
  const kneeBar = document.getElementById('kneeBar');

  const torsoAngleVal = document.getElementById('torsoAngleVal');
  const torsoEval = document.getElementById('torsoEval');
  const torsoBar = document.getElementById('torsoBar');

  const handHeightVal = document.getElementById('handHeightVal');
  const handEval = document.getElementById('handEval');
  const handBar = document.getElementById('handBar');

  const swingAngleVal = document.getElementById('swingAngleVal');
  const swingEval = document.getElementById('swingEval');
  const swingBar = document.getElementById('swingBar');

  const coachingTipText = document.getElementById('coachingTipText');

  // Steps
  const stepReady = document.getElementById('stepReady');
  const stepWindup = document.getElementById('stepWindup');
  const stepStrike = document.getElementById('stepStrike');

  // Modal DOM
  const resultModal = document.getElementById('resultModal');
  const btnCloseModal = document.getElementById('btnCloseModal');
  const btnReTry = document.getElementById('btnReTry');

  const totalScoreNum = document.getElementById('totalScoreNum');
  const scoreRing = document.getElementById('scoreRing');
  const gradeBadge = document.getElementById('gradeBadge');

  const scoreKnee = document.getElementById('scoreKnee');
  const barKnee = document.getElementById('barKnee');
  const detailKnee = document.getElementById('detailKnee');

  const scoreTorso = document.getElementById('scoreTorso');
  const barTorso = document.getElementById('barTorso');
  const detailTorso = document.getElementById('detailTorso');

  const scoreWindup = document.getElementById('scoreWindup');
  const barWindup = document.getElementById('barWindup');
  const detailWindup = document.getElementById('detailWindup');

  const scoreStrike = document.getElementById('scoreStrike');
  const barStrike = document.getElementById('barStrike');
  const detailStrike = document.getElementById('detailStrike');

  const feedbackList = document.getElementById('feedbackList');

  // Engines
  const poseAnalyzer = new PoseAnalyzer();
  const skeletonRenderer = new SkeletonRenderer(canvasElement);
  const simRenderer = new SimulationRenderer(simCanvas);

  let camera = null;
  let pose = null;
  let isMirrored = true;
  let audioCtx = null;
  let completionTimeout = null;

  // Sound Synthesizer
  function initAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
  }

  function playTone(freq, type = 'sine', duration = 0.15) {
    if (!audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) {
      console.warn('Audio error', e);
    }
  }

  function playStartChime() {
    if (!audioCtx) return;
    playTone(523.25, 'triangle', 0.15); // C5
    setTimeout(() => playTone(659.25, 'triangle', 0.25), 100); // E5
  }

  function playVictorySound() {
    if (!audioCtx) return;
    const notes = [523.25, 659.25, 783.99, 1046.50];
    notes.forEach((freq, idx) => {
      setTimeout(() => playTone(freq, 'triangle', 0.3), idx * 120);
    });
  }

  // Handle Canvas Resize
  function resizeCanvas() {
    const rect = canvasElement.parentElement.getBoundingClientRect();
    canvasElement.width = rect.width;
    canvasElement.height = rect.height;
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  // MediaPipe Pose Initialization
  function initPose() {
    pose = new window.Pose({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`
    });

    pose.setOptions({
      modelComplexity: 1,
      smoothLandmarks: true,
      enableSegmentation: false,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6
    });

    pose.onResults(onPoseResults);
  }

  // Frame Processing Loop
  function onPoseResults(results) {
    resizeCanvas();

    const landmarks = results.poseLandmarks;
    const metrics = landmarks ? poseAnalyzer.analyzeFrame(landmarks) : { isVisible: false };

    // 사람 비디오 영상 위에 골격 오버레이 렌더링
    const videoSrc = results.image || videoElement;
    skeletonRenderer.drawSkeleton(landmarks, metrics, poseAnalyzer.state === 'MEASURING', videoSrc);

    if (!metrics.isVisible) {
      updateVisibilityStatus(false);
      return;
    }

    updateVisibilityStatus(true);
    updateLiveHUD(metrics);

    // Handle Auto State Transitions
    if (metrics.stateTriggered === 'STARTED') {
      playStartChime();
      stepWindup.classList.add('active');
      liveActionText.textContent = '🔥 자동 측정 시작! 손을 머리 위로 올렸습니다. 동작 유지를하며 바닥으로 내리치세요!';
      coachingTipText.textContent = '🔥 와인드업 후 바닥까지 기마자세와 상체 기울임을 유지하며 팔을 지면 75도로 내리치세요!';
    } else if (metrics.stateTriggered === 'COMPLETED') {
      stepStrike.classList.add('active');
      triggerCompletionFlow();
    }
  }

  // Live HUD Update
  function updateLiveHUD(metrics) {
    // 1. 기마자세 (유지 평균 점수)
    kneeAngleVal.textContent = `${metrics.kneeAngle}°`;
    kneeBar.style.width = `${(metrics.avgKneeScore / 25) * 100}%`;
    if (metrics.avgKneeScore >= 20) {
      kneeEval.textContent = `유지 평균 ${metrics.avgKneeScore}점 (우수)`;
      kneeEval.className = 'metric-eval good';
    } else {
      kneeEval.textContent = `유지 평균 ${metrics.avgKneeScore}점 (보정 필요)`;
      kneeEval.className = 'metric-eval warn';
    }

    // 2. 상체 기울임 (유지 평균 점수)
    torsoAngleVal.textContent = `${metrics.torsoAngle}°`;
    torsoBar.style.width = `${(metrics.avgTorsoScore / 25) * 100}%`;
    if (metrics.avgTorsoScore >= 20) {
      torsoEval.textContent = `유지 평균 ${metrics.avgTorsoScore}점 (우수)`;
      torsoEval.className = 'metric-eval good';
    } else {
      torsoEval.textContent = `유지 평균 ${metrics.avgTorsoScore}점 (보정 필요)`;
      torsoEval.className = 'metric-eval warn';
    }

    // 3. 와인드업 손 높이
    if (metrics.isHandAboveHead) {
      handHeightVal.textContent = '머리 위 높이';
      handEval.textContent = '와인드업 OK';
      handEval.className = 'metric-eval good';
      handBar.style.width = '100%';
    } else {
      handHeightVal.textContent = '어깨 근처';
      handEval.textContent = '손을 머리 위로!';
      handEval.className = 'metric-eval warn';
      handBar.style.width = '50%';
    }

    // 4. 팔-지면 각도 (목표 75°)
    swingAngleVal.textContent = `${metrics.armGroundAngle}°`;
    swingBar.style.width = `${Math.min(100, (metrics.armGroundAngle / 75) * 100)}%`;
    if (Math.abs(metrics.armGroundAngle - 75) <= 5) {
      swingEval.textContent = '75° 완벽';
      swingEval.className = 'metric-eval good';
    } else {
      swingEval.textContent = '지면 75° 목표';
      swingEval.className = 'metric-eval warn';
    }

    if (poseAnalyzer.state === 'IDLE') {
      liveActionText.textContent = '손을 머리 위로 올리면 측정이 자동 시작됩니다!';
    }
  }

  function updateVisibilityStatus(isVisible) {
    if (isVisible) {
      visibilityCard.className = 'visibility-card good';
      visibilityCard.innerHTML = `<i class="fa-solid fa-circle-check"></i> <span>우측 측면 인식 완료</span>`;
      stepReady.classList.add('active');
    } else {
      visibilityCard.className = 'visibility-card warning';
      visibilityCard.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <span>오른쪽 측면이 잘 보이도록 서주세요.</span>`;
    }
  }

  // Trigger Completion Flow
  function triggerCompletionFlow() {
    completionBanner.classList.remove('hidden');
    liveActionText.textContent = '🎉 측정이 완료되었습니다!';
    playVictorySound();

    if (completionTimeout) clearTimeout(completionTimeout);
    completionTimeout = setTimeout(() => {
      completionBanner.classList.add('hidden');
      finishAnalysis();
    }, 2000);
  }

  // Show Results Modal & Save Cumulative Record
  function finishAnalysis() {
    const result = poseAnalyzer.evaluateFullSession();

    // Cumulative History Auto Record
    poseAnalyzer.addHistoryRecord(result);

    totalScoreNum.textContent = result.totalScore;
    gradeBadge.textContent = `${result.grade} GRADE`;
    
    const circumference = 440;
    const offset = circumference - (result.totalScore / 100) * circumference;
    scoreRing.style.strokeDashoffset = offset;

    // Subscores
    scoreKnee.textContent = `${result.kneeScore} / 25점`;
    barKnee.style.width = `${(result.kneeScore / 25) * 100}%`;
    detailKnee.textContent = `던지는 동안 무릎 유지 평균: ${result.avgKneeAngle}° (목표: ~130°)`;

    scoreTorso.textContent = `${result.torsoScore} / 25점`;
    barTorso.style.width = `${(result.torsoScore / 25) * 100}%`;
    detailTorso.textContent = `던지는 동안 상체 유지 평균: ${result.avgTorsoAngle}° (목표: ~15°)`;

    scoreWindup.textContent = `${result.windupScore} / 25점`;
    barWindup.style.width = `${(result.windupScore / 25) * 100}%`;
    detailWindup.textContent = result.windupScore >= 20 ? '머리 위 와인드업 도달 완벽' : '손목이 머리 위로 올라가지 못함';

    scoreStrike.textContent = `${result.strikeScore} / 25점`;
    barStrike.style.width = `${(result.strikeScore / 25) * 100}%`;
    detailStrike.textContent = `바닥 타격 팔-지면 각도: ${result.impactAngle}° (목표: 75°)`;

    // Feedback List populate
    feedbackList.innerHTML = '';
    result.feedbackList.forEach(fb => {
      const li = document.createElement('li');
      li.className = `feedback-item ${fb.type}`;
      li.textContent = fb.text;
      feedbackList.appendChild(li);
    });

    if (result.totalScore >= 80 && window.confetti) {
      window.confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
    }

    resultModal.classList.remove('hidden');
  }

  // Camera Start
  btnStartCamera.addEventListener('click', async () => {
    initAudio();
    startOverlay.classList.add('hidden');
    initPose();

    try {
      camera = new window.Camera(videoElement, {
        onFrame: async () => {
          await pose.send({ image: videoElement });
        },
        width: 1280,
        height: 720
      });
      await camera.start();
      cameraStatus.innerHTML = `<span class="dot green"></span> 카메라 작동 중`;
    } catch (err) {
      console.error('Camera Error', err);
      alert('카메라 접근 권한을 확인해 주세요.');
    }
  });

  // Mirror Toggle
  btnToggleMirror.addEventListener('click', () => {
    isMirrored = !isMirrored;
    skeletonRenderer.setMirror(isMirrored);
    btnToggleMirror.innerHTML = isMirrored 
      ? `<i class="fa-solid fa-arrows-left-right"></i> 거울모드 (On)` 
      : `<i class="fa-solid fa-video"></i> 정방향 모드`;
  });

  // Simulation Modal Control
  function openSimModal() {
    simModal.classList.remove('hidden');
    simRenderer.start();
  }

  function closeSimModal() {
    simModal.classList.add('hidden');
    simRenderer.stop();
  }

  if (btnOpenSimHeader) btnOpenSimHeader.addEventListener('click', openSimModal);
  if (btnOpenSimOverlay) btnOpenSimOverlay.addEventListener('click', openSimModal);
  if (btnSimModal) btnSimModal.addEventListener('click', openSimModal);
  if (btnCloseSim) btnCloseSim.addEventListener('click', closeSimModal);

  // Cumulative History Modal DOM
  const historyModal = document.getElementById('historyModal');
  const btnHistoryHeader = document.getElementById('btnHistoryHeader');
  const btnHistoryMain = document.getElementById('btnHistoryMain');
  const btnCloseHistory = document.getElementById('btnCloseHistory');
  const btnCloseHistoryFooter = document.getElementById('btnCloseHistoryFooter');
  const btnClearHistory = document.getElementById('btnClearHistory');
  const historyListContainer = document.getElementById('historyList');

  const histTotalCount = document.getElementById('histTotalCount');
  const histBestScore = document.getElementById('histBestScore');
  const histAvgScore = document.getElementById('histAvgScore');

  function openHistoryModal() {
    renderHistoryModal();
    historyModal.classList.remove('hidden');
  }

  function closeHistoryModal() {
    historyModal.classList.add('hidden');
  }

  function renderHistoryModal() {
    const list = poseAnalyzer.getHistoryList();

    if (!list || list.length === 0) {
      histTotalCount.textContent = '0회';
      histBestScore.textContent = '0점';
      histAvgScore.textContent = '0점';
      historyListContainer.innerHTML = `
        <div class="history-empty">
          <i class="fa-solid fa-folder-open fa-3x"></i>
          <p>아직 저장된 측정 결과가 없습니다.<br>딱지를 치고 첫 측정을 완료해 보세요!</p>
        </div>`;
      return;
    }

    // Summary Stats
    const totalCount = list.length;
    const bestScore = Math.max(...list.map(item => item.totalScore));
    const avgScore = Math.round(list.reduce((acc, item) => acc + item.totalScore, 0) / totalCount);

    histTotalCount.textContent = `${totalCount}회`;
    histBestScore.textContent = `${bestScore}점`;
    histAvgScore.textContent = `${avgScore}점`;

    // Render Cards sequentially (1회차, 2회차 ... N회차)
    historyListContainer.innerHTML = '';

    list.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'history-item-card';

      card.innerHTML = `
        <div class="hist-card-header">
          <span class="hist-seq"><i class="fa-solid fa-medal"></i> ${item.seq}회차 시도</span>
          <span class="hist-time">${item.timeStr || ''}</span>
        </div>
        <div class="hist-score-row">
          <span class="hist-score-total">${item.totalScore}점</span>
          <span class="hist-grade">${item.grade} GRADE</span>
        </div>
        <div class="hist-details">
          <span>기마자세: <strong class="hist-tag">${item.kneeScore}점</strong> (${item.avgKneeAngle || 130}°)</span>
          <span>상체기울임: <strong class="hist-tag">${item.torsoScore}점</strong> (${item.avgTorsoAngle || 15}°)</span>
          <span>와인드업: <strong class="hist-tag">${item.windupScore}점</strong></span>
          <span>바닥타격 각도: <strong class="hist-tag">${item.strikeScore}점</strong> (${item.impactAngle || 75}°)</span>
        </div>
      `;
      historyListContainer.appendChild(card);
    });
  }

  if (btnHistoryHeader) btnHistoryHeader.addEventListener('click', openHistoryModal);
  if (btnHistoryMain) btnHistoryMain.addEventListener('click', openHistoryModal);
  if (btnCloseHistory) btnCloseHistory.addEventListener('click', closeHistoryModal);
  if (btnCloseHistoryFooter) btnCloseHistoryFooter.addEventListener('click', closeHistoryModal);

  if (btnClearHistory) {
    btnClearHistory.addEventListener('click', () => {
      if (confirm('저장된 누적 측정 결과를 모두 삭제하시겠습니까?')) {
        poseAnalyzer.clearHistory();
        renderHistoryModal();
      }
    });
  }

  // Reset & Retry Session Function
  function resetAndRetry() {
    poseAnalyzer.resetSession();
    resultModal.classList.add('hidden');
    completionBanner.classList.add('hidden');
    stepWindup.classList.remove('active');
    stepStrike.classList.remove('active');
    liveActionText.textContent = '다시 측정 준비 완료! 손을 머리 위로 올리면 측정이 자동 시작됩니다.';
    coachingTipText.textContent = '💡 오른쪽 측면이 잘 보이도록 서주세요. 팔을 머리 위로 올리면 측정이 시작됩니다.';
    playStartChime();
  }

  const btnRetryHeader = document.getElementById('btnRetryHeader');
  const btnRetryMain = document.getElementById('btnRetryMain');

  if (btnRetryHeader) btnRetryHeader.addEventListener('click', resetAndRetry);
  if (btnRetryMain) btnRetryMain.addEventListener('click', resetAndRetry);

  // Result Modal Handlers
  btnCloseModal.addEventListener('click', () => resultModal.classList.add('hidden'));
  btnReTry.addEventListener('click', resetAndRetry);

  // Guide Modal Handlers
  btnGuideModal.addEventListener('click', () => guideModal.classList.remove('hidden'));
  btnCloseGuide.addEventListener('click', () => guideModal.classList.add('hidden'));
});
