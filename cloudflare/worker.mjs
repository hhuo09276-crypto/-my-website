const OWNER = "hhuo09276-crypto";
const REPOSITORY = "-my-website";
const BRANCH = "main";
const IMAGE_DIRECTORY = "images";
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_BATCH_BYTES = 30 * 1024 * 1024;
const MAX_BATCH_FILES = 20;
const MAX_INTRO_VIDEO_BYTES = 12 * 1024 * 1024;
const SESSION_LIFETIME_SECONDS = 60 * 60;
const API_VERSION = "2026-03-10";
const unsafeNameCharacters = /[<>"'&]/g;
const IMAGE_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "webp", "gif", "avif", "heic", "heif", "bmp", "tif", "tiff"
]);

function jsonResponse(request, env, payload, status = 200) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  const origin = request.headers.get("Origin");
  if (origin && origin === env.SITE_ORIGIN) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

function corsHeaders(origin, env) {
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Upload-Filename",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin"
  });
  if (origin === env.SITE_ORIGIN) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}

function randomBase64Url(byteLength = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function createCodeChallenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const bytes = new Uint8Array(digest);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function readCookies(request) {
  const header = request.headers.get("Cookie") || "";
  const entries = header.split(";").map((part) => part.trim()).filter(Boolean);
  const result = {};
  for (const entry of entries) {
    const splitAt = entry.indexOf("=");
    if (splitAt > 0) result[entry.slice(0, splitAt)] = entry.slice(splitAt + 1);
  }
  return result;
}

function clearOAuthCookies(headers) {
  headers.append("Set-Cookie", "photo_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
  headers.append("Set-Cookie", "photo_oauth_verifier=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
}

function redirectToSite(env, fragmentKey, fragmentValue) {
  const target = new URL(env.SITE_RETURN_URL);
  target.hash = new URLSearchParams([[fragmentKey, fragmentValue]]).toString();
  return Response.redirect(target.toString(), 303);
}

function isConfigured(env) {
  return Boolean(
    env.GITHUB_APP_CLIENT_ID &&
    env.GITHUB_APP_CLIENT_SECRET &&
    env.SESSION_SECRET &&
    env.ALLOWED_GITHUB_LOGIN &&
    env.SITE_ORIGIN &&
    env.SITE_RETURN_URL
  );
}

async function sessionCryptoKey(env) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.SESSION_SECRET));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function encryptSession(env, data) {
  const key = await sessionCryptoKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  const combined = new Uint8Array(iv.length + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.length);
  let binary = "";
  for (let index = 0; index < combined.length; index += 1) binary += String.fromCharCode(combined[index]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function decryptSession(env, value) {
  if (!value || value.length < 60 || value.length > 3000) return null;
  try {
    const combined = base64UrlToBytes(value);
    if (combined.length < 30) return null;
    const iv = combined.slice(0, 12);
    const ciphertext = combined.slice(12);
    const key = await sessionCryptoKey(env);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    const session = JSON.parse(new TextDecoder().decode(plaintext));
    if (!session.accessToken || !session.login || !session.expiresAt || session.expiresAt <= Date.now()) return null;
    return session;
  } catch {
    return null;
  }
}

async function githubRequest(path, accessToken, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set("Accept", "application/vnd.github+json");
  headers.set("Authorization", "Bearer " + accessToken);
  headers.set("X-GitHub-Api-Version", API_VERSION);
  headers.set("User-Agent", "yang-photo-uploader");
  const response = await fetch("https://api.github.com" + path, { ...init, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || "GitHub API request failed");
    error.status = response.status;
    throw error;
  }
  return data;
}

async function hasWriteInstallation(accessToken) {
  const data = await githubRequest("/user/installations?per_page=100", accessToken);
  for (const installation of data.installations || []) {
    if (String(installation.account?.login || "").toLowerCase() !== OWNER.toLowerCase()) continue;
    if (installation.permissions?.contents !== "write") continue;
    const repositories = await githubRequest(
      "/user/installations/" + installation.id + "/repositories?per_page=100",
      accessToken
    );
    const found = (repositories.repositories || []).some((repository) =>
      String(repository.full_name || "").toLowerCase() === (OWNER + "/" + REPOSITORY).toLowerCase()
    );
    if (found) return true;
  }
  return false;
}

async function readLimitedBody(request, maxBytes = MAX_FILE_BYTES, tooLargeMessage = "单张图片不能超过 25 MB。") {
  if (!request.body) throw new Error("未收到文件内容。");
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const item = await reader.read();
    if (item.done) break;
    total += item.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      const error = new Error(tooLargeMessage);
      error.status = 413;
      throw error;
    }
    chunks.push(item.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function bytesToBase64(bytes) {
  let result = "";
  const chunkSize = 0x6000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    let binary = "";
    for (let index = 0; index < chunk.length; index += 0x4000) {
      binary += String.fromCharCode(...chunk.subarray(index, Math.min(index + 0x4000, chunk.length)));
    }
    result += btoa(binary);
  }
  return result;
}


function decodeBase64Text(value) {
  const binary = atob(String(value || "").replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return new TextDecoder().decode(bytes);
}

function safeImageName(encodedName) {
  let original;
  try {
    original = decodeURIComponent(encodedName || "");
  } catch {
    return null;
  }
  const cleaned = original
    .normalize("NFC")
    .replace(unsafeNameCharacters, "_")
    .replace(/[\\/\u0000-\u001f\u007f]/g, "_")
    .replace(/\.\.+/g, "_")
    .replace(/^\.+/, "")
    .trim();
  if (!cleaned || cleaned.length > 160) return null;
  const dot = cleaned.lastIndexOf(".");
  if (dot <= 0) return null;
  const extension = cleaned.slice(dot + 1).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(extension)) return null;
  return cleaned;
}

async function currentSession(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+([A-Za-z0-9_-]+)$/i);
  if (!match) return null;
  return decryptSession(env, match[1]);
}

async function beginLogin(request, env) {
  if (!isConfigured(env)) return new Response("Cloudflare Worker 尚未配置完整的 Secrets 和变量。", { status: 503 });
  const state = randomBase64Url(32);
  const verifier = randomBase64Url(48);
  const challenge = await createCodeChallenge(verifier);
  const callbackUrl = new URL("/auth/callback", request.url).toString();
  const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
  authorizeUrl.searchParams.set("client_id", env.GITHUB_APP_CLIENT_ID);
  authorizeUrl.searchParams.set("redirect_uri", callbackUrl);
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("code_challenge", challenge);
  authorizeUrl.searchParams.set("code_challenge_method", "S256");
  authorizeUrl.searchParams.set("allow_signup", "false");
  authorizeUrl.searchParams.set("login", env.ALLOWED_GITHUB_LOGIN);

  const headers = new Headers({
    "Location": authorizeUrl.toString(),
    "Cache-Control": "no-store"
  });
  headers.append("Set-Cookie", "photo_oauth_state=" + state + "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600");
  headers.append("Set-Cookie", "photo_oauth_verifier=" + verifier + "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600");
  return new Response(null, { status: 302, headers });
}

async function finishLogin(request, env) {
  const url = new URL(request.url);
  const cookies = readCookies(request);
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const headers = new Headers({ "Cache-Control": "no-store" });
  clearOAuthCookies(headers);

  if (url.searchParams.has("error")) {
    headers.set("Location", new URL("#upload-error=cancelled", env.SITE_RETURN_URL).toString());
    return new Response(null, { status: 303, headers });
  }
  if (!state || !code || !cookies.photo_oauth_state || state !== cookies.photo_oauth_state || !cookies.photo_oauth_verifier) {
    headers.set("Location", new URL("#upload-error=invalid_state", env.SITE_RETURN_URL).toString());
    return new Response(null, { status: 303, headers });
  }

  const callbackUrl = new URL("/auth/callback", request.url).toString();
  const form = new URLSearchParams({
    client_id: env.GITHUB_APP_CLIENT_ID,
    client_secret: env.GITHUB_APP_CLIENT_SECRET,
    code,
    redirect_uri: callbackUrl,
    code_verifier: cookies.photo_oauth_verifier
  });
  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: form
  });
  const tokenData = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || tokenData.error || !tokenData.access_token) {
    headers.set("Location", new URL("#upload-error=oauth_failed", env.SITE_RETURN_URL).toString());
    return new Response(null, { status: 303, headers });
  }

  let user;
  try {
    user = await githubRequest("/user", tokenData.access_token);
    if (String(user.login || "").toLowerCase() !== env.ALLOWED_GITHUB_LOGIN.toLowerCase()) {
      headers.set("Location", new URL("#upload-error=not_allowed", env.SITE_RETURN_URL).toString());
      return new Response(null, { status: 303, headers });
    }
    const allowed = await hasWriteInstallation(tokenData.access_token);
    if (!allowed) {
      headers.set("Location", new URL("#upload-error=app_not_installed", env.SITE_RETURN_URL).toString());
      return new Response(null, { status: 303, headers });
    }
  } catch {
    headers.set("Location", new URL("#upload-error=oauth_failed", env.SITE_RETURN_URL).toString());
    return new Response(null, { status: 303, headers });
  }

  const expiresAt = Date.now() + SESSION_LIFETIME_SECONDS * 1000;
  const sessionToken = await encryptSession(env, {
    login: user.login,
    accessToken: tokenData.access_token,
    expiresAt
  });
  const target = new URL(env.SITE_RETURN_URL);
  target.hash = new URLSearchParams([["upload-session", sessionToken]]).toString();
  headers.set("Location", target.toString());
  return new Response(null, { status: 303, headers });
}

