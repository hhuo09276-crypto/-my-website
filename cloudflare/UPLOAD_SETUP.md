# 网站图片上传服务配置

网页端已经加入“图片管理”入口，服务端代码位于本目录。**第一次使用前，仍需由仓库所有者在 GitHub 和 Cloudflare 完成一次配置。** 不要把 Client Secret、GitHub Token 或 SESSION_SECRET 写进网站文件或提交到仓库。

## 1. 部署 Cloudflare Worker

1. 登录 Cloudflare，进入 **Workers & Pages**，创建一个 Worker，名称建议使用 `yang-photo-upload`。
2. 将本目录的 `worker.mjs` 作为 Worker 入口代码部署。也可以在本目录使用 Wrangler：
   
   ```bash
   npm install --global wrangler
   wrangler login
   wrangler deploy
   ```

   `wrangler.toml` 已预填网站地址和管理员账号。部署后记下 Cloudflare 显示的 Worker 地址，例如 `https://yang-photo-upload.<你的账户子域>.workers.dev`。

3. 在 Worker 的 **Settings → Variables and Secrets** 中设置以下三个项目，类型均选 **Secret**：
   - `GITHUB_APP_CLIENT_ID`：创建 GitHub App 后得到的 Client ID。
   - `GITHUB_APP_CLIENT_SECRET`：GitHub App 的 Client Secret。
   - `SESSION_SECRET`：一段随机且只保存在 Cloudflare 的长密钥。可在本地终端运行 `openssl rand -base64 32` 生成。

   站点来源、返回网址和唯一允许登录的账号已写在 `wrangler.toml` 的非敏感变量中。请保持为当前网站的值。

## 2. 创建 GitHub App

在 GitHub 打开 **Settings → Developer settings → GitHub Apps → New GitHub App**。

建议按以下方式设置：

- **GitHub App name**：例如 `Yang Photo Upload`
- **Homepage URL**：`https://hhuo09276.github.io/-my-website/`
- **Callback URL**：填写 Worker 地址后加上 `/auth/callback`，例如 `https://yang-photo-upload.<你的账户子域>.workers.dev/auth/callback`
- **Webhook**：不需要接收 Webhook，可关闭。
- **Repository permissions → Contents**：选择 **Read and write**。
- 其他权限：保持 **No access** 或默认不授予。
- 安装范围：选择 **Only on this account**。

创建后，在 App 的 **Install App** 页面将它安装到 **Only select repositories**，并且只勾选 `-my-website`。不要选择全部仓库。这样授权范围只覆盖该网站仓库，Worker 代码也只允许写入该仓库的 `images/` 目录。

复制 App 页面显示的 Client ID 和 Client Secret，分别填入 Cloudflare Worker 的同名 Secret。不要把这些值发到聊天或放进仓库。

## 3. 连接网页端

打开仓库根目录的 `upload-config.js`，仅将空字符串替换为实际 Worker 根地址（不要在结尾加斜杠）：

```js
window.SITE_UPLOAD_CONFIG = Object.freeze({
  apiBaseUrl: "https://yang-photo-upload.<你的账户子域>.workers.dev"
});
```

提交后等待 GitHub Pages 更新。进入网站右下角菜单 → **图片管理** → **使用 GitHub 账号登录**。登录账号必须是 `hhuo09276-crypto`。

## 4. 上传行为与限制

- 支持手机和电脑选择多张图片，也支持电脑拖放文件。
- 服务端把上传文件原始字节直接提交至 GitHub，不做压缩、裁切、转码或重新编码图片内容；Base64 只用于 GitHub API 传输。
- 单张图片上限为 **25 MB**。超出上限会直接拒绝，不会自动压缩。
- 文件保存到仓库 `images/` 目录，文件名保留原名称，并在前面加时间和随机标记，避免覆盖已有图片。
- 登录会话有效期为 1 小时。Worker 中的 GitHub 用户令牌经过 AES-GCM 加密后才成为网页端临时会话凭据；原始 GitHub 令牌和 App Secret 不会发送到网页。
- 文件提交进仓库后，GitHub Pages 会按自身发布流程更新资源。**上传到 `images/` 不等于自动加入首页 3D 影集或“作品档案”列表**；这两处目前仍由 `index.html` 中的作品清单管理。

## 安全说明

- OAuth 使用一次性 state 校验和 PKCE（S256）。
- Worker 只接受来自 `https://hhuo09276.github.io` 的 API 请求。
- 登录账号固定为 `hhuo09276-crypto`。
- 服务端固定仓库为 `hhuo09276-crypto/-my-website`，分支为 `main`，上传目录为 `images/`。
- GitHub App 只申请 `Contents: Read and write`，并只安装到这个仓库。
- Worker 使用短时会话；登出会清除当前浏览器保存的临时会话。

相关官方说明：
- GitHub App 用户授权与权限范围：https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
- GitHub App 权限设置：https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app
- Cloudflare Worker Secrets：https://developers.cloudflare.com/workers/configuration/secrets/
