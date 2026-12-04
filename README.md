# AI Video Studio

独立的 iPhone Safari 友好型 AI 视频换脸工作台。

## 当前实现
- 本地选择视频并预览。
- MediaPipe 在浏览器端抽帧识别人脸候选。
- 上传人物参考照片。
- 通过官方 `@gradio/client` 调用 Hugging Face Wan2.2 Animate（整身角色替换）或 FaceSwapAll（人脸替换）公开视频 API。
- Wan2.2 默认选择 Character Swap + Low Res，限制为最多处理 2 秒；FaceSwapAll 需选择识别到的人脸。
- 显示云端排队/处理状态、预览输出并打开视频保存。
- AI 推理在第三方 Space 执行，不在 Render 静态站本机执行。

## 限制
- Wan2.2 Space 提供 Low Res / Medium Res，不是 1080P 输出；免费 GPU 排队与额度受限。
- FaceSwapAll 只替换人脸，不包含整身换装或动作迁移。
- 第三方 Space 可能休眠、排队、限额或停止服务；免费不等于无限可用。
- 视频和照片会上传到第三方 Hugging Face Space。请仅处理获得授权的素材。
- 识别候选的人脸排序与 FaceSwapAll 模型内部人脸索引可能不完全一致；复杂多脸视频需检查结果。
- iPhone Safari 的“下载”可能先打开视频，随后通过分享菜单选择“存储视频”。

## 本地开发
```bash
npm install
npm run dev
```

## 构建与测试
```bash
npm run build
npm run test:unit
node scripts/check-engine-api.mjs
npx playwright install --with-deps webkit
npm run test:e2e
```

## 部署
Render Static Site：Build Command `npm install && npm run build`，Publish Directory `dist`。


## 免费 AI 引擎中心（网站内入口）
网站提供 Wan2.2 Animate（整身角色替换）和 FaceSwapAll（人脸替换）两个可选择的云端引擎入口。OpenJutsu、Hugging Face Spaces、Kaggle GPU 仍作为扩展模型资源入口。

**重要状态说明**：Wan2.2 的 Gradio API 调用适配已写入网站，并在 CI 中检查接口结构；但真实用户视频生成、完整文件回传和 iPhone 播放仍需真实任务验证。Wan2.2 当前仅支持低/中分辨率且默认处理 2 秒，不应宣传为 1080P。免费 GPU 受排队、额度和休眠影响。

引擎入口：
- Wan2.2 Animate: https://huggingface.co/alexnasa/Wan2.2-Animate-ZEROGPU
- OpenJutsu: https://github.com/D3voz/openjutsu
- Hugging Face Spaces: https://huggingface.co/spaces
- Kaggle GPU: https://www.kaggle.com/code
- FaceSwapAll: https://huggingface.co/spaces/dearPonie8/FaceSwapAll
