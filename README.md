# Video Face Scanner

独立的 iPhone Safari 友好型视频人脸识别工具。

## 功能
- 从 iPhone 相册上传 MP4 / MOV 视频并预览。
- 自动扫描视频画面中的人脸。
- 展示人脸缩略图、候选数量和对应视频时间点。
- 点击缩略图选择目标人脸。
- 支持重新识别和更换视频。

## 隐私与运行方式
- 视频抽帧和人脸检测均在当前设备浏览器内执行。
- 视频和人脸图像不会上传到云端 AI 服务。
- MediaPipe WASM 运行文件和 BlazeFace 模型由本项目静态托管，不依赖 jsDelivr、unpkg、Hugging Face 或 Google 模型下载。
- 构建时会下载固定版本的 MediaPipe WASM 文件，并逐个校验 SHA-256；构建失败则不会发布不完整资源。

## 本地开发
```bash
npm install
npm run dev
```

## 构建与测试
```bash
npm run build
npm run test:unit
npx playwright install --with-deps webkit
npm run test:e2e
```

CI 在 WebKit 中实际初始化 MediaPipe FaceDetector、执行空白画布推理，并检查本地模型与 WASM 文件可用性。该自动化测试验证运行组件初始化，不替代不同 iPhone 视频格式的实机兼容性测试。

## 完整系统架构

当前线上页面仍是视频人脸识别工具；完整 AI Video Studio 的目标架构、API 契约和 AI 引擎接入规范已单独整理：

- [系统总架构](docs/ARCHITECTURE.md)
- [API 契约](docs/API.md)
- [AI 引擎接入规范](docs/PROVIDERS.md)

注意：以上文档是实施蓝图，不代表 Kling、Seedance、数字人或声音克隆已经接通。

### API foundation (early implementation)

An isolated Node.js API package now exists at `apps/api` with:
- `GET /health/live` — process liveness.
- `GET /health/ready` — reports missing database/queue dependencies as not ready.
- `GET /v1/providers` — capability registry; Kling and Seedance remain `not_configured` until real credentials and provider validation are supplied.

Run locally with `cd apps/api && npm start`. These endpoints are a tested foundation only: project persistence, authentication, uploads, job queue, media workers, and provider submissions are not implemented yet. Root CI runs API smoke tests alongside face utility tests.

## 四步人物替换工作流
1. 上传原视频并在本机浏览器中扫描人脸。
2. 从识别候选中选择要替换的目标人物。
3. 上传替换人物照片（JPG/PNG/WebP，最大 20 MB），在本机预览并确认对应关系。
4. 点击“生成视频”进入生成检查。当前 Kling Motion Control / Seedance API 尚未完成凭据配置和真实任务验证，因此不会提交伪造任务或显示虚假成片；接入验证后再启用实际生成。
