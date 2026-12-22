/**
 * Theme preference persistence (dark slate default matching BE Career Compass).
 */
(() => {
  const saved = localStorage.getItem("dti_theme") || "dark";
  document.documentElement.setAttribute("data-theme", saved);

  window.toggleDtiTheme = () => {
    const current = document.documentElement.getAttribute("data-theme") || "dark";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("dti_theme", next);
    const btn = document.getElementById("theme-toggle-btn");
    if (btn) btn.textContent = next === "dark" ? "Light mode" : "Dark mode";
  };

  document.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("theme-toggle-btn");
    if (btn) {
      const current = document.documentElement.getAttribute("data-theme") || "dark";
      btn.textContent = current === "dark" ? "Light mode" : "Dark mode";
      btn.addEventListener("click", window.toggleDtiTheme);
    }
  });
})();
