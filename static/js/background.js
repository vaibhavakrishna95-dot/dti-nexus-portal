/**
 * Interactive Technical Neural-Grid Background
 * Renders low-opacity circuit nodes, subtle telemetry links, and cursor-reactive pulses.
 */
(() => {
  const canvas = document.getElementById("tech-bg-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  let width = (canvas.width = window.innerWidth);
  let height = (canvas.height = window.innerHeight);
  const mouse = { x: width * 0.5, y: height * 0.35, active: false };

  const nodeCount = Math.min(72, Math.max(32, Math.floor((width * height) / 26000)));
  const nodes = Array.from({ length: nodeCount }, (_, idx) => ({
    x: Math.random() * width,
    y: Math.random() * height,
    vx: (Math.random() - 0.5) * 0.34,
    vy: (Math.random() - 0.5) * 0.34,
    r: idx % 7 === 0 ? 2.4 : 1.4,
    gold: idx % 9 === 0,
  }));

  window.addEventListener("resize", () => {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  });

  window.addEventListener("mousemove", (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.active = true;
  });

  function render() {
    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      n.x += n.vx;
      n.y += n.vy;

      if (n.x < 0 || n.x > width) n.vx *= -1;
      if (n.y < 0 || n.y > height) n.vy *= -1;

      // Draw edges to nearby nodes
      for (let j = i + 1; j < nodes.length; j++) {
        const m = nodes[j];
        const dx = n.x - m.x;
        const dy = n.y - m.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 145) {
          const alpha = (1 - dist / 145) * 0.16;
          ctx.strokeStyle = n.gold || m.gold ? `rgba(251, 146, 60, ${alpha})` : `rgba(52, 211, 153, ${alpha})`;
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          ctx.moveTo(n.x, n.y);
          ctx.lineTo(m.x, m.y);
          ctx.stroke();
        }
      }

      // Soft cursor link
      if (mouse.active) {
        const md = Math.hypot(n.x - mouse.x, n.y - mouse.y);
        if (md < 170) {
          const alpha = (1 - md / 170) * 0.28;
          ctx.strokeStyle = `rgba(192, 132, 252, ${alpha})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(n.x, n.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.stroke();
        }
      }

      ctx.fillStyle = n.gold ? "rgba(251, 146, 60, 0.78)" : "rgba(52, 211, 153, 0.72)";
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);
})();
