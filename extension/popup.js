const form = document.querySelector("#profile-form");
const fields = form.querySelector("fieldset");
const saveButton = form.querySelector('button[type="submit"]');
const statusMessage = document.querySelector("#profile-status");
const storage = chrome.storage.local;
const profileKey = "applicationProfile";

async function loadProfile() {
  try {
    const { [profileKey]: profile = {} } = await storage.get(profileKey);
    for (const input of fields.querySelectorAll("input")) {
      input.value = profile[input.name] ?? "";
    }
    fields.disabled = false;
  } catch {
    statusMessage.textContent = "Couldn’t load your profile. Reopen the popup to try again.";
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (fields.disabled || saveButton.disabled) return;

  const entries = new FormData(form);
  const profile = Object.fromEntries(
    Array.from(entries, ([name, value]) => [name, value.trim()])
  );

  saveButton.disabled = true;
  statusMessage.textContent = "Saving…";
  try {
    await storage.set({ [profileKey]: profile });
    statusMessage.textContent = "Profile saved.";
  } catch {
    statusMessage.textContent = "Couldn’t save your profile. Try again.";
  } finally {
    saveButton.disabled = false;
  }
});

form.addEventListener("input", () => {
  statusMessage.textContent = "";
});

loadProfile();

const scanButton = document.querySelector("#scan-page");
const scanStatus = document.querySelector("#scan-status");
const scanResults = document.querySelector("#scan-results");

scanButton.addEventListener("click", async () => {
  scanButton.disabled = true;
  scanStatus.textContent = "Scanning…";
  scanResults.replaceChildren();
  scanResults.hidden = true;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scanProfileFields,
    });

    const { matches, hasExternalFrame } = result;
    for (const { label, count } of matches) {
      const item = document.createElement("li");
      item.textContent = count === 1 ? label : `${label} (${count})`;
      scanResults.append(item);
    }
    scanResults.hidden = matches.length === 0;
    const summary = matches.length ? "Detected application fields." : "No application fields detected.";
    scanStatus.textContent = hasExternalFrame
      ? `${summary} If the application is embedded, open the application directly and scan again.`
      : summary;
  } catch {
    scanStatus.textContent = "Couldn’t scan this tab. Open a regular web page and try again.";
  } finally {
    scanButton.disabled = false;
  }
});
