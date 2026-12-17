"use strict";

const installButton = document.querySelector("#installApp");
const installHelp = document.querySelector("#installHelp");
let installEvent = null;

function showInstalled(){
  installEvent = null;
  installButton.hidden = true;
  installHelp.textContent = "Patrick Tech đang chạy dưới dạng ứng dụng đã cài.";
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installEvent = event;
  installButton.hidden = false;
});
installButton.addEventListener("click", async () => {
  if (!installEvent) return;
  const event = installEvent;
  installEvent = null;
  installButton.hidden = true;
  try {
    await event.prompt();
    if ((await event.userChoice).outcome === "accepted") showInstalled();
  } catch {
    installHelp.textContent = "Có thể cài Patrick Tech bằng menu cài đặt ứng dụng của trình duyệt.";
  }
});
window.addEventListener("appinstalled", showInstalled);
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) showInstalled();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {
    installHelp.textContent = "Chưa bật được chế độ ngoại tuyến. Bạn vẫn có thể dùng ứng dụng khi có mạng.";
  });
}
