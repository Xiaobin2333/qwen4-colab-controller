"use strict";

let csrfToken = "";
let isAdminAuthenticated = false;
let currentView = "public";
let configDirty = false;
let presetsCache = [];
let gpuProfilesCache = {};
let h3ComponentsCache = null;
let fallbackChainState = [];
let revealedKey = "";
let pollTimer = null;
let pubPollTimer = null;
let activeLogTab = "runtime";
let latestRuntimeState = "STOPPED";
let activeRuntimeEngine = "";
let latestIdleAutoStopEnabled = true;
let latestMediaSlot = null;
let latestMediaState = "STOPPED";
let latestMediaIdleAutoStopEnabled = true;
let latestLlmSessionName = "";
let latestMediaSessionName = "";
let mediaSlotEnabledState = true;
let clearCfTokenPending = false;
let clearDriveTokenPending = false;
let hfTokenConfigured = false;
let h3VideoPollTimer = null;
let h3VideoAbortPoll = false;
let h3ImagePollTimer = null;
let h3ImageAbortPoll = false;

const DEFAULT_H3_COMPONENTS = {
  te_files: [
    {
      file: "Sakura-MiniMax-H3-TextEncoder-Uncensored-Q8_0-25.60GiB.gguf",
      label: "Sakura 去审查 Qwen3-VL-32B Q8_0 (25.60 GiB · G4 96G 无损)",
      hf_repo: "webmp3/Sakura-MiniMax-H3-Uncensored-GGUF",
    },
    {
      file: "Sakura-MiniMax-H3-TextEncoder-Uncensored-Q6_K-20.13GiB.gguf",
      label: "Sakura 去审查 Qwen3-VL-32B Q6_K (20.13 GiB · H100 / A100 80G 推荐)",
      hf_repo: "webmp3/Sakura-MiniMax-H3-Uncensored-GGUF",
    },
    {
      file: "Sakura-MiniMax-H3-TextEncoder-Uncensored-Q4_K_M-14.05GiB.gguf",
      label: "Sakura 去审查 Qwen3-VL-32B Q4_K_M (14.05 GiB · A100 40G / L4 / T4 推荐)",
      hf_repo: "webmp3/Sakura-MiniMax-H3-Uncensored-GGUF",
    },
  ],
  video_files: [
    {
      file: "minimax_h3_fl2va_pruned-Q8_0.gguf",
      label: "H3 有声视频 FL2VA Q8_0 (19.97 GiB · 96G G4 极致画质)",
      hf_repo: "unsloth/MiniMax-H3-GGUF",
    },
    {
      file: "minimax_h3_fl2va_pruned-Q6_K.gguf",
      label: "H3 有声视频 FL2VA Q6_K (15.45 GiB · 80G H100 / A100 最优)",
      hf_repo: "unsloth/MiniMax-H3-GGUF",
    },
    {
      file: "minimax_h3_fl2va_pruned-Q4_K.gguf",
      label: "H3 有声视频 FL2VA Q4_K (10.64 GiB · 40G / 24G L4 均衡推荐)",
      hf_repo: "unsloth/MiniMax-H3-GGUF",
    },
    {
      file: "minimax_h3_fl2va_pruned-UD-Q2_K_XL.gguf",
      label: "H3 有声视频 FL2VA UD-Q2_K_XL (7.51 GiB · T4 16G 保底)",
      hf_repo: "unsloth/MiniMax-H3-GGUF",
    },
  ],
  image_files: [
    {
      file: "minimax_h3_image_pruned-Q8_0.gguf",
      label: "H3-Image 图像+编辑 Q8_0 (20.51 GiB · G4 96G 无损)",
      hf_repo: "unsloth/MiniMax-H3-Image-GGUF",
    },
    {
      file: "minimax_h3_image_pruned-UD-Q6_K_XL.gguf",
      label: "H3-Image 图像+编辑 UD-Q6_K_XL (16.43 GiB · H100 / A100 80G 最优)",
      hf_repo: "unsloth/MiniMax-H3-Image-GGUF",
    },
    {
      file: "minimax_h3_image_pruned-UD-Q4_K_XL.gguf",
      label: "H3-Image 图像+编辑 UD-Q4_K_XL (11.89 GiB · A100 40G / L4 均衡推荐)",
      hf_repo: "unsloth/MiniMax-H3-Image-GGUF",
    },
    {
      file: "minimax_h3_image_pruned-UD-Q2_K_XL.gguf",
      label: "H3-Image 图像+编辑 UD-Q2_K_XL (7.80 GiB · T4 16G 轻量版)",
      hf_repo: "unsloth/MiniMax-H3-Image-GGUF",
    },
  ],
};

const H3_MODE_OPTIONS = [
  { v: "both", t: "音视频 + 图像全能" },
  { v: "video", t: "仅 MiniMax-H3 有声视频" },
  { v: "image", t: "仅 H3-Image 图像/编辑" },
];

const GPU_OPTIONS = [
  { value: "G4", label: "G4 (96GB)" },
  { value: "H100", label: "H100 (80GB)" },
  { value: "A100_80G", label: "A100 80G" },
  { value: "A100_40G", label: "A100 40G" },
  { value: "L4", label: "L4 (24GB)" },
  { value: "T4", label: "T4 (16GB)" },
];

const OPTIMAL_GGUF_OPTIONS = [
  {
    value: "Q6_K/Qwen4-35B-A3B-abliterated-Q6_K-00001-of-00002.gguf",
    label: "Q6_K (47.8G · A100 80G 最优 + 无损 f16 KV)",
    shortLabel: "Q6_K (80G 最优·无损KV)",
    repo: "Quat3rnion/Qwen4-35B-A3B-abliterated-GGUF",
  },
  {
    value: "Qwen4-35B-A3B-abliterated-Mix-33G.gguf",
    label: "Orca Mix-33G (30.8G · A100 40G 最优)",
    shortLabel: "Mix-33G (40G 最优·需Token)",
    repo: "orcarouter/Qwen4-35B-A3B-abliterated-GGUF",
  },
  {
    value: "Qwen4-35B-A3B-abliterated-Mix-31G.gguf",
    label: "Orca Mix-31G (28.8G · L4 24G 最优)",
    shortLabel: "Mix-31G (24G 最优·需Token)",
    repo: "orcarouter/Qwen4-35B-A3B-abliterated-GGUF",
  },
  {
    value: "Qwen4-35B-A3B-abliterated-IQ4_NL.gguf",
    label: "IQ4_NL (29.9G · T4 16G / 免 Token 保底)",
    shortLabel: "IQ4_NL (16G 保底·免Token)",
    repo: "Quat3rnion/Qwen4-35B-A3B-abliterated-GGUF",
  },
];

function hasHfTokenAvailable() {
  const inputEl = $("cfgHfToken");
  return hfTokenConfigured || !!(inputEl && inputEl.value.trim());
}

function populateGgufSelect(selEl, currentVal, useShort = false) {
  if (!selEl) return;
  selEl.replaceChildren();
  OPTIMAL_GGUF_OPTIONS.forEach((opt) => {
    const o = document.createElement("option");
    o.value = opt.value;
    o.textContent = useShort ? opt.shortLabel : opt.label;
    selEl.appendChild(o);
  });
  if (currentVal && !OPTIMAL_GGUF_OPTIONS.some((x) => x.value === currentVal)) {
    const custom = document.createElement("option");
    custom.value = currentVal;
    custom.textContent = `${currentVal.split("/").pop()} (当前自定义)`;
    selEl.appendChild(custom);
  }
  if (currentVal) {
    selEl.value = currentVal;
  }
}

function getH3ComponentList(groupKey) {
  const src = h3ComponentsCache || DEFAULT_H3_COMPONENTS;
  return Array.isArray(src[groupKey]) && src[groupKey].length
    ? src[groupKey]
    : (DEFAULT_H3_COMPONENTS[groupKey] || []);
}

function populateH3Select(selEl, groupKey, currentVal) {
  if (!selEl) return;
  const items = getH3ComponentList(groupKey);
  selEl.replaceChildren();
  items.forEach((item) => {
    const o = document.createElement("option");
    o.value = item.file;
    o.textContent = item.label || item.file;
    o.dataset.repo = item.hf_repo || "";
    selEl.appendChild(o);
  });
  if (currentVal && !items.some((x) => x.file === currentVal)) {
    const custom = document.createElement("option");
    custom.value = currentVal;
    custom.textContent = `${currentVal.split("/").pop()} (当前自定义)`;
    selEl.appendChild(custom);
  }
  if (currentVal) {
    selEl.value = currentVal;
  }
}

function resolveH3Repo(groupKey, fileVal, fallbackRepo) {
  const items = getH3ComponentList(groupKey);
  const found = items.find((x) => x.file === fileVal);
  return (found && found.hf_repo) || fallbackRepo;
}

function stopH3VideoPolling() {
  h3VideoAbortPoll = true;
  if (h3VideoPollTimer) {
    clearInterval(h3VideoPollTimer);
    h3VideoPollTimer = null;
  }
  const btnCancel = $("btnH3CancelVideo");
  if (btnCancel) btnCancel.classList.add("hidden");
  const btnGen = $("btnH3GenVideo");
  if (btnGen) {
    btnGen.disabled = false;
    btnGen.textContent = "🎬 生成有声视频";
  }
}

function stopH3ImagePolling() {
  h3ImageAbortPoll = true;
  if (h3ImagePollTimer) {
    clearInterval(h3ImagePollTimer);
    h3ImagePollTimer = null;
  }
  const btnCancel = $("btnH3CancelImage");
  if (btnCancel) btnCancel.classList.add("hidden");
  const btnGen = $("btnH3GenImage");
  if (btnGen) {
    btnGen.disabled = false;
    btnGen.textContent = "🖼️ 生成 / 编辑图像";
  }
}

function updateH3StudioVisibility(selectedEngine = null) {
  const card = $("h3StudioCard");
  if (!card) return;
  const cfgEng = selectedEngine || ($("cfgEngine") ? $("cfgEngine").value : "");
  const mediaOn = ($("cfgMediaSlotEnabled") ? $("cfgMediaSlotEnabled").checked : mediaSlotEnabledState)
    || (latestMediaState && latestMediaState !== "STOPPED");
  const show = activeRuntimeEngine === "sd_cpp_h3" || cfgEng === "sd_cpp_h3" || mediaOn;
  card.classList.toggle("hidden", !show);
  if (!show) {
    stopH3VideoPolling();
    stopH3ImagePolling();
  }
}

function $(id) {
  return document.getElementById(id);
}

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 2500);
}

