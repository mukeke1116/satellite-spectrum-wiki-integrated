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
- 修改 `.env.local` 后重启。Wiki 与 RAG 共用 `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`，使用 Chat Completions 兼容接口和 JSON 输出。默认配置对应 [DeepSeek Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/)。

SQLite、内部令牌和加密密钥保存在 `llm-wiki/.wiki-data/`；需自定义目录时设置 `WIKI_DATA_DIR`。备份前停止服务，并完整复制该目录。对话历史在当前浏览器本地存储中，不包含在数据库备份中。

`npm test` 使用独立临时数据库和模拟模型，覆盖导入、Wiki、RAG 引用、连续对话、资料更新及原模块测试。`npm run test:live` 使用配置的真实 DeepSeek 和临时数据；未配置 Key 时不能完成真实模型验证。
