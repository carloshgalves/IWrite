import { openOfflineScene, checkOfflineReading, invalidateOfflineWorkingSet, suspendOfflineWorkingSet, beginOfflineValidation, rejectOfflineValidation, OFFLINE_CHANGED } from "./vault.js";
const status = document.querySelector("#status"), form = document.querySelector("#unlock");
const password = document.querySelector("#password"), article = document.querySelector("#scene");
let reading = null, timer, attempt = 0;
function lock(message = "Consulta bloqueada. Informe a senha local para abrir novamente.") {
  attempt++;
  reading = null; clearTimeout(timer); password.value = "";
  document.querySelector("#title").textContent = "";
  document.querySelector("#text").textContent = "";
  article.hidden = true; form.hidden = false; status.textContent = message;
}
function display() {
  if (!reading || !checkOfflineReading(reading)) {
    lock("Autorização offline expirada ou invalidada. Reconecte para revalidar o acesso."); return;
  }
  article.hidden = false; form.hidden = true;
  document.querySelector("#title").textContent = reading.scene.title;
  document.querySelector("#text").textContent = reading.scene.contentText;
  status.textContent = `Offline — somente consulta. Válida até ${new Date(reading.deadline).toLocaleString("pt-BR")}.`;
  timer = setTimeout(display, Math.min(15000, Math.max(0, reading.deadline - Date.now())));
}
// A reachable server is always consulted before unlocking; network failure never extends a lease.
async function onlineSessionExists() {
  if (!navigator.onLine) return false;
  const validation = beginOfflineValidation();
  try {
    const response = await fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (response.ok || [401, 403, 404].includes(response.status)) {
      rejectOfflineValidation(validation);
      lock("Conexão restabelecida. Abra a biblioteca para revalidar identidade e permissões.");
      return true;
    }
  } catch { /* Still disconnected. The existing fixed deadline applies. */ }
  return false;
}
form.addEventListener("submit", async event => {
  event.preventDefault(); const mine = ++attempt, secret = password.value; password.value = "";
  if (await onlineSessionExists() || mine !== attempt) return;
  const result = await openOfflineScene(secret);
  if (mine !== attempt || document.visibilityState === "hidden") return;
  if (!result.scene) {
    lock(result.reason === "expired" ? "Autorização offline expirada. Reconecte para revalidar." : "Cena indisponível ou senha incorreta. Revalide online se necessário.");
    return;
  }
  reading = result; display();
});
document.querySelector("#lock").addEventListener("click", () => lock());
document.querySelector("#forget").addEventListener("click", () => { invalidateOfflineWorkingSet(); lock("Consulta removida deste dispositivo."); });
window.addEventListener("online", () => {
  lock("Reconectando. Revalide o acesso na biblioteca.");
  suspendOfflineWorkingSet(); void onlineSessionExists();
});
window.addEventListener("pagehide", () => lock());
window.addEventListener("pageshow", () => lock());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") lock();
  else if (reading) display();
});
window.addEventListener("focus", () => { if (reading) display(); });
// The cleanup that follows a denial also notifies. With nothing open there is nothing to hide, and
// replacing the message would erase the reason; an unlock in flight is refused by its epoch check.
window.addEventListener(OFFLINE_CHANGED, () => { if (reading) lock("Consulta invalidada. Revalide online."); });
window.addEventListener("storage", event => {
  // Checkpoint writes from a second reader do not expose or replace this reader's identity.
  if ((["iwrite.offline.v2", "iwrite.offline-clock.v2"].includes(event.key) ||
    event.key?.startsWith("iwrite.offline-clock.v2:")) && reading && checkOfflineReading(reading, false)) return;
  if (event.key?.startsWith("iwrite.offline") || event.key === null) lock("Consulta alterada em outra aba. Desbloqueie novamente após revalidar.");
});
