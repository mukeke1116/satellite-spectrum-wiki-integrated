# 接口

页面同源调用；本地入口自动衔接 Wiki 服务鉴权。

| 请求 | 输入 / 用途 |
| --- | --- |
| `POST /api/import/file` | multipart 字段 `file`，解析 TXT、MD、JSON、PDF、DOCX |
| `POST /api/import/url` | `{url}`，解析公开单页或文档直链 |
| `GET /api/wiki/snapshot` | 资料、专题、脱敏设置 |
| `POST /api/wiki/documents` | `{title,content,sourceUrl?}`，保存资料；更新带 `id` |
| `POST /api/wiki/generate` | `{title,sourceIds}`，生成草稿 |
| `POST /api/wiki/pages` | 编辑专题；更新带 `id,expectedRevision` |
| `POST /api/wiki/model/test` | `{}`，测试模型 |
| `POST /api/wiki/chat` | `{messages:[{role,content}]}`，连续问答 |
| `POST /api/rag/chat` | 同上；先同步资料，再检索并回答 |
| `POST /api/rag/retrieve` | `{query}`，同步后仅检索，不调用模型 |
| `POST /api/rag/sync` | 手动刷新检索索引 |
| `GET /api/rag/status` | 当前索引状态 |

解析返回 `{title,content,sourceUrl,format}`，不写库。单份 JSON 资料需含 `content`，可含 `title` 和来源字段。

问答返回 `{message:{role,content,citations,relatedPages}}`。引用保留 `sourceId,title,quote,section,hash,sourceUrl`，并附 `pageId,pageTitle,pageRevision`。

错误返回 `{error}`。文件上限 20 MB，正文上限 12 万字符；构建选 1–8 份资料，合计不超过 6 万字符。
