/**
 * SimulationRenderer.js
 * 이상적인 딱지치기 정석 자세 (130° 기마자세, 15° 상체 숙임, 머리 위 와인드업, 지면 75° 타격) 2D 캔버스 애니메이션
 */

class SimulationRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.animFrameId = null;
    this.time = 0;
  }

  start() {
    this.stop();
    this.loop();
  }

  stop() {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  loop() {
    this.time += 0.02;
    this.draw();
    this.animFrameId = requestAnimationFrame(() => this.loop());
  }

  draw() {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, w, h);

    // Grid & Ground line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    const groundY = h * 0.85;

    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(w, groundY);
    ctx.setLineDash([8, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.font = '12px "Noto Sans KR"';
    ctx.fillText('지면 (Floor Line 0°)', 10, groundY - 8);

    // Animation Phase (0 to 1 loop)
    // Phase 0 ~ 0.3: Ready Stance (기마자세 130° + 상체 15°)
    // Phase 0.3 ~ 0.6: Wind-up (머리 위 와인드업)
    // Phase 0.6 ~ 0.85: Strike (바닥 지면 75° 강타)
    // Phase 0.85 ~ 1.0: Hold & Reset
    const cycle = (Math.sin(this.time * 1.5) + 1) / 2; // 0 to 1 smooth sine cycle

    // Joint Positions Calculation (Center X ~ w * 0.45)
    const hipX = w * 0.45;
    const hipY = h * 0.55;

    // 1. Torso 15° forward tilt from vertical
    const torsoLength = h * 0.22;
    const torsoTiltRad = (15 * Math.PI) / 180;
    const shoulderX = hipX + torsoLength * Math.sin(torsoTiltRad);
    const shoulderY = hipY - torsoLength * Math.cos(torsoTiltRad);

    const headX = shoulderX + (h * 0.08) * Math.sin(torsoTiltRad);
    const headY = shoulderY - (h * 0.08) * Math.cos(torsoTiltRad);

    // 2. Legs: Horse stance (Knee bend ~130°)
    const thighLength = h * 0.16;
    const calfLength = h * 0.16;
    // Knee flexes forward
    const kneeX = hipX + thighLength * Math.sin((35 * Math.PI) / 180);
    const kneeY = hipY + thighLength * Math.cos((35 * Math.PI) / 180);
    const ankleX = kneeX - calfLength * Math.sin((15 * Math.PI) / 180);
    const ankleY = groundY;

    // 3. Arm Motion Cycle (Right Arm)
    const upperArmLen = h * 0.14;
    const foreArmLen = h * 0.14;

    let elbowX, elbowY, wristX, wristY;

    if (cycle < 0.4) {
      // Ready Position
      const armAngle = (30 * Math.PI) / 180;
      elbowX = shoulderX + upperArmLen * Math.sin(armAngle);
      elbowY = shoulderY + upperArmLen * Math.cos(armAngle);
      wristX = elbowX + foreArmLen * Math.sin(armAngle + 0.2);
      wristY = elbowY + foreArmLen * Math.cos(armAngle + 0.2);
    } else if (cycle < 0.7) {
      // Wind-up: Hand above head
      const windRatio = (cycle - 0.4) / 0.3;
      elbowX = shoulderX + upperArmLen * Math.cos(windRatio * Math.PI);
      elbowY = shoulderY - upperArmLen * Math.sin(windRatio * Math.PI);
      wristX = headX + (foreArmLen * 0.6);
      wristY = headY - foreArmLen * (0.8 + windRatio * 0.4); // High above head!
    } else {
      // Strike down to ground at 75° angle
      const strikeRatio = (cycle - 0.7) / 0.3;
      // 75° to ground at impact
      const strikeAngleRad = (75 * Math.PI) / 180;
      elbowX = shoulderX + upperArmLen * Math.cos(strikeAngleRad * (1 - strikeRatio));
      elbowY = shoulderY + upperArmLen * Math.sin(strikeAngleRad * strikeRatio);
      wristX = shoulderX + (upperArmLen + foreArmLen) * Math.cos(strikeAngleRad);
      wristY = groundY - 10; // Touch ground
    }

    // Draw Skeleton Lines
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.shadowBlur = 10;

    // Legs (Knee Stance 130°)
    ctx.strokeStyle = '#00f3ff';
    ctx.shadowColor = 'rgba(0, 243, 255, 0.6)';
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(ankleX, ankleY);
    ctx.stroke();

    // Torso (15° Tilt)
    ctx.strokeStyle = '#39ff14';
    ctx.shadowColor = 'rgba(57, 255, 20, 0.6)';
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(shoulderX, shoulderY);
    ctx.stroke();

    // Head
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(headX, headY, 14, 0, Math.PI * 2);
    ctx.fill();

    // Arm (Wind-up / Strike)
    ctx.strokeStyle = '#ff007f';
    ctx.shadowColor = 'rgba(255, 0, 127, 0.6)';
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.lineTo(elbowX, elbowY);
    ctx.lineTo(wristX, wristY);
    ctx.stroke();

    // Joints
    ctx.fillStyle = '#ffd700';
    [ [hipX, hipY], [kneeX, kneeY], [ankleX, ankleY], [shoulderX, shoulderY], [elbowX, elbowY], [wristX, wristY] ].forEach(([jx, jy]) => {
      ctx.beginPath();
      ctx.arc(jx, jy, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Annotations & Labels
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#00f3ff';
    ctx.font = 'bold 13px "Noto Sans KR"';
    ctx.fillText('1. 기마자세 130° 유지', kneeX + 15, kneeY);

    ctx.fillStyle = '#39ff14';
    ctx.fillText('2. 상체 15° 기울임 유지', shoulderX - 140, shoulderY);

    if (cycle >= 0.4 && cycle < 0.7) {
      ctx.fillStyle = '#ff007f';
      ctx.fillText('3. 머리 위 와인드업 (측정 시작!)', headX + 20, headY - 15);
    } else if (cycle >= 0.7) {
      ctx.fillStyle = '#ffd700';
      ctx.fillText('4. 바닥 타격 시 팔 각도 지면과 75° (측정 완료!)', wristX - 120, groundY - 30);
    }
  }
}

window.SimulationRenderer = SimulationRenderer;
