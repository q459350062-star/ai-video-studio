# AI Video Studio

独立的多风格 AI 视频创作平台前端。适配 iPhone Safari 与桌面浏览器。

## 当前功能
- 创作工作台：视频上传与本地预览、人物参考图、提示词、分辨率和画面比例设置。
- 模板中心：人物换脸、AI 换装、街舞动作、F1 赛车、搞笑整活、电影感、科幻特效分类与搜索。
- 我的素材：当前浏览器会话内素材预览。
- 任务管理：创建任务记录并展示当前引擎状态。

## 本地开发
```bash
npm install
npm run dev
``

## 构建
```bash
npm run build
``

## 重要说明
当前版本是可交互的前端工作流，不会假装已经完成 AI 推理。真实换脸、换装、动作保持和视频渲染需要后端 API、GPU 推理资源、模型许可审查与 FFmpeg 任务处理。后续建议采用 FastAPI + Redis 队列 + FFmpeg，并按可用性接入开源视频模型；免费云端 GPU 不保证持续可用或无限时长。

## 部署
Render Static Site：Build Command `npm ci && npm run build`，Publish Directory `dist`。
