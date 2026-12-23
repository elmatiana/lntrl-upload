import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type Lenis from "lenis";

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? `0${s}` : s}`;
}

export function initContactAndExtras(
  lenis: Lenis | null,
  coarse: boolean,
  reduced = false
): () => void {
  const cleanups: Array<() => void> = [];

  // 1. Smooth anchor navigation via Lenis
  const anchors = gsap.utils.toArray<HTMLAnchorElement>('a[href^="#"]');
  for (const link of anchors) {
    const onClick = (e: MouseEvent) => {
      const href = link.getAttribute("href");
      if (!href || href === "#") return;
      const target = document.querySelector<HTMLElement>(href);
      if (!target) return;
      e.preventDefault();
      if (lenis) {
        lenis.scrollTo(target, { duration: 1.5 });
      } else {
        target.scrollIntoView({ behavior: "smooth" });
      }
    };
    link.addEventListener("click", onClick);
    cleanups.push(() => link.removeEventListener("click", onClick));
  }

  // 2. Cyber-Vinyl Turntable + Live Synced Lyrics Stage
  const stage = document.querySelector<HTMLElement>("[data-vinyl-stage]");
  const disc = document.querySelector<HTMLElement>("[data-vinyl-disc]");
  const coverImg = document.querySelector<HTMLImageElement>("[data-vinyl-cover]");
  const activeIdxEl = document.querySelector<HTMLElement>("[data-playlist-active-idx]");
  const activeTitleEl = document.querySelector<HTMLElement>("[data-playlist-active-title]");
  const activeArtistEl = document.querySelector<HTMLElement>("[data-playlist-active-artist]");
  const stateTextEl = document.querySelector<HTMLElement>("[data-turntable-state]");
  const playBtn = document.querySelector<HTMLButtonElement>("[data-audio-toggle]");
  const playIcon = document.querySelector<HTMLElement>("[data-play-icon]");
  const nextBtn = document.querySelector<HTMLButtonElement>("[data-audio-next]");
  const seekInput = document.querySelector<HTMLInputElement>("[data-audio-seek]");
  const curTimeEl = document.querySelector<HTMLElement>("[data-audio-current]");
  const durTimeEl = document.querySelector<HTMLElement>("[data-audio-duration]");
  const spotifyLink = document.querySelector<HTMLAnchorElement>("[data-spotify-link]");
  const audio = document.querySelector<HTMLAudioElement>("[data-audio-player]");
  const lyricsViewport = document.querySelector<HTMLElement>("[data-lyrics-viewport]");
  const lyricsTrack = document.querySelector<HTMLElement>("[data-lyrics-track]");
  const trackBtns = gsap.utils.toArray<HTMLButtonElement>("[data-track-btn]");

  if (stage && disc && audio && trackBtns.length > 0) {
    let isPlaying = false;
    let currentTrackIdx = 0;
    let discAngle = 0;
    let spinSpeed = 0;
    let vinylTicking = false;
    const setDiscRot = gsap.quickSetter(disc, "rotation", "deg");

    // On-demand inertial vinyl platter rotation (0% CPU while paused and coasted down)
    const tickVinyl = () => {
      const targetSpeed = isPlaying ? 0.65 : 0;
      spinSpeed += (targetSpeed - spinSpeed) * 0.06;
      if (spinSpeed > 0.002) {
        discAngle = (discAngle + spinSpeed) % 360;
        setDiscRot(discAngle);
      } else if (!isPlaying) {
        spinSpeed = 0;
        vinylTicking = false;
        gsap.ticker.remove(tickVinyl);
      }
    };
    const ensureVinylTick = () => {
      if (vinylTicking) return;
      vinylTicking = true;
      gsap.ticker.add(tickVinyl);
    };
    cleanups.push(() => {
      if (vinylTicking) {
        vinylTicking = false;
        gsap.ticker.remove(tickVinyl);
      }
    });

    // Synced Lyrics Binding (single delegated click listener — zero listener churn)
    let lyricButtons = gsap.utils.toArray<HTMLButtonElement>("[data-lyric-line]");
    let activeLyricIdx = 0;
    let pendingSeekTime: number | null = null;

    const handlePlayError = (err: unknown) => {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setPlayStateUI(false, "CLICK SPOTIFY ↗");
    };

    const onLyricClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const lbtn = target?.closest<HTMLButtonElement>("[data-lyric-line]");
      if (!lbtn) return;
      const t = Number(lbtn.getAttribute("data-lyric-time") ?? 0);
      if (audio.readyState >= 1) {
        const maxT = Number.isFinite(audio.duration) ? Math.max(0, audio.duration - 0.1) : t;
        audio.currentTime = Math.min(t, maxT);
        pendingSeekTime = null;
      } else {
        pendingSeekTime = t;
      }
      if (audio.paused) {
        setPlayStateUI(true, "LOADING STREAM...");
        audio.play().catch(handlePlayError);
      }
    };
    if (lyricsTrack) {
      lyricsTrack.addEventListener("click", onLyricClick);
      cleanups.push(() => lyricsTrack.removeEventListener("click", onLyricClick));
    }

    const refreshLyricButtons = () => {
      lyricButtons = gsap.utils.toArray<HTMLButtonElement>("[data-lyric-line]");
    };

    const syncLyricsToTime = (sec: number) => {
      if (!lyricButtons.length) return;
      let idx = 0;
      for (let i = 0; i < lyricButtons.length; i++) {
        const lineTime = Number(lyricButtons[i].getAttribute("data-lyric-time") ?? 0);
        if (sec + 0.25 >= lineTime) {
          idx = i;
        } else {
          break;
        }
      }
      if (idx !== activeLyricIdx) {
        activeLyricIdx = idx;
        lyricButtons.forEach((b, bi) => b.classList.toggle("is-active", bi === idx));
        const activeLine = lyricButtons[idx];
        if (activeLine && lyricsViewport) {
          const targetScroll =
            activeLine.offsetTop - lyricsViewport.clientHeight * 0.5 + activeLine.clientHeight * 0.5;
          lyricsViewport.scrollTo({ top: Math.max(0, targetScroll), behavior: "smooth" });
        }
      }
    };

    const setPlayStateUI = (playing: boolean, statusLabel?: string) => {
      isPlaying = playing;
      if (playing) ensureVinylTick();
      stage.classList.toggle("is-playing", playing);
      if (playIcon) playIcon.textContent = playing ? "❚❚ PAUSE" : "▶ PLAY";
      if (stateTextEl) {
        stateTextEl.textContent = statusLabel ?? (playing ? "SPINNING // 33 RPM" : "PAUSED // READY");
      }
    };

    const onPlay = () => setPlayStateUI(true);
    const onPause = () => setPlayStateUI(false);
    const onWaiting = () => setPlayStateUI(true, "BUFFERING STREAM...");
    const onPlaying = () => setPlayStateUI(true, "SPINNING // 33 RPM");
    const onTimeUpdate = () => {
      const cur = audio.currentTime || 0;
      if (seekInput) seekInput.value = String(cur);
      if (curTimeEl) curTimeEl.textContent = formatClock(cur);
      syncLyricsToTime(cur);
    };
    const onLoadedMeta = () => {
      if (audio.duration && Number.isFinite(audio.duration)) {
        if (seekInput) seekInput.max = String(audio.duration);
        if (durTimeEl) durTimeEl.textContent = formatClock(audio.duration);
        if (pendingSeekTime !== null) {
          audio.currentTime = Math.min(pendingSeekTime, Math.max(0, audio.duration - 0.1));
          pendingSeekTime = null;
        }
      }
    };
    const onError = () => {
      pendingSeekTime = null;
      setPlayStateUI(false, "CLICK SPOTIFY ↗");
    };

    const selectTrackByIndex = (nextIdx: number, autoPlay = false) => {
      const btn = trackBtns[nextIdx];
      if (!btn) return;
      currentTrackIdx = nextIdx;

      const idxStr = btn.getAttribute("data-track-idx") ?? "01";
      const trackId = btn.getAttribute("data-track-id") ?? "";
      const title = btn.getAttribute("data-track-title") ?? "";
      const artist = btn.getAttribute("data-track-artist") ?? "";
      const cover = btn.getAttribute("data-track-cover") ?? "";
      const duration = Number(btn.getAttribute("data-track-duration") ?? 160);
      const rawLyrics = btn.getAttribute("data-track-lyrics") ?? "[]";

      trackBtns.forEach((b, bi) => {
        const active = bi === nextIdx;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });

      // Vinyl Disc Sleeve Swap Animation
      gsap.fromTo(
        disc,
        { xPercent: -35, scale: 0.82, opacity: 0.3 },
        { xPercent: 0, scale: 1, opacity: 1, duration: 0.65, ease: "back.out(1.5)", overwrite: "auto" }
      );

      if (coverImg && cover) coverImg.src = cover;
      if (activeIdxEl) activeIdxEl.textContent = idxStr;
      if (activeTitleEl) {
        activeTitleEl.textContent = title;
        gsap.fromTo(
          activeTitleEl,
          { y: 12, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.32, ease: "power2.out", overwrite: true }
        );
      }
      if (activeArtistEl) activeArtistEl.textContent = artist;
      if (seekInput) {
        seekInput.max = String(duration);
        seekInput.value = "0";
      }
      if (curTimeEl) curTimeEl.textContent = "0:00";
      if (durTimeEl) durTimeEl.textContent = formatClock(duration);
      if (spotifyLink && trackId) {
        spotifyLink.href = `https://open.spotify.com/track/${trackId}`;
      }

      // Rebuild synced lyrics DOM
      if (lyricsTrack) {
        try {
          const parsed: Array<{ time: number; text: string }> = JSON.parse(rawLyrics);
          lyricsTrack.innerHTML = "";
          parsed.forEach((line, li) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = `lyric-line ${li === 0 ? "is-active" : ""}`;
            b.setAttribute("data-lyric-line", "");
            b.setAttribute("data-lyric-time", String(line.time));
            b.textContent = line.text;
            lyricsTrack.appendChild(b);
          });
          activeLyricIdx = 0;
          if (lyricsViewport) lyricsViewport.scrollTo({ top: 0 });
          refreshLyricButtons();
        } catch {
          // keep existing
        }
      }

      if (trackId) {
        pendingSeekTime = null;
        audio.src = `/api/stream/${trackId}`;
        audio.load();
        if (autoPlay) {
          setPlayStateUI(true, "LOADING STREAM...");
          audio.play().catch(handlePlayError);
        } else {
          setPlayStateUI(false);
        }
      }
    };

    const onEnded = () => {
      const next = (currentTrackIdx + 1) % trackBtns.length;
      selectTrackByIndex(next, true);
    };

    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMeta);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    cleanups.push(() => {
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMeta);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    });

    if (playBtn) {
      const onToggle = () => {
        if (audio.paused) {
          setPlayStateUI(true, "LOADING STREAM...");
          audio.play().catch(handlePlayError);
        } else {
          audio.pause();
        }
      };
      playBtn.addEventListener("click", onToggle);
      cleanups.push(() => playBtn.removeEventListener("click", onToggle));
    }

    if (nextBtn) {
      const onNext = () => {
        const next = (currentTrackIdx + 1) % trackBtns.length;
        selectTrackByIndex(next, isPlaying);
      };
      nextBtn.addEventListener("click", onNext);
      cleanups.push(() => nextBtn.removeEventListener("click", onNext));
    }

    if (seekInput) {
      const onSeek = () => {
        const val = Number(seekInput.value);
        audio.currentTime = val;
        syncLyricsToTime(val);
      };
      seekInput.addEventListener("input", onSeek);
      cleanups.push(() => seekInput.removeEventListener("input", onSeek));
    }

    trackBtns.forEach((btn, idx) => {
      const onClick = () => selectTrackByIndex(idx, true);
      btn.addEventListener("click", onClick);
      cleanups.push(() => btn.removeEventListener("click", onClick));
    });
  }

  // 3. Contact Stage: Ivory Letter → 4-Step Origami Paper Plane
  let selectedTarget: "whatsapp" | "email" = "whatsapp";
  const stampBtn = document.querySelector<HTMLButtonElement>("[data-letter-stamp]");
  const targetLabel = document.querySelector<HTMLElement>("[data-letter-target]");
  const letterForm = document.querySelector<HTMLFormElement>("[data-letter-form]");
  const nameInput = document.querySelector<HTMLInputElement>("[data-letter-name]");
  const msgInput = document.querySelector<HTMLTextAreaElement>("[data-letter-msg]");
  const launchBtn = document.querySelector<HTMLButtonElement>("[data-letter-launch]");
  const statusEl = document.querySelector<HTMLElement>("[data-letter-status]");
  const foldWrap = document.querySelector<HTMLElement>("[data-letter-fold]");
  const inkGroup = foldWrap?.querySelector<SVGGElement>("[data-ink]");
  const windGroup = foldWrap?.querySelector<SVGGElement>("[data-plane-wind]");
  const creaseLine = foldWrap?.querySelector<SVGLineElement>("[data-crease]");
  const bodyL = foldWrap?.querySelector<SVGPolygonElement>('[data-facet="bodyL"]');
  const bodyR = foldWrap?.querySelector<SVGPolygonElement>('[data-facet="bodyR"]');
  const flapL = foldWrap?.querySelector<SVGPolygonElement>('[data-facet="flapL"]');
  const flapR = foldWrap?.querySelector<SVGPolygonElement>('[data-facet="flapR"]');

  if (stampBtn && targetLabel) {
    const onStamp = () => {
      selectedTarget = selectedTarget === "whatsapp" ? "email" : "whatsapp";
      targetLabel.textContent = selectedTarget === "whatsapp" ? "WHATSAPP" : "EMAIL";
      gsap.fromTo(
        stampBtn,
        { scale: 0.88, rotation: -4 },
        { scale: 1, rotation: 5, duration: 0.28, ease: "back.out(2)", overwrite: true }
      );
    };
    stampBtn.addEventListener("click", onStamp);
    cleanups.push(() => stampBtn.removeEventListener("click", onStamp));
  }

  const renderHandwritingStrokes = (text: string) => {
    if (!inkGroup) return;
    inkGroup.innerHTML = "";
    const raw = text.trim() || "Halo lntrl! Ayo ngobrol / kolaborasi.";
    const chunks = raw.split(/\n+/).flatMap((line) => line.match(/.{1,28}/g) ?? [line]).slice(0, 7);
    const ns = "http://www.w3.org/2000/svg";

    chunks.forEach((chunk, i) => {
      const y = 132 + i * 30;
      const ratio = Math.min(1, Math.max(0.28, chunk.length / 28));
      const x2 = Math.round(48 + ratio * 212);
      const midX = Math.round((48 + x2) * 0.5);
      const waveY = y + (i % 2 === 0 ? -2 : 2);
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", `M 48 ${y} Q ${midX} ${waveY} ${x2} ${y}`);
      inkGroup.appendChild(path);
    });
  };

  let isFolding = false;
  if (letterForm && msgInput) {
    const onSubmit = (e: Event) => {
      e.preventDefault();
      if (isFolding) return;

      const sender = (nameInput?.value ?? "").trim();
      const body = msgInput.value.trim();
      const greeting = sender ? `Halo lntrl, saya ${sender}!` : "Halo lntrl!";
      const finalMsg = body ? `${greeting}\n\n${body}` : `${greeting} Mau diskusi project / kolaborasi nih.`;

      const targetUrl =
        selectedTarget === "whatsapp"
          ? `https://wa.me/6285900370695?text=${encodeURIComponent(finalMsg)}`
          : `mailto:aureels@lntrl.dev?subject=${encodeURIComponent(
              sender ? `Surat dari ${sender}` : "Project / Collaboration"
            )}&body=${encodeURIComponent(finalMsg)}`;

      const destName = selectedTarget === "whatsapp" ? "WhatsApp" : "Email";

      // Reduced-motion or missing rig: open immediately
      if (reduced || !foldWrap || !bodyL || !bodyR || !flapL || !flapR) {
        window.open(targetUrl, "_blank", "noopener,noreferrer");
        return;
      }

      isFolding = true;
      foldWrap.classList.add("is-folding");
      if (launchBtn) launchBtn.disabled = true;
      if (statusEl) statusEl.textContent = "";

      renderHandwritingStrokes(body);

      // Reset rig to exact flat ivory sheet overlapping the letter
      gsap.set(foldWrap, { x: 0, y: 0, scale: 1, rotation: -1.2, opacity: 1 });
      bodyL.setAttribute("points", "150 0 0 150 0 400 150 400");
      bodyR.setAttribute("points", "150 0 300 150 300 400 150 400");
      flapL.setAttribute("points", "150 0 0 0 0 150 0 150");
      flapR.setAttribute("points", "150 0 300 0 300 150 300 150");
      bodyL.setAttribute("fill", "#fbf9f4");
      bodyR.setAttribute("fill", "#f7f3ec");
      flapL.setAttribute("fill", "#fbf9f4");
      flapR.setAttribute("fill", "#f7f3ec");
      if (inkGroup) gsap.set(inkGroup, { opacity: 0.75 });
      if (creaseLine) gsap.set(creaseLine, { opacity: 0.15 });
      if (windGroup) gsap.set(windGroup, { opacity: 0 });
      gsap.set(letterForm, { opacity: 0 });

      const tl = gsap.timeline({
        onComplete: () => {
          const opened = window.open(targetUrl, "_blank", "noopener,noreferrer");
          if (statusEl) {
            statusEl.innerHTML = opened
              ? `Pesawat mendarat di ${destName}! <a href="${targetUrl}" target="_blank" rel="noopener noreferrer">Buka ulang ↗</a>`
              : `Pesawat siap dikirim — <a href="${targetUrl}" target="_blank" rel="noopener noreferrer">Klik untuk buka ${destName} ↗</a>`;
          }
          if (nameInput) nameInput.value = "";
          msgInput.value = "";

          // Gently drop a fresh blank sheet onto the desk
          const restoreTl = gsap.timeline({
            onComplete: () => {
              isFolding = false;
              foldWrap.classList.remove("is-folding");
              if (launchBtn) launchBtn.disabled = false;
            },
          });
          restoreTl
            .set(foldWrap, { opacity: 0 }, "+=0.75")
            .fromTo(
              letterForm,
              { y: -36, rotation: -4, opacity: 0 },
              { y: 0, rotation: -1.2, opacity: 1, duration: 0.55, ease: "power3.out" }
            );
        },
      });

      // Stage 1: Fold top-left and top-right corners down to the center spine
      tl.to(
        flapL,
        { attr: { points: "150 0 150 150 150 150 0 150" }, duration: 0.44, ease: "power2.inOut" },
        0
      )
        .to(
          flapR,
          { attr: { points: "150 0 150 150 150 150 300 150" }, duration: 0.44, ease: "power2.inOut" },
          0
        )
        .set(flapL, { attr: { fill: "#ece6d9" } }, 0.22)
        .set(flapR, { attr: { fill: "#e3ddd0" } }, 0.22);

      if (creaseLine) {
        tl.to(creaseLine, { opacity: 0.85, duration: 0.3 }, 0.15);
      }

      // Stage 2: Fold sheet in half along the center spine (handwriting tucks inside)
      tl.addLabel("spine", 0.48);
      if (inkGroup) {
        tl.to(inkGroup, { opacity: 0, duration: 0.24 }, "spine");
      }
      tl.to(
        bodyL,
        { attr: { points: "150 0 124 166 130 392 150 382" }, duration: 0.38, ease: "power2.inOut" },
        "spine"
      )
        .to(
          bodyR,
          { attr: { points: "150 0 176 166 170 392 150 382" }, duration: 0.38, ease: "power2.inOut" },
          "spine"
        )
        .to(
          flapL,
          { attr: { points: "150 0 150 158 150 158 124 166" }, duration: 0.38, ease: "power2.inOut" },
          "spine"
        )
        .to(
          flapR,
          { attr: { points: "150 0 150 158 150 158 176 166" }, duration: 0.38, ease: "power2.inOut" },
          "spine"
        );

      // Stage 3: Fold both wings outward into a 3D paper plane + aim nose toward sky
      tl.addLabel("wings", 0.9);
      tl.set(flapL, { attr: { fill: "#ffffff" } }, "wings+=0.08")
        .set(flapR, { attr: { fill: "#f4efe4" } }, "wings+=0.08")
        .set(bodyL, { attr: { fill: "#e4ded0" } }, "wings+=0.08")
        .set(bodyR, { attr: { fill: "#d5cec0" } }, "wings+=0.08")
        .to(
          flapL,
          { attr: { points: "150 0 136 356 20 382 18 378" }, duration: 0.45, ease: "back.out(1.35)" },
          "wings"
        )
        .to(
          flapR,
          { attr: { points: "150 0 164 356 280 382 282 378" }, duration: 0.45, ease: "back.out(1.35)" },
          "wings"
        )
        .to(
          bodyL,
          { attr: { points: "150 0 136 356 150 394 150 394" }, duration: 0.42, ease: "power2.out" },
          "wings"
        )
        .to(
          bodyR,
          { attr: { points: "150 0 164 356 150 394 150 394" }, duration: 0.42, ease: "power2.out" },
          "wings"
        )
        .to(
          foldWrap,
          { rotation: 52, scale: 0.62, duration: 0.46, ease: "power2.inOut" },
          "wings"
        );

      // Stage 4: Pull back (wind-up) and launch off-screen!
      tl.addLabel("takeoff", 1.4);
      tl.to(
        foldWrap,
        { x: -28, y: 24, rotation: 46, scale: 0.58, duration: 0.22, ease: "power2.out" },
        "takeoff"
      );

      if (windGroup) {
        tl.to(windGroup, { opacity: 1, duration: 0.16 }, "takeoff+=0.18");
      }

      tl.to(
        foldWrap,
        {
          x: () => Math.max(window.innerWidth * 0.72, 520),
          y: () => -Math.max(window.innerHeight * 0.72, 480),
          rotation: 60,
          scale: 0.26,
          opacity: 0,
          duration: 0.68,
          ease: "power3.in",
        },
        "takeoff+=0.22"
      );
    };

    letterForm.addEventListener("submit", onSubmit);
    cleanups.push(() => letterForm.removeEventListener("submit", onSubmit));
  }

  const copyBtns = gsap.utils.toArray<HTMLButtonElement>("[data-copy-value]");
  for (const btn of copyBtns) {
    const onCopy = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const val = btn.getAttribute("data-copy-value") ?? "";
      if (!val || !navigator.clipboard) return;
      navigator.clipboard
        .writeText(val)
        .then(() => {
          btn.classList.add("is-copied");
          btn.textContent = "COPIED ✓";
          window.setTimeout(() => {
            btn.classList.remove("is-copied");
            btn.textContent = "COPY";
          }, 1600);
        })
        .catch(() => {});
    };
    btn.addEventListener("click", onCopy);
    cleanups.push(() => btn.removeEventListener("click", onCopy));
  }

  const contactStage = document.querySelector<HTMLElement>("[data-contact-stage]");
  const contactCards = gsap.utils.toArray<HTMLElement>("[data-contact-card]");
  if (contactStage && contactCards.length > 0 && !reduced) {
    const tween = gsap.fromTo(
      contactCards,
      { y: 20, opacity: 0 },
      {
        y: 0,
        opacity: 1,
        stagger: 0.1,
        duration: 0.55,
        ease: "power3.out",
        scrollTrigger: {
          trigger: contactStage,
          start: "top 85%",
          once: true,
        },
      }
    );
    cleanups.push(() => tween.kill());
  }

  // 4. Chibi Mascot Peek (Easter egg after idle)
  const mascot = document.querySelector<HTMLElement>(".mascot-peek");
  if (mascot && !coarse) {
    let idleTimer: number | undefined;
    let isPeeking = false;

    const retreat = () => {
      if (!isPeeking) return;
      isPeeking = false;
      gsap.to(mascot, { y: "100%", duration: 0.4, ease: "power2.in", overwrite: "auto" });
    };

    const resetIdle = () => {
      if (idleTimer !== undefined) window.clearTimeout(idleTimer);
      retreat();
      idleTimer = window.setTimeout(() => {
        isPeeking = true;
        gsap.to(mascot, { y: "30%", duration: 0.8, ease: "back.out(1.7)", overwrite: "auto" });
      }, 9000);
    };

    gsap.set(mascot, { y: "100%" });
    resetIdle();

    window.addEventListener("pointermove", resetIdle, { passive: true });
    window.addEventListener("scroll", resetIdle, { passive: true });
    window.addEventListener("keydown", resetIdle, { passive: true });

    cleanups.push(() => {
      if (idleTimer !== undefined) window.clearTimeout(idleTimer);
      window.removeEventListener("pointermove", resetIdle);
      window.removeEventListener("scroll", resetIdle);
      window.removeEventListener("keydown", resetIdle);
    });
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}
