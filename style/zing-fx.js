// Startup splash. DOM APIs only: the workbench enforces Trusted Types.
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const boot = document.createElement("div");
  boot.id = "zing-boot";
  const logo = document.createElement("img");
  logo.src = "./logo.svg";
  logo.alt = "";
  const name = document.createElement("div");
  name.textContent = "zingzao";
  boot.append(logo, name);
  document.documentElement.append(boot);
  const done = () => { boot.style.opacity = "0"; setTimeout(() => boot.remove(), 500); };
  boot.addEventListener("click", done);
  setTimeout(done, 1800);

})();

// The extension marks the "ZingZao" look with a theme colour; mirror it as a class the styles can use.
setInterval(() => {
  const workbench = document.querySelector(".monaco-workbench");
  if (!workbench) return;
  const marker = getComputedStyle(workbench).getPropertyValue("--vscode-minimapSlider-activeBackground").trim().toLowerCase();
  document.documentElement.classList.toggle("zing-glow", marker === "#e6c15b01" || marker.replace(/ /g, "").startsWith("rgba(230,193,91,"));
}, 1000);
