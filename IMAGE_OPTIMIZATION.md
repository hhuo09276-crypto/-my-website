# 图片加载优化部署说明

本次改动采用“原图 + 独立 WebP 展示图”的方式。网页会读取 `images-web/manifest.json`，按图片显示尺寸从 800、1600、2560 像素版本中选择合适资源；不支持或缺少展示图时回退到原图。

## 1. 本地生成展示图

在仓库根目录打开终端：

```powershell
py -m pip install pillow
py scripts/make_web_variants.py --dry-run
py scripts/make_web_variants.py
```

生成前可检查公开原图是否包含 GPS 信息：

```powershell
py scripts/make_web_variants.py --audit
```

如果需要重新生成已有展示图：

```powershell
py scripts/make_web_variants.py --force
```

## 2. 上传生成结果

将整个 `images-web/` 文件夹（包括 `manifest.json`）提交到 GitHub 仓库根目录。不要删除、移动或覆盖 `images/` 中的原图。

## 3. 页面加载行为

- 作品列表使用 `picture/source` 和 WebP 宽度候选，浏览器按视口与 DPR 选择资源。
- 非首屏作品使用懒加载；接近滚动视口时提前加载。
- 首屏作品提高加载优先级。
- 3D 相册纹理使用约 1600px 的展示图，详情查看使用浏览器可选的最大尺寸。
- 展示图缺失或加载失败时回退到原图；原有作品数据、登录逻辑、页面和动画不需要改动。

## 注意

本次代码提交不会自动生成或上传摄影图片。首次部署必须在本地运行生成脚本，并把生成的 `images-web/` 文件夹提交到仓库，否则网页会安全回退到原图。
