/**
 * PoseAnalyzer.js - Ddakji Pose Analyzer Core Engine
 * 1. 자동 측정 시작 (팔을 머리 위로 올림) -> 자동 측정 완료 (팔을 바닥까지 내림)
 * 2. 기마자세 & 상체 기울임: 던지는 과정 동안의 "유지 평균 점수" 계산
 * 3. 머리 위 와인드업 점수
 * 4. 바닥 타격 시 팔과 지면과의 각도: "지면과 75도" 달성도 평가
 * 5. 80% (20점/25점) 미달 시 세부 점수 및 피드백 전출
 */

class PoseAnalyzer {
  constructor() {
    this.historyList = this.loadHistory();
    this.resetSession();
  }

  loadHistory() {
    try {
      const saved = localStorage.getItem('ddakji_pose_history');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  }

  saveHistory() {
    try {
      localStorage.setItem('ddakji_pose_history', JSON.stringify(this.historyList));
    } catch (e) {
      console.warn('Storage error', e);
    }
  }

  addHistoryRecord(result) {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const dateStr = now.toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });

    const record = {
      seq: this.historyList.length + 1, // 1회차, 2회차, ...
      timeStr: `${dateStr} ${timeStr}`,
      totalScore: result.totalScore,
      grade: result.grade,
      kneeScore: result.kneeScore,
      torsoScore: result.torsoScore,
      windupScore: result.windupScore,
      strikeScore: result.strikeScore,
      avgKneeAngle: result.avgKneeAngle,
      avgTorsoAngle: result.avgTorsoAngle,
      impactAngle: result.impactAngle
    };