function fmtSeconds(sec) {
  if (sec === null || sec === undefined) return "--:--";
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${String(m % 60).padStart(2, "0")}m`;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function compactGpuName(rawName, vramGb, gpuType) {
  let shortName = String(rawName || "").trim();
  if (!shortName) return gpuType || "-";
  shortName = shortName
    .replace(/^NVIDIA\s+/i, "")
    .replace(/\s+Server Edition$/i, "")
    .replace(/\s+PCIe$/i, "")
    .replace(/-SXM\d*-\d+GB$/i, "")
    .replace(/\s+\d+GB$/i, "")
    .trim();
  if (vramGb === null || vramGb === undefined) {
    return shortName;
  }
  const v = Number(vramGb);
  const vramDisp = Number.isFinite(v) && v > 0
    ? (Math.abs(v - Math.round(v)) < 0.45 ? String(Math.round(v)) : String(Number(v.toFixed(1))))
    : "";
  const prefix = gpuType && !shortName.toUpperCase().includes(String(gpuType).toUpperCase())
    ? `${gpuType} · `
    : "";
  const vramSuffix = vramDisp ? ` (${vramDisp}G)` : "";
  let full = `${prefix}${shortName}${vramSuffix}`;
  if (full.length > 26) {
    const trimmed = shortName.replace(/\s+Blackwell$/i, "").trim();
    full = `${prefix}${trimmed}${vramSuffix}`;
  }
  return full;
}

function renderMetaSegments(el, segments) {
  if (!el) return;
  const items = (segments || []).map((s) => String(s || "").trim()).filter(Boolean);
  el.replaceChildren();
  if (!items.length) return;
  items.forEach((seg, idx) => {
    if (idx > 0) {
      const sep = document.createElement("span");
      sep.className = "meta-sep";
      sep.textContent = "·";
      el.appendChild(sep);
    }
    const span = document.createElement("span");
    span.className = "meta-seg";
    span.textContent = seg;
    el.appendChild(span);
  });
}

async function apiFetch(url, options = {}) {
  const headers = Object.assign({}, options.headers || {});
  if (options.method && options.method !== "GET" && csrfToken) {
    headers["X-CSRF-Token"] = csrfToken;
  }
  const res = await fetch(url, Object.assign({}, options, { headers }));
  if (res.status === 401 && !url.startsWith("/api/auth/login")) {
    showLoginView();
    throw new Error("未登录或会话已过期");
  }
  return res;
}

function clearSensitiveUiState() {
  revealedKey = "";
  const epKeyEl = $("epApiKey");
  if (epKeyEl && epKeyEl.textContent && epKeyEl.textContent.startsWith("sk-") && !epKeyEl.textContent.includes("...")) {
    epKeyEl.textContent = "已隐藏（切回后可重新点击显示）";
  }
  const btnRev = $("btnRevealKey");
  if (btnRev) btnRev.textContent = "显示";
  const banner = $("newSubkeyReveal");
  if (banner) {
    banner.textContent = "";
    banner.classList.add("hidden");
  }
  stopH3VideoPolling();
  stopH3ImagePolling();
}

function stopAllPollers() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (pubPollTimer) {
    clearInterval(pubPollTimer);
    pubPollTimer = null;
  }
}

function showPublicView() {
  currentView = "public";
  stopAllPollers();
  $("loginView").classList.add("hidden");
  $("appView").classList.add("hidden");
  $("publicView").classList.remove("hidden");
  $("btnGoAdmin").textContent = isAdminAuthenticated ? "⚙️ 返回管理后台" : "🔐 管理员控制台";
  refreshPublicStatus();
  if (!document.hidden && !pubPollTimer) {
    pubPollTimer = setInterval(() => refreshPublicStatus(), 5000);
  }
}

function showLoginView() {
  currentView = "login";
  stopAllPollers();
  csrfToken = "";
  isAdminAuthenticated = false;
  clearSensitiveUiState();
  $("publicView").classList.add("hidden");
  $("appView").classList.add("hidden");
  $("loginView").classList.remove("hidden");
  const isLocal = ["127.0.0.1", "localhost", "::1"].includes(location.hostname);
  if (location.protocol === "http:" && !isLocal) {
    $("httpWarnBanner").classList.remove("hidden");
  } else {
    $("httpWarnBanner").classList.add("hidden");
  }
}

function showAppView(usingInitialPassword) {
  currentView = "app";
  isAdminAuthenticated = true;
  if (pubPollTimer) {
    clearInterval(pubPollTimer);
    pubPollTimer = null;
  }
  $("publicView").classList.add("hidden");
  $("loginView").classList.add("hidden");
  $("appView").classList.remove("hidden");
  $("initialPwBanner").classList.toggle("hidden", !usingInitialPassword);
  refreshAll(true);
  if (!document.hidden && !pollTimer) {
    pollTimer = setInterval(() => refreshAll(false), 3000);
  }
}

async function refreshPublicStatus() {
  try {
    const res = await fetch("/api/public/status");
    if (!res.ok) return;
    const d = await res.json();

    const rm = d.runtime_model || {};
    const engShort = d.engine === "vllm_fp8"
      ? "vLLM"
      : (d.engine === "sd_cpp_h3" ? "sd.cpp" : (d.engine === "llama_cpp_gguf" ? "llama.cpp" : ""));
    $("pubEngineBadge").textContent = (rm.quant_label && engShort)
      ? `${engShort} · ${rm.quant_label}`
      : (d.engine_label || d.engine || "LLM");
    $("pubStateText").textContent = d.state || "UNKNOWN";
    let dotCls = "dot";
    if (d.state === "RUNNING") dotCls = "dot dot-ok";
    else if (["PROVISIONING", "DEPLOYING", "STOPPING"].includes(d.state)) dotCls = "dot dot-warn";
    else if (d.state === "ERROR") dotCls = "dot dot-err";
    $("pubStateDot").className = dotCls;
    $("pubHeroDot").className = dotCls.replace("dot", "hero-dot");

    $("pubHeroTitle").textContent = d.status_label || d.state || "状态未知";
    $("pubHeroDesc").textContent = d.status_desc || "";
    $("pubModelId").textContent = d.model_id || "-";
    const specEl = $("pubRuntimeModelSpec");
    if (specEl) {
      if (d.gpu_allocated && rm.model_source) {
        const degTag = rm.engine_degraded ? " [保卡兼容]" : "";
        specEl.textContent = `${rm.quant_label || rm.quant_level || "-"} · ${rm.model_source}${degTag}`;
        specEl.title = specEl.textContent;
      } else if (d.state === "PROVISIONING") {
        specEl.textContent = "正在分配 GPU 算力，就绪后自动装载最优量化权重";
        specEl.title = "";
      } else {
        specEl.textContent = "当前待机（唤醒后自动装载最优量化权重）";
        specEl.title = "";
      }
    }

    const feat = d.features || {};
    const tags = [];
    if (d.engine === "sd_cpp_h3" || feat.h3_mode) {
      const m = feat.h3_mode || "both";
      const mText = m === "both" ? "Videos + Images" : (m === "video" ? "Audio+Video" : "Images & Edit");
      tags.push({ text: mText, on: true });
      tags.push({ text: "Sakura 去审查", on: true });
    } else {
      tags.push({ text: "Chat · Responses · Messages", on: true });
      if (d.context_size) {
        tags.push({ text: `${Math.round(d.context_size / 1024)}K 上下文`, on: true });
        tags.push({ text: feat.vision ? "多模态 Vision" : "纯文本", on: !!feat.vision });
        tags.push({ text: feat.mtp ? "MTP 加速" : "标准解码", on: !!feat.mtp });
      }
    }
    tags.push({ text: feat.auto_wake ? "按需唤醒" : "手动启停", on: !!feat.auto_wake });
    if (feat.auto_upgrade) {
      tags.push({ text: "无损升配", on: true });
    }
    const tagWrap = $("pubFeatureTags");
    tagWrap.replaceChildren();
    tags.forEach((t) => {
      const chip = document.createElement("span");
      chip.className = t.on ? "tag-chip on" : "tag-chip";
      chip.textContent = t.text;
      tagWrap.appendChild(chip);
    });

    const hw = d.hardware || {};
    const wk = d.workload || {};
    const perf = d.performance || {};
    const gpuEl = $("pubGpuName");
    gpuEl.textContent = compactGpuName(hw.gpu_name, null, null);
    gpuEl.title = hw.gpu_name || "";
    gpuEl.classList.toggle("highlight", d.state === "RUNNING");
    if (d.state === "RUNNING" && hw.vram_total_gb) {
      renderMetaSegments($("pubGpuMeta"), [`${hw.vram_total_gb} GiB VRAM`, `累计开机 ${wk.sessions_count || 0} 次`]);
    } else if (d.state === "PROVISIONING") {
      renderMetaSegments($("pubGpuMeta"), ["正在轮询可用 GPU 资源", `累计开机 ${wk.sessions_count || 0} 次`]);
    } else if (d.state === "DEPLOYING") {
      renderMetaSegments($("pubGpuMeta"), ["已分配算力，正在加载权重", `累计开机 ${wk.sessions_count || 0} 次`]);
    } else {
      renderMetaSegments($("pubGpuMeta"), ["按需动态分配 GPU", `累计开机 ${wk.sessions_count || 0} 次`]);
    }

    const tps = perf.avg_output_tps || perf.latest_output_tps;
    $("pubTps").textContent = tps ? `${tps} tok/s` : "-- tok/s";
    const ttftStr = perf.avg_ttft_ms ? `${perf.avg_ttft_ms}ms` : "--";
    const okRateStr = perf.success_rate_pct !== null && perf.success_rate_pct !== undefined ? `${perf.success_rate_pct}%` : "--";
    renderMetaSegments($("pubLatencyMeta"), [`平均 TTFT ${ttftStr}`, `成功率 ${okRateStr}`]);

    $("pubActiveReq").textContent = String(wk.active_requests ?? 0);
    const upText = d.state === "RUNNING" ? `在线 ${fmtSeconds(wk.uptime_seconds)}` : "待机/未开机";
    renderMetaSegments($("pubWorkloadMeta"), [`累计 ${wk.total_requests ?? 0} 次`, upText]);

    const hitStr = perf.overall_cache_hit_rate !== null && perf.overall_cache_hit_rate !== undefined ? `${perf.overall_cache_hit_rate}%` : "--%";
    $("pubCacheHit").textContent = hitStr;
    if (!wk.idle_auto_stop_enabled) {
      $("pubIdleInfo").textContent = d.state === "RUNNING" ? "常驻保活中（已关闭空闲休眠）" : "已关闭空闲休眠";
    } else if (d.state === "RUNNING") {
      $("pubIdleInfo").textContent = (wk.active_requests > 0)
        ? "推理请求处理中（自动续期）"
        : `空闲休眠倒计时 ${fmtSeconds(wk.idle_remaining_seconds)}（阈值 ${wk.idle_timeout_minutes} 分）`;
    } else {
      $("pubIdleInfo").textContent = `空闲休眠阈值 ${wk.idle_timeout_minutes} 分钟`;
    }

    const hasLiveHw =
      d.state === "RUNNING" &&
      (
        (hw.gpu_util_pct !== null && hw.gpu_util_pct !== undefined) ||
        (hw.vram_used_gb !== null && hw.vram_used_gb !== undefined) ||
        (hw.cpu_pct !== null && hw.cpu_pct !== undefined) ||
        (hw.ram_used_gb !== null && hw.ram_used_gb !== undefined) ||
        !!hw.ram_total_gb
      );
    if (hasLiveHw) {
      if (hw.gpu_util_pct !== null && hw.gpu_util_pct !== undefined) {
        $("pubGpuUtilVal").textContent = `${hw.gpu_util_pct}%`;
        $("pubGpuUtilBar").style.width = `${Math.min(100, hw.gpu_util_pct)}%`;
      } else {
        $("pubGpuUtilVal").textContent = "--%";
        $("pubGpuUtilBar").style.width = "0%";
      }
      if (hw.vram_used_gb !== null && hw.vram_used_gb !== undefined && hw.vram_total_gb) {
        $("pubVramVal").textContent = `${hw.vram_used_gb} / ${hw.vram_total_gb} GiB`;
        $("pubVramBar").style.width = `${Math.min(100, (hw.vram_used_gb / hw.vram_total_gb) * 100)}%`;
      } else {
        $("pubVramVal").textContent = hw.vram_total_gb ? `-- / ${hw.vram_total_gb} GiB` : "-- / -- GiB";
        $("pubVramBar").style.width = "0%";
      }
      if (hw.cpu_pct !== null && hw.cpu_pct !== undefined) {
        const cpuTags = [];
        if (hw.cpu_cores) cpuTags.push(`${hw.cpu_cores}核`);
        if (hw.cpu_load_1m !== null && hw.cpu_load_1m !== undefined) cpuTags.push(`Load ${hw.cpu_load_1m}`);
        $("pubCpuVal").textContent = cpuTags.length ? `${hw.cpu_pct}% (${cpuTags.join(" · ")})` : `${hw.cpu_pct}%`;
        $("pubCpuBar").style.width = `${Math.min(100, hw.cpu_pct)}%`;
      } else {
        $("pubCpuVal").textContent = "--%";
        $("pubCpuBar").style.width = "0%";
      }
      if (hw.ram_used_gb !== null && hw.ram_used_gb !== undefined && hw.ram_total_gb) {
        const ramPct = Math.round((hw.ram_used_gb / hw.ram_total_gb) * 100);
        $("pubRamVal").textContent = `${hw.ram_used_gb} / ${hw.ram_total_gb} GiB (${ramPct}%)`;
        $("pubRamBar").style.width = `${Math.min(100, ramPct)}%`;
      } else if (hw.ram_total_gb) {
        $("pubRamVal").textContent = `-- / ${hw.ram_total_gb} GiB`;
        $("pubRamBar").style.width = "0%";
      } else {
        $("pubRamVal").textContent = "-- / -- GiB";
        $("pubRamBar").style.width = "0%";
      }
      if (hw.kv_cache_pct !== null && hw.kv_cache_pct !== undefined) {
        const poolStr = hw.kv_cache_max_tokens ? ` (${(hw.kv_cache_max_tokens / 1e6).toFixed(2)}M tok)` : "";
        $("pubKvVal").textContent = `${hw.kv_cache_pct}%${poolStr}`;
        $("pubKvBar").style.width = `${Math.min(100, hw.kv_cache_pct)}%`;
      } else {
        $("pubKvVal").textContent = "--%";
        $("pubKvBar").style.width = "0%";
      }
      const rRun = wk.requests_running ?? wk.active_requests ?? 0;
      const rWait = wk.requests_waiting ?? 0;
      if (hw.disk_used_gb !== null && hw.disk_used_gb !== undefined && hw.disk_total_gb) {
        const diskPct = Math.round((hw.disk_used_gb / hw.disk_total_gb) * 100);
        $("pubEngineDiskVal").textContent = `${hw.disk_used_gb} / ${hw.disk_total_gb} GiB (${diskPct}%)`;
        $("pubEngineDiskBar").style.width = `${Math.min(100, diskPct)}%`;
      } else {
        $("pubEngineDiskVal").textContent = "-- / -- GiB";
        $("pubEngineDiskBar").style.width = "0%";
      }

      const extras = [];
      if (hw.gpu_temp_c !== null && hw.gpu_temp_c !== undefined) extras.push(`${hw.gpu_temp_c}°C`);
      if (hw.gpu_power_w !== null && hw.gpu_power_w !== undefined) extras.push(`${hw.gpu_power_w}W`);
      extras.push(`引擎并发: ${rRun} 运行 / ${rWait} 排队`);
      $("pubTelemetryMeta").textContent = extras.join(" · ");
    } else {
      $("pubGpuUtilVal").textContent = "--%";
      $("pubGpuUtilBar").style.width = "0%";
      $("pubVramVal").textContent = "-- / -- GiB";
      $("pubVramBar").style.width = "0%";
      $("pubCpuVal").textContent = "--%";
      $("pubCpuBar").style.width = "0%";
      $("pubRamVal").textContent = "-- / -- GiB";
      $("pubRamBar").style.width = "0%";
      $("pubKvVal").textContent = "--%";
      $("pubKvBar").style.width = "0%";
      $("pubEngineDiskVal").textContent = "-- / -- GiB";
      $("pubEngineDiskBar").style.width = "0%";
      $("pubTelemetryMeta").textContent = d.state === "RUNNING" ? "采样中..." : "待机中";
    }

    const ms = d.media_slot || null;
    const pubMediaBadge = $("pubMediaBadge");
    const pubMediaCard = $("pubMediaSlotCard");
    if (ms) {
      if (pubMediaBadge) {
        pubMediaBadge.classList.remove("hidden");
        let mDot = "dot";
        if (ms.state === "RUNNING") mDot = "dot dot-ok";
        else if (["PROVISIONING", "DEPLOYING", "STOPPING"].includes(ms.state)) mDot = "dot dot-warn";
        else if (ms.state === "ERROR") mDot = "dot dot-err";
        $("pubMediaDot").className = mDot;
        $("pubMediaText").textContent = `H3: ${ms.state || "STOPPED"}`;
      }
      if (pubMediaCard) {
        pubMediaCard.classList.remove("hidden");
        const mRm = ms.runtime_model || {};
        const mWk = ms.workload || {};
        const mHw = ms.hardware || {};
        $("pubMediaSlotState").textContent = ms.status_label || ms.state || "STOPPED";
        $("pubMediaSpec").textContent = `${mRm.quant_label || "H3"} · ${ms.model_id || "minimax-h3-uncensored"}`;
        $("pubMediaGpu").textContent = ms.gpu_allocated
          ? `${compactGpuName(mHw.gpu_name, mHw.vram_total_gb, null)}`
          : "按需独立分配 GPU";
        $("pubMediaActive").textContent = `${mWk.active_requests ?? 0} 进行中 · 累计 ${mWk.total_requests ?? 0}`;
        if (!mWk.idle_auto_stop_enabled) {
          $("pubMediaIdle").textContent = ms.state === "RUNNING" ? "常驻保活中" : "已关闭空闲休眠";
        } else if (ms.state === "RUNNING") {
          $("pubMediaIdle").textContent = mWk.active_requests > 0
            ? "生成中（自动续期）"
            : `${fmtSeconds(mWk.idle_remaining_seconds)}（阈值 ${mWk.idle_timeout_minutes} 分）`;
        } else {
          $("pubMediaIdle").textContent = `独立阈值 ${mWk.idle_timeout_minutes} 分钟`;
        }
      }
    } else {
      if (pubMediaBadge) pubMediaBadge.classList.add("hidden");
      if (pubMediaCard) pubMediaCard.classList.add("hidden");
    }

    $("pubUpdatedAt").textContent = `最后同步：${new Date().toLocaleTimeString()}`;
  } catch (_) {}
}

function toggleEngineFields(engine) {
  const isVllm = engine === "vllm_fp8";
  const isGguf = engine === "llama_cpp_gguf";
  const isH3 = engine === "sd_cpp_h3";
  const mediaSlotOn = $("cfgMediaSlotEnabled") ? $("cfgMediaSlotEnabled").checked : mediaSlotEnabledState;
  const showH3 = isH3 || mediaSlotOn || (latestMediaState && latestMediaState !== "STOPPED");
  document.querySelectorAll(".vllm-only").forEach((el) => el.classList.toggle("hidden", !isVllm));
  document.querySelectorAll(".gguf-only").forEach((el) => el.classList.toggle("hidden", !isGguf));
  document.querySelectorAll(".h3-only").forEach((el) => el.classList.toggle("hidden", !showH3));
  document.querySelectorAll(".llm-only").forEach((el) => el.classList.toggle("hidden", isH3));
  document.querySelectorAll(".media-slot-fields").forEach((el) => el.classList.toggle("hidden", !mediaSlotOn));
  updateH3StudioVisibility(engine);
}

function buildOptimalFallbackItem(gpuType, preferredEngine = null) {
  const prof = gpuProfilesCache[gpuType] || {};
  const eng = preferredEngine && prof[preferredEngine] ? preferredEngine : (prof.default_engine || "llama_cpp_gguf");
  const opt = prof[eng] || {};
  if (eng === "sd_cpp_h3") {
    const teFile = opt.h3_te_file || opt.model_file || "Sakura-MiniMax-H3-TextEncoder-Uncensored-Q4_K_M-14.05GiB.gguf";
    return {
      enabled: true,
      gpu_type: gpuType,
      engine: "sd_cpp_h3",
      high_ram: opt.high_ram !== undefined ? opt.high_ram : true,
      hf_repo: opt.h3_te_repo || "webmp3/Sakura-MiniMax-H3-Uncensored-GGUF",
      model_file: teFile,
      model_alias: opt.model_alias || "minimax-h3-uncensored",
      context_size: 32768,
      kv_cache_dtype: "auto",
      gpu_memory_utilization: 0.90,
      max_num_seqs: 1,
      enable_mtp: false,
      parallel_slots: 1,
      offload_ngram_cpu: false,
      enable_vision: true,
      mmproj_file: "",
      h3_mode: opt.h3_mode || "both",
      h3_te_repo: opt.h3_te_repo || "webmp3/Sakura-MiniMax-H3-Uncensored-GGUF",
      h3_te_file: teFile,
      h3_video_repo: opt.h3_video_repo || "unsloth/MiniMax-H3-GGUF",
      h3_video_file: opt.h3_video_file || "minimax_h3_fl2va_pruned-Q4_K.gguf",
      h3_image_repo: opt.h3_image_repo || "unsloth/MiniMax-H3-Image-GGUF",
      h3_image_file: opt.h3_image_file || "minimax_h3_image_pruned-UD-Q4_K_XL.gguf",
    };
  }
  const useTokenVariant = eng === "llama_cpp_gguf" && hasHfTokenAvailable() && opt.token_model_file;
  const repo = eng === "vllm_fp8"
    ? "slugger2333/Qwen4-35B-A3B-FP8-Abliterated"
    : (useTokenVariant && opt.token_hf_repo ? opt.token_hf_repo : "Quat3rnion/Qwen4-35B-A3B-abliterated-GGUF");
  const modelFile = useTokenVariant
    ? opt.token_model_file
    : (opt.model_file || "Q6_K/Qwen4-35B-A3B-abliterated-Q6_K-00001-of-00002.gguf");
  return {
    enabled: true,
    gpu_type: gpuType,
    engine: eng,
    high_ram: opt.high_ram !== undefined ? opt.high_ram : true,
    hf_repo: repo,
    model_file: modelFile,
    model_alias: "qwen4-35b-a3b-abliterated",
    context_size: opt.context_size || 131072,
    kv_cache_dtype: opt.kv_cache_dtype || "auto",
    gpu_memory_utilization: opt.gpu_memory_utilization || 0.90,
    max_num_seqs: opt.max_num_seqs || 4,
    enable_mtp: opt.enable_mtp !== undefined ? opt.enable_mtp : true,
    parallel_slots: opt.parallel_slots || 2,
    offload_ngram_cpu: opt.offload_ngram_cpu !== undefined ? opt.offload_ngram_cpu : true,
    enable_vision: opt.enable_vision !== undefined ? opt.enable_vision : true,
    mmproj_file: opt.mmproj_file || "mmproj-Qwen4-35B-A3B-abliterated-BF16.gguf",
    h3_mode: "both",
    h3_te_repo: "webmp3/Sakura-MiniMax-H3-Uncensored-GGUF",
    h3_te_file: "Sakura-MiniMax-H3-TextEncoder-Uncensored-Q4_K_M-14.05GiB.gguf",
    h3_video_repo: "unsloth/MiniMax-H3-GGUF",
    h3_video_file: "minimax_h3_fl2va_pruned-Q4_K.gguf",
    h3_image_repo: "unsloth/MiniMax-H3-Image-GGUF",
    h3_image_file: "minimax_h3_image_pruned-UD-Q4_K_XL.gguf",
  };
}

function renderFallbackChain() {
  const wrap = $("fallbackList");
  wrap.replaceChildren();
  if (!fallbackChainState.length) {
    const empty = document.createElement("div");
    empty.className = "hint";
    empty.textContent = "未配置回退显卡，可点击「+ 添加回退显卡」增加备选顺位。";
    wrap.appendChild(empty);
    return;
  }

  fallbackChainState.forEach((item, idx) => {
    const row = document.createElement("div");
    row.className = "fb-row";

    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = item.enabled !== false;
    chk.title = "启用此顺位";
    chk.addEventListener("change", () => {
      item.enabled = chk.checked;
      configDirty = true;
    });

    const gpuSel = document.createElement("select");
    GPU_OPTIONS.forEach((opt) => {
      const o = document.createElement("option");
      o.value = opt.value;
      o.textContent = `${idx + 1}. ${opt.label}`;
      gpuSel.appendChild(o);
    });
    gpuSel.value = item.gpu_type;
    gpuSel.addEventListener("change", () => {
      const updated = buildOptimalFallbackItem(gpuSel.value, null);
      updated.enabled = item.enabled;
      fallbackChainState[idx] = updated;
      configDirty = true;
      renderFallbackChain();
    });

    const engSel = document.createElement("select");
    [
      { v: "vllm_fp8", t: "vLLM FP8" },
      { v: "llama_cpp_gguf", t: "llama.cpp GGUF" },
      { v: "sd_cpp_h3", t: "sd.cpp H3" },
    ].forEach((e) => {
      const o = document.createElement("option");
      o.value = e.v;
      o.textContent = e.t;
      engSel.appendChild(o);
    });
    engSel.value = item.engine;
    engSel.addEventListener("change", () => {
      const updated = buildOptimalFallbackItem(item.gpu_type, engSel.value);
      updated.enabled = item.enabled;
      fallbackChainState[idx] = updated;
      configDirty = true;
      renderFallbackChain();
    });

    const repoIn = document.createElement("input");
    repoIn.type = "text";
    repoIn.value = item.hf_repo;
    repoIn.title = "Hugging Face 仓库";
    repoIn.addEventListener("input", () => {
      item.hf_repo = repoIn.value.trim();
      configDirty = true;
    });

    const ctxIn = document.createElement("input");
    ctxIn.type = "number";
    ctxIn.min = "4096";
    ctxIn.step = "4096";
    ctxIn.value = String(item.context_size);
    ctxIn.title = "上下文长度";
    if (item.engine === "sd_cpp_h3") {
      ctxIn.style.display = "none";
    }
    ctxIn.addEventListener("input", () => {
      item.context_size = parseInt(ctxIn.value || "32768", 10);
      configDirty = true;
    });

    const acts = document.createElement("div");
    acts.className = "fb-actions";

    const upBtn = document.createElement("button");
    upBtn.type = "button";
    upBtn.className = "mini-btn";
    upBtn.textContent = "↑";
    upBtn.disabled = idx === 0;
    upBtn.addEventListener("click", () => {
      const tmp = fallbackChainState[idx - 1];
      fallbackChainState[idx - 1] = fallbackChainState[idx];
      fallbackChainState[idx] = tmp;
      configDirty = true;
      renderFallbackChain();
    });

    const dnBtn = document.createElement("button");
    dnBtn.type = "button";
    dnBtn.className = "mini-btn";
    dnBtn.textContent = "↓";
    dnBtn.disabled = idx === fallbackChainState.length - 1;
    dnBtn.addEventListener("click", () => {
      const tmp = fallbackChainState[idx + 1];
      fallbackChainState[idx + 1] = fallbackChainState[idx];
      fallbackChainState[idx] = tmp;
      configDirty = true;
      renderFallbackChain();
    });

    const rmBtn = document.createElement("button");
    rmBtn.type = "button";
    rmBtn.className = "mini-btn";
    rmBtn.textContent = "✕";
    rmBtn.addEventListener("click", () => {
      fallbackChainState.splice(idx, 1);
      configDirty = true;
      renderFallbackChain();
    });

    acts.append(upBtn, dnBtn, rmBtn);

    const sub = document.createElement("div");
    sub.className = "fb-sub";
    if (item.engine === "vllm_fp8") {
      const kvLbl = document.createElement("span");
      kvLbl.textContent = "KV精度:";
      const kvSel = document.createElement("select");
      ["fp8", "nvfp4", "auto"].forEach((k) => {
        const o = document.createElement("option");
        o.value = k;
        o.textContent = k;
        kvSel.appendChild(o);
      });
      kvSel.value = item.kv_cache_dtype || "auto";
      kvSel.addEventListener("change", () => {
        item.kv_cache_dtype = kvSel.value;
        configDirty = true;
      });

      const mtpWrap = document.createElement("label");
      mtpWrap.className = "checkbox-row";
      const mtpChk = document.createElement("input");
      mtpChk.type = "checkbox";
      mtpChk.checked = !!item.enable_mtp;
      mtpChk.addEventListener("change", () => {
        item.enable_mtp = mtpChk.checked;
        configDirty = true;
      });
      mtpWrap.append(mtpChk, document.createTextNode("MTP"));
      sub.append(kvLbl, kvSel, mtpWrap);
    } else if (item.engine === "sd_cpp_h3") {
      const modeLbl = document.createElement("span");
      modeLbl.textContent = "H3模式:";
      const modeSel = document.createElement("select");
      H3_MODE_OPTIONS.forEach((m) => {
        const o = document.createElement("option");
        o.value = m.v;
        o.textContent = m.t;
        modeSel.appendChild(o);
      });
      modeSel.value = item.h3_mode || "both";
      modeSel.addEventListener("change", () => {
        item.h3_mode = modeSel.value;
        configDirty = true;
      });
      const weightSummary = document.createElement("span");
      weightSummary.style.fontSize = "11px";
      weightSummary.style.color = "var(--muted)";
      const teShort = (item.h3_te_file || "").split("/").pop();
      const vidShort = (item.h3_video_file || "").split("/").pop();
      weightSummary.textContent = `TE: ${teShort || "-"} · Video: ${vidShort || "-"}`;
      sub.append(modeLbl, modeSel, weightSummary);
    } else {
      const fileLbl = document.createElement("span");
      fileLbl.textContent = "GGUF:";
      const fileSel = document.createElement("select");
      populateGgufSelect(fileSel, item.model_file, true);
      fileSel.addEventListener("change", () => {
        item.model_file = fileSel.value;
        const matched = OPTIMAL_GGUF_OPTIONS.find((x) => x.value === fileSel.value);
        if (matched && matched.repo) {
          item.hf_repo = matched.repo;
          repoIn.value = matched.repo;
        }
        configDirty = true;
      });

      const offWrap = document.createElement("label");
      offWrap.className = "checkbox-row";
      const offChk = document.createElement("input");
      offChk.type = "checkbox";
      offChk.checked = !!item.offload_ngram_cpu;
      offChk.addEventListener("change", () => {
        item.offload_ngram_cpu = offChk.checked;
        configDirty = true;
      });
      offWrap.append(offChk, document.createTextNode("N-gram放CPU"));
      sub.append(fileLbl, fileSel, offWrap);
    }

    const hrWrap = document.createElement("label");
    hrWrap.className = "checkbox-row";
    const hrChk = document.createElement("input");
    hrChk.type = "checkbox";
    hrChk.checked = !!item.high_ram;
    hrChk.addEventListener("change", () => {
      item.high_ram = hrChk.checked;
      configDirty = true;
    });
    hrWrap.append(hrChk, document.createTextNode("High-RAM"));
    sub.append(hrWrap);

    row.append(chk, gpuSel, engSel, repoIn, ctxIn, acts, sub);
    wrap.appendChild(row);
  });
}

function renderPresets(presets, cfg) {
  presetsCache = presets || [];
  const bar = $("presetsBar");
  bar.replaceChildren();
  presetsCache.forEach((p) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-btn";
    const v = p.values || {};
    const isMatch = v.engine === "sd_cpp_h3" && cfg.media_slot_enabled && cfg.engine !== "sd_cpp_h3"
      ? (
        (v.gpu_type === (cfg.media_gpu_type === "A100" ? (cfg.media_high_ram ? "A100_80G" : "A100_40G") : cfg.media_gpu_type))
        && (!v.h3_mode || v.h3_mode === cfg.h3_mode)
        && (!v.h3_video_file || v.h3_video_file === cfg.h3_video_file)
      )
      : (
        v.engine === cfg.engine &&
        v.gpu_type === cfg.gpu_type &&
        v.hf_repo === cfg.hf_repo &&
        (v.engine === "sd_cpp_h3"
          ? ((!v.h3_mode || v.h3_mode === cfg.h3_mode) && (!v.h3_video_file || v.h3_video_file === cfg.h3_video_file))
          : (!v.model_file || v.model_file === cfg.model_file))
      );
    if (isMatch) btn.classList.add("active");
    btn.textContent = p.label;
    btn.title = p.desc || "";
    btn.addEventListener("click", () => {
      applyPresetValues(v);
      configDirty = true;
      showToast(`已填入预设「${p.label}」，点击「保存配置」生效`);
    });
    bar.appendChild(btn);
  });
}

function applyPresetValues(v) {
  const mediaParallelOn = $("cfgMediaSlotEnabled") ? $("cfgMediaSlotEnabled").checked : mediaSlotEnabledState;
  const primaryEngine = $("cfgEngine") ? $("cfgEngine").value : "vllm_fp8";
  if (v.engine === "sd_cpp_h3" && mediaParallelOn && primaryEngine !== "sd_cpp_h3") {
    if (v.gpu_type && $("cfgMediaGpu")) $("cfgMediaGpu").value = v.gpu_type;
    if (typeof v.high_ram === "boolean" && $("cfgMediaHighRam")) $("cfgMediaHighRam").checked = v.high_ram;
    if (v.model_alias && $("cfgMediaAlias")) $("cfgMediaAlias").value = v.model_alias;
    if (v.h3_mode && $("cfgH3Mode")) $("cfgH3Mode").value = v.h3_mode;
    if (v.h3_te_file && $("cfgH3TeFile")) populateH3Select($("cfgH3TeFile"), "te_files", v.h3_te_file);
    if (v.h3_video_file && $("cfgH3VideoFile")) populateH3Select($("cfgH3VideoFile"), "video_files", v.h3_video_file);
    if (v.h3_image_file && $("cfgH3ImageFile")) populateH3Select($("cfgH3ImageFile"), "image_files", v.h3_image_file);
    toggleEngineFields(primaryEngine);
    return;
  }
  if (v.engine) {
    $("cfgEngine").value = v.engine;
    toggleEngineFields(v.engine);
  }
  if (v.gpu_type) $("cfgGpu").value = v.gpu_type;
  if (v.hf_repo) $("cfgHfRepo").value = v.hf_repo;
  if (v.model_file) populateGgufSelect($("cfgModelFile"), v.model_file, false);
  if (v.model_alias) $("cfgAlias").value = v.model_alias;
  if (v.context_size) $("cfgCtx").value = v.context_size;
  if (v.kv_cache_dtype) $("cfgKvDtype").value = v.kv_cache_dtype;
  if (v.gpu_memory_utilization) $("cfgGpuUtil").value = v.gpu_memory_utilization;
  if (v.max_num_seqs) $("cfgMaxSeqs").value = v.max_num_seqs;
  if (v.parallel_slots) $("cfgParallel").value = v.parallel_slots;
  if (typeof v.high_ram === "boolean") $("cfgHighRam").checked = v.high_ram;
  if (typeof v.offload_ngram_cpu === "boolean") $("cfgOffload").checked = v.offload_ngram_cpu;
  if (typeof v.enable_mtp === "boolean") $("cfgEnableMtp").checked = v.enable_mtp;
  if (typeof v.enable_vision === "boolean") $("cfgEnableVision").checked = v.enable_vision;
  if (v.mmproj_file) $("cfgMmprojFile").value = v.mmproj_file;
  if (v.h3_mode && $("cfgH3Mode")) $("cfgH3Mode").value = v.h3_mode;
  if (v.h3_te_file && $("cfgH3TeFile")) populateH3Select($("cfgH3TeFile"), "te_files", v.h3_te_file);
  if (v.h3_video_file && $("cfgH3VideoFile")) populateH3Select($("cfgH3VideoFile"), "video_files", v.h3_video_file);
  if (v.h3_image_file && $("cfgH3ImageFile")) populateH3Select($("cfgH3ImageFile"), "image_files", v.h3_image_file);
}

function applyOptimalForSelection(gpuType, preferredEngine) {
  const gpuProfile = gpuProfilesCache[gpuType];
  if (!gpuProfile) return false;
  const targetEngine = preferredEngine && gpuProfile[preferredEngine] ? preferredEngine : gpuProfile.default_engine;
  const optimal = gpuProfile[targetEngine];
  if (!optimal) return false;

  const isOfficial = ($("cfgHfRepo").value || "").trim().toLowerCase().startsWith("qwen/");
  const merged = Object.assign({}, optimal);
  if (targetEngine === "vllm_fp8") {
    merged.hf_repo = isOfficial ? "Qwen/Qwen4-35B-A3B-FP8" : "slugger2333/Qwen4-35B-A3B-FP8-Abliterated";
    merged.model_alias = isOfficial ? "qwen4-35b-a3b" : "qwen4-35b-a3b-abliterated";
  } else if (targetEngine === "sd_cpp_h3") {
    merged.hf_repo = merged.h3_te_repo || "webmp3/Sakura-MiniMax-H3-Uncensored-GGUF";
    merged.model_alias = merged.model_alias || "minimax-h3-uncensored";
  } else {
    const useTok = hasHfTokenAvailable() && optimal.token_model_file;
    merged.hf_repo = useTok && optimal.token_hf_repo ? optimal.token_hf_repo : "Quat3rnion/Qwen4-35B-A3B-abliterated-GGUF";
    if (useTok) merged.model_file = optimal.token_model_file;
    merged.model_alias = "qwen4-35b-a3b-abliterated";
  }
  applyPresetValues(merged);
  return true;
}

function applyConfigForm(cfg) {
  if (configDirty) return;
  hfTokenConfigured = !!cfg.hf_token_configured;
  mediaSlotEnabledState = !!cfg.media_slot_enabled;
  if ($("cfgMediaSlotEnabled")) $("cfgMediaSlotEnabled").checked = mediaSlotEnabledState;
  if ($("cfgMediaGpu")) {
    const mUiGpu = cfg.media_gpu_type === "A100"
      ? (cfg.media_high_ram ? "A100_80G" : "A100_40G")
      : (cfg.media_gpu_type || "G4");
    $("cfgMediaGpu").value = mUiGpu;
  }
  if ($("cfgMediaSession")) $("cfgMediaSession").value = cfg.media_session_name || "minimax-h3";
  if ($("cfgMediaAlias")) $("cfgMediaAlias").value = cfg.media_model_alias || "minimax-h3-uncensored";
  if ($("cfgMediaIdleMin")) $("cfgMediaIdleMin").value = cfg.media_idle_timeout_minutes ?? 15;
  if ($("cfgMediaDeployTimeoutMin")) $("cfgMediaDeployTimeoutMin").value = cfg.media_deploy_timeout_minutes ?? 30;
  if ($("cfgMediaHighRam")) $("cfgMediaHighRam").checked = !!cfg.media_high_ram;
  if ($("cfgMediaAutoWake")) $("cfgMediaAutoWake").checked = cfg.media_auto_wake_on_request !== false;
  if ($("cfgMediaEnableFallback")) $("cfgMediaEnableFallback").checked = cfg.media_enable_gpu_fallback !== false;
  if ($("cfgMediaAutoUpgrade")) $("cfgMediaAutoUpgrade").checked = cfg.media_auto_upgrade_gpu !== false;

  $("cfgEngine").value = cfg.engine;
  toggleEngineFields(cfg.engine);
  const uiGpu = cfg.gpu_type === "A100" ? (cfg.high_ram ? "A100_80G" : "A100_40G") : cfg.gpu_type;
  $("cfgGpu").value = uiGpu;
  $("cfgHfRepo").value = cfg.hf_repo;
  $("cfgKvDtype").value = cfg.kv_cache_dtype;
  $("cfgGpuUtil").value = cfg.gpu_memory_utilization;
  $("cfgMaxSeqs").value = cfg.max_num_seqs;
  populateGgufSelect($("cfgModelFile"), cfg.model_file, false);
  $("cfgParallel").value = cfg.parallel_slots;
  $("cfgMmprojFile").value = cfg.mmproj_file || "";
  if ($("cfgH3Mode")) $("cfgH3Mode").value = cfg.h3_mode || "both";
  if ($("cfgH3TeFile")) populateH3Select($("cfgH3TeFile"), "te_files", cfg.h3_te_file);
  if ($("cfgH3VideoFile")) populateH3Select($("cfgH3VideoFile"), "video_files", cfg.h3_video_file);
  if ($("cfgH3ImageFile")) populateH3Select($("cfgH3ImageFile"), "image_files", cfg.h3_image_file);
  $("cfgCtx").value = cfg.context_size;
  $("cfgIdleMin").value = cfg.idle_timeout_minutes;
  $("cfgDeployTimeoutMin").value = cfg.deploy_timeout_minutes ?? 20;
  $("cfgMaxRounds").value = cfg.max_allocation_rounds ?? 12;
  $("cfgRetryInterval").value = cfg.retry_round_interval_seconds ?? 20;
  $("cfgUpgradeInterval").value = cfg.auto_upgrade_interval_seconds ?? 180;
  $("cfgMinCuBalance").value = cfg.min_cu_balance ?? 0;
  $("cfgMaxSessionHours").value = cfg.max_session_hours ?? 0;
  $("cfgCfTunnelUrl").value = cfg.cf_tunnel_public_url || "";
  $("cfgCfTunnelToken").placeholder = cfg.cf_tunnel_token_configured
    ? `已配置 (${cfg.cf_tunnel_token_masked})；留空保持不变`
    : "填入 Cloudflare Tunnel Token；留空用临时隧道";
  $("cfgDriveCacheDir").value = cfg.drive_cache_dir || "/content/drive/MyDrive/colab-llm-cache";
  $("cfgDriveRcloneToken").placeholder = cfg.drive_rclone_token_configured
    ? "已绑定 Google Drive rclone 凭据；留空保持不变"
    : "粘贴 rclone authorize 生成的 JSON；配置一次永久免重登";
  $("cfgSchedStart").value = cfg.schedule_start_time || "";
  $("cfgSchedStop").value = cfg.schedule_stop_time || "";
  $("cfgColabProxy").value = cfg.colab_proxy || "";
  $("cfgWebhookUrl").value = cfg.webhook_url || "";
  $("cfgAlias").value = cfg.model_alias;
  $("cfgAuthMode").value = cfg.colab_auth_mode;
  $("cfgSession").value = cfg.colab_session_name;
  $("cfgEnableMtp").checked = !!cfg.enable_mtp;
  $("cfgEnableVision").checked = cfg.enable_vision !== false;
  $("cfgKvSlotPersist").checked = cfg.enable_kv_slot_persistence !== false;
  $("cfgOffload").checked = !!cfg.offload_ngram_cpu;
  $("cfgEnableDriveCache").checked = !!cfg.enable_drive_cache;
  $("cfgSchedEnabled").checked = !!cfg.schedule_enabled;
  $("cfgSchedWeekdays").checked = !!cfg.schedule_weekdays_only;
  $("cfgHighRam").checked = !!cfg.high_ram;
  $("cfgAutoWake").checked = !!cfg.auto_wake_on_request;
  $("cfgEnableFallback").checked = cfg.enable_gpu_fallback !== false;
  $("cfgAutoUpgrade").checked = cfg.auto_upgrade_gpu !== false;
  $("cfgAdoptSession").checked = cfg.adopt_existing_gpu_session !== false;
  $("cfgAutoRecover").checked = !!cfg.auto_recover_on_preempt;
  $("cfgAutoCleanOrphan").checked = !!cfg.auto_clean_orphan_sessions;
  $("cfgRewriteModel").checked = cfg.rewrite_model_alias !== false;
  $("cfgInjectUsage").checked = cfg.auto_inject_stream_usage !== false;
  $("cfgTrustProxy").checked = !!cfg.trust_proxy_headers;
  $("cfgAllowUnverified").checked = !!cfg.allow_unverified_hf_repo;

  fallbackChainState = (cfg.fallback_chain || []).map((x) => Object.assign({}, x));
  renderFallbackChain();

  const needToken = cfg.hf_repo.toLowerCase().startsWith("orcarouter/");
  $("hfTokenStatus").textContent = cfg.hf_token_configured
    ? `HF_TOKEN 状态：已配置 (${cfg.hf_token_masked})`
    : needToken
      ? "HF_TOKEN 状态：未配置（当前所选仓库为受限访问，请先填写 Token）"
      : "HF_TOKEN 状态：未配置（当前公开 FP8 仓库无需填写即可直接启动）";
}

function renderTelemetry(data) {
  const m = data.live_metrics || {};
  if (data.state !== "RUNNING" || !m || m.cpu_pct === undefined) {
    $("metricsMeta").textContent = data.state === "RUNNING" ? "采样中..." : "待机中";
    $("mGpuUtilVal").textContent = "--%";
    $("mGpuUtilBar").style.width = "0%";
    $("mVramVal").textContent = "-- / -- GiB";
    $("mVramBar").style.width = "0%";
    $("mCpuVal").textContent = "--%";
    $("mCpuBar").style.width = "0%";
    $("mRamVal").textContent = "-- / -- GiB";
    $("mRamBar").style.width = "0%";
    $("mKvVal").textContent = "--%";
    $("mKvBar").style.width = "0%";
    $("mEngineReqVal").textContent = "-- / --";
    $("mEngineReqBar").style.width = "0%";
    return;
  }

  const gpuUtil = m.gpu_util_pct !== null && m.gpu_util_pct !== undefined ? m.gpu_util_pct : 0;
  $("mGpuUtilVal").textContent = `${gpuUtil}%`;
  $("mGpuUtilBar").style.width = `${Math.min(100, gpuUtil)}%`;

  if (m.vram_used_gb !== null && m.vram_total_gb) {
    $("mVramVal").textContent = `${m.vram_used_gb} / ${m.vram_total_gb} GiB`;
    $("mVramBar").style.width = `${Math.min(100, (m.vram_used_gb / m.vram_total_gb) * 100)}%`;
  }

  const cpuPct = m.cpu_pct !== undefined && m.cpu_pct !== null ? m.cpu_pct : 0;
  const cpuExtras = [];
  if (m.cpu_cores) cpuExtras.push(`${m.cpu_cores}核`);
  if (m.cpu_load_1m !== null && m.cpu_load_1m !== undefined) cpuExtras.push(`Load ${m.cpu_load_1m}`);
  $("mCpuVal").textContent = cpuExtras.length ? `${cpuPct}% (${cpuExtras.join(" · ")})` : `${cpuPct}%`;
  $("mCpuBar").style.width = `${Math.min(100, cpuPct)}%`;

  if (m.ram_used_gb !== undefined && m.ram_used_gb !== null && m.ram_total_gb) {
    const ramPct = Math.round((m.ram_used_gb / m.ram_total_gb) * 100);
    $("mRamVal").textContent = `${m.ram_used_gb} / ${m.ram_total_gb} GiB (${ramPct}%)`;
    $("mRamBar").style.width = `${Math.min(100, ramPct)}%`;
  }

  if (m.kv_cache_pct !== null && m.kv_cache_pct !== undefined) {
    const kvCap = m.kv_cache_max_tokens ? ` (${(m.kv_cache_max_tokens / 1e6).toFixed(2)}M tok)` : "";
    $("mKvVal").textContent = `${m.kv_cache_pct}%${kvCap}`;
    $("mKvBar").style.width = `${Math.min(100, m.kv_cache_pct)}%`;
  } else {
    $("mKvVal").textContent = "--%";
    $("mKvBar").style.width = "0%";
  }

  if (m.requests_running !== null && m.requests_running !== undefined) {
    const waiting = m.requests_waiting ?? 0;
    $("mEngineReqVal").textContent = `${m.requests_running} 运行 / ${waiting} 排队`;
    $("mEngineReqBar").style.width = `${Math.min(100, (m.requests_running + waiting) * 15)}%`;
  } else {
    $("mEngineReqVal").textContent = "-- / --";
    $("mEngineReqBar").style.width = "0%";
  }

  const extras = [];
  if (m.gpu_temp_c !== null && m.gpu_temp_c !== undefined) extras.push(`${m.gpu_temp_c}°C`);
  if (m.gpu_power_w !== null && m.gpu_power_w !== undefined) extras.push(`${m.gpu_power_w}W`);
  if (m.disk_used_gb !== undefined && m.disk_total_gb) extras.push(`磁盘 ${m.disk_used_gb} / ${m.disk_total_gb} GiB`);
  $("metricsMeta").textContent = extras.join(" · ") || "实时监控中";
}

function renderSessions(sessions) {
  const list = sessions || [];
  $("sessionCount").textContent = String(list.length);
  const wrap = $("sessionList");
  wrap.replaceChildren();
  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "hint";
    empty.textContent = "当前账号无活跃 Colab 会话";
    wrap.appendChild(empty);
    return;
  }

  list.forEach((s) => {
    const item = document.createElement("div");
    item.className = "session-item";
    const left = document.createElement("div");
    const title = document.createElement("div");
    title.style.fontWeight = "600";
    let slotTag = "";
    if (latestLlmSessionName && s.name === latestLlmSessionName) slotTag = " [Qwen槽]";
    else if (latestMediaSessionName && s.name === latestMediaSessionName) slotTag = " [H3媒体槽]";
    title.textContent = `${s.name} · ${s.hardware} (${s.shape})${slotTag}`;
    const meta = document.createElement("div");
    meta.className = "session-meta";
    meta.textContent = `${s.endpoint} · ${s.variant}${s.status ? " · " + s.status : ""}`;
    left.append(title, meta);

    const btnGroup = document.createElement("div");
    btnGroup.style.display = "flex";
    btnGroup.style.flexWrap = "wrap";
    btnGroup.style.gap = "6px";

    if (s.web_url) {
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "mini-btn";
      openBtn.textContent = "网页打开";
      openBtn.addEventListener("click", () => {
        window.open(s.web_url, "_blank", "noopener,noreferrer");
      });
      btnGroup.appendChild(openBtn);
    }

    const isGpuSession = ["G4", "H100", "A100", "L4", "T4"].includes((s.hardware || "").toUpperCase());
    const ownedByLlm = latestLlmSessionName && s.name === latestLlmSessionName;
    const ownedByMedia = latestMediaSessionName && s.name === latestMediaSessionName;
    if (isGpuSession && !ownedByLlm && !ownedByMedia && ["STOPPED", "ERROR"].includes(latestRuntimeState)) {
      const adoptBtn = document.createElement("button");
      adoptBtn.type = "button";
      adoptBtn.className = "mini-btn btn-accent";
      adoptBtn.textContent = mediaSlotEnabledState ? "接管→Qwen" : "接管部署";
      adoptBtn.addEventListener("click", async () => {
        const res = await apiFetch("/api/sessions/adopt?slot=llm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: s.endpoint }),
        });
        const d = await res.json();
        showToast(d.message || (res.ok ? "已开始接管部署" : "接管失败"));
        await refreshAll(true);
      });
      btnGroup.appendChild(adoptBtn);
    }
    if (isGpuSession && !ownedByLlm && !ownedByMedia && mediaSlotEnabledState && ["STOPPED", "ERROR"].includes(latestMediaState)) {
      const adoptMediaBtn = document.createElement("button");
      adoptMediaBtn.type = "button";
      adoptMediaBtn.className = "mini-btn";
      adoptMediaBtn.textContent = "接管→H3";
      adoptMediaBtn.addEventListener("click", async () => {
        const res = await apiFetch("/api/sessions/adopt?slot=media", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: s.endpoint }),
        });
        const d = await res.json();
        showToast(d.message || (res.ok ? "H3 槽已开始接管部署" : "H3 槽接管失败"));
        await refreshAll(true);
      });
      btnGroup.appendChild(adoptMediaBtn);
    }

    const stopBtn = document.createElement("button");
    stopBtn.type = "button";
    stopBtn.className = "mini-btn btn-danger";
    stopBtn.textContent = "终止";
    stopBtn.addEventListener("click", async () => {
      const target = s.name && s.name !== "?" ? s.name : s.endpoint;
      if (!confirm(`确定要终止 Colab 会话「${target}」吗？`)) return;
      const res = await apiFetch("/api/sessions/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      const d = await res.json();
      showToast(d.message || "已执行终止");
      await refreshAll(true);
    });
    btnGroup.appendChild(stopBtn);

    item.append(left, btnGroup);
    wrap.appendChild(item);
  });
}

function buildEffortBadge(effortRaw, reasoningTokens) {
  const effort = String(effortRaw || "").trim();
  const hasRt = typeof reasoningTokens === "number" && reasoningTokens > 0;
  if (!effort && !hasRt) return null;

  const label = effort || "auto";
  const target = label.includes("→") ? label.split("→").pop().trim().toLowerCase() : label.toLowerCase();
  const span = document.createElement("span");
  let cls = "effort-badge";
  if (target === "xhigh" || target === "max") cls += " effort-xhigh";
  else if (target === "high" || target === "on" || target === "adaptive" || /^\d+(\.\d+)?k$/.test(target)) cls += " effort-high";
  else if (target === "medium") cls += " effort-medium";
  else if (target === "low" || target === "minimal") cls += " effort-low";
  else if (target === "off" || target === "none") cls += " effort-off";
  else if (target === "auto") cls += " effort-auto";
  span.className = cls;
  span.textContent = label;
  if (hasRt) {
    span.title = `思考消耗: ${reasoningTokens} tokens`;
  }
  return span;
}

function renderAccessTable(items) {
  const tbody = $("accessTbody");
  tbody.replaceChildren();
  if (!items || !items.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 12;
    td.textContent = "暂无 API 调用记录";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }
  items.forEach((r) => {
    const tr = document.createElement("tr");
    let tpsVal = r.output_tps;
    if ((tpsVal === null || tpsVal === undefined) && r.completion_tokens > 0 && r.duration_ms > 0) {
      if (r.stream && r.ttft_ms !== null && r.ttft_ms !== undefined && r.completion_tokens >= 2 && r.duration_ms - r.ttft_ms >= 50) {
        tpsVal = r.completion_tokens / ((r.duration_ms - r.ttft_ms) / 1000);
      } else {
        tpsVal = r.completion_tokens / Math.max(0.05, r.duration_ms / 1000);
      }
    }
    const tpsText = tpsVal !== null && tpsVal !== undefined && tpsVal > 0 ? `${Number(tpsVal).toFixed(1)} tok/s` : "-";

    let cacheText = "-";
    if (r.cached_tokens !== null && r.cached_tokens !== undefined) {
      if (r.cache_hit_rate !== null && r.cache_hit_rate !== undefined) {
        cacheText = `${r.cached_tokens} (${Number(r.cache_hit_rate).toFixed(1)}%)`;
      } else {
        cacheText = String(r.cached_tokens);
      }
    }

    const ipText = r.key_name ? `${r.ip || ""} (${r.key_name})` : (r.ip || "");
    const rt = typeof r.reasoning_tokens === "number" ? r.reasoning_tokens : null;
    const effortBadge = buildEffortBadge(r.reasoning_effort, rt);
    const cols = [
      { key: "time", text: r.time || "" },
      { key: "ip", text: ipText },
      { key: "path", text: `${r.method || ""} ${r.path || ""}` },
      { key: "model", text: r.model || "-" },
      { key: "effort", node: effortBadge, text: "-" },
      { key: "stream", text: r.stream ? "SSE" : "HTTP" },
      { key: "status", text: String(r.status_code ?? "") },
      { key: "ttft", text: r.ttft_ms !== null && r.ttft_ms !== undefined ? `${r.ttft_ms}ms` : "-" },
      { key: "dur", text: `${r.duration_ms ?? 0}ms` },
      { key: "tps", text: tpsText },
      {
        key: "tokens",
        text: r.prompt_tokens != null ? `${r.prompt_tokens}/${r.completion_tokens ?? 0}` : "-",
        title: rt && rt > 0 ? `含思考输出: ${rt} tokens` : "",
      },
      { key: "cache", text: cacheText },
    ];
    cols.forEach((col) => {
      const td = document.createElement("td");
      if (col.node) td.appendChild(col.node);
      else td.textContent = col.text;
      if (col.title) td.title = col.title;
      if (col.key === "status") {
        if (r.status_code >= 500) td.className = "lvl-ERROR";
        else if (r.status_code >= 400) td.className = "lvl-WARN";
        else td.className = "lvl-INFO";
      } else if (col.key === "cache" && r.cache_hit_rate !== null && r.cache_hit_rate !== undefined && r.cache_hit_rate >= 50) {
        td.className = "lvl-INFO";
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

function renderAuditTable(items) {
  const tbody = $("auditTbody");
  tbody.replaceChildren();
  if (!items || !items.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 5;
    td.textContent = "暂无操作审计记录";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }
  items.forEach((r) => {
    const tr = document.createElement("tr");
    const cells = [r.time || "", r.level || "INFO", r.action || "", r.ip || "", r.detail || ""];
    cells.forEach((val, i) => {
      const td = document.createElement("td");
      td.textContent = val;
      if (i === 1) td.className = `lvl-${r.level || "INFO"}`;
      if (i === 4) td.className = "wrap";
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

function switchLogTab(tab) {
  activeLogTab = tab;
  $("tabBtnRuntime").classList.toggle("active", tab === "runtime");
  $("tabBtnEngine").classList.toggle("active", tab === "engine");
  $("tabBtnAccess").classList.toggle("active", tab === "access");
  $("tabBtnAudit").classList.toggle("active", tab === "audit");

  $("tabRuntime").classList.toggle("hidden", tab !== "runtime");
  $("tabEngine").classList.toggle("hidden", tab !== "engine");
  $("tabAccess").classList.toggle("hidden", tab !== "access");
  $("tabAudit").classList.toggle("hidden", tab !== "audit");

  $("btnCopyLogs").classList.toggle("hidden", tab !== "runtime" && tab !== "engine");
  $("btnClearAudit").classList.toggle("hidden", tab === "runtime" || tab === "engine");
  if (tab === "engine") {
    fetchEngineLogsNow();
  } else {
    refreshLogsTab();
  }
}

async function fetchEngineLogsNow() {
  const box = $("tabEngine");
  const filterSlot = $("logSlotFilter") ? $("logSlotFilter").value : "all";
  const targetSlot = filterSlot === "media" ? "media" : "llm";
  box.textContent = `正在通过 Colab 内核拉取 ${targetSlot === "media" ? "MiniMax-H3" : "Qwen"} 远端引擎日志...`;
  const res = await apiFetch(`/api/remote-logs?lines=120&slot=${encodeURIComponent(targetSlot)}`);
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.ok) {
    box.textContent = d.detail || "当前无法获取远端引擎日志（请确认对应 GPU 实例处于运行状态）";
    return;
  }
  box.textContent = d.content || "远端日志文件暂无输出";
  box.scrollTop = box.scrollHeight;
}

async function refreshLogsTab() {
  if (activeLogTab === "runtime") {
    const filterSlot = $("logSlotFilter") ? $("logSlotFilter").value : "all";
    const res = await apiFetch(`/api/logs?limit=250&slot=${encodeURIComponent(filterSlot)}`);
    if (!res.ok) return;
    const logsData = await res.json();
    const box = $("tabRuntime");
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.textContent = logsData.logs && logsData.logs.length ? logsData.logs.join("\n") : "暂无日志";
    if (atBottom) box.scrollTop = box.scrollHeight;
  } else if (activeLogTab === "engine") {
    // 远端日志仅在切换 Tab 或手动点击「刷新全部」时拉取，避免每 3 秒自动触发 colab exec
  } else if (activeLogTab === "access") {
    const res = await apiFetch("/api/audit/access?limit=150");
    if (!res.ok) return;
    const d = await res.json();
    renderAccessTable(d.items);
  } else {
    const res = await apiFetch("/api/audit/operations?limit=150");
    if (!res.ok) return;
    const d = await res.json();
    renderAuditTable(d.items);
  }
}

function renderDualSlots(data) {
  const cfg = data.config || {};
  const ms = data.media_slot || null;
  latestMediaSlot = ms;
  latestMediaState = (ms && ms.state) || "STOPPED";
  latestLlmSessionName = data.active_session_name || "";
  latestMediaSessionName = (ms && ms.active_session_name) || "";
  mediaSlotEnabledState = !!cfg.media_slot_enabled;

  const badge = $("mediaStateBadge");
  const grid = $("dualSlotGrid");
  const showDual = !!cfg.media_slot_enabled || (ms && ms.state !== "STOPPED");

  if (badge) {
    if (showDual && ms) {
      badge.classList.remove("hidden");
      let mDot = "dot";
      if (ms.state === "RUNNING") mDot = "dot dot-ok";
      else if (["PROVISIONING", "DEPLOYING", "STOPPING"].includes(ms.state)) mDot = "dot dot-warn";
      else if (ms.state === "ERROR") mDot = "dot dot-err";
      $("mediaStateDot").className = mDot;
      $("mediaStateText").textContent = `H3: ${ms.state}`;
    } else {
      badge.classList.add("hidden");
    }
  }
  if (!grid) return;
  grid.classList.toggle("hidden", !showDual);
  if (!showDual) return;

  // Left card: Qwen LLM slot independent countdown & status
  let llmDotCls = "dot";
  if (data.state === "RUNNING") llmDotCls = "dot dot-ok";
  else if (["PROVISIONING", "DEPLOYING", "STOPPING"].includes(data.state)) llmDotCls = "dot dot-warn";
  else if (data.state === "ERROR") llmDotCls = "dot dot-err";
  $("llmSlotDot").className = llmDotCls;
  $("llmSlotState").textContent = data.state;

  const llmRm = data.runtime_model || {};
  const llmGpu = (data.gpu_info && data.gpu_info.gpu_name)
    ? compactGpuName(data.gpu_info.gpu_name, data.gpu_info.vram_gb, data.active_gpu_type)
    : `预设 ${data.config.gpu_type}`;
  $("llmSlotMeta").textContent = `${llmGpu} · ${llmRm.quant_label || "-"} · 会话: ${data.active_session_name || cfg.colab_session_name || "qwen4-vibe"}`;
  const llmMetrics = data.live_metrics || {};
  $("llmSlotHwMeta").textContent = data.state === "RUNNING"
    ? `运行 ${fmtSeconds(data.current_runtime_seconds)} · 并发 ${data.active_requests} · GPU ${llmMetrics.gpu_util_pct ?? "--"}% · VRAM ${llmMetrics.vram_used_gb ?? "--"}/${llmMetrics.vram_total_gb ?? "--"} GiB`
    : `阶段: ${data.stage || "idle"} · ${cfg.auto_wake_on_request ? "按需自动唤醒" : "手动启停"}`;

  const llmTimeoutSec = (data.idle_timeout_minutes || 0) * 60;
  const llmAutoOn = data.idle_auto_stop_enabled !== undefined ? !!data.idle_auto_stop_enabled : (data.idle_timeout_minutes > 0);
  if (!llmAutoOn) {
    $("llmSlotCountdown").textContent = data.state === "RUNNING" ? "常驻保活中" : "已关闭";
    $("llmSlotIdleBar").style.width = data.state === "RUNNING" ? "100%" : "0%";
  } else if (data.state === "RUNNING") {
    $("llmSlotCountdown").textContent = data.active_requests > 0 ? "请求进行中" : fmtSeconds(data.idle_remaining_seconds);
    const pct = llmTimeoutSec > 0 ? Math.min(100, (data.idle_remaining_seconds / llmTimeoutSec) * 100) : 0;
    $("llmSlotIdleBar").style.width = `${pct}%`;
  } else {
    $("llmSlotCountdown").textContent = "--:--";
    $("llmSlotIdleBar").style.width = "0%";
  }
  $("llmSlotIdleSub").textContent = llmAutoOn
    ? `Qwen 独立阈值 ${data.idle_timeout_minutes} 分 · 已闲置 ${fmtSeconds(data.idle_elapsed_seconds || 0)}`
    : `Qwen 常驻保活中（阈值 ${data.idle_timeout_minutes} 分已热关闭）`;
  $("btnLlmKeepalive").disabled = data.state !== "RUNNING";
  $("btnLlmToggleIdle").textContent = llmAutoOn ? "热关闭休眠" : "热开启休眠";
  $("btnLlmToggleIdle").className = llmAutoOn ? "mini-btn" : "mini-btn btn-accent";

  // Right card: MiniMax-H3 Media slot independent countdown & controls
  if (!ms) return;
  let mDotCls = "dot";
  if (ms.state === "RUNNING") mDotCls = "dot dot-ok";
  else if (["PROVISIONING", "DEPLOYING", "STOPPING"].includes(ms.state)) mDotCls = "dot dot-warn";
  else if (ms.state === "ERROR") mDotCls = "dot dot-err";
  $("mediaSlotDot").className = mDotCls;
  $("mediaSlotState").textContent = ms.state;

  const mRm = ms.runtime_model || {};
  const mGpu = (ms.gpu_info && ms.gpu_info.gpu_name)
    ? compactGpuName(ms.gpu_info.gpu_name, ms.gpu_info.vram_gb, ms.active_gpu_type)
    : `预设 ${cfg.media_gpu_type || "G4"}`;
  $("mediaSlotMeta").textContent = `${mGpu} · ${mRm.quant_label || "H3"} · 会话: ${ms.active_session_name || cfg.media_session_name || "minimax-h3"}`;
  const mLive = ms.live_metrics || {};
  $("mediaSlotHwMeta").textContent = ms.state === "RUNNING"
    ? `运行 ${fmtSeconds(ms.current_runtime_seconds)} · 任务 ${ms.active_requests} · GPU ${mLive.gpu_util_pct ?? "--"}% · VRAM ${mLive.vram_used_gb ?? "--"}/${mLive.vram_total_gb ?? "--"} GiB`
    : `阶段: ${ms.stage || "idle"} · ${cfg.media_auto_wake_on_request ? "图像/视频请求自动独立唤醒" : "手动启停"}`;

  const mTimeoutSec = (ms.idle_timeout_minutes || 0) * 60;
  const mAutoOn = ms.idle_auto_stop_enabled !== undefined ? !!ms.idle_auto_stop_enabled : (ms.idle_timeout_minutes > 0);
  latestMediaIdleAutoStopEnabled = mAutoOn;
  if (!mAutoOn) {
    $("mediaSlotCountdown").textContent = ms.state === "RUNNING" ? "常驻保活中" : "已关闭";
    $("mediaSlotIdleBar").style.width = ms.state === "RUNNING" ? "100%" : "0%";
  } else if (ms.state === "RUNNING") {
    $("mediaSlotCountdown").textContent = ms.active_requests > 0 ? "生成中" : fmtSeconds(ms.idle_remaining_seconds);
    const pct = mTimeoutSec > 0 ? Math.min(100, (ms.idle_remaining_seconds / mTimeoutSec) * 100) : 0;
    $("mediaSlotIdleBar").style.width = `${pct}%`;
  } else {
    $("mediaSlotCountdown").textContent = "--:--";
    $("mediaSlotIdleBar").style.width = "0%";
  }
  $("mediaSlotIdleSub").textContent = mAutoOn
    ? `H3 独立阈值 ${ms.idle_timeout_minutes} 分 · 已闲置 ${fmtSeconds(ms.idle_elapsed_seconds || 0)}`
    : `H3 常驻保活中（阈值 ${ms.idle_timeout_minutes} 分已热关闭）`;

  if (ms.last_error) {
    $("mediaErrorBanner").textContent = `H3 最近错误：${ms.last_error}`;
    $("mediaErrorBanner").classList.remove("hidden");
  } else {
    $("mediaErrorBanner").classList.add("hidden");
  }

  const mBusy = ["PROVISIONING", "DEPLOYING", "RUNNING", "STOPPING"].includes(ms.state);
  $("btnMediaStart").disabled = mBusy;
  $("btnMediaStop").disabled = ms.state === "STOPPED" || ms.state === "STOPPING";
  $("btnMediaRedeploy").disabled = ms.state !== "RUNNING";
  $("btnMediaKeepalive").disabled = ms.state !== "RUNNING";
  $("btnMediaBenchmark").disabled = ms.state !== "RUNNING";
  $("btnMediaToggleIdle").textContent = mAutoOn ? "热关闭休眠" : "热开启休眠";
  $("btnMediaToggleIdle").className = mAutoOn ? "mini-btn" : "mini-btn btn-accent";

  const mUpg = ms.upgrade_status || {};
  const mUpgBtn = $("btnMediaUpgrade");
  if (ms.state !== "RUNNING" || mUpg.is_optimal) {
    mUpgBtn.disabled = true;
    mUpgBtn.textContent = "⬆ 抢高配卡";
  } else if (mUpg.upgrading) {
    mUpgBtn.disabled = true;
    mUpgBtn.textContent = `⬆ 升配中(${mUpg.target_gpu || "..."})`;
  } else {
    mUpgBtn.disabled = !mUpg.can_upgrade;
    mUpgBtn.textContent = "⬆ 抢高配卡";
  }
}

async function refreshAll(refreshAuth = false) {
  try {
    const statusRes = await apiFetch(`/api/status?refresh_auth=${refreshAuth ? "true" : "false"}`);
    if (!statusRes.ok) return;
    const data = await statusRes.json();

    const activeEngine = data.active_engine || data.config.engine;
    activeRuntimeEngine = data.active_engine || "";
    const rm = data.runtime_model || {};
    const engPrefix = activeEngine === "vllm_fp8"
      ? "vLLM"
      : (activeEngine === "sd_cpp_h3" ? "sd.cpp" : "llama.cpp");
    $("engineBadge").textContent = rm.quant_label
      ? `${engPrefix} · ${rm.quant_label}`
      : (activeEngine === "vllm_fp8"
        ? "vLLM · 原生 FP8"
        : (activeEngine === "sd_cpp_h3" ? "sd.cpp · MiniMax-H3 无审查" : "llama.cpp · GGUF"));

    const cliAuth = data.cli_auth || {};
    const cliDot = $("cliDot");
    if (cliAuth.cli_installed && cliAuth.authenticated) {
      cliDot.className = "dot dot-ok";
      $("cliAccountText").textContent = cliAuth.email || "Colab 已登录";
      $("authBanner").classList.add("hidden");
    } else {
      cliDot.className = "dot dot-warn";
      $("cliAccountText").textContent = "Colab 未授权";
      $("authBanner").textContent = `Colab CLI 状态提醒：${cliAuth.detail || "未登录"}`;
      $("authBanner").classList.remove("hidden");
    }

    const stateDot = $("stateDot");
    latestRuntimeState = data.state;
    $("stateText").textContent = data.state;
    if (data.state === "RUNNING") stateDot.className = "dot dot-ok";
    else if (["PROVISIONING", "DEPLOYING", "STOPPING"].includes(data.state)) stateDot.className = "dot dot-warn";
    else if (data.state === "ERROR") stateDot.className = "dot dot-err";
    else stateDot.className = "dot";

    const isBusy = ["PROVISIONING", "DEPLOYING", "RUNNING", "STOPPING"].includes(data.state);
    $("btnStart").disabled = isBusy;
    $("btnStop").disabled = data.state === "STOPPED" || data.state === "STOPPING";
    $("btnRedeploy").disabled = data.state !== "RUNNING";
    $("btnKeepalive").disabled = data.state !== "RUNNING";
    const upg = data.upgrade_status || {};
    const upgBtn = $("btnUpgradeNow");
    if (upgBtn) {
      if (data.state !== "RUNNING" || upg.is_optimal) {
        upgBtn.disabled = true;
        upgBtn.textContent = "⬆ 抢高配卡";
        upgBtn.title = data.state !== "RUNNING" ? "仅在线运行时可用" : "当前已运行在主选最优显卡";
      } else if (upg.upgrading) {
        upgBtn.disabled = true;
        upgBtn.textContent = `⬆ 升配中(${upg.target_gpu || "..."})`;
        upgBtn.title = upg.stage || "后台正在探测/部署更高顺位显卡";
      } else {
        upgBtn.disabled = !upg.can_upgrade;
        upgBtn.textContent = "⬆ 抢高配卡";
        const nextList = (upg.higher_targets || []).join(" -> ");
        upgBtn.title = nextList ? `后台无中断探测: ${nextList}` : "当前已是最高配置";
      }
    }
    const upgBanner = $("upgradeBanner");
    if (upgBanner) {
      if (data.state === "RUNNING" && upg.upgrading) {
        upgBanner.textContent = `🚀 后台无损升配进行中：${upg.stage || `正在探测/预热 ${upg.target_gpu || "高配显卡"}`}（当前显卡继续零中断响应请求，新卡就绪后将自动切换并彻底关停旧卡）`;
        upgBanner.classList.remove("hidden");
      } else {
        upgBanner.classList.add("hidden");
      }
    }

    if (data.stray_warning) {
      $("strayBanner").textContent = data.stray_warning;
      $("strayBanner").classList.remove("hidden");
    } else {
      $("strayBanner").classList.add("hidden");
    }
    renderDualSlots(data);
    $("btnStopAllSessions").disabled =
      !(data.colab_sessions && data.colab_sessions.length)
      && !data.stray_warning
      && data.state === "STOPPED"
      && latestMediaState === "STOPPED";

    if (data.last_error) {
      $("errorBanner").textContent = `最近错误：${data.last_error}`;
      $("errorBanner").classList.remove("hidden");
    } else {
      $("errorBanner").classList.add("hidden");
    }

    const usage = data.account_usage || {};
    const budgetTag = data.min_cu_balance > 0 ? `护栏 ≥${data.min_cu_balance} CU` : "";
    if (usage.balance_cu !== null && usage.balance_cu !== undefined) {
      $("cardBalanceCu").textContent = `${Number(usage.balance_cu).toFixed(2)} CU`;
      const hrs = usage.estimated_remaining_hours !== null ? `可用 ~${usage.estimated_remaining_hours}h` : "";
      const liveRate = usage.live_usage_rate !== null ? `实时 ${Number(usage.live_usage_rate).toFixed(2)} CU/h` : "";
      const assign = usage.active_assignments !== null ? `活跃 ${usage.active_assignments} 卡` : "";
      renderMetaSegments($("cardBalanceSub"), [liveRate, hrs, assign, budgetTag]);
    } else {
      $("cardBalanceCu").textContent = "-- CU";
      renderMetaSegments($("cardBalanceSub"), [
        `参考 ~${data.cu_rate_per_hour} CU/h`,
        `累计 ${data.total_estimated_cu.toFixed(2)} CU`,
        budgetTag,
      ]);
    }

    let gpuLabel = `未分配 (预设 ${data.config.gpu_type})`;
    let gpuTitle = gpuLabel;
    if (data.gpu_info && data.gpu_info.gpu_name) {
      gpuLabel = compactGpuName(data.gpu_info.gpu_name, data.gpu_info.vram_gb, data.active_gpu_type);
      gpuTitle = `${data.gpu_info.gpu_name} (${data.gpu_info.vram_gb} GiB)`;
    } else if (data.state === "PROVISIONING") {
      gpuLabel = "排队抢卡中...";
    } else if (data.state === "DEPLOYING") {
      gpuLabel = `${data.active_gpu_type || data.config.gpu_type} (装载中)`;
    }
    $("cardGpu").textContent = gpuLabel;
    $("cardGpu").title = gpuTitle;
    const mqEl = $("cardModelQuant");
    if (mqEl) {
      if (rm.is_live) {
        const degHint = rm.engine_degraded ? " [兼容模式]" : "";
        mqEl.style.color = rm.engine_degraded ? "#fbbf24" : "#93c5fd";
        mqEl.textContent = `${rm.quant_label || "-"} · ${rm.model_name || rm.model_source || "-"}${degHint}`;
        mqEl.title = `量化: ${rm.quant_label || "-"} · 模型源: ${rm.model_source || rm.model_name || "-"}`;
      } else {
        mqEl.style.color = "#8a9db8";
        mqEl.textContent = `预设: ${rm.quant_label || "-"} · ${rm.model_name || rm.model_source || "-"}`;
        mqEl.title = `预设仓库: ${rm.model_source || rm.model_name || "-"}`;
      }
    }
    const stageMap = {
      idle: "待机中",
      provisioning: "申请 GPU 中",
      mounting_drive: "挂载 Google Drive",
      installing: "安装依赖/拉取模型",
      loading: "加载权重启动引擎",
      tunneling: "建立安全隧道",
      redeploying: "原地重载参数中",
      running: "运行中",
      stopping: "正在释放实例",
      error: "启动异常",
    };
    const runtimeTags = [];
    if (data.gpu_info && data.gpu_info.vision_enabled) runtimeTags.push("Vision");
    if (data.gpu_info && data.gpu_info.drive_cache_used) runtimeTags.push("Drive缓存");
    if (upg.upgrading && upg.stage) runtimeTags.push(`升配: ${upg.stage}`);
    if (data.state === "RUNNING" || data.state === "DEPLOYING") {
      renderMetaSegments($("cardSessionMeta"), [
        stageMap[data.stage] || data.stage,
        `已运行 ${fmtSeconds(data.current_runtime_seconds)}`,
        ...runtimeTags,
      ]);
    } else if (data.state === "PROVISIONING") {
      renderMetaSegments($("cardSessionMeta"), [stageMap[data.stage] || data.stage]);
    } else {
      renderMetaSegments($("cardSessionMeta"), [
        stageMap[data.stage] || data.stage,
        `上次停止: ${data.last_stop_reason || "无"}`,
      ]);
    }

    const timeoutSec = data.idle_timeout_minutes * 60;
    const autoStopOn = data.idle_auto_stop_enabled !== undefined ? !!data.idle_auto_stop_enabled : data.idle_timeout_minutes > 0;
    latestIdleAutoStopEnabled = autoStopOn;
    $("btnToggleAutoStop").textContent = autoStopOn ? "热关闭" : "热开启";
    $("btnToggleAutoStop").className = autoStopOn ? "mini-btn" : "mini-btn btn-accent";

    if (!autoStopOn) {
      $("cardCountdown").textContent = data.state === "RUNNING" ? "常驻保活中" : "已关闭";
      $("countdownBar").style.width = data.state === "RUNNING" ? "100%" : "0%";
    } else if (data.state === "RUNNING") {
      $("cardCountdown").textContent = data.active_requests > 0 ? "请求进行中" : fmtSeconds(data.idle_remaining_seconds);
      const pct = timeoutSec > 0 ? Math.min(100, (data.idle_remaining_seconds / timeoutSec) * 100) : 0;
      $("countdownBar").style.width = `${pct}%`;
    } else {
      $("cardCountdown").textContent = "--:--";
      $("countdownBar").style.width = "0%";
    }
    const maxHoursNote = data.max_session_hours > 0
      ? (data.session_remaining_seconds !== null && data.session_remaining_seconds !== undefined
          ? `上限 ${data.max_session_hours}h (余 ${fmtSeconds(data.session_remaining_seconds)})`
          : `最长 ${data.max_session_hours}h`)
      : "";
    const schedParts = [];
    if (data.schedule_enabled) {
      if (data.schedule_start_time) schedParts.push(`${data.schedule_start_time}启`);
      if (data.schedule_stop_time) schedParts.push(`${data.schedule_stop_time}停`);
    }
    const schedNote = schedParts.length ? `定时 ${schedParts.join("/")}` : "";
    const baseSubSegments = !autoStopOn
      ? ["心跳与隧道保活中", `累计 ${data.total_estimated_cu.toFixed(1)} CU`]
      : [`空闲阈值 ${data.idle_timeout_minutes} 分`, `累计 ${data.total_estimated_cu.toFixed(1)} CU`];
    renderMetaSegments($("cardTimeoutSub"), [...baseSubSegments, maxHoursNote, schedNote]);

    $("cardActiveReq").textContent = String(data.active_requests);
    const summary = data.access_summary || {};
    const reqParts = [`累计 ${data.total_requests} 次`, `本次 ${data.current_estimated_cu.toFixed(2)} CU`];
    if (summary.avg_output_tps) reqParts.push(`${summary.avg_output_tps} tok/s`);
    if (summary.overall_cache_hit_rate !== null && summary.overall_cache_hit_rate !== undefined) {
      reqParts.push(`缓存 ${summary.overall_cache_hit_rate}%`);
    }
    renderMetaSegments($("cardTotalReq"), reqParts);

    renderTelemetry(data);
    renderSessions(data.colab_sessions);
    renderSubkeys(data.config.api_keys || []);

    gpuProfilesCache = data.gpu_profiles || {};
    if (data.h3_components) h3ComponentsCache = data.h3_components;
    renderPresets(data.presets, data.config);
    $("epBaseUrl").textContent = data.endpoint.base_url;
    $("epAnthropicUrl").textContent = data.endpoint.anthropic_base_url || data.endpoint.base_url.replace(/\/v1$/, "");
    $("epApiKey").textContent = revealedKey || data.endpoint.api_key_masked;
    $("epModelId").textContent = data.endpoint.model_id;

    applyConfigForm(data.config);
    updateH3StudioVisibility();
    await refreshLogsTab();
  } catch (err) {
    // Handled inside apiFetch for 401
  }
}

function renderSubkeys(keys) {
  const wrap = $("subkeyList");
  if (!wrap) return;
  wrap.replaceChildren();
  if (!keys || !keys.length) {
    const empty = document.createElement("div");
    empty.className = "hint";
    empty.textContent = "暂无独立子密钥；可为不同设备创建可单独吊销的专属 API Key";
    wrap.appendChild(empty);
    return;
  }
  keys.forEach((k) => {
    const item = document.createElement("div");
    item.className = "session-item";
    const left = document.createElement("div");
    const title = document.createElement("div");
    title.style.fontWeight = "600";
    title.textContent = `${k.name} · ${k.key_masked}`;
    if (k.quota_exceeded) {
      title.style.color = "#f87171";
      title.textContent += " [已超额]";
    }
    const meta = document.createElement("div");
    meta.className = "session-meta";
    const rpmStr = k.rpm_limit > 0 ? `${k.rpm_limit} RPM` : "RPM不限";
    const quotaStr = k.token_quota > 0 ? `${k.total_tokens || 0}/${k.token_quota} tok` : "额度不限";
    meta.textContent =
      `状态: ${k.enabled ? "已启用" : "已禁用"} · 调用 ${k.request_count || 0} 次 · ` +
      `累计 ${k.total_tokens || 0} tok (P:${k.prompt_tokens || 0} / C:${k.completion_tokens || 0} / 缓存:${k.cached_tokens || 0}) · ` +
      `${rpmStr} · ${quotaStr}`;
    left.append(title, meta);

    const btns = document.createElement("div");
    btns.style.display = "flex";
    btns.style.flexWrap = "wrap";
    btns.style.gap = "6px";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "mini-btn";
    editBtn.textContent = "改配额";
    editBtn.addEventListener("click", async () => {
      const rpmInput = prompt(`设置「${k.name}」的每分钟请求限制 (RPM，0 为不限):`, String(k.rpm_limit || 0));
      if (rpmInput === null) return;
      const quotaInput = prompt(`设置「${k.name}」的总 Token 配额上限 (0 为不限):`, String(k.token_quota || 0));
      if (quotaInput === null) return;
      const rpmVal = Math.max(0, parseInt(rpmInput || "0", 10) || 0);
      const quotaVal = Math.max(0, parseInt(quotaInput || "0", 10) || 0);
      const res = await apiFetch(`/api/keys/${encodeURIComponent(k.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rpm_limit: rpmVal, token_quota: quotaVal }),
      });
      if (res.ok) {
        showToast("已更新子密钥配额");
        await refreshAll();
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.detail || "更新配额失败");
      }
    });

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "mini-btn";
    resetBtn.textContent = "清零用量";
    resetBtn.addEventListener("click", async () => {
      if (!confirm(`确定清零子密钥「${k.name}」的请求计数与 Token 账单吗？`)) return;
      const res = await apiFetch(`/api/keys/${encodeURIComponent(k.id)}/reset-usage`, { method: "POST" });
      if (res.ok) {
        showToast("已清零该子密钥账单用量");
        await refreshAll();
      }
    });

    const tog = document.createElement("button");
    tog.type = "button";
    tog.className = "mini-btn";
    tog.textContent = k.enabled ? "禁用" : "启用";
    tog.addEventListener("click", async () => {
      const res = await apiFetch(`/api/keys/${encodeURIComponent(k.id)}/toggle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !k.enabled }),
      });
      if (res.ok) {
        showToast(k.enabled ? "子密钥已禁用" : "子密钥已启用");
        await refreshAll();
      }
    });

    const del = document.createElement("button");
    del.type = "button";
    del.className = "mini-btn btn-danger";
    del.textContent = "删除";
    del.addEventListener("click", async () => {
      if (!confirm(`确定删除子密钥「${k.name}」吗？删除后对应客户端将立刻失去访问权限。`)) return;
      const res = await apiFetch(`/api/keys/${encodeURIComponent(k.id)}`, { method: "DELETE" });
      if (res.ok) {
        showToast("已删除子密钥");
        await refreshAll();
      }
    });

    btns.append(editBtn, resetBtn, tog, del);
    item.append(left, btns);
    wrap.appendChild(item);
  });
}

async function initAuthAndBoot() {
  try {
    const res = await fetch("/api/auth/status");
    const data = await res.json();
    if (data.authenticated) {
      isAdminAuthenticated = true;
      csrfToken = data.csrf_token;
      if (location.hash === "#status") {
        showPublicView();
      } else {
        showAppView(data.using_initial_password);
      }
      return;
    }
  } catch (_) {}
  isAdminAuthenticated = false;
  showPublicView();
}

function bindEvents() {
  $("btnRefreshPublic").addEventListener("click", () => {
    refreshPublicStatus();
    showToast("已刷新公开运行状态");
  });

  $("btnGoAdmin").addEventListener("click", async () => {
    if (isAdminAuthenticated && csrfToken) {
      history.replaceState(null, "", "#admin");
      showAppView(false);
      return;
    }
    try {
      const res = await fetch("/api/auth/status");
      const data = await res.json();
      if (data.authenticated) {
        csrfToken = data.csrf_token;
        showAppView(data.using_initial_password);
        return;
      }
    } catch (_) {}
    showLoginView();
  });

  $("btnCopyPubModel").addEventListener("click", async () => {
    const mid = $("pubModelId").textContent;
    if (mid && mid !== "-") {
      await navigator.clipboard.writeText(mid);
      showToast("已复制 Model ID");
    }
  });

  $("btnBackToPublic").addEventListener("click", () => {
    history.replaceState(null, "", "#status");
    showPublicView();
  });

  $("btnShowPublic").addEventListener("click", () => {
    history.replaceState(null, "", "#status");
    showPublicView();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearSensitiveUiState();
      stopAllPollers();
    } else if (currentView === "app") {
      refreshAll(false);
      if (!pollTimer) pollTimer = setInterval(() => refreshAll(false), 3000);
    } else if (currentView === "public") {
      refreshPublicStatus();
      if (!pubPollTimer) pubPollTimer = setInterval(() => refreshPublicStatus(), 5000);
    }
  });

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("loginError").textContent = "";
    const password = $("loginPassword").value;
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const data = await res.json();
    if (!res.ok) {
      $("loginError").textContent = data.detail || "登录失败";
      return;
    }
    $("loginPassword").value = "";
    csrfToken = data.csrf_token;
    history.replaceState(null, "", "#admin");
    showAppView(data.using_initial_password);
  });

  $("btnLogout").addEventListener("click", async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    isAdminAuthenticated = false;
    csrfToken = "";
    clearSensitiveUiState();
    history.replaceState(null, "", "#status");
    showPublicView();
  });

  $("btnStart").addEventListener("click", async () => {
    const res = await apiFetch("/api/start", { method: "POST" });
    const data = await res.json();
    showToast(data.message || (res.ok ? "已启动" : "启动失败"));
    await refreshAll();
  });

  $("btnStop").addEventListener("click", async () => {
    const res = await apiFetch("/api/stop", { method: "POST" });
    const data = await res.json();
    showToast(data.message || "已停机");
    await refreshAll();
  });

  $("btnRedeploy").addEventListener("click", async () => {
    if (!confirm("确定不释放当前显卡，直接用最新保存的配置原地重启推理引擎吗？")) return;
    const res = await apiFetch("/api/redeploy", { method: "POST" });
    const data = await res.json();
    showToast(data.message || (res.ok ? "正在原地重载参数" : "重载失败"));
    await refreshAll();
  });

  $("btnUpgradeNow").addEventListener("click", async () => {
    const res = await apiFetch("/api/upgrade-now", { method: "POST" });
    const data = await res.json();
    showToast(data.message || (res.ok ? "已开始后台抢高配卡" : "触发失败"));
    await refreshAll();
  });

  $("btnKeepalive").addEventListener("click", async () => {
    await apiFetch("/api/keepalive", { method: "POST" });
    showToast("已刷新空闲倒计时");
    await refreshAll();
  });

  $("btnToggleAutoStop").addEventListener("click", async () => {
    const nextEnabled = !latestIdleAutoStopEnabled;
    const res = await apiFetch("/api/idle-auto-stop", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: nextEnabled }),
    });
    const d = await res.json();
    showToast(d.message || (nextEnabled ? "已热开启自动停机" : "已热关闭自动停机"));
    await refreshAll();
  });

  $("btnRefreshNow").addEventListener("click", () => {
    refreshAll(true);
    if (activeLogTab === "engine") {
      fetchEngineLogsNow();
    }
    showToast("已刷新状态、监控与余额");
  });

  $("btnStopAllSessions").addEventListener("click", async () => {
    if (!confirm("确定要一键终止账号下所有活跃与野生 Colab 实例吗？这将释放全部后台运行资源并停止计费。")) return;
    const res = await apiFetch("/api/sessions/stop-all", { method: "POST" });
    const d = await res.json().catch(() => ({}));
    showToast(d.message || (res.ok ? "已清理全部会话" : "清理失败"));
    await refreshAll(true);
  });

  $("btnRefreshSessions").addEventListener("click", async () => {
    const res = await apiFetch("/api/sessions?force=true");
    if (res.ok) {
      const d = await res.json();
      renderSessions(d.sessions);
      showToast("已刷新 Colab 会话列表");
    }
  });

  $("btnResetOptimalChain").addEventListener("click", () => {
    const curEng = $("cfgEngine").value;
    if (curEng === "sd_cpp_h3") {
      applyOptimalForSelection("G4", "sd_cpp_h3");
      fallbackChainState = [
        buildOptimalFallbackItem("H100", "sd_cpp_h3"),
        buildOptimalFallbackItem("A100_80G", "sd_cpp_h3"),
        buildOptimalFallbackItem("A100_40G", "sd_cpp_h3"),
        buildOptimalFallbackItem("L4", "sd_cpp_h3"),
      ];
      $("cfgEnableFallback").checked = true;
      $("cfgAutoUpgrade").checked = true;
      configDirty = true;
      renderFallbackChain();
      showToast("已一键填入 G4 -> H100 -> A100 80G -> A100 40G -> L4 MiniMax-H3 最优链路，点击「保存配置」生效");
      return;
    }
    applyOptimalForSelection("G4", "vllm_fp8");
    fallbackChainState = [
      buildOptimalFallbackItem("A100_80G", "llama_cpp_gguf"),
      buildOptimalFallbackItem("A100_40G", "llama_cpp_gguf"),
      buildOptimalFallbackItem("L4", "llama_cpp_gguf"),
      buildOptimalFallbackItem("T4", "llama_cpp_gguf"),
    ];
    $("cfgEnableFallback").checked = true;
    $("cfgAutoUpgrade").checked = true;
    configDirty = true;
    renderFallbackChain();
    showToast("已一键填入 G4 -> A100 80G -> A100 40G -> L4 -> T4 最优链路，点击「保存配置」生效");
  });

  $("btnAddFallback").addEventListener("click", () => {
    const used = new Set(fallbackChainState.map((x) => x.gpu_type));
    const nextGpu = GPU_OPTIONS.find((g) => !used.has(g.value))?.value || "L4";
    fallbackChainState.push(buildOptimalFallbackItem(nextGpu, null));
    configDirty = true;
    renderFallbackChain();
  });

  $("cfgModelFile").addEventListener("change", () => {
    const val = $("cfgModelFile").value;
    const matched = OPTIMAL_GGUF_OPTIONS.find((x) => x.value === val);
    if (matched && matched.repo && $("cfgEngine").value === "llama_cpp_gguf") {
      $("cfgHfRepo").value = matched.repo;
    }
    configDirty = true;
  });

  $("cfgEngine").addEventListener("change", () => {
    const engine = $("cfgEngine").value;
    const gpu = $("cfgGpu").value;
    toggleEngineFields(engine);
    if (gpuProfilesCache[gpu] && !gpuProfilesCache[gpu][engine]) {
      const msg = engine === "sd_cpp_h3"
        ? `当前显卡 (${gpu}) 无预设 H3 挡位，请手动微调权重或切换 G4/H100/A100/L4`
        : `当前显卡 (${gpu}) 显存不足以运行 vLLM FP8，建议切换为 GGUF 或换用 G4/H100/A100 80G`;
      showToast(msg);
    } else if (applyOptimalForSelection(gpu, engine)) {
      showToast("已自动填充该引擎下的最优参数，点击「保存配置」生效");
    }
    configDirty = true;
  });

  $("cfgGpu").addEventListener("change", () => {
    const gpu = $("cfgGpu").value;
    if (applyOptimalForSelection(gpu, null)) {
      showToast("已自动填充该显卡最优参数，点击「保存配置」生效");
    }
    configDirty = true;
  });

  [
    "cfgHfRepo",
    "cfgKvDtype",
    "cfgGpuUtil",
    "cfgMaxSeqs",
    "cfgModelFile",
    "cfgParallel",
    "cfgMmprojFile",
    "cfgH3Mode",
    "cfgH3TeFile",
    "cfgH3VideoFile",
    "cfgH3ImageFile",
    "cfgCtx",
    "cfgIdleMin",
    "cfgDeployTimeoutMin",
    "cfgMaxRounds",
    "cfgRetryInterval",
    "cfgUpgradeInterval",
    "cfgMinCuBalance",
    "cfgMaxSessionHours",
    "cfgCfTunnelUrl",
    "cfgCfTunnelToken",
    "cfgDriveCacheDir",
    "cfgDriveRcloneToken",
    "cfgSchedStart",
    "cfgSchedStop",
    "cfgColabProxy",
    "cfgWebhookUrl",
    "cfgAlias",
    "cfgAuthMode",
    "cfgSession",
    "cfgHfToken",
    "cfgEnableMtp",
    "cfgEnableVision",
    "cfgKvSlotPersist",
    "cfgOffload",
    "cfgEnableDriveCache",
    "cfgSchedEnabled",
    "cfgSchedWeekdays",
    "cfgHighRam",
    "cfgAutoWake",
    "cfgEnableFallback",
    "cfgAutoUpgrade",
    "cfgAdoptSession",
    "cfgAutoRecover",
    "cfgAutoCleanOrphan",
    "cfgRewriteModel",
    "cfgInjectUsage",
    "cfgTrustProxy",
    "cfgAllowUnverified",
    "cfgMediaSlotEnabled",
    "cfgMediaGpu",
    "cfgMediaSession",
    "cfgMediaAlias",
    "cfgMediaIdleMin",
    "cfgMediaDeployTimeoutMin",
    "cfgMediaHighRam",
    "cfgMediaAutoWake",
    "cfgMediaEnableFallback",
    "cfgMediaAutoUpgrade",
  ].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("change", () => { configDirty = true; });
    el.addEventListener("input", () => { configDirty = true; });
  });

  if ($("cfgMediaSlotEnabled")) {
    $("cfgMediaSlotEnabled").addEventListener("change", () => {
      toggleEngineFields($("cfgEngine").value);
    });
  }

  if ($("cfgMediaGpu")) {
    $("cfgMediaGpu").addEventListener("change", () => {
      const mGpu = $("cfgMediaGpu").value;
      const prof = gpuProfilesCache[mGpu] && gpuProfilesCache[mGpu].sd_cpp_h3;
      if (prof) {
        if (typeof prof.high_ram === "boolean" && $("cfgMediaHighRam")) $("cfgMediaHighRam").checked = prof.high_ram;
        if (prof.h3_te_file && $("cfgH3TeFile")) populateH3Select($("cfgH3TeFile"), "te_files", prof.h3_te_file);
        if (prof.h3_video_file && $("cfgH3VideoFile")) populateH3Select($("cfgH3VideoFile"), "video_files", prof.h3_video_file);
        if (prof.h3_image_file && $("cfgH3ImageFile")) populateH3Select($("cfgH3ImageFile"), "image_files", prof.h3_image_file);
        showToast("已自动填充 H3 槽位对应显卡的最优权重，点击「保存配置」生效");
      }
    });
  }

  if ($("btnLlmKeepalive")) {
    $("btnLlmKeepalive").addEventListener("click", async () => {
      await apiFetch("/api/keepalive?slot=llm", { method: "POST" });
      showToast("已刷新 Qwen 槽位空闲倒计时");
      await refreshAll();
    });
  }
  if ($("btnLlmToggleIdle")) {
    $("btnLlmToggleIdle").addEventListener("click", async () => {
      const nextEnabled = !latestIdleAutoStopEnabled;
      const res = await apiFetch("/api/idle-auto-stop?slot=llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const d = await res.json();
      showToast(d.message || (nextEnabled ? "Qwen 已热开启休眠" : "Qwen 已热关闭休眠"));
      await refreshAll();
    });
  }
  if ($("btnMediaStart")) {
    $("btnMediaStart").addEventListener("click", async () => {
      const res = await apiFetch("/api/start?slot=media", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      showToast(d.message || (res.ok ? "MiniMax-H3 槽位已开始启动" : "H3 启动失败"));
      await refreshAll();
    });
  }
  if ($("btnMediaStop")) {
    $("btnMediaStop").addEventListener("click", async () => {
      const res = await apiFetch("/api/stop?slot=media", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      showToast(d.message || "MiniMax-H3 槽位已停机");
      await refreshAll();
    });
  }
  if ($("btnMediaRedeploy")) {
    $("btnMediaRedeploy").addEventListener("click", async () => {
      if (!confirm("确定不释放 H3 当前显卡，直接用最新保存的配置原地重载 MiniMax-H3 引擎吗？")) return;
      const res = await apiFetch("/api/redeploy?slot=media", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      showToast(d.message || (res.ok ? "H3 正在原地重载参数" : "H3 重载失败"));
      await refreshAll();
    });
  }
  if ($("btnMediaUpgrade")) {
    $("btnMediaUpgrade").addEventListener("click", async () => {
      const res = await apiFetch("/api/upgrade-now?slot=media", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      showToast(d.message || (res.ok ? "H3 已开始后台抢高配卡" : "触发失败"));
      await refreshAll();
    });
  }
  if ($("btnMediaKeepalive")) {
    $("btnMediaKeepalive").addEventListener("click", async () => {
      await apiFetch("/api/keepalive?slot=media", { method: "POST" });
      showToast("已刷新 MiniMax-H3 槽位空闲倒计时");
      await refreshAll();
    });
  }
  if ($("btnMediaToggleIdle")) {
    $("btnMediaToggleIdle").addEventListener("click", async () => {
      const nextEnabled = !latestMediaIdleAutoStopEnabled;
      const res = await apiFetch("/api/idle-auto-stop?slot=media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const d = await res.json();
      showToast(d.message || (nextEnabled ? "H3 已热开启自动停机" : "H3 已热关闭自动停机"));
      await refreshAll();
    });
  }
  if ($("btnMediaBenchmark")) {
    $("btnMediaBenchmark").addEventListener("click", async () => {
      const btn = $("btnMediaBenchmark");
      const box = $("benchmarkResult");
      btn.disabled = true;
      btn.textContent = "测速中...";
      if (box) {
        box.classList.remove("hidden");
        box.textContent = "正在探测 MiniMax-H3 媒体槽位健康与生成延迟，请稍候...";
      }
      try {
        const res = await apiFetch("/api/benchmark?slot=media", { method: "POST" });
        const d = await res.json();
        if (!res.ok) {
          if (box) box.textContent = `H3 测速失败：${d.detail || "未知错误"}`;
          showToast(d.detail || "H3 测速失败");
          return;
        }
        const msg = `H3 测速结果 [${d.gpu} · ${d.model} · ${d.h3_mode || "media"}]：探针耗时 ${d.duration_ms}ms（状态正常）`;
        if (box) box.textContent = msg;
        showToast("MiniMax-H3 媒体探针验证完成");
      } finally {
        btn.disabled = false;
        btn.textContent = "⚡ 测速 H3";
      }
    });
  }
  if ($("logSlotFilter")) {
    $("logSlotFilter").addEventListener("change", () => {
      if (activeLogTab === "engine") fetchEngineLogsNow();
      else refreshLogsTab();
    });
  }

  $("cfgCfTunnelToken").addEventListener("input", () => {
    if ($("cfgCfTunnelToken").value.trim()) {
      clearCfTokenPending = false;
    }
  });

  $("btnClearCfToken").addEventListener("click", () => {
    $("cfgCfTunnelToken").value = "";
    $("cfgCfTunnelToken").placeholder = "待清空；点击「保存配置」生效";
    clearCfTokenPending = true;
    configDirty = true;
    showToast("已标记清空固定 Tunnel Token，点击「保存配置」生效");
  });

  $("cfgDriveRcloneToken").addEventListener("input", () => {
    if ($("cfgDriveRcloneToken").value.trim()) {
      clearDriveTokenPending = false;
    }
  });

  $("btnClearDriveToken").addEventListener("click", () => {
    $("cfgDriveRcloneToken").value = "";
    $("cfgDriveRcloneToken").placeholder = "待清空；点击「保存配置」生效";
    clearDriveTokenPending = true;
    configDirty = true;
    showToast("已标记清空 Google Drive 凭据，点击「保存配置」生效");
  });

  async function exportConfigBackup() {
    const res = await apiFetch("/api/config/export");
    if (!res.ok) {
      showToast("导出配置失败");
      return;
    }
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    a.href = url;
    a.download = `colab-controller-config-${day}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("已导出脱敏配置（不含任何密钥）");
  }

  $("btnExportCfg").addEventListener("click", () => exportConfigBackup());
  $("btnImportCfg").addEventListener("click", () => $("cfgImportFile").click());

  $("cfgImportFile").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await apiFetch("/api/config/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ backup: parsed }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.detail || "导入配置校验失败");
        return;
      }
      configDirty = false;
      clearCfTokenPending = false;
      clearDriveTokenPending = false;
      showToast("配置参数导入成功（已保留本机现有密钥）");
      await refreshAll(true);
    } catch (err) {
      showToast("读取或解析备份 JSON 失败");
    }
  });

  $("btnSaveConfig").addEventListener("click", async () => {
    const payload = {
      engine: $("cfgEngine").value,
      gpu_type: $("cfgGpu").value,
      hf_repo: $("cfgHfRepo").value.trim(),
      kv_cache_dtype: $("cfgKvDtype").value,
      gpu_memory_utilization: parseFloat($("cfgGpuUtil").value || "0.90"),
      max_num_seqs: parseInt($("cfgMaxSeqs").value || "4", 10),
      model_file: $("cfgModelFile").value,
      parallel_slots: parseInt($("cfgParallel").value || "2", 10),
      mmproj_file: $("cfgMmprojFile").value.trim(),
      h3_mode: $("cfgH3Mode") ? $("cfgH3Mode").value : "both",
      h3_te_file: $("cfgH3TeFile") ? $("cfgH3TeFile").value : "Sakura-MiniMax-H3-TextEncoder-Uncensored-Q4_K_M-14.05GiB.gguf",
      h3_te_repo: $("cfgH3TeFile")
        ? resolveH3Repo("te_files", $("cfgH3TeFile").value, "webmp3/Sakura-MiniMax-H3-Uncensored-GGUF")
        : "webmp3/Sakura-MiniMax-H3-Uncensored-GGUF",
      h3_video_file: $("cfgH3VideoFile") ? $("cfgH3VideoFile").value : "minimax_h3_fl2va_pruned-Q4_K.gguf",
      h3_video_repo: $("cfgH3VideoFile")
        ? resolveH3Repo("video_files", $("cfgH3VideoFile").value, "unsloth/MiniMax-H3-GGUF")
        : "unsloth/MiniMax-H3-GGUF",
      h3_image_file: $("cfgH3ImageFile") ? $("cfgH3ImageFile").value : "minimax_h3_image_pruned-UD-Q4_K_XL.gguf",
      h3_image_repo: $("cfgH3ImageFile")
        ? resolveH3Repo("image_files", $("cfgH3ImageFile").value, "unsloth/MiniMax-H3-Image-GGUF")
        : "unsloth/MiniMax-H3-Image-GGUF",
      context_size: parseInt($("cfgCtx").value || "131072", 10),
      idle_timeout_minutes: parseInt($("cfgIdleMin").value || "20", 10),
      deploy_timeout_minutes: parseInt($("cfgDeployTimeoutMin").value || "20", 10),
      max_allocation_rounds: parseInt($("cfgMaxRounds").value || "12", 10),
      retry_round_interval_seconds: parseInt($("cfgRetryInterval").value || "20", 10),
      auto_upgrade_interval_seconds: parseInt($("cfgUpgradeInterval").value || "180", 10),
      min_cu_balance: parseFloat($("cfgMinCuBalance").value || "0"),
      max_session_hours: parseFloat($("cfgMaxSessionHours").value || "0"),
      cf_tunnel_public_url: $("cfgCfTunnelUrl").value.trim(),
      drive_cache_dir: $("cfgDriveCacheDir").value.trim(),
      schedule_enabled: $("cfgSchedEnabled").checked,
      schedule_start_time: $("cfgSchedStart").value.trim() || "__CLEAR__",
      schedule_stop_time: $("cfgSchedStop").value.trim() || "__CLEAR__",
      schedule_weekdays_only: $("cfgSchedWeekdays").checked,
      colab_proxy: $("cfgColabProxy").value.trim(),
      webhook_url: $("cfgWebhookUrl").value.trim(),
      model_alias: $("cfgAlias").value.trim(),
      colab_auth_mode: $("cfgAuthMode").value,
      colab_session_name: $("cfgSession").value.trim() || "qwen4-vibe",
      enable_mtp: $("cfgEnableMtp").checked,
      enable_vision: $("cfgEnableVision").checked,
      enable_kv_slot_persistence: $("cfgKvSlotPersist").checked,
      offload_ngram_cpu: $("cfgOffload").checked,
      enable_drive_cache: $("cfgEnableDriveCache").checked,
      high_ram: $("cfgHighRam").checked,
      auto_wake_on_request: $("cfgAutoWake").checked,
      enable_gpu_fallback: $("cfgEnableFallback").checked,
      auto_upgrade_gpu: $("cfgAutoUpgrade").checked,
      adopt_existing_gpu_session: $("cfgAdoptSession").checked,
      auto_recover_on_preempt: $("cfgAutoRecover").checked,
      auto_clean_orphan_sessions: $("cfgAutoCleanOrphan").checked,
      rewrite_model_alias: $("cfgRewriteModel").checked,
      auto_inject_stream_usage: $("cfgInjectUsage").checked,
      trust_proxy_headers: $("cfgTrustProxy").checked,
      allow_unverified_hf_repo: $("cfgAllowUnverified").checked,
      fallback_chain: fallbackChainState,
      media_slot_enabled: $("cfgMediaSlotEnabled") ? $("cfgMediaSlotEnabled").checked : true,
      media_gpu_type: $("cfgMediaGpu") ? $("cfgMediaGpu").value : "G4",
      media_session_name: ($("cfgMediaSession") ? $("cfgMediaSession").value.trim() : "") || "minimax-h3",
      media_model_alias: ($("cfgMediaAlias") ? $("cfgMediaAlias").value.trim() : "") || "minimax-h3-uncensored",
      media_idle_timeout_minutes: parseInt(($("cfgMediaIdleMin") && $("cfgMediaIdleMin").value) || "15", 10),
      media_deploy_timeout_minutes: parseInt(($("cfgMediaDeployTimeoutMin") && $("cfgMediaDeployTimeoutMin").value) || "30", 10),
      media_high_ram: $("cfgMediaHighRam") ? $("cfgMediaHighRam").checked : false,
      media_auto_wake_on_request: $("cfgMediaAutoWake") ? $("cfgMediaAutoWake").checked : true,
      media_enable_gpu_fallback: $("cfgMediaEnableFallback") ? $("cfgMediaEnableFallback").checked : true,
      media_auto_upgrade_gpu: $("cfgMediaAutoUpgrade") ? $("cfgMediaAutoUpgrade").checked : true,
    };
    const tok = $("cfgHfToken").value.trim();
    if (tok) payload.hf_token = tok;
    const cfTok = $("cfgCfTunnelToken").value.trim();
    if (cfTok) {
      payload.cf_tunnel_token = cfTok;
    } else if (clearCfTokenPending) {
      payload.cf_tunnel_token = "__CLEAR__";
    }
    const driveTok = $("cfgDriveRcloneToken").value.trim();
    if (driveTok) {
      payload.drive_rclone_token = driveTok;
    } else if (clearDriveTokenPending) {
      payload.drive_rclone_token = "__CLEAR__";
    }

    const res = await apiFetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      configDirty = false;
      clearCfTokenPending = false;
      clearDriveTokenPending = false;
      $("cfgHfToken").value = "";
      $("cfgCfTunnelToken").value = "";
      $("cfgDriveRcloneToken").value = "";
      showToast("配置已保存");
      await refreshAll(true);
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.detail || "配置校验失败，请检查输入");
    }
  });

  $("btnRevealKey").addEventListener("click", async () => {
    if (revealedKey) {
      revealedKey = "";
      $("btnRevealKey").textContent = "显示";
      await refreshAll();
      return;
    }
    const res = await apiFetch("/api/reveal-key", { method: "POST" });
    if (res.ok) {
      revealedKey = (await res.json()).api_key;
      $("epApiKey").textContent = revealedKey;
      $("btnRevealKey").textContent = "隐藏";
    }
  });

  $("btnCopyKey").addEventListener("click", async () => {
    let key = revealedKey;
    if (!key) {
      const res = await apiFetch("/api/reveal-key", { method: "POST" });
      if (res.ok) key = (await res.json()).api_key;
    }
    if (key) {
      await navigator.clipboard.writeText(key);
      showToast("已复制 Gateway API Key");
    }
  });

  $("btnRotateKey").addEventListener("click", async () => {
    if (!confirm("重置 Gateway API Key 后旧 Key 将立刻失效，确定继续？")) return;
    const res = await apiFetch("/api/rotate-key", { method: "POST" });
    if (res.ok) {
      revealedKey = (await res.json()).api_key;
      $("btnRevealKey").textContent = "隐藏";
      showToast("已生成新的 Gateway API Key");
      await refreshAll();
    }
  });

  $("btnTestWebhook").addEventListener("click", async () => {
    const res = await apiFetch("/api/webhook/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: $("cfgWebhookUrl").value.trim() }),
    });
    const d = await res.json().catch(() => ({}));
    showToast(d.message || d.detail || "测试完成");
  });

  $("btnBenchmark").addEventListener("click", async () => {
    const btn = $("btnBenchmark");
    const box = $("benchmarkResult");
    btn.disabled = true;
    btn.textContent = "测速中...";
    box.classList.remove("hidden");
    box.textContent = "正在连续发送 2 轮短请求测量首字延迟、解码速度与 KV 缓存命中率，请稍候...";
    try {
      const res = await apiFetch("/api/benchmark", { method: "POST" });
      const d = await res.json();
      if (!res.ok) {
        box.textContent = `测速失败：${d.detail || "未知错误"}`;
        return;
      }
      if (d.mode === "media" || d.engine === "sd_cpp_h3") {
        box.textContent = `测速结果 [${d.gpu} · ${d.model} · ${d.h3_mode || "media"}]：媒体生成探针耗时 ${d.duration_ms}ms（状态正常）`;
        showToast("MiniMax-H3 媒体探针验证完成");
        return;
      }
      const hitStr = d.cache_hit_rate !== null && d.cache_hit_rate !== undefined
        ? `${d.cached_tokens ?? 0}/${d.prompt_tokens ?? 0} (${d.cache_hit_rate}%)`
        : "暂未返回";
      box.textContent = `测速结果 [${d.gpu} · ${d.model}]：首轮 TTFT ${d.first_ttft_ms}ms -> 二轮缓存 TTFT ${d.cached_ttft_ms}ms · 输出速度 ${d.output_tps ?? "--"} tok/s · KV 缓存命中 ${hitStr}`;
      showToast("测速与缓存验证完成");
    } finally {
      btn.disabled = false;
      btn.textContent = "⚡ 一键测速 & 缓存验证";
    }
  });

  $("btnCreateSubkey").addEventListener("click", async () => {
    const name = $("newKeyName").value.trim();
    if (!name) {
      showToast("请先输入子密钥备注名");
      return;
    }
    const rpmLimit = Math.max(0, parseInt($("newKeyRpm").value || "0", 10) || 0);
    const tokenQuota = Math.max(0, parseInt($("newKeyQuota").value || "0", 10) || 0);
    const res = await apiFetch("/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, rpm_limit: rpmLimit, token_quota: tokenQuota }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(d.detail || "创建失败");
      return;
    }
    $("newKeyName").value = "";
    $("newKeyRpm").value = "";
    $("newKeyQuota").value = "";
    const banner = $("newSubkeyReveal");
    banner.textContent = `已创建子密钥「${d.entry.name}」，请立即复制妥善保存（仅展示本次明文）：${d.api_key}`;
    banner.classList.remove("hidden");
    try { await navigator.clipboard.writeText(d.api_key); } catch (_) {}
    showToast("子密钥已创建并尝试复制到剪贴板");
    await refreshAll();
  });

  $("btnCopyUrl").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("epBaseUrl").textContent);
    showToast("已复制 Base URL");
  });

  $("btnCopyAnthropicUrl").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("epAnthropicUrl").textContent);
    showToast("已复制 Anthropic Base URL");
  });

  $("btnCopyModel").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("epModelId").textContent);
    showToast("已复制 Model ID");
  });

  $("tabBtnRuntime").addEventListener("click", () => switchLogTab("runtime"));
  $("tabBtnEngine").addEventListener("click", () => switchLogTab("engine"));
  $("tabBtnAccess").addEventListener("click", () => switchLogTab("access"));
  $("tabBtnAudit").addEventListener("click", () => switchLogTab("audit"));

  $("btnCopyLogs").addEventListener("click", async () => {
    const content = activeLogTab === "engine" ? $("tabEngine").textContent : $("tabRuntime").textContent;
    await navigator.clipboard.writeText(content);
    showToast(activeLogTab === "engine" ? "已复制远端引擎日志" : "已复制运行日志");
  });

  $("btnClearAudit").addEventListener("click", async () => {
    const target = activeLogTab === "access" ? "access" : "operations";
    if (!confirm(`确定要清空当前${target === "access" ? " API 调用" : "操作审计"}日志吗？`)) return;
    const res = await apiFetch("/api/audit/clear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target }),
    });
    if (res.ok) {
      showToast("已清空");
      await refreshLogsTab();
    }
  });

  $("btnOpenChangePw").addEventListener("click", () => {
    $("pwModalErr").textContent = "";
    $("pwModal").classList.remove("hidden");
  });

  $("btnClosePwModal").addEventListener("click", () => {
    $("pwModal").classList.add("hidden");
  });

  $("changePwForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("pwModalErr").textContent = "";
    const cur = $("curPassword").value;
    const nw = $("newPassword").value;
    const cf = $("confirmPassword").value;
    if (nw !== cf) {
      $("pwModalErr").textContent = "两次输入的新密码不一致";
      return;
    }
    const res = await apiFetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ current_password: cur, new_password: nw }),
    });
    const data = await res.json();
    if (!res.ok) {
      $("pwModalErr").textContent = data.detail || "修改失败";
      return;
    }
    csrfToken = data.csrf_token;
    $("curPassword").value = "";
    $("newPassword").value = "";
    $("confirmPassword").value = "";
    $("pwModal").classList.add("hidden");
    $("initialPwBanner").classList.add("hidden");
    showToast("管理员密码已更新");
  });

  // MiniMax-H3 Studio Playground interactions
  const h3TabVideo = $("h3TabBtnVideo");
  const h3TabImage = $("h3TabBtnImage");
  if (h3TabVideo && h3TabImage) {
    h3TabVideo.addEventListener("click", () => {
      h3TabVideo.classList.add("active");
      h3TabImage.classList.remove("active");
      $("h3VideoPane").classList.remove("hidden");
      $("h3ImagePane").classList.add("hidden");
    });
    h3TabImage.addEventListener("click", () => {
      h3TabImage.classList.add("active");
      h3TabVideo.classList.remove("active");
      $("h3ImagePane").classList.remove("hidden");
      $("h3VideoPane").classList.add("hidden");
    });
  }

  const h3SubMode = $("h3VidSubMode");
  if (h3SubMode) {
    const syncSubModeFields = () => {
      const m = h3SubMode.value;
      $("h3VidFl2vFields").classList.toggle("hidden", m !== "fl2va");
      $("h3VidRefFields").classList.toggle("hidden", m !== "ref2va");
    };
    h3SubMode.addEventListener("change", syncSubModeFields);
    syncSubModeFields();
  }

  if ($("btnH3CancelVideo")) {
    $("btnH3CancelVideo").addEventListener("click", () => {
      stopH3VideoPolling();
      $("h3VidStatus").textContent = "已停止前端状态轮询（远端队列如仍在执行可查看日志或稍后用作业 ID 查询）。";
    });
  }

  if ($("btnH3GenVideo")) {
    $("btnH3GenVideo").addEventListener("click", async () => {
      const prompt = $("h3VidPrompt").value.trim();
      if (!prompt) {
        showToast("请先输入视频提示词");
        return;
      }
      stopH3VideoPolling();
      h3VideoAbortPoll = false;
      const btnGen = $("btnH3GenVideo");
      const btnCancel = $("btnH3CancelVideo");
      const statusEl = $("h3VidStatus");
      const dlBtn = $("btnH3DownloadVideo");
      const wrapEl = $("h3VidPreviewWrap");
      const player = $("h3VideoPlayer");

      btnGen.disabled = true;
      btnGen.textContent = "提交生成中...";
      dlBtn.classList.add("hidden");
      wrapEl.classList.add("hidden");
      statusEl.textContent = "正在向网关提交 /v1/videos 任务...";

      try {
        const subMode = $("h3VidSubMode").value;
        const size = $("h3VidSize").value;
        const videoFrames = parseInt($("h3VidFrames").value || "73", 10);
        const steps = parseInt($("h3VidSteps").value || "20", 10);
        const seed = parseInt($("h3VidSeed").value || "-1", 10);
        const negPrompt = $("h3VidNegPrompt").value.trim();

        const initFile = subMode === "fl2va" && $("h3VidInitImage").files ? $("h3VidInitImage").files[0] : null;
        const endFile = subMode === "fl2va" && $("h3VidEndImage").files ? $("h3VidEndImage").files[0] : null;
        const refFiles = subMode === "ref2va" && $("h3VidRefImages").files ? Array.from($("h3VidRefImages").files) : [];

        let res;
        if (initFile || endFile || refFiles.length > 0) {
          const fd = new FormData();
          fd.append("model", "minimax-h3");
          fd.append("prompt", prompt);
          if (negPrompt) fd.append("negative_prompt", negPrompt);
          fd.append("size", size);
          fd.append("video_frames", String(videoFrames));
          fd.append("steps", String(steps));
          fd.append("seed", String(seed));
          if (initFile) fd.append("init_image", initFile);
          if (endFile) fd.append("end_image", endFile);
          refFiles.forEach((f) => fd.append("ref_images[]", f));
          res = await apiFetch("/v1/videos", { method: "POST", body: fd });
        } else {
          res = await apiFetch("/v1/videos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "minimax-h3",
              prompt,
              negative_prompt: negPrompt,
              size,
              video_frames: videoFrames,
              steps,
              seed,
            }),
          });
        }

        const job = await res.json().catch(() => ({}));
        if (!res.ok) {
          const errMsg = job?.error?.message || job?.detail?.error?.message || job?.detail || `HTTP ${res.status}`;
          statusEl.textContent = `提交失败：${errMsg}`;
          stopH3VideoPolling();
          return;
        }

        const jobId = job.id;
        btnCancel.classList.remove("hidden");
        const startAt = Date.now();
        const pollOnce = async () => {
          if (h3VideoAbortPoll) return;
          try {
            const pRes = await apiFetch(`/v1/videos/${encodeURIComponent(jobId)}`);
            const st = await pRes.json().catch(() => ({}));
            if (!pRes.ok) {
              statusEl.textContent = `轮询异常 (HTTP ${pRes.status})：${st?.detail || "请重试"}`;
              stopH3VideoPolling();
              return;
            }
            const elapsedSec = ((Date.now() - startAt) / 1000).toFixed(1);
            const prog = st.progress !== undefined ? `${st.progress}%` : "-";
            const detail = st.stage_detail || st.stage || "-";
            statusEl.textContent = `作业 ${jobId} · 状态: ${st.status} (${detail}) · 进度: ${prog} · 已耗时 ${elapsedSec}s`;
            if (st.status === "completed") {
              stopH3VideoPolling();
              const contentUrl = `/v1/videos/${encodeURIComponent(jobId)}/content`;
              player.src = contentUrl;
              dlBtn.href = contentUrl;
              dlBtn.download = `${jobId}.mp4`;
              dlBtn.classList.remove("hidden");
              wrapEl.classList.remove("hidden");
              statusEl.textContent = `有声视频生成完成 (${jobId}) · 总耗时 ${elapsedSec}s`;
              showToast("MiniMax-H3 有声视频生成完成");
            } else if (st.status === "failed" || st.status === "cancelled") {
              stopH3VideoPolling();
              statusEl.textContent = `视频生成${st.status === "failed" ? "失败" : "已取消"}：${st?.error?.message || "未知原因"}`;
            }
          } catch (err) {
            stopH3VideoPolling();
            statusEl.textContent = `轮询中断：${err?.message || "网络异常"}`;
          }
        };
        await pollOnce();
        if (!h3VideoAbortPoll) {
          h3VideoPollTimer = setInterval(pollOnce, 2000);
        }
      } catch (err) {
        stopH3VideoPolling();
        statusEl.textContent = `请求异常：${err?.message || err}`;
      }
    });
  }

  if ($("btnH3CopyVideoCurl")) {
    $("btnH3CopyVideoCurl").addEventListener("click", async () => {
      const base = $("epBaseUrl").textContent && $("epBaseUrl").textContent !== "-"
        ? $("epBaseUrl").textContent.replace(/\/+$/, "")
        : `${window.location.origin}/v1`;
      const prompt = ($("h3VidPrompt").value.trim() || "A cyberpunk street at night in rain, natural ambient audio").replace(/'/g, "'\\''");
      const size = $("h3VidSize").value || "848x480";
      const frames = $("h3VidFrames").value || "73";
      const cmd = `curl -s ${base}/videos \\\n  -H "Authorization: Bearer YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"minimax-h3","prompt":"${prompt}","size":"${size}","video_frames":${frames},"steps":20}'`;
      await navigator.clipboard.writeText(cmd);
      showToast("已复制 /v1/videos 调用命令");
    });
  }

  if ($("btnH3CancelImage")) {
    $("btnH3CancelImage").addEventListener("click", () => {
      stopH3ImagePolling();
      $("h3ImgStatus").textContent = "已停止图像任务轮询（后台队列如仍在执行可在稍后使用任务 ID 查询）。";
    });
  }

  if ($("btnH3GenImage")) {
    $("btnH3GenImage").addEventListener("click", async () => {
      const prompt = $("h3ImgPrompt").value.trim();
      if (!prompt) {
        showToast("请先输入图像提示词");
        return;
      }
      stopH3ImagePolling();
      h3ImageAbortPoll = false;
      const btn = $("btnH3GenImage");
      const btnCancel = $("btnH3CancelImage");
      const statusEl = $("h3ImgStatus");
      const wrapEl = $("h3ImgPreviewWrap");
      const imgEl = $("h3ImagePreview");
      const dlBtn = $("btnH3DownloadImage");

      btn.disabled = true;
      btn.textContent = "提交图像任务...";
      dlBtn.classList.add("hidden");
      wrapEl.classList.add("hidden");

      const editFiles = $("h3ImgEditFiles").files ? Array.from($("h3ImgEditFiles").files) : [];
      const isEdit = editFiles.length > 0;
      const size = $("h3ImgSize").value || "1024x1024";
      const steps = parseInt($("h3ImgSteps").value || "6", 10);
      const seed = parseInt($("h3ImgSeed").value || "-1", 10);
      statusEl.textContent = isEdit
        ? `正在提交 /v1/images/edits?async=1（融合 ${editFiles.length} 张参考图，${steps} 步）...`
        : `正在提交 /v1/images/generations?async=1（${size}，${steps} 步）...`;

      const startAt = Date.now();
      try {
        let res;
        if (isEdit) {
          const fd = new FormData();
          fd.append("model", "minimax-h3-image");
          fd.append("prompt", prompt);
          fd.append("size", size);
          fd.append("steps", String(steps));
          fd.append("seed", String(seed));
          fd.append("response_format", "b64_json");
          editFiles.forEach((f) => fd.append("image", f));
          res = await apiFetch("/v1/images/edits?async=1", { method: "POST", body: fd });
        } else {
          res = await apiFetch("/v1/images/generations?async=1", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "minimax-h3-image",
              prompt,
              size,
              steps,
              seed,
              response_format: "b64_json",
            }),
          });
        }
        const job = await res.json().catch(() => ({}));
        if (!res.ok) {
          const errMsg = job?.error?.message || job?.detail?.error?.message || job?.detail || `HTTP ${res.status}`;
          statusEl.textContent = `图像任务提交失败：${errMsg}`;
          stopH3ImagePolling();
          return;
        }

        const renderDone = (payload) => {
          const item = Array.isArray(payload.data) ? payload.data[0] : null;
          const src = item && item.b64_json
            ? `data:image/png;base64,${item.b64_json}`
            : (payload.content_url || (item && item.url ? item.url : ""));
          if (!src) {
            statusEl.textContent = "上游未返回有效图像数据";
            return;
          }
          imgEl.src = src;
          dlBtn.href = src;
          dlBtn.download = `minimax-h3-${Date.now()}.png`;
          dlBtn.classList.remove("hidden");
          wrapEl.classList.remove("hidden");
          statusEl.textContent = `图像${isEdit ? "编辑" : "生成"}完成 · 总耗时 ${((Date.now() - startAt) / 1000).toFixed(1)}s`;
          showToast("H3-Image 出图完成");
        };

        if (Array.isArray(job.data) && job.data.length > 0 && (!job.status || job.status === "completed")) {
          stopH3ImagePolling();
          renderDone(job);
          return;
        }

        const jobId = job.id;
        btn.textContent = "异步出图中...";
        if (btnCancel) btnCancel.classList.remove("hidden");
        const pollOnce = async () => {
          if (h3ImageAbortPoll) return;
          try {
            const pRes = await apiFetch(`/v1/images/tasks/${encodeURIComponent(jobId)}`);
            const st = await pRes.json().catch(() => ({}));
            if (!pRes.ok) {
              statusEl.textContent = `轮询异常 (HTTP ${pRes.status})：${st?.error?.message || st?.detail || "请重试"}`;
              stopH3ImagePolling();
              return;
            }
            const elapsedSec = ((Date.now() - startAt) / 1000).toFixed(1);
            const prog = st.progress !== undefined ? `${st.progress}%` : "-";
            const detail = st.stage_detail || st.stage || "-";
            statusEl.textContent = `图像任务 ${jobId} · 状态: ${st.status} (${detail}) · 进度: ${prog} · 已耗时 ${elapsedSec}s`;
            if (st.status === "completed") {
              stopH3ImagePolling();
              renderDone(st);
            } else if (st.status === "failed" || st.status === "cancelled") {
              stopH3ImagePolling();
              statusEl.textContent = `图像生成${st.status === "failed" ? "失败" : "已取消"}：${st?.error?.message || "未知原因"}`;
            }
          } catch (err) {
            stopH3ImagePolling();
            statusEl.textContent = `轮询中断：${err?.message || "网络异常"}`;
          }
        };
        await pollOnce();
        if (!h3ImageAbortPoll) {
          h3ImagePollTimer = setInterval(pollOnce, 1500);
        }
      } catch (err) {
        stopH3ImagePolling();
        statusEl.textContent = `图像请求异常：${err?.message || err}`;
      }
    });
  }

  if ($("btnH3CopyImageCurl")) {
    $("btnH3CopyImageCurl").addEventListener("click", async () => {
      const base = $("epBaseUrl").textContent && $("epBaseUrl").textContent !== "-"
        ? $("epBaseUrl").textContent.replace(/\/+$/, "")
        : `${window.location.origin}/v1`;
      const prompt = ($("h3ImgPrompt").value.trim() || "cyberpunk rain alley, cinematic photo").replace(/'/g, "'\\''");
      const size = $("h3ImgSize").value || "1024x1024";
      const steps = $("h3ImgSteps").value || "6";
      const cmd = `curl -s "${base}/images/generations?async=1" \\\n  -H "Authorization: Bearer YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"minimax-h3-image","prompt":"${prompt}","size":"${size}","steps":${steps},"response_format":"b64_json"}'`;
      await navigator.clipboard.writeText(cmd);
      showToast("已复制 /v1/images/generations?async=1 异步命令");
    });
  }
}

bindEvents();
initAuthAndBoot();
