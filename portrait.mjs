const mouth = document.querySelector('#mouth');
const ink = mouth.getContext('2d');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let expression = 0;
let animation;

function draw(smile) {
  const center = 230;
  const halfWidth = 100 + 82 * smile;
  const left = center - halfWidth;
  const right = center + halfWidth;
  const corner = 115 - 48 * smile;
  const upper = 65 + 64 * smile;
  const lower = upper + 5 + 90 * Math.max(0, smile - 0.42);

  ink.clearRect(0, 0, mouth.width, mouth.height);
  ink.beginPath();
  ink.moveTo(left, corner);
  ink.bezierCurveTo(center - 57, upper, center + 57, upper, right, corner - 5);
  ink.bezierCurveTo(center + 72, lower, center - 70, lower, left, corner);
  ink.closePath();
  ink.fillStyle = '#35150e';
  ink.fill();
  ink.strokeStyle = '#8d3c24';
  ink.lineWidth = 6 + 2 * smile;
  ink.lineJoin = 'round';
  ink.stroke();

  if (smile > 0.45) {
    ink.save();
    ink.clip();
    ink.beginPath();
    ink.moveTo(left, corner);
    ink.bezierCurveTo(center - 55, upper, center + 55, upper, right, corner - 5);
    const teethEdge = upper + 34 * Math.min(1, (smile - 0.45) / 0.85);
    ink.bezierCurveTo(center + 84, teethEdge, center - 80, teethEdge, left, corner);
    ink.fillStyle = '#f9dfad';
    ink.fill();
    ink.strokeStyle = '#b98a67';
    ink.lineWidth = 1.3;
    for (const offset of [-104, -66, -33, 0, 33, 66, 104]) {
      const tooth = center + offset;
      const edge = corner + (teethEdge - corner) * (1 - 0.8 * (offset / halfWidth) ** 2);
      ink.beginPath();
      ink.moveTo(tooth, edge - 19);
      ink.lineTo(tooth + offset * 0.06, edge);
      ink.stroke();
    }
    ink.restore();
  }

  const shadow = Math.max(125, 0.25 * corner + 0.75 * lower + 14);
  ink.beginPath();
  ink.moveTo(center - 34 - 15 * smile, shadow);
  ink.quadraticCurveTo(center, shadow + 8 + 12 * smile, center + 31 + 16 * smile, shadow);
  ink.strokeStyle = 'rgba(147, 63, 24, 0.32)';
  ink.lineWidth = 4;
  ink.lineCap = 'round';
  ink.stroke();
}

export function setExpression(target) {
  cancelAnimationFrame(animation);
  if (reduceMotion.matches || expression === target) {
    expression = target;
    draw(expression);
    return;
  }
  const start = expression;
  const startTime = performance.now();
  function animate(now) {
    const progress = Math.min(1, (now - startTime) / 420);
    expression = start + (target - start) * (1 - (1 - progress) ** 3);
    draw(expression);
    if (progress < 1) animation = requestAnimationFrame(animate);
  }
  animation = requestAnimationFrame(animate);
}

draw(expression);