    this.historyList.push(record);
    this.saveHistory();
    return record;
  }

  getHistoryList() {
    return this.historyList;
  }

  clearHistory() {
    this.historyList = [];
    try {
      localStorage.removeItem('ddakji_pose_history');
    } catch (e) {}
  }

  resetSession() {
    this.state = 'IDLE'; // IDLE, MEASURING, COMPLETED
    this.sessionData = {
      isRightSideVisible: false,

      // Samples collected during MEASURING state
      kneeScoreSamples: [],
      torsoScoreSamples: [],
      kneeAngleSamples: [],
      torsoAngleSamples: [],

      minWristY: 1.0,    // 와인드업 최고점 Y (작을수록 높음)
      maxWristY: 0.0,    // 바닥 타격 최하단 Y
      impactArmGroundAngle: 0, // 바닥 타격 시 팔과 지면과의 각도

      earY: 0.5,
      shoulderY: 0.6,
      hipY: 0.75,
      ankleY: 0.95
    };
  }

  calculateAngle(pointA, pointB, pointC) {
    if (!pointA || !pointB || !pointC) return 0;
    const radians = Math.atan2(pointC.y - pointB.y, pointC.x - pointB.x) -
                    Math.atan2(pointA.y - pointB.y, pointA.x - pointB.x);
    let angle = Math.abs((radians * 180.0) / Math.PI);
    if (angle > 180.0) angle = 360.0 - angle;
    return angle;
  }

  calculateTorsoInclination(hip, shoulder) {
    if (!hip || !shoulder) return 0;
    const dx = shoulder.x - hip.x;
    const dy = hip.y - shoulder.y;
    const angleRad = Math.atan2(Math.abs(dx), dy);
    return (angleRad * 180.0) / Math.PI;
  }

  /**
   * 팔 (어깨->손목)과 지면 (수평선 0°) 사이의 각도 계산 (도)
   */
  calculateArmGroundAngle(shoulder, wrist) {
    if (!shoulder || !wrist) return 0;
    const dx = wrist.x - shoulder.x;
    const dy = wrist.y - shoulder.y;
    const angleRad = Math.atan2(dy, Math.abs(dx));
    let angleDeg = Math.abs((angleRad * 180.0) / Math.PI);
    return Math.round(angleDeg);
  }

  evalKneeScore(kneeAngle) {
    const diff = Math.abs(kneeAngle - 130);
    if (diff <= 8) return 25; // 122°~138° 범위 25점 만점
    return Math.max(0, Math.round(25 - (diff - 8) * 0.8));
  }

  evalTorsoScore(torsoAngle) {
    const diff = Math.abs(torsoAngle - 15);
    if (diff <= 3) return 25; // 12°~18° 범위 25점 만점
    return Math.max(0, Math.round(25 - (diff - 3) * 1.5));
  }

  evalWindupScore(minWristY, earY) {
    if (minWristY <= earY) return 25; // 머리 위 확실한 도달
    if (minWristY <= earY + 0.08) return 20;
    return 10;
  }

  /**
   * 바닥 타격 시 팔과 지면 각도 평가 (목표: 75°)
   */
  evalArmGroundScore(armGroundAngle) {
    const diff = Math.abs(armGroundAngle - 75);
    if (diff <= 4) return 25; // 71° ~ 79° 만점
    return Math.max(0, Math.round(25 - (diff - 4) * 1.2));
  }

  analyzeFrame(landmarks) {
    if (!landmarks || landmarks.length < 33) {
      return { isVisible: false, state: this.state };
    }

    const nose = landmarks[0];
    const rEar = landmarks[7];
    const rShoulder = landmarks[12];
    const rElbow = landmarks[14];
    const rWrist = landmarks[16];
    const rHip = landmarks[24];
    const rKnee = landmarks[26];
    const rAnkle = landmarks[28];

    const rightSideVisibility = (
      (rShoulder.visibility || 1) +
      (rWrist.visibility || 1) +
      (rHip.visibility || 1) +
      (rKnee.visibility || 1) +
      (rAnkle.visibility || 1)
    ) / 5;

    const isVisible = rightSideVisibility > 0.5;
    this.sessionData.isRightSideVisible = isVisible;

    if (!isVisible) {
      return { isVisible: false, state: this.state };
    }

    const kneeAngle = this.calculateAngle(rHip, rKnee, rAnkle);
    const torsoAngle = this.calculateTorsoInclination(rHip, rShoulder);
    const armGroundAngle = this.calculateArmGroundAngle(rShoulder, rWrist);

    const wristY = rWrist.y;
    const earY = rEar ? rEar.y : (nose ? nose.y : rShoulder.y - 0.15);
    const ankleY = rAnkle.y;
    const isHandAboveHead = wristY < earY;

    // 히스토리 트래킹
    if (wristY < this.sessionData.minWristY) this.sessionData.minWristY = wristY;
    if (wristY > this.sessionData.maxWristY) this.sessionData.maxWristY = wristY;
    this.sessionData.earY = earY;
    this.sessionData.shoulderY = rShoulder.y;
    this.sessionData.hipY = rHip.y;
    this.sessionData.ankleY = ankleY;

    // =========================================================================
    // 자동 측정 트리거 및 상태 머신 (Automatic Measurement FSM)
    // =========================================================================
    let stateTriggered = null;

    if (this.state === 'IDLE') {
      // 트리거 1: 팔을 머리 위로 올리면 측정 자동 시작!
      if (isHandAboveHead) {
        this.state = 'MEASURING';
        stateTriggered = 'STARTED';
        this.sessionData.kneeScoreSamples = [];
        this.sessionData.torsoScoreSamples = [];
        this.sessionData.kneeAngleSamples = [];
        this.sessionData.torsoAngleSamples = [];
        this.sessionData.minWristY = wristY;
      }
    } else if (this.state === 'MEASURING') {
      // 측정 중: 유지 자세 샘플링
      const kScore = this.evalKneeScore(kneeAngle);
      const tScore = this.evalTorsoScore(torsoAngle);

      this.sessionData.kneeScoreSamples.push(kScore);
      this.sessionData.torsoScoreSamples.push(tScore);
      this.sessionData.kneeAngleSamples.push(kneeAngle);
      this.sessionData.torsoAngleSamples.push(torsoAngle);

      // 타격 타겟 각도 샘플링 (엉덩이 아래로 내려왔을 때의 팔-지면 각도)
      if (wristY > rHip.y) {
        this.sessionData.impactArmGroundAngle = armGroundAngle;
      }

      // 트리거 2: 팔을 머리 위로 올려 무릎 높이(rKnee.y - 0.08) 이상 내려오면 측정 자동 완료!
      const kneeY = rKnee ? rKnee.y : (rHip ? rHip.y + 0.15 : 0.8);
      const isReachedKneeLevel = wristY >= kneeY - 0.08;

      if (isReachedKneeLevel && this.sessionData.kneeScoreSamples.length > 5) {
        this.state = 'COMPLETED';
        stateTriggered = 'COMPLETED';
      }
    }

    // 현재 프레임 유지 점수 산출
    const currentKneeScore = this.evalKneeScore(kneeAngle);
    const currentTorsoScore = this.evalTorsoScore(torsoAngle);

    // 샘플링 평균 계산
    const samplesK = this.sessionData.kneeScoreSamples;
    const samplesT = this.sessionData.torsoScoreSamples;
    const avgKneeScore = samplesK.length > 0 ? Math.round(samplesK.reduce((a, b) => a + b, 0) / samplesK.length) : currentKneeScore;
    const avgTorsoScore = samplesT.length > 0 ? Math.round(samplesT.reduce((a, b) => a + b, 0) / samplesT.length) : currentTorsoScore;

    return {
      isVisible: true,
      state: this.state,
      stateTriggered,
      kneeAngle: Math.round(kneeAngle),
      torsoAngle: Math.round(torsoAngle),
      armGroundAngle: Math.round(armGroundAngle),
      wristY,
      earY,
      isHandAboveHead,
      currentKneeScore,
      currentTorsoScore,
      avgKneeScore,
      avgTorsoScore,
      rShoulder,
      rElbow,
      rWrist,
      rHip,
      rKnee,
      rAnkle
    };
  }

  /**
   * 측정 완료 평가: 유지 평균 점수 + 75도 지면 각도 + 80% 미달 피드백
   */
  evaluateFullSession() {
    const data = this.sessionData;

    // 1. 기마자세 유지 평균 점수 (25점)
    const samplesK = data.kneeScoreSamples;
    const kneeScore = samplesK.length > 0 
      ? Math.round(samplesK.reduce((a, b) => a + b, 0) / samplesK.length) 
      : 15;

    const avgKneeAngle = data.kneeAngleSamples.length > 0
      ? Math.round(data.kneeAngleSamples.reduce((a, b) => a + b, 0) / data.kneeAngleSamples.length)
      : 130;

    // 2. 상체 기울임 유지 평균 점수 (25점)
    const samplesT = data.torsoScoreSamples;
    const torsoScore = samplesT.length > 0 
      ? Math.round(samplesT.reduce((a, b) => a + b, 0) / samplesT.length) 
      : 15;

    const avgTorsoAngle = data.torsoAngleSamples.length > 0
      ? Math.round(data.torsoAngleSamples.reduce((a, b) => a + b, 0) / data.torsoAngleSamples.length)
      : 15;

    // 3. 머리 위 와인드업 점수 (25점)
    const windupScore = this.evalWindupScore(data.minWristY, data.earY);

    // 4. 바닥 타격 시 팔과 지면과의 각도 점수 (25점, 목표 75°)
    const impactAngle = data.impactArmGroundAngle || 75;
    const strikeScore = this.evalArmGroundScore(impactAngle);

    const totalScore = kneeScore + torsoScore + windupScore + strikeScore;

    let grade = 'S';
    if (totalScore >= 90) grade = 'S';
    else if (totalScore >= 80) grade = 'A';
    else if (totalScore >= 70) grade = 'B';
    else if (totalScore >= 60) grade = 'C';
    else grade = 'D';

    // 80% (20점/25점) 기준 피드백 생성
    const feedbackList = [];
    const THRESHOLD = 20; // 80% threshold

    // 1. 기마자세 유지 피드백
    if (kneeScore < THRESHOLD) {
      feedbackList.push({
        type: 'warn',
        text: `⚠️ 기마자세 유지 점수: ${kneeScore} / 25점 (80% 미달!) - 던지는 동작 전체 동안 무릎 굽힘(130°)을 꾸준히 유지하지 못했습니다. (평균 각도: ${avgKneeAngle}°)`
      });
    } else {
      feedbackList.push({
        type: 'good',
        text: `✅ 기마자세 유지 점수: ${kneeScore} / 25점 (80% 이상 달성!) - 와인드업부터 던지는 순간까지 평균 무릎 각도 ${avgKneeAngle}°로 안정적인 기마자세를 유지했습니다.`
      });
    }

    // 2. 상체 기울임 유지 피드백
    if (torsoScore < THRESHOLD) {
      feedbackList.push({
        type: 'warn',
        text: `⚠️ 상체 기울임 유지 점수: ${torsoScore} / 25점 (80% 미달!) - 던지는 동안 상체가 크게 흔들렸거나 15° 기울임을 유지하지 못했습니다. (평균 기울임: ${avgTorsoAngle}°)`
      });
    } else {
      feedbackList.push({
        type: 'good',
        text: `✅ 상체 기울임 유지 점수: ${torsoScore} / 25점 (80% 이상 달성!) - 던지는 내내 평균 ${avgTorsoAngle}°로 유선형 상체 숙임을 일정하게 잘 유지했습니다.`
      });
    }

    // 3. 머리 위 와인드업 피드백
    if (windupScore < THRESHOLD) {
      feedbackList.push({
        type: 'warn',
        text: `⚠️ 머리 위 와인드업 점수: ${windupScore} / 25점 (80% 미달!) - 딱지를 든 손이 머리/귀 위 높이까지 충분히 오르지 않았습니다.`
      });
    } else {
      feedbackList.push({
        type: 'good',
        text: `✅ 머리 위 와인드업 점수: ${windupScore} / 25점 (80% 이상 달성!) - 손을 머리 위 높이까지 크게 들어 올려 위치 에너지를 완벽히 확보했습니다.`
      });
    }

    // 4. 바닥 타격 시 팔-지면 75° 각도 피드백
    if (strikeScore < THRESHOLD) {
      feedbackList.push({
        type: 'warn',
        text: `⚠️ 바닥 타격 팔 각도 점수: ${strikeScore} / 25점 (80% 미달!) - 바닥 직격 시 팔과 지면의 각도가 ${impactAngle}°로 측정되었습니다. 지면과 exact 75°가 되도록 내리쳐 주세요.`
      });
    } else {
      feedbackList.push({
        type: 'good',
        text: `✅ 바닥 타격 팔 각도 점수: ${strikeScore} / 25점 (80% 이상 달성!) - 바닥에 딱지가 닿는 순간 팔과 지면의 각도가 ${impactAngle}°로 정석 75° 타격을 성공했습니다!`
      });
    }

    return {
      totalScore,
      grade,
      kneeScore,
      torsoScore,
      windupScore,
      strikeScore,
      avgKneeAngle,
      avgTorsoAngle,
      impactAngle,
      feedbackList
    };
  }
}

window.PoseAnalyzer = PoseAnalyzer;
