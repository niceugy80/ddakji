/**
 * SkeletonRenderer.js
 * MediaPipe Pose 랜드마크를 거울 모드(Mirrored View) 보정하여 2D 캔버스에 HUD 스타일로 시각화
 * 지면 75도 바닥 타격 각도 가이드라인 및 관절 오버레이 지원
 */

class SkeletonRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.isMirrored = true;
  }

  setMirror(isMirrored) {
    this.isMirrored = isMirrored;
  }

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  drawSkeleton(landmarks, metrics, isMeasuring = false, imageSource = null) {
    this.clear();

    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.ctx;

    ctx.save();

    // 거울 모드 적용 (좌우 반전)
    if (this.isMirrored) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }

    // 0. 사람 모습 비디오 영상 그리기 (웹캠 사람 모습 렌더링)
    if (imageSource) {
      try {
        ctx.drawImage(imageSource, 0, 0, w, h);
      } catch (e) {
        console.warn('Video draw error', e);
      }
    }

    if (!landmarks || landmarks.length < 33) {
      ctx.restore();
      return;
    }

    const CONNECTIONS = [
      [11, 12], [11, 23], [12, 24], [23, 24], // 몸통
      [12, 14], [14, 16],                     // 오른팔
      [24, 26], [26, 28],                     // 오른다리
      [11, 13], [13, 15],                     // 왼팔
      [23, 25], [25, 27],                     // 왼다리
      [0, 7], [0, 8]                          // 머리
    ];

    // 1. 투명 뼈대
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';

    for (const [startIdx, endIdx] of CONNECTIONS) {
      const p1 = landmarks[startIdx];
      const p2 = landmarks[endIdx];
      if (p1 && p2 && p1.visibility > 0.4 && p2.visibility > 0.4) {
        ctx.beginPath();
        ctx.moveTo(p1.x * w, p1.y * h);
        ctx.lineTo(p2.x * w, p2.y * h);
        ctx.stroke();
      }
    }

    // 2. 오른쪽 측면 (Right Side) 뼈대 강조
    const RIGHT_SIDE_CONNECTIONS = [
      [12, 14], [14, 16], // 오른팔
      [12, 24],           // 상체
      [24, 26], [26, 28]  // 오른다리
    ];

    ctx.lineWidth = 6;
    ctx.strokeStyle = isMeasuring ? '#ff007f' : '#00f3ff';
    ctx.shadowColor = isMeasuring ? 'rgba(255, 0, 127, 0.8)' : 'rgba(0, 243, 255, 0.8)';
    ctx.shadowBlur = 12;

    for (const [startIdx, endIdx] of RIGHT_SIDE_CONNECTIONS) {
      const p1 = landmarks[startIdx];
      const p2 = landmarks[endIdx];
      if (p1 && p2) {
        ctx.beginPath();
        ctx.moveTo(p1.x * w, p1.y * h);
        ctx.lineTo(p2.x * w, p2.y * h);
        ctx.stroke();
      }
    }

    // 3. 관절 노드 포인트
    const RIGHT_JOINTS = [12, 14, 16, 24, 26, 28];
    for (const idx of RIGHT_JOINTS) {
      const pt = landmarks[idx];
      if (pt) {
        ctx.beginPath();
        ctx.arc(pt.x * w, pt.y * h, 8, 0, Math.PI * 2);
        ctx.fillStyle = idx === 16 ? '#39ff14' : '#00f3ff';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
    }

    // 4. 지면 75° 바닥 타격 타겟 가이드라인 그리기 (어깨 중심)
    const rShoulder = landmarks[12];
    const rAnkle = landmarks[28];
    if (rShoulder && rAnkle) {
      const sx = rShoulder.x * w;
      const sy = rShoulder.y * h;
      const groundY = rAnkle.y * h;

      // 75° 지면 타겟 라인 (점선)
      const targetRad = (75 * Math.PI) / 180;
      const armLength = groundY - sy;
      const targetX = sx + armLength / Math.tan(targetRad);

      ctx.beginPath();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 2;
      ctx.moveTo(sx, sy);
      ctx.lineTo(targetX, groundY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();

    // 5. HUD 텍스트 배지 (정방향 출력)
    if (metrics && metrics.isVisible) {
      const rKnee = landmarks[26];
      const rHip = landmarks[24];
      const rWrist = landmarks[16];

      if (rKnee) {
        const kneeX = this.isMirrored ? (1 - rKnee.x) * w : rKnee.x * w;
        const kneeY = rKnee.y * h;
        this.drawAngleBadge(kneeX + 20, kneeY, `무릎 유지평균: ${metrics.avgKneeScore}점`, '#00f3ff');
      }

      if (rHip) {
        const hipX = this.isMirrored ? (1 - rHip.x) * w : rHip.x * w;
        const hipY = rHip.y * h;
        this.drawAngleBadge(hipX - 110, hipY - 20, `상체 유지평균: ${metrics.avgTorsoScore}점`, '#39ff14');
      }

      if (rWrist) {
        const wristX = this.isMirrored ? (1 - rWrist.x) * w : rWrist.x * w;
        const wristY = rWrist.y * h;
        const wristLabel = metrics.isHandAboveHead ? '머리 위 와인드업 OK' : `지면각: ${metrics.armGroundAngle}° (목표 75°)`;
        const labelColor = metrics.isHandAboveHead ? '#39ff14' : '#ffd700';
        this.drawAngleBadge(wristX + 15, wristY - 15, wristLabel, labelColor);
      }
    }
  }

  drawAngleBadge(x, y, text, color) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 14px "Noto Sans KR", sans-serif';
    const textWidth = ctx.measureText(text).width;
    const paddingHorizontal = 10;
    const paddingVertical = 6;

    ctx.fillStyle = 'rgba(10, 14, 23, 0.88)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.roundRect(
      x - paddingHorizontal,
      y - paddingVertical - 10,
      textWidth + paddingHorizontal * 2,
      24,
      12
    );
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, x, y + 4);
    ctx.restore();
  }
}

window.SkeletonRenderer = SkeletonRenderer;
