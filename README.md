# AI Video Studio

独立的 iPhone Safari 友好型 AI 视频换脸工作台。

## 当前实现
- 本地选择视频并预览。
- MediaPipe 在浏览器端抽帧识别人脸候选。
- 上传人物参考照片。
- 通过官方 `@gradio/client` 调用 Hugging Face FaceSwapAll Space 的公开视频换脸 API。
- 显示云端排队/处理状态、预览输出并打开视频保存。
- AI 推理在第三方 Space 执行，不在 Render 静态站本机执行。

## 限制
- 当前接入的是人脸替换，不包含整身换装、动作迁移或自建 GPU 推理。
- 第三方 Space 可能休眠、排队、限额或停止服务；免费不等于无限可用。
- 视频和照片会上传到第三方 Hugging Face Space。请仅处理获得授权的素材。
- 识别候选的人脸排序与第三方模型内部人脸索引可能不完全一致；复杂多脸视频需检查结果。
- iPhone Safari 的“下载”可能先打开视频，随后通过分享菜单选择“存储视频”。

## 本地开发
```bash
npm install
npm run dev
```

## 构建与测试
```bash
npm run build
npx playwright install --with-deps webkit
npm run test:e2e
```

## 部署
Render Static Site：Build Command `npm install && npm run build`，Publish Directory `dist`。


## 免费 AI 引擎中心（网站内入口）
网站提供 Wan2.2 Animate、OpenJutsu、Hugging Face Spaces、Kaggle GPU 的免费/开源模型入口，并保留 FaceSwapAll 作为当前已接入的人脸替换引擎。

**重要状态说明**：Wan2.2 Animate 当前标记为“待接入验证”，OpenJutsu 是需要 GPU 环境部署的开源工作流；Hugging Face Spaces/Kaggle 的免费额度受配额、排队、休眠和会话限制。它们尚未被宣称为网站内可直接调用的生成 API。只有完成真实 API 提交、生成文件回传、播放和分辨率检查后，才会升级为“已接入”。

引擎入口：
- Wan2.2 Animate: https://huggingface.co/alexnasa/Wan2.2-Animate-ZEROGPU
- OpenJutsu: https://github.com/D3voz/openjutsu
- Hugging Face Spaces: https://huggingface.co/spaces
- Kaggle GPU: https://www.kaggle.com/code
- FaceSwapAll: https://huggingface.co/spaces/dearPonie8/FaceSwapAll
