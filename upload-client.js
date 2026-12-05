(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const config = window.SITE_UPLOAD_CONFIG || {};
  const apiBase = String(config.apiBaseUrl || "").trim().replace(/\/+$/, "");
  const SESSION_KEY = "yang-photo-upload-session";
  const MAX_FILE_BYTES = 25 * 1024 * 1024;
  const MAX_BATCH_BYTES = 28 * 1024 * 1024;
  const MAX_BATCH_FILES = 20;
  const allowedExtensions = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif", "heic", "heif", "bmp", "tif", "tiff"]);

  const overlay = $("upload-overlay");
  const openButton = $("upload-open");
  const closeButton = $("upload-close");
  const loginButton = $("upload-login");
  const logoutButton = $("upload-logout");
  const authStatus = $("upload-auth-status");
  const fileArea = $("upload-file-area");
  const fileInput = $("upload-input");
  const dropZone = $("upload-drop-zone");
  const fileList = $("upload-file-list");
  const progress = $("upload-progress");
  const results = $("upload-results");
  const submitButton = $("upload-submit");
  const introVideoInput = $("intro-video-input");
  const introVideoSelectButton = $("intro-video-select");
  const introVideoSubmitButton = $("intro-video-submit");
  const introVideoStatus = $("intro-video-status");
  const MAX_INTRO_VIDEO_BYTES = 12 * 1024 * 1024;

  if (!overlay || !openButton || !closeButton || !loginButton || !authStatus) return;

  let sessionId = "";
  let currentUser = "";
  let selectedFiles = [];
  let busy = false;

  function consumeAuthFragment() {
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    const params = new URLSearchParams(hash);
    const receivedSession = params.get("upload-session");
    const errorCode = params.get("upload-error");
    if (receivedSession && /^[A-Za-z0-9_-]{60,3000}$/.test(receivedSession)) {
      sessionStorage.setItem(SESSION_KEY, receivedSession);
      history.replaceState(null, "", window.location.pathname + window.location.search + "#gallery");
      openModal();
      setProgress("GitHub 登录已完成，正在验证上传权限……");
    } else if (errorCode) {
      history.replaceState(null, "", window.location.pathname + window.location.search + "#gallery");
      openModal();
      const messages = {
        cancelled: "你取消了 GitHub 授权。",
        not_allowed: "当前 GitHub 账号不是网站管理员账号。",
        app_not_installed: "GitHub App 尚未安装到网站仓库，或缺少 Contents 写入权限。",
        invalid_state: "授权校验未通过，请重新登录。",
        oauth_failed: "GitHub 授权失败，请重新尝试。",
        server_setup: "上传服务配置不完整，请检查 Cloudflare Worker 设置。"
      };
      setProgress(messages[errorCode] || "登录没有完成，请重新尝试。");
    }
  }

  function openModal() {
    overlay.classList.add("open");
    overlay.setAttribute("aria-hidden", "false");
    $("menu-panel")?.classList.remove("open");
    $("menu-button")?.classList.remove("open");
  }

  function closeModal() {
    overlay.classList.remove("open");
    overlay.setAttribute("aria-hidden", "true");
  }

  function setProgress(message) {
    if (progress) progress.textContent = message || "";
  }

  function showResult(message, href) {
    const row = document.createElement("div");
    row.className = "upload-result-row";
    const label = document.createElement("span");
    label.textContent = message;
    row.appendChild(label);
    if (href) {
      const link = document.createElement("a");
      link.href = href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "在 GitHub 中查看";
      row.appendChild(link);
    }
    results.appendChild(row);
    return row;
  }

  function addPortfolioAction(row, imagePath, fileName) {
    const action = document.createElement("button");
    action.type = "button";
    action.className = "upload-secondary upload-add-project";
    action.textContent = "加入作品集";

    const form = document.createElement("form");
    form.className = "upload-project-form";
    form.hidden = true;

    const makeField = (labelText, tagName, value, maxLength, placeholder) => {
      const label = document.createElement("label");
      label.className = "upload-project-field";
      label.textContent = labelText;
      const input = document.createElement(tagName);
      if (tagName === "input") input.type = "text";
      input.maxLength = maxLength;
      input.value = value;
      input.placeholder = placeholder || "";
      if (tagName === "textarea") input.rows = 3;
      input.required = labelText !== "作品说明";
      label.appendChild(input);
      return { label, input };
    };

    const defaultTitle = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 80);
    const titleField = makeField("作品标题", "input", defaultTitle, 80, "为这张照片填写标题");
    const categoryField = makeField("作品分类", "input", "摄影记录", 40, "例如：城市夜景");
    const descField = makeField("作品说明", "textarea", "", 240, "可填写拍摄地点、时间或创作说明");
    const controls = document.createElement("div");
    controls.className = "upload-project-controls";
    const saveButton = document.createElement("button");
    saveButton.type = "submit";
    saveButton.className = "upload-primary";
    saveButton.textContent = "确认加入";
    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "upload-secondary";
    cancelButton.textContent = "取消";
    const feedback = document.createElement("p");
    feedback.className = "upload-project-feedback";
    feedback.setAttribute("aria-live", "polite");
    controls.append(saveButton, cancelButton);
    form.append(titleField.label, categoryField.label, descField.label, controls, feedback);

    action.addEventListener("click", () => {
      form.hidden = !form.hidden;
      if (!form.hidden) titleField.input.focus();
    });
    cancelButton.addEventListener("click", () => {
      form.hidden = true;
      feedback.textContent = "";
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (busy || !sessionId) return;
      const title = titleField.input.value.trim();
      const category = categoryField.input.value.trim();
      if (!title || !category) {
        feedback.textContent = "请填写作品标题和分类。";
        return;
      }
      saveButton.disabled = true;
      cancelButton.disabled = true;
      feedback.textContent = "正在保存作品集记录……";
      try {
        const data = await apiRequest("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            path: imagePath,
            title,
            category,
            desc: descField.input.value.trim()
          })
        });
        feedback.textContent = data.alreadyAdded
          ? "这张照片已经在作品集中。"
          : "已加入作品集。刷新网站后会显示在首页 3D 影集和作品档案页面。";
        action.textContent = "已加入作品集";
        action.disabled = true;
        form.hidden = true;
      } catch (error) {
        feedback.textContent = "加入失败：" + error.message;
      } finally {
        saveButton.disabled = false;
        cancelButton.disabled = false;
      }
    });

    row.append(action, form);
  }

  function formatSize(size) {
    if (size < 1024 * 1024) return (size / 1024).toFixed(0) + " KB";
    return (size / 1024 / 1024).toFixed(2) + " MB";
  }

  function fileExtension(file) {
    const name = file.name || "";
    const index = name.lastIndexOf(".");
    return index >= 0 ? name.slice(index + 1).toLowerCase() : "";
  }

  function renderFiles() {
    fileList.replaceChildren();
    selectedFiles.forEach((file) => {
      const item = document.createElement("li");
      const name = document.createElement("span");
      const size = document.createElement("span");
      name.textContent = file.name;
      size.className = "upload-file-size";
      size.textContent = formatSize(file.size);
      item.append(name, size);
      fileList.appendChild(item);
    });
    submitButton.disabled = busy || !sessionId || selectedFiles.length === 0;
  }

  async function apiRequest(path, options) {
    const response = await fetch(apiBase + path, {
      ...options,
      headers: {
        ...(options && options.headers ? options.headers : {}),
        Authorization: "Bearer " + sessionId
      },
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) {
        sessionStorage.removeItem(SESSION_KEY);
        sessionId = "";
        currentUser = "";
        updateAuthUi();
      }
      throw new Error(data.error || "请求失败（" + response.status + "）");
    }
    return data;
  }

  function updateAuthUi() {
    const configured = Boolean(apiBase);
    loginButton.hidden = Boolean(sessionId);
    logoutButton.hidden = !sessionId;
    fileArea.hidden = !sessionId;
    if (introVideoSubmitButton) introVideoSubmitButton.disabled = !sessionId || !selectedIntroVideo || busy;
    if (!configured) {
      loginButton.disabled = true;
      authStatus.textContent = "上传服务尚未连接。完成 cloudflare/UPLOAD_SETUP.md 中的 Cloudflare 与 GitHub App 配置后，把 Worker 地址填入 upload-config.js。";
    } else if (sessionId) {
      loginButton.disabled = true;
      authStatus.textContent = "已登录 GitHub：" + currentUser + "。上传后可将照片加入首页 3D 影集和作品档案。";
    } else {
      loginButton.disabled = false;
      authStatus.textContent = "尚未登录。只有指定的 GitHub 账号可以上传。";
    }
    renderFiles();
  }

  async function verifySession() {
    if (!apiBase) {
      updateAuthUi();
      return;
    }
    sessionId = sessionStorage.getItem(SESSION_KEY) || "";
    if (!sessionId) {
      updateAuthUi();
      return;
    }
    try {
      const data = await apiRequest("/api/me", { method: "GET" });
      currentUser = data.login || "";
    } catch (error) {
      sessionId = "";
      currentUser = "";
      setProgress(error.message);
    }
    updateAuthUi();
  }

  function selectFiles(files) {
    selectedFiles = Array.from(files || []).filter((file) => {
      const valid = allowedExtensions.has(fileExtension(file));
      if (!valid) showResult("已跳过不支持的文件：" + file.name);
      return valid;
    });
    results.replaceChildren();
    setProgress(selectedFiles.length ? "已选择 " + selectedFiles.length + " 张图片。" : "请选择图片文件。");
    renderFiles();
  }


  let selectedIntroVideo = null;

  function updateIntroVideoSelection(file) {
    selectedIntroVideo = null;
    if (!file) {
      introVideoStatus.textContent = "尚未选择视频。";
      introVideoSubmitButton.disabled = true;
      return;
    }
    if (!/\.mp4$/i.test(file.name) || (file.type && file.type !== "video/mp4")) {
      introVideoStatus.textContent = "请选择 MP4 格式的视频文件。";
      introVideoSubmitButton.disabled = true;
      return;
    }
    if (file.size <= 0 || file.size > MAX_INTRO_VIDEO_BYTES) {
      introVideoStatus.textContent = "视频不能为空，且文件大小不能超过 12 MB。";
      introVideoSubmitButton.disabled = true;
      return;
    }
    selectedIntroVideo = file;
    introVideoStatus.textContent = "已选择：" + file.name + "（" + formatSize(file.size) + "）。";
    introVideoSubmitButton.disabled = !sessionId || busy;
  }

  async function waitForIntroVideoPublished(expectedSize) {
    const deadline = Date.now() + 180000;
    let attempt = 0;
    while (Date.now() < deadline) {
      attempt += 1;
      try {
        const assetUrl = new URL("assets/splash-intro-v05.mp4", document.baseURI);
        assetUrl.searchParams.set("verify", String(Date.now()) + "-" + attempt);
        const response = await fetch(assetUrl, { method: "HEAD", cache: "no-store" });
        if (response.ok) {
          const publishedSize = Number(response.headers.get("Content-Length") || 0);
          if (!publishedSize || publishedSize === expectedSize) return true;
        }
      } catch {
        // Pages may still be deploying. Retry until the verification window ends.
      }
      introVideoStatus.textContent = "视频已提交到 GitHub，正在等待网站发布资源……";
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    return false;
  }

  async function uploadIntroVideo() {
    if (busy || !sessionId || !selectedIntroVideo) return;
    const file = selectedIntroVideo;
    busy = true;
    introVideoSubmitButton.disabled = true;
    introVideoSelectButton.disabled = true;
    introVideoInput.disabled = true;
    introVideoStatus.textContent = "正在原样上传 MP4……";
    try {
      const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      const isMp4 = bytes.length >= 8 &&
        String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) === "ftyp";
      if (!isMp4) throw new Error("文件内容不是有效的 MP4 容器。");

      const data = await apiRequest("/api/upload-intro-video", {
        method: "POST",
        headers: {
          "Content-Type": "video/mp4",
          "X-Upload-Filename": file.name
        },
        body: file
      });
      introVideoStatus.textContent = "GitHub 已保存原始视频，正在等待 Pages 发布……";
      const published = await waitForIntroVideoPublished(file.size);
      if (published) {
        introVideoStatus.textContent = "开场视频已上线并验证可访问。路径：assets/splash-intro-v05.mp4";
      } else {
        introVideoStatus.textContent = "视频已提交到 GitHub，但 3 分钟内未确认 Pages 发布。不要重复上传；可查看提交记录：" + (data.commitSha || "");
      }
      selectedIntroVideo = null;
      introVideoInput.value = "";
    } catch (error) {
      introVideoStatus.textContent = "视频上传失败：" + error.message;
    } finally {
      busy = false;
      introVideoSelectButton.disabled = false;
      introVideoInput.disabled = false;
      introVideoSubmitButton.disabled = !sessionId || !selectedIntroVideo;
      renderFiles();
    }
  }

  function buildUploadBatches(files) {
    const batches = [];
    let batch = [];
    let batchBytes = 0;
    files.forEach((file) => {
      if (batch.length && (batchBytes + file.size > MAX_BATCH_BYTES || batch.length >= MAX_BATCH_FILES)) {
        batches.push(batch);
        batch = [];
        batchBytes = 0;
      }
      batch.push(file);
      batchBytes += file.size;
    });
    if (batch.length) batches.push(batch);
    return batches;
  }

  async function waitForPublishedWorks(items) {
    const expectedPaths = items.map((item) => String(item.src || "")).filter(Boolean);
    if (!expectedPaths.length) return false;
    const deadline = Date.now() + 180000;
    let attempt = 0;

    while (Date.now() < deadline) {
      attempt += 1;
      try {
        const manifestUrl = new URL("data/portfolio.json", document.baseURI);
        manifestUrl.searchParams.set("verify", String(Date.now()) + "-" + attempt);
        const response = await fetch(manifestUrl, { cache: "no-store" });
        if (response.ok) {
          const manifest = await response.json();
          const published = new Set((Array.isArray(manifest.items) ? manifest.items : []).map((item) => item && item.src));
          if (expectedPaths.every((path) => published.has(path))) {
            const assets = await Promise.all(expectedPaths.map(async (path) => {
              const assetUrl = new URL(path, document.baseURI);
              const assetResponse = await fetch(assetUrl, { method: "HEAD", cache: "no-store" });
              return assetResponse.ok;
            }));
            if (assets.every(Boolean)) return true;
          }
        }
      } catch {
        // GitHub Pages may still be publishing; retry until the verification window ends.
      }
      setProgress("图片和作品记录已提交，正在等待网站发布完成……");
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    return false;
  }

  async function uploadSelectedFiles() {
    if (busy || !sessionId || !selectedFiles.length) return;
    busy = true;
    submitButton.disabled = true;
    fileInput.disabled = true;

    let success = 0;
    let failed = 0;
    let allPublished = true;
    const validFiles = [];

    selectedFiles.forEach((file) => {
      if (file.size > MAX_FILE_BYTES) {
        failed += 1;
        showResult("未上传（单张超过 25 MB）：" + file.name);
      } else if (file.size <= 0) {
        failed += 1;
        showResult("未上传（文件为空）：" + file.name);
      } else {
        validFiles.push(file);
      }
    });

    const batches = buildUploadBatches(validFiles);
    for (let index = 0; index < batches.length; index += 1) {
      const batch = batches[index];
      const formData = new FormData();
      batch.forEach((file) => formData.append("files", file, file.name));
      setProgress("正在上传并发布第 " + (index + 1) + "/" + batches.length + " 批，共 " + batch.length + " 张图片……");

      try {
        const data = await apiRequest("/api/upload-batch", {
          method: "POST",
          body: formData
        });
        const items = Array.isArray(data.items) ? data.items : [];
        if (!data.success || items.length !== batch.length) {
          throw new Error("服务器返回的作品记录数量不完整。");
        }

        success += items.length;
        const published = await waitForPublishedWorks(items);
        if (!published) allPublished = false;

        items.forEach((item) => {
          const path = String(item.src || "");
          const href = path
            ? "https://github.com/hhuo09276-crypto/-my-website/blob/main/" + path.split("/").map(encodeURIComponent).join("/")
            : "";
          showResult(
            (published ? "已上线并加入影集：" : "已提交作品集，网站发布尚未确认：") + String(item.title || path),
            href
          );
        });

        if (!published) {
          const pendingFiles = batches.slice(index + 1).flat();
          pendingFiles.forEach((file) => {
            failed += 1;
            showResult("暂未上传（上一批网站发布尚未确认，请稍后重新选择）：" + file.name);
          });
          break;
        }
      } catch (error) {
        failed += batch.length;
        batch.forEach((file) => showResult("上传或发布失败：" + file.name + " — " + error.message));
      }
    }

    busy = false;
    fileInput.disabled = false;
    selectedFiles = [];
    fileInput.value = "";
    renderFiles();

    if (success && allPublished && !failed) {
      setProgress("完成：成功 " + success + " 张，均已确认在网站发布。刷新页面即可在 3D 影集和作品档案中查看。原图未压缩或转码。");
    } else if (success) {
      setProgress("处理完成：成功提交 " + success + " 张，失败 " + failed + " 张。部分照片的网站发布尚未确认；请先查看上方结果，勿重复上传已提交的照片。");
    } else {
      setProgress("处理完成：成功 0 张，失败 " + failed + " 张。请根据上方错误信息处理后重试。");
    }
  }

  openButton.addEventListener("click", openModal);
  closeButton.addEventListener("click", closeModal);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overlay.classList.contains("open")) closeModal();
  });

  loginButton.addEventListener("click", () => {
    if (!apiBase) {
      setProgress("上传服务尚未配置，请先完成 Cloudflare Worker 部署。");
      return;
    }
    window.location.assign(apiBase + "/auth/login");
  });

  logoutButton.addEventListener("click", () => {
    sessionStorage.removeItem(SESSION_KEY);
    sessionId = "";
    currentUser = "";
    updateAuthUi();
    setProgress("已在此浏览器退出。加密授权凭据将在 1 小时内自动失效。");
  });

  introVideoSelectButton.addEventListener("click", () => introVideoInput.click());
  introVideoInput.addEventListener("change", () => updateIntroVideoSelection(introVideoInput.files?.[0] || null));
  introVideoSubmitButton.addEventListener("click", uploadIntroVideo);

  fileInput.addEventListener("change", () => selectFiles(fileInput.files));
  dropZone.addEventListener("click", () => fileInput.click());
  dropZone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      fileInput.click();
    }
  });
  ["dragenter", "dragover"].forEach((name) => dropZone.addEventListener(name, (event) => {
    event.preventDefault();
    dropZone.classList.add("dragging");
  }));
  ["dragleave", "drop"].forEach((name) => dropZone.addEventListener(name, (event) => {
    event.preventDefault();
    dropZone.classList.remove("dragging");
  }));
  dropZone.addEventListener("drop", (event) => selectFiles(event.dataTransfer?.files));
  submitButton.addEventListener("click", uploadSelectedFiles);

  consumeAuthFragment();
  updateAuthUi();
  verifySession();
})();
