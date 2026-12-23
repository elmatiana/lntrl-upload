import gsap from "gsap";
import { detectMotionPrefs } from "./core/motion-prefs";
import { initCursor } from "./fx/cursor";
import { initMagnetic } from "./fx/magnetic";

type VaultEntry = {
  id: string;
  name: string;
  ext: string;
  mime: string;
  size: number;
  url: string;
  createdAt: number;
  expiresAt: number;
  deleteToken: string;
};

const STORAGE_KEY = "lntrl_cdn_vault_v1";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val >= 100 || i === 0 ? Math.round(val) : val.toFixed(1)} ${units[i]}`;
}

function formatRemaining(expiresAt: number): string {
  if (!expiresAt || expiresAt <= 0) return "Permanen";
  const diff = expiresAt - Math.floor(Date.now() / 1000);
  if (diff <= 0) return "Kedaluwarsa";
  if (diff >= 86400) {
    const d = Math.floor(diff / 86400);
    const h = Math.floor((diff % 86400) / 3600);
    return `${d}h ${h}j`;
  }
  if (diff >= 3600) {
    const h = Math.floor(diff / 3600);
    const m = Math.floor((diff % 3600) / 60);
    return `${h}j ${m}m`;
  }
  const m = Math.floor(diff / 60);
  const s = diff % 60;
  return m > 0 ? `${m}m ${s}d` : `${s}d`;
}

function loadVault(): VaultEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Math.floor(Date.now() / 1000);
    return parsed.filter((x) => x && x.id && (!x.expiresAt || x.expiresAt > now));
  } catch {
    return [];
  }
}

function saveVault(items: VaultEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function initUploadPage(): void {
  const { reduced, coarse } = detectMotionPrefs();
  initCursor(coarse);
  initMagnetic(coarse);

  if (!reduced) {
    gsap.fromTo(
      "[data-upload-anim]",
      { y: 18, opacity: 0 },
      { y: 0, opacity: 1, stagger: 0.07, duration: 0.5, ease: "power3.out" }
    );
  }

  const statSummaryEl = document.querySelector<HTMLElement>("[data-stat-summary]");
  const statStatusEl = document.querySelector<HTMLElement>("[data-stat-status]");

  const stageEl = document.querySelector<HTMLElement>("[data-upload-stage]");
  const dropzoneEl = document.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = document.querySelector<HTMLInputElement>("[data-file-input]");
  const galleryInput = document.querySelector<HTMLInputElement>("[data-gallery-input]");
  const browseBtn = document.querySelector<HTMLButtonElement>("[data-browse-btn]");
  const sourceMenuEl = document.querySelector<HTMLElement>("[data-source-menu]");
  const sourceButtons = gsap.utils.toArray<HTMLButtonElement>("[data-pick-source]");
  const expiryBtns = gsap.utils.toArray<HTMLButtonElement>("[data-expiry-val]");
  const queueEl = document.querySelector<HTMLElement>("[data-upload-queue]");
  const cliCopyBtn = document.querySelector<HTMLButtonElement>("[data-cli-copy]");
  const cliCodeEl = document.querySelector<HTMLElement>("[data-cli-code]");

  const vaultHeadEl = document.querySelector<HTMLElement>("[data-vault-head]");
  const gridEl = document.querySelector<HTMLElement>("[data-vault-grid]");
  const clearBtn = document.querySelector<HTMLButtonElement>("[data-vault-clear]");

  const setSourceMenuOpen = (open: boolean, restoreFocus = false) => {
    if (!sourceMenuEl) return;
    if (!open && sourceMenuEl.hidden) return;
    sourceMenuEl.hidden = !open;
    browseBtn?.setAttribute("aria-expanded", open ? "true" : "false");
    if (!open && restoreFocus) browseBtn?.focus();
  };

  let selectedExpiry = "never";
  let vault: VaultEntry[] = loadVault();
  saveVault(vault);

  const refreshStats = async () => {
    try {
      const res = await fetch("/api/cdn/stats", { cache: "no-store" });
      const data = await res.json();
      if (!data?.ok) return;
      if (statSummaryEl) {
        const count = Number(data.totalFiles ?? 0);
        const bytes = formatBytes(Number(data.totalBytes ?? 0));
        statSummaryEl.textContent = `${count} file · ${bytes}`;
      }
      if (statStatusEl) {
        statStatusEl.classList.toggle("is-offline", !data.connected);
      }
    } catch {
      if (statStatusEl) statStatusEl.classList.add("is-offline");
    }
  };

  const renderVault = () => {
    if (!gridEl) return;
    const now = Math.floor(Date.now() / 1000);
    vault = vault.filter((item) => !item.expiresAt || item.expiresAt > now);
    saveVault(vault);

    gridEl.innerHTML = "";
    if (vaultHeadEl) {
      vaultHeadEl.style.display = vault.length === 0 ? "none" : "flex";
    }

    for (const item of vault) {
      const row = document.createElement("article");
      row.className = "vault-row";
      row.setAttribute("data-vault-id", item.id);

      const thumb = document.createElement("div");
      thumb.className = "vault-row__thumb";

      const localPreviewUrl = `/f/${item.id}${item.ext}`;
      if (item.mime.startsWith("image/")) {
        const img = document.createElement("img");
        img.src = localPreviewUrl;
        img.alt = item.name;
        img.loading = "lazy";
        img.decoding = "async";
        thumb.appendChild(img);
      } else if (item.mime.startsWith("video/")) {
        const vid = document.createElement("video");
        vid.src = localPreviewUrl;
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = "metadata";
        thumb.appendChild(vid);
      } else {
        const extLabel = document.createElement("span");
        extLabel.className = "vault-row__ext";
        extLabel.textContent = (item.ext || ".BIN").replace(".", "").toUpperCase();
        thumb.appendChild(extLabel);
      }

      const info = document.createElement("div");
      info.className = "vault-row__info";

      const title = document.createElement("div");
      title.className = "vault-row__title";
      title.title = item.name;
      title.textContent = item.name;

      const meta = document.createElement("div");
      meta.className = "vault-row__meta";
      const sizeSpan = document.createElement("span");
      sizeSpan.textContent = formatBytes(item.size);
      const sep = document.createElement("span");
      sep.textContent = "·";
      const badge = document.createElement("span");
      badge.className = "vault-row__badge";
      badge.setAttribute("data-expiry-badge", String(item.expiresAt || 0));
      badge.textContent = formatRemaining(item.expiresAt);
      meta.append(sizeSpan, sep, badge);

      info.append(title, meta);

      const actions = document.createElement("div");
      actions.className = "vault-row__actions";

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "vault-btn vault-btn--primary";
      copyBtn.textContent = "Salin";
      copyBtn.addEventListener("click", () => {
        navigator.clipboard?.writeText(item.url).then(() => {
          copyBtn.classList.add("is-copied");
          copyBtn.textContent = "Tersalin ✓";
          window.setTimeout(() => {
            copyBtn.classList.remove("is-copied");
            copyBtn.textContent = "Salin";
          }, 1500);
        });
      });

      const openLink = document.createElement("a");
      openLink.href = item.url;
      openLink.target = "_blank";
      openLink.rel = "noopener noreferrer";
      openLink.className = "vault-btn";
      openLink.textContent = "↗";
      openLink.title = "Buka file";

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "vault-btn vault-btn--danger";
      delBtn.textContent = "×";
      delBtn.title = "Hapus file";
      delBtn.addEventListener("click", async () => {
        delBtn.disabled = true;
        try {
          if (item.deleteToken) {
            await fetch(`/api/cdn/file/${encodeURIComponent(item.id)}?token=${encodeURIComponent(item.deleteToken)}`, {
              method: "DELETE",
            });
          }
        } catch {
          // ignore network error and remove locally
        }
        vault = vault.filter((v) => v.id !== item.id);
        saveVault(vault);
        if (!reduced) {
          gsap.to(row, {
            x: -16,
            opacity: 0,
            duration: 0.22,
            onComplete: () => {
              renderVault();
              refreshStats();
            },
          });
        } else {
          renderVault();
          refreshStats();
        }
      });

      actions.append(copyBtn, openLink, delBtn);
      row.append(thumb, info, actions);
      gridEl.appendChild(row);
    }
  };

  for (const btn of expiryBtns) {
    btn.addEventListener("click", () => {
      selectedExpiry = btn.getAttribute("data-expiry-val") ?? "never";
      for (const b of expiryBtns) {
        b.classList.toggle("is-active", b === btn);
      }
    });
  }

  if (cliCopyBtn && cliCodeEl) {
    cliCopyBtn.addEventListener("click", () => {
      const cmd = cliCodeEl.textContent ?? "";
      navigator.clipboard?.writeText(cmd).then(() => {
        cliCopyBtn.classList.add("is-copied");
        cliCopyBtn.textContent = "Tersalin ✓";
        window.setTimeout(() => {
          cliCopyBtn.classList.remove("is-copied");
          cliCopyBtn.textContent = "Salin";
        }, 1500);
      });
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", async () => {
      const snapshot = [...vault];
      vault = [];
      saveVault(vault);
      renderVault();
      await Promise.allSettled(
        snapshot
          .filter((item) => item.deleteToken)
          .map((item) =>
            fetch(`/api/cdn/file/${encodeURIComponent(item.id)}?token=${encodeURIComponent(item.deleteToken)}`, {
              method: "DELETE",
            })
          )
      );
      refreshStats();
    });
  }

  const uploadSingleFile = (file: File): Promise<void> =>
    new Promise((resolve) => {
      if (!queueEl) {
        resolve();
        return;
      }

      const job = document.createElement("div");
      job.className = "upload-job";

      const top = document.createElement("div");
      top.className = "upload-job__top";

      const nameEl = document.createElement("span");
      nameEl.className = "upload-job__name";
      nameEl.textContent = `${file.name} (${formatBytes(file.size)})`;

      const statusEl = document.createElement("span");
      statusEl.className = "upload-job__status";
      statusEl.textContent = "0%";

      top.append(nameEl, statusEl);

      const track = document.createElement("div");
      track.className = "upload-job__track";
      const bar = document.createElement("div");
      bar.className = "upload-job__bar";
      track.appendChild(bar);

      job.append(top, track);
      queueEl.appendChild(job);

      if (file.size > 300 * 1024 * 1024) {
        job.classList.add("is-error");
        statusEl.textContent = "Maks 300 MB";
        resolve();
        return;
      }

      const xhr = new XMLHttpRequest();
      const startedAt = performance.now();

      xhr.upload.addEventListener("progress", (e) => {
        if (!e.lengthComputable) return;
        const pct = Math.min(99, Math.round((e.loaded / e.total) * 100));
        const elapsedSec = Math.max(0.1, (performance.now() - startedAt) / 1000);
        const speed = formatBytes(e.loaded / elapsedSec) + "/s";
        bar.style.width = `${pct}%`;
        statusEl.textContent = pct >= 98 ? "Menyimpan..." : `${pct}% · ${speed}`;
      });

      xhr.addEventListener("load", () => {
        try {
          const resp = JSON.parse(xhr.responseText || "{}");
          if (xhr.status >= 200 && xhr.status < 300 && resp.ok && Array.isArray(resp.files)) {
            bar.style.width = "100%";
            statusEl.textContent = "Selesai ✓";
            for (const f of resp.files) {
              vault.unshift(f as VaultEntry);
            }
            saveVault(vault);
            renderVault();
            refreshStats();
            window.setTimeout(() => {
              job.remove();
            }, 800);
          } else {
            job.classList.add("is-error");
            statusEl.textContent = resp.error || `Gagal (${xhr.status})`;
          }
        } catch {
          job.classList.add("is-error");
          statusEl.textContent = "Respon error";
        }
        resolve();
      });

      xhr.addEventListener("error", () => {
        job.classList.add("is-error");
        statusEl.textContent = "Koneksi gagal";
        resolve();
      });

      const fd = new FormData();
      fd.append("expires", selectedExpiry);
      fd.append("file", file, file.name);

      xhr.open("POST", `/api/upload?expires=${encodeURIComponent(selectedExpiry)}`);
      xhr.send(fd);
    });

  const enqueueFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    setSourceMenuOpen(false);
    for (const f of files) {
      await uploadSingleFile(f);
    }
  };

  const bindFileInput = (input: HTMLInputElement | null) => {
    input?.addEventListener("change", () => {
      if (input.files?.length) {
        enqueueFiles(input.files);
        input.value = "";
      }
    });
  };

  if (browseBtn && fileInput) {
    browseBtn.addEventListener("click", () => {
      if (sourceMenuEl) {
        setSourceMenuOpen(sourceMenuEl.hidden);
      } else {
        fileInput.click();
      }
    });

    for (const btn of sourceButtons) {
      btn.addEventListener("click", () => {
        const source = btn.getAttribute("data-pick-source");
        setSourceMenuOpen(false);
        if (source === "gallery") {
          galleryInput?.click();
        } else {
          fileInput.click();
        }
      });
    }

    dropzoneEl?.addEventListener("click", (e) => {
      if ((e.target as HTMLElement)?.closest("button, input, [data-picker]")) return;
      if (sourceMenuEl) {
        setSourceMenuOpen(true);
      } else {
        fileInput.click();
      }
    });

    document.addEventListener("click", (e) => {
      if ((e.target as HTMLElement)?.closest("[data-picker], [data-dropzone]")) return;
      setSourceMenuOpen(false);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") setSourceMenuOpen(false, true);
    });

    bindFileInput(fileInput);
    bindFileInput(galleryInput);
  }

  if (stageEl) {
    let dragDepth = 0;
    window.addEventListener("dragenter", (e) => {
      e.preventDefault();
      dragDepth++;
      stageEl.classList.add("is-dragover");
    });
    window.addEventListener("dragover", (e) => {
      e.preventDefault();
    });
    window.addEventListener("dragleave", () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) stageEl.classList.remove("is-dragover");
    });
    window.addEventListener("drop", (e) => {
      e.preventDefault();
      dragDepth = 0;
      stageEl.classList.remove("is-dragover");
      if (e.dataTransfer?.files?.length) {
        enqueueFiles(e.dataTransfer.files);
      }
    });
  }

  window.addEventListener("paste", (e) => {
    const items = e.clipboardData?.files;
    if (items && items.length > 0) {
      enqueueFiles(items);
    }
  });

  window.setInterval(() => {
    const badges = document.querySelectorAll<HTMLElement>("[data-expiry-badge]");
    let needsPrune = false;
    badges.forEach((b) => {
      const exp = Number(b.getAttribute("data-expiry-badge") || 0);
      if (exp > 0) {
        const label = formatRemaining(exp);
        b.textContent = label;
        if (label === "Kedaluwarsa") needsPrune = true;
      }
    });
    if (needsPrune) {
      renderVault();
      refreshStats();
    }
  }, 1000);

  renderVault();
  refreshStats();
}
