# 开发与整合说明

## 模块

- `frontend/`：卫星频规界面和本地入口，来源于 `swiftqwq/satellite-spectrum-wiki`（`8bebaf646d1ada808170b6eb70d3bd63f0a5acf0`）。
- `llm-wiki/`：资料、Wiki、SQLite 和认证服务。总前端原项目已包含 `mukeke1116/radio-wiki` 的服务核心；与本机该仓库 `ca232fbbc5636dce3694267d2a58f07e4c0a6e61` 的核心文件核对后，沿用总前端加入的导入和问答能力。该仓库远端需要凭据，本次使用的是本机源码副本。
- `rag/hxrag/`：`Zhanlei018/ZSXTrag`（`78e24986e5aba5788073ad797b909eef17ac8a7e`）的 C++ 分块和中文 BM25 检索、引用及问答，增加 macOS/Linux 网络适配和统一入口。原项目说明保存在 [上游 RAG 说明](UPSTREAM-RAG.md)。

前端入口自动启动 Wiki 和 RAG。默认端口分别是 `5173`、`8787`、`8790`，可用 `PORT`、`WIKI_PORT`、`RAG_PORT` 修改；均只监听 `127.0.0.1`。RAG 的内部接口使用启动时随机令牌，Wiki 的认证凭据不发送到浏览器。该入口为本地演示设计，不应直接开放公网。

## 资料与问答

- 浏览器可预览并导入文本、TXT、Markdown、单份 JSON、可提取文字的 PDF、DOCX 或公开单页 URL。文件上限 20 MB，单份资料正文上限 12 万字符；扫描图片型 PDF 需要先 OCR。
- RAG 每次提问或检索前自动同步当前资料和有有效引用的 Wiki 专题，包括草稿；原文变化后已过期的专题不参与检索。原始资料和专题引用可回到页面查看。
- `rag/hxrag/data/` 中的上游演示文件不会自动导入整合后的资料库。用页面导入自己的资料即可。
- Wiki 构建按所选的 1–8 份资料生成草稿，单次原文总计不超过 6 万字符；Wiki 问答基于有效专题。
- Wiki 和 RAG 使用同一个模型，调用 Chat Completions 接口并校验 JSON 输出。

## 模型配置

在项目根目录的 `.env.local` 中选择一种服务并填写对应的 API Key：

```env
SATELLITE_MODEL_PROVIDER=deepseek
DEEPSEEK_API_KEY=你的DeepSeek密钥
KIMI_API_KEY=你的Kimi密钥
OPENAI_API_KEY=你的OpenAI密钥
```

`SATELLITE_MODEL_PROVIDER` 可设为 `deepseek`、`kimi` 或 `openai`；只需要填写选中服务的密钥。默认模型分别是 `deepseek-flash`、`kimi-k3.1-pro` 和 `gpt-5.4-mini`。可分别使用 `DEEPSEEK_MODEL`、`KIMI_MODEL`、`OPENAI_MODEL` 修改模型名，用同前缀的 `BASE_URL` 变量修改基础地址；基础地址不要带 `/chat/completions`。不同模型的 API 权限和 JSON 输出能力以服务商提供的信息为准。

原有只设置 `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL` 的配置仍可使用。修改后重启应用，再在侧栏的模型页面测试连接。环境变量优先于 `.env.local`。

OpenAI 需要单独的 API Key；ChatGPT 订阅不等同于 API 配额。Kimi K3 使用最近的历史问答文本理解追问，不保存模型的推理内容。接口说明见 [DeepSeek](https://api-docs.deepseek.com/api/create-chat-completion/)、[Kimi](https://platform.kimi.com/docs/api/models-overview) 和 [OpenAI](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)。

SQLite、内部令牌和加密密钥保存在 `llm-wiki/.wiki-data/`；需自定义目录时设置 `WIKI_DATA_DIR`。备份前停止服务，并完整复制该目录。对话历史在当前浏览器本地存储中，不包含在数据库备份中。

`npm test` 使用独立临时数据库和模拟模型，覆盖三家服务的连接、Wiki、RAG、引用与连续对话。`npm run test:live` 使用当前配置的真实模型和临时数据；未配置 Key 时不能完成真实模型验证。
