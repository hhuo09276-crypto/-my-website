# 个人网站（GitHub Pages）

这是一个无需构建工具、无需数据库的静态网站。上传后任何人都可以通过公开网址访问。

## 发布步骤

1. 登录 GitHub，打开 https://github.com/new 。
2. Repository name 可以填写 `my-website`；选择 **Public**；勾选 **Add a README file** 后创建仓库。
3. 进入新仓库，点击 **Add file → Upload files**，上传本文件夹中的 `index.html` 和 `.nojekyll`，提交更改。
4. 打开仓库 **Settings → Pages**。
5. 在 **Build and deployment** 中将 Source 选择为 **Deploy from a branch**；Branch 选择 **main**，文件夹选择 **/(root)**，点击 **Save**。
6. 等待 GitHub Pages 完成首次发布。发布网址通常是：`https://你的GitHub用户名.github.io/my-website/`。

## 修改网站内容

在仓库中打开 `index.html`，点击铅笔图标即可编辑文字、栏目和联系方式。保存提交后，网站会自动更新。

## 发布前建议

- 把 `MY SPACE`、首页标题和简介改成你想公开展示的内容。
- 将 `hello@example.com` 替换为你愿意公开的联系邮箱；不想公开联系方式时，可以删除联系按钮。
- 不要在公开网页中放置密码、身份证号、住址等私人信息。
