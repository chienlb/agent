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

## Biến môi trường

`.env.example` là danh sách đủ. Bắt buộc khi chạy: `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`.

Key model để trống thì provider đó không được gọi:

| Biến                | Model                 |
| ------------------- | --------------------- |
| `OPENAI_API_KEY`    | `gpt-5.4-mini`        |
| `ANTHROPIC_API_KEY` | `claude-haiku-5-5`    |
| `GEMINI_API_KEY`    | `gemini-4-hydrogen`   |
| `GROQ_API_KEY`      | `openai/gpt-oss-120b` |

Bỏ trống `provider` thì reply dùng key đầu tiên có giá trị, theo thứ tự OpenAI, Anthropic, Gemini, Groq. Gọi đúng tên mà key trống trả 503. Không key nào có giá trị cũng trả 503. Model lỗi hoặc trả nội dung rỗng thì 502, và câu của người dùng không được giữ lại.

`CORS_ORIGINS` là danh sách origin, cách nhau bởi dấu phẩy. Để trống thì trình duyệt khác origin không gọi được. `THROTTLE_LIMIT` là số request mỗi 60 giây, theo user đã đăng nhập hoặc theo IP.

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
| Reply     | `POST .../messages/reply`                                                                                                        |

`name` của workspace và hội thoại dài tối đa 200 ký tự. Danh sách workspace sắp theo `createdAt` giảm dần. Danh sách hội thoại sắp theo `updatedAt` giảm dần. Danh sách message sắp theo `createdAt` tăng dần.

Message có `content` (1 đến 100000 ký tự sau khi trim), `role` (`USER`, `ASSISTANT`, `SYSTEM`), `authorId` và `provider`. `USER` lấy `authorId` từ người đang đăng nhập. `ASSISTANT` và `SYSTEM` để `authorId` trống. `provider` chỉ được ghi khi reply lưu câu của model.

Reply nhận `{ content, provider? }`, trả 201 với `{ user, assistant, provider }`. Nó lưu message `USER`, gửi lịch sử theo `createdAt` tăng dần, rồi lưu message `ASSISTANT` cùng provider đã trả lời. Mỗi message mới cập nhật `updatedAt` của hội thoại.

## Agent cơ bản

Sau khi áp dụng migration, người dùng đăng nhập có thể tạo agent bằng `POST /agents` với `{ "name", "systemPrompt", "provider" }`, liệt kê bằng `GET /agents` và xem bằng `GET /agents/:id`. Agent thuộc về người tạo.

Gửi `POST /agents/:id/runs` với `{ "content": "..." }` để bắt đầu nhiệm vụ và nhận ngay ID cùng trạng thái. `GET /agents/:id/runs/:runId` xem trạng thái và bước; `POST /agents/:id/runs/:runId/cancel` huỷ lượt đang chạy. `GET /agents/:id/runs` trả tối đa 50 lượt gần nhất. Các route này yêu cầu đăng nhập và chỉ truy cập agent của người gọi. Route cũ `POST /agents/:id/run` vẫn đợi kết quả và trả `content`, `provider`. Studio tự cập nhật lịch sử mỗi hai giây khi có lượt đang chạy. Các lượt cũ không có dữ liệu bước.

Khi tạo agent, chọn `model` từ danh mục `GET /agents/models` cho provider tương ứng; bỏ trống dùng model mặc định. Agent cũ cũng giữ model mặc định. `allowedTools: ["current_time"]` cho phép model lấy thời gian UTC; mặc định không có tool. Trên Studio, chọn hộp “Cho phép lấy giờ UTC hiện tại”. Mỗi lượt agent được giới hạn 5 lần gọi model, 20.000 token, 1.024 token đầu ra mỗi lần gọi, 120 giây và ngân sách ước tính 0,05 USD. Ngân sách được kiểm tra giữa các lần gọi, nên lần cuối có thể vượt ngưỡng; chi phí phụ thuộc bảng giá và báo cáo usage của provider, không thay thế hạn mức thanh toán tại provider. Bảng giá trong `src/ai/llm/application/agent-models.ts` dùng giá USD cho một triệu token đã kiểm tra ngày 29/11/2026; người vận hành cần cập nhật khi giá thay đổi. Tool call được ghi theo sự kiện khi chạy. Nếu tiến trình dừng đột ngột, run có thể còn `RUNNING`; phục hồi sau restart thuộc bước queue/worker tiếp theo.

Để kiểm thử thực với Groq, cấu hình `GROQ_API_KEY` rồi chạy `RUN_AGENT_LIVE_TEST=1 pnpm exec vitest run test/agent-provider.live.spec.ts` (PowerShell: `$env:RUN_AGENT_LIVE_TEST='1'; pnpm exec vitest run test/agent-provider.live.spec.ts`). Lệnh gửi một yêu cầu tới provider và có thể phát sinh phí.

Nếu model hết token đầu ra nhưng đã có nội dung, run lưu phần nội dung đó kèm cảnh báo bị cắt. Nếu không có nội dung hiển thị, run báo lỗi thay vì trả câu trả lời rỗng. Một số model tính token suy luận vào giới hạn đầu ra.

## Kiểm tra

```bash
pnpm test
pnpm run test:e2e
pnpm run lint
```

## Observe

App gửi trace, lỗi, log và metric tới [NestJS Observe](https://observe.nestjs.com) khi `OBSERVE_APP_KEY` và `OBSERVE_APP_SECRET` có giá trị. Chạy `npx @nestjs/observe link` rồi duyệt mã trên trình duyệt để ghi cặp key vào `.env`. Trên production, đặt hai biến đó trong môi trường thay vì ghi tay.
