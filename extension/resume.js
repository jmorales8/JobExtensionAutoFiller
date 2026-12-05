const resumeInput = document.querySelector("#resume-file");
const resumeStatus = document.querySelector("#resume-status");
const removeResume = document.querySelector("#remove-resume");
const resumeKey = "current";

function accessResume(mode, operation) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("job-application-files", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("resumes");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction("resumes", mode);
      transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
      const request = operation(transaction.objectStore("resumes"));
      transaction.oncomplete = () => {
        database.close();
        resolve(request.result);
      };
    };
  });
}

function showResume(file) {
  resumeStatus.textContent = file ? `Saved locally: ${file.name}` : "No résumé saved.";
  removeResume.hidden = !file;
}

async function loadResume() {
  try {
    showResume(await accessResume("readonly", (store) => store.get(resumeKey)));
    resumeInput.disabled = false;
  } catch {
    resumeStatus.textContent = "Couldn’t load your résumé. Reopen the popup to try again.";
  }
}

resumeInput.addEventListener("change", async () => {
  const [file] = resumeInput.files;
  if (!file) return;
  resumeInput.value = "";
  if (!/\.(pdf|docx?|rtf|txt)$/i.test(file.name) || !file.size) {
    resumeStatus.textContent = "Choose a non-empty PDF, Word, RTF, or text file.";
    return;
  }

  resumeInput.disabled = true;
  removeResume.disabled = true;
  try {
    await accessResume("readwrite", (store) => store.put(file, resumeKey));
    showResume(file);
  } catch {
    resumeStatus.textContent = "Couldn’t save the résumé. Choose the file again to retry.";
  } finally {
    resumeInput.disabled = false;
    removeResume.disabled = false;
  }
});

removeResume.addEventListener("click", async () => {
  resumeInput.disabled = true;
  removeResume.disabled = true;
  try {
    await accessResume("readwrite", (store) => store.delete(resumeKey));
    showResume();
  } catch {
    resumeStatus.textContent = "Couldn’t remove the résumé. Try again.";
  } finally {
    resumeInput.disabled = false;
    removeResume.disabled = false;
  }
});

loadResume();
