# trace

API cho workspace, hội thoại và message của người đang đăng nhập. Một lượt reply gọi một language model đã cấu hình, rồi lưu cả câu hỏi và câu trả lời.

## Chạy local

Cần PostgreSQL, Redis và Node. Copy `.env.example` thành `.env`, rồi sửa `DATABASE_URL`, `REDIS_URL` và `JWT_SECRET` (ít nhất 32 ký tự).

```bash
pnpm install
pnpm exec prisma migrate deploy
pnpm exec prisma generate
pnpm run start:dev
```

Server lắng nghe `PORT`, mặc định `3000`.

Mở [http://127.0.0.1:3000/studio](http://127.0.0.1:3000/studio) để đăng ký, tạo workspace, tạo hội thoại và gửi một lượt. Studio gọi cùng origin với API.

Bộ request Postman nằm ở `postman/trace.postman_collection.json`.

Tài liệu tích hợp đầy đủ cho FE:

- Swagger UI: `GET /docs`
- OpenAPI JSON: `GET /docs-json`
- Tài liệu chi tiết: [`docs/api.md`](docs/api.md)

## Biến môi trường

`.env.example` là danh sách đủ. Bắt buộc khi chạy: `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`.

Key model để trống thì provider đó không được gọi:

| Biến                | Model                 |
| ------------------- | --------------------- |
| `OPENAI_API_KEY`    | `gpt-5.4-mini`        |
| `ANTHROPIC_API_KEY` | `claude-haiku-5-5`    |
| `GEMINI_API_KEY`    | `gemini-4-hydrogen`   |
| `GROQ_API_KEY`      | `openai/gpt-oss-120b` |
| `YDC_API_KEY`      | You.com Research API (`lite`) |

`OPENAI_API_KEY` cũng được dùng cho embedding workspace knowledge với `text-embedding-3-small`. Nội dung chunk và câu hỏi được gửi tới OpenAI để tạo embedding; chỉ đưa dữ liệu bạn được phép chia sẻ. Chi phí embedding do OpenAI tính riêng và hiện chưa nằm trong phần chi phí ước tính của `GET /usage`.

Bỏ trống `provider` thì reply dùng key đầu tiên có giá trị, theo thứ tự OpenAI, Anthropic, Gemini, Groq, You.com. Gọi đúng tên mà key trống trả 503. Không key nào có giá trị cũng trả 503. Model lỗi hoặc trả nội dung rỗng thì 502, và câu của người dùng không được giữ lại.

You.com chat dùng Research API (`POST https://api.you.com/v1/research`) với `research_effort: "lite"` và `YDC_API_KEY` trong header `X-API-Key`. API trả câu trả lời có trích dẫn theo dạng đầy đủ, nên luồng chat chỉ gửi kết quả sau khi nghiên cứu xong, không stream token trực tiếp; usage token cũng không được Research API báo cáo. Nội dung request tối đa 40.000 ký tự. Live web search độc lập có thể gọi `POST /workspaces/:workspaceId/knowledge/you-search` với `{ "query": "...", "limit": 5 }`. You.com Research hiện không hỗ trợ tool-calling của Agent, nên không xuất hiện trong bộ chọn provider Agent.

Mỗi reply chat giới hạn tổng lịch sử ở 100.000 ký tự và đầu ra ở 1.024 token cho OpenAI, Anthropic, Gemini và Groq. You.com Research giới hạn request ở 40.000 ký tự và trả câu trả lời đầy đủ sau khi nghiên cứu xong; không có token usage hoặc giới hạn đầu ra tương ứng từ API này. Vượt giới hạn trả 413. Studio hiển thị câu trả lời theo thời gian thực với các provider stream; lỗi stream gửi event `error`, không lưu message người dùng nếu provider không hoàn tất thành công.

`CORS_ORIGINS` là danh sách origin, cách nhau bởi dấu phẩy. Để trống thì trình duyệt khác origin không gọi được. `FRONTEND_URL` là origin FE nhận redirect sau OAuth thành công hoặc thất bại; mặc định `http://localhost:5173`. `THROTTLE_LIMIT` là số request mỗi 60 giây, theo user đã đăng nhập hoặc theo IP.

`CHAT_MONTHLY_REQUEST_LIMIT` là số lần gọi chat tối đa mỗi user trong tháng UTC, mặc định `100`. Mỗi lần gọi được chấp nhận đều tính vào quota, kể cả khi provider lỗi. Dùng `GET /usage` để xem request, token provider báo cáo và chi phí ước tính. Chi phí dùng bảng giá model hiện có và không thay thế hoá đơn chính thức của provider.

## API

Route khác `GET /`, `GET /studio` và `POST /auth/*` cần header `Authorization: Bearer <accessToken>`.

Thành công trả `{ success, data, meta.geoip }`. Lỗi trả `{ success: false, statusCode, message, meta.geoip }`. `DELETE` trả 204 và không có body.

Đăng ký (`POST /auth/register`, mật khẩu từ 8 ký tự) và đăng nhập (`POST /auth/login`) trả user, access token và refresh token. `POST /auth/refresh` nhận `refreshToken`. `POST /auth/logout` nhận `refreshToken` và trả 204. `GET /auth/me` trả `{ id, email }`.

Studio hỗ trợ đăng nhập GitHub qua `GET /auth/github` và Google qua `GET /auth/google`. Tạo OAuth client tương ứng, cấu hình callback URL `http://localhost:3001/auth/github/callback` hoặc `http://localhost:3001/auth/google/callback`, rồi đặt các biến `GITHUB_*` hoặc `GOOGLE_*` trong `.env`. Google OAuth yêu cầu email được xác minh. Sau khi thêm Google OAuth, áp dụng migration bằng `pnpm exec prisma migrate deploy`.

Workspace thuộc về user đang đăng nhập. Hội thoại thuộc về workspace đó. Message thuộc về hội thoại đó. Bản ghi của người khác trả 404, cùng câu với bản ghi không tồn tại.

| Việc      | Route                                                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Workspace | `POST /workspaces`, `GET /workspaces`, `GET /workspaces/:id`, `PATCH /workspaces/:id`, `DELETE /workspaces/:id`                  |
| Hội thoại | `POST /workspaces/:workspaceId/conversations`, `GET` danh sách, `GET /:id`, `PATCH /:id`, `DELETE /:id`                          |
| Message   | `POST /workspaces/:workspaceId/conversations/:conversationId/messages`, `GET` danh sách, `GET /:id`, `PATCH /:id`, `DELETE /:id` |
| Reply     | `POST .../messages/reply`, `POST .../messages/reply/stream`                                                                      |
| Usage     | `GET /usage`                                                                                                                     |
| Knowledge | `POST /workspaces/:workspaceId/knowledge/documents`, `GET` danh sách, `DELETE /documents/:documentId`, `POST /search`, `POST /you-search` |

`POST .../messages/reply/stream` trả Server-Sent Events (`start`, `provider`, `delta`, `done`, `error`) để giao diện hiển thị token khi sinh. Route JSON `POST .../messages/reply` tiếp tục được hỗ trợ và dùng cùng quota. Provider usage được ghi sau khi hoàn tất; nếu provider không trả usage metadata (hoặc stream bị ngắt trước metadata cuối), request vẫn được đếm nhưng token và chi phí có thể không có.

`GET /usage` trả thống kê tháng UTC hiện tại cho user đang đăng nhập: request đã dùng/còn lại, token input/output/tổng và chi phí ước tính. Quota được đặt chỗ nguyên tử theo user để các request đồng thời không vượt giới hạn.

## RAG và vector knowledge

Áp dụng migration `workspace_knowledge_pgvector` trước khi deploy code này. PostgreSQL cần hỗ trợ extension `vector`; nội dung được chia thành chunk 1.200 ký tự với 200 ký tự overlap và lưu embedding 1.536 chiều bằng `text-embedding-3-small`. Mỗi workspace chỉ tìm được tài liệu của chính workspace đó. Vector search hiện tính cosine distance chính xác trên các chunk của workspace và trả tối đa 5 đoạn gần nhất; reply thường và streaming tự thêm các đoạn này vào context với nhãn nguồn `[S1]`, `[S2]`.

Tạo tài liệu bằng `POST /workspaces/:workspaceId/knowledge/documents` với `{ "title": "...", "content": "..." }` (content tối đa 50.000 ký tự). Nội dung trùng trong cùng workspace trả 409. `GET /workspaces/:workspaceId/knowledge/documents` liệt kê tài liệu; `DELETE /workspaces/:workspaceId/knowledge/documents/:documentId` xoá tài liệu và các chunk. Dùng `POST /workspaces/:workspaceId/knowledge/search` với `{ "query": "...", "limit": 5 }` để thử retrieval trước khi chat. Hiện tại ingestion nhận text qua API; chưa hỗ trợ upload/PDF.

`name` của workspace và hội thoại dài tối đa 200 ký tự. Danh sách workspace sắp theo `createdAt` giảm dần. Danh sách hội thoại sắp theo `updatedAt` giảm dần. Danh sách message sắp theo `createdAt` tăng dần.

Message có `content` (1 đến 100000 ký tự sau khi trim), `role` (`USER`, `ASSISTANT`, `SYSTEM`), `authorId` và `provider`. `USER` lấy `authorId` từ người đang đăng nhập. `ASSISTANT` và `SYSTEM` để `authorId` trống. `provider` chỉ được ghi khi reply lưu câu của model.

Reply nhận `{ content, provider? }`, trả 201 với `{ user, assistant, provider }`. Nó lưu message `USER`, gửi lịch sử theo `createdAt` tăng dần, rồi lưu message `ASSISTANT` cùng provider đã trả lời. Mỗi message mới cập nhật `updatedAt` của hội thoại.

## Agent cơ bản

Sau khi áp dụng migration, người dùng đăng nhập có thể tạo agent bằng `POST /agents` với `{ "name", "systemPrompt", "provider" }`, liệt kê bằng `GET /agents` và xem bằng `GET /agents/:id`. Agent thuộc về người tạo.

Gửi `POST /agents/:id/runs` với `{ "content": "..." }` để bắt đầu nhiệm vụ và nhận ngay ID cùng trạng thái. `GET /agents/:id/runs/:runId` xem trạng thái và bước; `POST /agents/:id/runs/:runId/cancel` huỷ lượt đang chạy. `GET /agents/:id/runs` trả tối đa 50 lượt gần nhất. Các route này yêu cầu đăng nhập và chỉ truy cập agent của người gọi. Route cũ `POST /agents/:id/run` vẫn đợi kết quả và trả `content`, `provider`. Studio tự cập nhật lịch sử mỗi hai giây khi có lượt đang chạy. Các lượt cũ không có dữ liệu bước.

Khi tạo agent, chọn `model` từ danh mục `GET /agents/models` cho provider tương ứng; bỏ trống dùng model mặc định. Agent cũ cũng giữ model mặc định. `allowedTools: ["current_time"]` cho phép model lấy thời gian UTC; mặc định không có tool. Trên Studio, chọn hộp “Cho phép lấy giờ UTC hiện tại”. Mỗi lượt agent được giới hạn 5 lần gọi model, 20.000 token, 1.024 token đầu ra mỗi lần gọi, 120 giây và ngân sách ước tính 0,05 USD. Ngân sách được kiểm tra giữa các lần gọi, nên lần cuối có thể vượt ngưỡng; chi phí phụ thuộc bảng giá và báo cáo usage của provider, không thay thế hạn mức thanh toán tại provider. Bảng giá trong `src/ai/llm/application/agent-models.ts` dùng giá USD cho một triệu token đã kiểm tra ngày 29/11/2026; người vận hành cần cập nhật khi giá thay đổi. Tool call được ghi theo sự kiện khi chạy. Run bị ngắt được đánh dấu `FAILED` sau restart hoặc khi heartbeat quá 150 giây; hệ thống không tự chạy lại để tránh lặp chi phí hoặc side effect.

Để kiểm thử thực với Groq, cấu hình `GROQ_API_KEY` rồi chạy `RUN_AGENT_LIVE_TEST=1 pnpm exec vitest run test/agent-provider.live.spec.ts` (PowerShell: `$env:RUN_AGENT_LIVE_TEST='1'; pnpm exec vitest run test/agent-provider.live.spec.ts`). Lệnh gửi một yêu cầu tới provider và có thể phát sinh phí.

Nếu model hết token đầu ra nhưng đã có nội dung, run lưu phần nội dung đó kèm cảnh báo bị cắt. Nếu không có nội dung hiển thị, run báo lỗi thay vì trả câu trả lời rỗng. Một số model tính token suy luận vào giới hạn đầu ra.

## Kiểm tra

```bash
pnpm test
pnpm run test:e2e
pnpm run lint
```

## Deploy và health checks

Áp dụng migration như một bước release riêng, trước khi cập nhật ứng dụng; không chạy migration từ mỗi instance khi boot. Với đúng `DATABASE_URL` của môi trường deploy, kiểm tra trạng thái bằng `pnpm run db:migrate:status`, sau đó release pipeline chạy `pnpm run db:migrate:deploy`. Chạy `pnpm run db:generate` trước build nếu schema/client thay đổi.

`GET /health` kiểm tra liveness của tiến trình; `GET /ready` kiểm tra PostgreSQL và Redis. Cả hai route public, không bị throttle. Khi run agent không heartbeat trong 150 giây, service đánh dấu run và các step đang chạy là `FAILED` với lý do bị gián đoạn; run không tự chạy lại để tránh lặp phí hoặc tool side effect.

## Observe

App gửi trace, lỗi, log và metric tới [NestJS Observe](https://observe.nestjs.com) khi `OBSERVE_APP_KEY` và `OBSERVE_APP_SECRET` có giá trị. Chạy `npx @nestjs/observe link` rồi duyệt mã trên trình duyệt để ghi cặp key vào `.env`. Trên production, đặt hai biến đó trong môi trường thay vì ghi tay.