async function handleApi(request, env, pathname) {
  const origin = request.headers.get("Origin");
  if (origin !== env.SITE_ORIGIN) return jsonResponse(request, env, { error: "来源校验失败。" }, 403);

  const session = await currentSession(request, env);
  if (!session) return jsonResponse(request, env, { error: "登录已过期，请重新使用 GitHub 登录。" }, 401);

  if (pathname === "/api/me" && request.method === "GET") {
    return jsonResponse(request, env, {
      login: session.login,
      expiresAt: session.expiresAt
    });
  }

  if (pathname === "/api/upload-intro-video" && request.method === "POST") {
    const contentType = (request.headers.get("Content-Type") || "").toLowerCase();
    if (contentType !== "video/mp4" && contentType !== "application/octet-stream") {
      return jsonResponse(request, env, { error: "开场动画只接受 MP4 视频。" }, 415);
    }

    const providedName = request.headers.get("X-Upload-Filename") || "";
    if (!providedName || !/\.mp4$/i.test(providedName)) {
      return jsonResponse(request, env, { error: "请选择 MP4 视频文件。" }, 400);
    }

    let bytes;
    try {
      bytes = await readLimitedBody(
        request,
        MAX_INTRO_VIDEO_BYTES,
        "开场视频最大 12 MB。"
      );
    } catch (error) {
      return jsonResponse(request, env, { error: error.message || "读取开场视频失败。" }, error.status || 400);
    }
    if (bytes.length < 12 || new TextDecoder().decode(bytes.slice(4, 8)) !== "ftyp") {
      return jsonResponse(request, env, { error: "文件内容不是有效的 MP4 视频。" }, 400);
    }

    const apiRoot = "/repos/" + OWNER + "/" + REPOSITORY;
    const videoPath = "assets/splash-intro-v05.mp4";
    let existingSha = "";
    try {
      const existing = await githubRequest(
        apiRoot + "/contents/" + videoPath + "?ref=" + BRANCH,
        session.accessToken
      );
      existingSha = existing.sha || "";
    } catch (error) {
      if (error.status !== 404) {
        return jsonResponse(request, env, { error: error.message || "无法检查现有视频文件。" }, error.status || 502);
      }
    }

    try {
      const saved = await githubRequest(
        apiRoot + "/contents/" + videoPath,
        session.accessToken,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: "Upload original splash intro video",
            content: bytesToBase64(bytes),
            ...(existingSha ? { sha: existingSha } : {}),
            branch: BRANCH
          })
        }
      );
      return jsonResponse(request, env, {
        success: true,
        path: videoPath,
        size: bytes.length,
        sha: saved.content?.sha || "",
        commitSha: saved.commit?.sha || "",
        fileUrl: saved.content?.html_url || ""
      }, 201);
    } catch (error) {
      const status = error.status === 401 ? 401 : error.status === 403 ? 403 : 502;
      return jsonResponse(request, env, { error: error.message || "GitHub 保存开场视频失败。" }, status);
    }
  }

  if (pathname === "/api/upload-batch" && request.method === "POST") {
    const contentType = (request.headers.get("Content-Type") || "").toLowerCase();
    if (!contentType.startsWith("multipart/form-data")) {
      return jsonResponse(request, env, { error: "请使用批量图片上传表单。" }, 415);
    }

    const declaredLength = Number(request.headers.get("Content-Length") || 0);
    if (declaredLength > MAX_BATCH_BYTES + 1024 * 1024) {
      return jsonResponse(request, env, { error: "单批图片总大小不能超过 30 MB，请分批上传。" }, 413);
    }

    let form;
    try {
      form = await request.formData();
    } catch {
      return jsonResponse(request, env, { error: "无法读取批量上传内容，请重新选择图片。" }, 400);
    }
    const files = form.getAll("files").filter((file) =>
      file && typeof file.arrayBuffer === "function" && typeof file.name === "string"
    );
    if (!files.length) return jsonResponse(request, env, { error: "没有收到有效图片。" }, 400);
    if (files.length > MAX_BATCH_FILES) {
      return jsonResponse(request, env, { error: "单批最多上传 20 张图片，请分批上传。" }, 413);
    }

    let totalBytes = 0;
    for (const file of files) {
      if (!file.name) return jsonResponse(request, env, { error: "图片文件名不能为空。" }, 400);
      if (file.size <= 0) return jsonResponse(request, env, { error: "不能上传空文件：" + file.name }, 400);
      if (file.size > MAX_FILE_BYTES) {
        return jsonResponse(request, env, { error: "单张图片不能超过 25 MB：" + file.name }, 413);
      }
      totalBytes += file.size;
      if (totalBytes > MAX_BATCH_BYTES) {
        return jsonResponse(request, env, { error: "单批图片总大小不能超过 30 MB，请分批上传。" }, 413);
      }
      if (!safeImageName(encodeURIComponent(file.name))) {
        return jsonResponse(request, env, { error: "图片格式不受支持：" + file.name }, 400);
      }
    }

    const apiRoot = "/repos/" + OWNER + "/" + REPOSITORY;
    const manifestPath = "data/portfolio.json";
    try {
      // Read one stable branch head. Images and the manifest are committed together below.
      const branchRef = await githubRequest(apiRoot + "/git/ref/heads/" + BRANCH, session.accessToken);
      const parentSha = branchRef.object?.sha;
      if (!parentSha) throw new Error("无法读取仓库当前版本。");

      const parentCommit = await githubRequest(apiRoot + "/git/commits/" + parentSha, session.accessToken);
      const baseTreeSha = parentCommit.tree?.sha;
      if (!baseTreeSha) throw new Error("无法读取仓库文件树。");

      const manifestFile = await githubRequest(
        apiRoot + "/contents/" + manifestPath + "?ref=" + parentSha,
        session.accessToken
      );
      if (!manifestFile || manifestFile.type !== "file" || !manifestFile.content) {
        throw new Error("作品集数据文件不存在或格式不正确，未上传任何图片。");
      }

      let manifest;
      try {
        manifest = JSON.parse(decodeBase64Text(manifestFile.content));
      } catch {
        throw new Error("作品集数据文件无法解析，未上传任何图片。");
      }
      const existingItems = Array.isArray(manifest.items) ? manifest.items : [];
      if (existingItems.length + files.length > 300) {
        return jsonResponse(request, env, { error: "作品集条目最多 300 条，请先整理现有作品。" }, 409);
      }

      const treeEntries = [];
      const newItems = [];
      for (const file of files) {
        const fileName = safeImageName(encodeURIComponent(file.name));
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!bytes.length || bytes.length !== file.size) {
          throw new Error("图片读取不完整：" + file.name);
        }

        const timestamp = new Date().toISOString().replace(/[-:.TZ]/g, "");
        const suffix = randomBase64Url(5).toLowerCase();
        const imagePath = IMAGE_DIRECTORY + "/" + timestamp + "-" + suffix + "-" + fileName;

        const imageBlob = await githubRequest(apiRoot + "/git/blobs", session.accessToken, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: bytesToBase64(bytes), encoding: "base64" })
        });
        if (!imageBlob.sha) throw new Error("GitHub 未返回图片存储标识：" + file.name);
        treeEntries.push({
          path: imagePath,
          mode: "100644",
          type: "blob",
          sha: imageBlob.sha
        });

        const extensionIndex = fileName.lastIndexOf(".");
        const title = fileName.slice(0, extensionIndex).replace(/[_-]+/g, " ").trim().slice(0, 80) || "摄影记录";
        newItems.push({
          src: imagePath,
          title,
          category: "摄影记录",
          desc: "",
          addedAt: new Date().toISOString()
        });
      }

      const nextManifest = {
        ...manifest,
        version: 1,
        items: existingItems.concat(newItems)
      };
      const manifestBlob = await githubRequest(apiRoot + "/git/blobs", session.accessToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: JSON.stringify(nextManifest, null, 2) + "\n",
          encoding: "utf-8"
        })
      });
      if (!manifestBlob.sha) throw new Error("GitHub 未返回作品集清单存储标识。");
      treeEntries.push({
        path: manifestPath,
        mode: "100644",
        type: "blob",
        sha: manifestBlob.sha
      });

      const nextTree = await githubRequest(apiRoot + "/git/trees", session.accessToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries })
      });
      if (!nextTree.sha) throw new Error("GitHub 未能建立图片和作品清单文件树。");

      const commit = await githubRequest(apiRoot + "/git/commits", session.accessToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Upload and publish " + newItems.length + " photo(s) to portfolio",
          tree: nextTree.sha,
          parents: [parentSha]
        })
      });
      if (!commit.sha) throw new Error("GitHub 未能创建上传提交。");

      // A single ref update publishes all image files and portfolio entries atomically.
      await githubRequest(apiRoot + "/git/refs/heads/" + BRANCH, session.accessToken, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sha: commit.sha, force: false })
      });

      return jsonResponse(request, env, {
        success: true,
        count: newItems.length,
        items: newItems,
        manifestPath,
        commitSha: commit.sha
      }, 201);
    } catch (error) {
      if (error.status === 401) {
        return jsonResponse(request, env, { error: "GitHub 登录令牌已失效，请重新登录。" }, 401);
      }
      if (error.status === 422 || error.status === 409) {
        return jsonResponse(request, env, {
          error: "上传期间仓库出现了新的提交，本批没有发布成功。请重新上传本批照片。"
        }, 409);
      }
      const status = error.status === 403 ? 403 : 502;
      return jsonResponse(request, env, {
        error: error.message || "批量上传或作品集发布失败；本批没有完成提交。"
      }, status);
    }
  }

  if (pathname === "/api/upload" && request.method === "POST") {
    const contentType = (request.headers.get("Content-Type") || "").toLowerCase();
    if (contentType && !contentType.startsWith("image/") && contentType !== "application/octet-stream") {
      return jsonResponse(request, env, { error: "只接受图片文件。" }, 415);
    }

    const fileName = safeImageName(request.headers.get("X-Upload-Filename") || "");
    if (!fileName) return jsonResponse(request, env, { error: "文件名或图片格式不受支持。" }, 400);

    let bytes;
    try {
      bytes = await readLimitedBody(request);
    } catch (error) {
      return jsonResponse(request, env, { error: error.message || "读取文件失败。" }, error.status || 400);
    }
    if (!bytes.length) return jsonResponse(request, env, { error: "图片文件为空。" }, 400);

    const timestamp = new Date().toISOString().replace(/[-:.TZ]/g, "");
    const suffix = randomBase64Url(5).toLowerCase();
    const path = IMAGE_DIRECTORY + "/" + timestamp + "-" + suffix + "-" + fileName;
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    let uploaded;
    try {
      uploaded = await fetch(
        "https://api.github.com/repos/" + OWNER + "/" + REPOSITORY + "/contents/" + encodedPath,
        {
          method: "PUT",
          headers: {
            "Accept": "application/vnd.github+json",
            "Authorization": "Bearer " + session.accessToken,
            "X-GitHub-Api-Version": API_VERSION,
            "User-Agent": "yang-photo-uploader",
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: "Upload image: " + fileName,
            content: bytesToBase64(bytes),
            branch: BRANCH
          })
        }
      );
    } catch {
      return jsonResponse(request, env, { error: "连接 GitHub 失败，请稍后重试。" }, 502);
    }

    const result = await uploaded.json().catch(() => ({}));
    if (!uploaded.ok) {
      if (uploaded.status === 401) {
        return jsonResponse(request, env, { error: "GitHub 登录令牌已失效，请重新登录。" }, 401);
      }
      const message = uploaded.status === 403
        ? "GitHub App 缺少该仓库的 Contents 写入权限。"
        : (result.message || "GitHub 保存失败。");
      return jsonResponse(request, env, { error: message }, uploaded.status >= 400 && uploaded.status < 500 ? uploaded.status : 502);
    }

    return jsonResponse(request, env, {
      success: true,
      path,
      commitSha: result.commit?.sha || "",
      fileUrl: result.content?.html_url || ""
    }, 201);
  }


  if (pathname === "/api/projects" && request.method === "POST") {
    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse(request, env, { error: "作品信息格式不正确。" }, 400);
    }

    const imagePath = String(payload.path || payload.imagePath || "").trim();
    const segments = imagePath.split("/");
    if (segments.length !== 2 || segments[0] !== IMAGE_DIRECTORY) {
      return jsonResponse(request, env, { error: "只能将 images/ 文件夹中的图片加入作品集。" }, 400);
    }
    const fileName = segments[1];
    if (!fileName || safeImageName(encodeURIComponent(fileName)) !== fileName) {
      return jsonResponse(request, env, { error: "图片路径或格式不受支持。" }, 400);
    }

    const title = String(payload.title || "").trim().slice(0, 80);
    const category = String(payload.category || "摄影记录").trim().slice(0, 40);
    const desc = String(payload.desc || "").trim().slice(0, 240);
    if (!title || !category) {
      return jsonResponse(request, env, { error: "请填写作品标题和分类。" }, 400);
    }

    try {
      const imageDirectory = await githubRequest(
        "/repos/" + OWNER + "/" + REPOSITORY + "/contents/" + IMAGE_DIRECTORY + "?ref=" + BRANCH,
        session.accessToken
      );
      const imageExists = Array.isArray(imageDirectory) && imageDirectory.some((entry) =>
        entry.type === "file" && entry.path === imagePath
      );
      if (!imageExists) return jsonResponse(request, env, { error: "仓库中找不到这张图片，请先上传原图。" }, 404);
    } catch (error) {
      return jsonResponse(request, env, { error: error.message || "无法验证仓库图片。" }, error.status || 502);
    }

    const manifestPath = "data/portfolio.json";
    let manifestFile;
    try {
      manifestFile = await githubRequest(
        "/repos/" + OWNER + "/" + REPOSITORY + "/contents/" + manifestPath + "?ref=" + BRANCH,
        session.accessToken
      );
    } catch (error) {
      return jsonResponse(request, env, { error: error.message || "无法读取作品集数据文件。" }, error.status || 502);
    }
    if (!manifestFile || manifestFile.type !== "file" || !manifestFile.sha) {
      return jsonResponse(request, env, { error: "作品集数据文件格式不正确。" }, 500);
    }

    let manifest;
    try {
      manifest = JSON.parse(decodeBase64Text(manifestFile.content || ""));
    } catch {
      return jsonResponse(request, env, { error: "作品集数据文件无法解析，未作任何修改。" }, 500);
    }
    const items = Array.isArray(manifest.items) ? manifest.items : [];
    const alreadyAdded = items.find((item) => item && item.src === imagePath);
    if (alreadyAdded) {
      return jsonResponse(request, env, { success: true, alreadyAdded: true, item: alreadyAdded }, 200);
    }
    if (items.length >= 300) {
      return jsonResponse(request, env, { error: "作品集条目已达到 300 条上限。" }, 409);
    }

    const item = {
      src: imagePath,
      title,
      category,
      desc,
      addedAt: new Date().toISOString()
    };
    items.push(item);
    const nextManifest = { version: 1, items };
    const content = bytesToBase64(new TextEncoder().encode(JSON.stringify(nextManifest, null, 2) + "\n"));
    try {
      await githubRequest(
        "/repos/" + OWNER + "/" + REPOSITORY + "/contents/" + manifestPath,
        session.accessToken,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: "Add photo to portfolio: " + title,
            content,
            sha: manifestFile.sha,
            branch: BRANCH
          })
        }
      );
    } catch (error) {
      return jsonResponse(request, env, { error: error.message || "保存作品集记录失败。" }, error.status || 502);
    }

    return jsonResponse(request, env, {
      success: true,
      alreadyAdded: false,
      item,
      manifestPath
    }, 201);
  }

  return jsonResponse(request, env, { error: "接口不存在。" }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname.startsWith("/api/") && request.method === "OPTIONS") {
      const origin = request.headers.get("Origin");
      if (origin !== env.SITE_ORIGIN) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
    }

    if (pathname === "/auth/login" && request.method === "GET") return beginLogin(request, env);
    if (pathname === "/auth/callback" && request.method === "GET") {
      if (!isConfigured(env)) return new Response("Cloudflare Worker 尚未配置完整。", { status: 503 });
      return finishLogin(request, env);
    }

    if (pathname.startsWith("/api/") && ["GET", "POST"].includes(request.method)) {
      if (!isConfigured(env)) return jsonResponse(request, env, { error: "上传服务尚未配置完整。" }, 503);
      return handleApi(request, env, pathname);
    }

    return new Response("Yang photo upload service", {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
    });
  }
};
