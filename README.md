# 卫星频规知识库

把资料导入后，可构建 Wiki，或直接使用 RAG 检索问答；回答保留原文引用。前端、Wiki 和 RAG 共用同一个本地资料库与模型配置。

## 第一次使用

需要 Node.js 24.13+、npm 和 C++17 编译器。macOS 需安装 Xcode 命令行工具；Windows 需 CMake 3.20+ 和 C++ 编译器；Linux 还需 libcurl 开发包。

1. 复制 `.env.example` 为 `.env.local`，选择 `SATELLITE_MODEL_PROVIDER`（`deepseek`、`kimi` 或 `openai`），填写对应的 API Key。详见[模型配置](docs/DEVELOPMENT.md#模型配置)。
2. 在项目目录执行：

   ```sh
   npm ci
   npm run build
   npm start
   ```

3. 打开 <http://127.0.0.1:5173>。在「资料」中导入文本、文件或链接，然后新建对话选择 RAG；也可以先构建 Wiki，再选择 Wiki 问答。

在当前已构建好的 Mac 工作区，也可双击 `启动.command`。构建 Wiki 和回答问题需要可用的模型 API Key；无需 Key 也可以导入资料和检索。

## 常用命令

```sh
npm run dev       # 开发模式
npm test          # 本地测试，使用模拟模型
npm run test:live # 使用已配置的真实模型和临时数据
```

服务默认仅监听本机；资料保存在 `llm-wiki/.wiki-data/`，浏览器保存对话历史。停止服务后备份整个 `.wiki-data` 目录即可保留资料和配置。接口、项目来源和部署细节见 [开发说明](docs/DEVELOPMENT.md) 与 [接口说明](docs/API.md)。
