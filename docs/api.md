# Trace API - tai lieu Frontend

Base URL: `http://localhost:3000` (hoac gia tri `PORT` trong moi truong).

## 1. Quy uoc chung

Tat ca route khong co ghi chu public deu yeu cau:

```http
Authorization: Bearer <accessToken>
Content-Type: application/json
```

Route public: `/`, `/docs`, `/docs-json`, `/studio`, `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/github`, `/auth/github/callback`, `/auth/google`, `/auth/google/callback`, `/models`, `/health`, `/ready`.

Thanh cong JSON duoc wrapped:

```json
{
  "success": true,
  "data": {},
  "meta": {
    "geoip": {}
  }
}
```

Ma loi:

```json
{
  "success": false,
  "statusCode": 400,
  "message": "Validation error",
  "meta": {
    "geoip": {}
  }
}
```

DELETE thanh cong tra `204 No Content` va khong co body.

`GET /docs-json` tra OpenAPI 3 JSON. Frontend co the dung de sinh type/client. Swagger UI tai `GET /docs`.

## 2. Catalog model

### `GET /models`

Public; tra danh sach provider/model dang su dung, trang thai cau hinh va gioi han chat.

Vi du response sau khi goi success interceptor:

```json
{
  "success": true,
  "data": {
    "defaultProvider": "openai",
    "providers": [
      {
        "id": "openai",
        "label": "OpenAI",
        "configured": true,
        "chatModel": "gpt-5.4-mini",
        "chat": {
          "streaming": true,
          "maxInputCharacters": 100000,
          "maxOutputTokens": 1024
        },
        "agent": {
          "supported": true,
          "models": [
            {
              "id": "gpt-5.4-mini",
              "inputPricePerMillionTokensUsd": 0.75,
              "outputPricePerMillionTokensUsd": 4.5
            }
          ]
        }
      }
    ],
    "embedding": {
      "provider": "openai",
      "model": "text-embedding-3-small",
      "dimensions": 1536,
      "maxDocumentCharacters": 50000
    }
  },
  "meta": {}
}
```

Bang model chat hien tai:

| Provider | Model chat | Streaming | Model Agent |
| --- | --- | --- | --- |
| `openai` | `gpt-5.4-mini` | Co | `gpt-5.4-mini` |
| `anthropic` | `claude-haiku-5-5` | Co | `claude-haiku-5-5` |
| `gemini` | `gemini-4-hydrogen` | Co | `gemini-4-hydrogen` |
| `groq` | `openai/gpt-oss-120b` | Co | `openai/gpt-oss-120b`, `openai/gpt-oss-20b` |
| `you` | `research-lite` | Khong | Khong ho tro |

Bien cau hinh tuong ung: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `YDC_API_KEY`. API khong tra secret key.

`GET /agents/models` van duoc giu lai de tuong thich va tra object cu theo provider, vi du `{ "openai": [{ "id": "...", "input": 0.75, "output": 4.5 }] }`. Route nay public.

## 3. Authentication

### `POST /auth/register`

Request:

```json
{
  "email": "user@example.com",
  "password": "secret123"
}
```

Password toi thieu 8 ky tu.

### `POST /auth/login`

```json
{
  "email": "user@example.com",
  "password": "secret123"
}
```

### `POST /auth/refresh`

```json
{
  "refreshToken": "<refresh-token>"
}
```

### `POST /auth/logout`

```json
{
  "refreshToken": "<refresh-token>"
}
```

Tra `204`.

### `GET /auth/me`

Tra thong tin user hien tai.

### OAuth

- `GET /auth/github`
- `GET /auth/github/callback`
- `GET /auth/google`
- `GET /auth/google/callback`

Dang nhap OAuth redirect ve `FRONTEND_URL` (mac dinh `http://localhost:5173`) voi access/refresh token trong URL fragment. Loi redirect ve cung FE voi query parameter `<provider>_error` va `message`. Vi du success:

```text
http://localhost:5173#accessToken=...&refreshToken=...&expiresIn=900&email=user@example.com
```

## 4. Workspaces

Tat ca route thuoc workspace yeu cau access token.

| Method | Route | Request | Thanh cong |
| --- | --- | --- | --- |
| `POST` | `/workspaces` | `{ "name": "Workspace" }` | `201`, workspace |
| `GET` | `/workspaces` | - | `200`, danh sach moi truoc |
| `GET` | `/workspaces/:id` | - | `200`, workspace |
| `PATCH` | `/workspaces/:id` | `{ "name": "Ten moi" }` | `200`, workspace |
| `DELETE` | `/workspaces/:id` | - | `204` |

`name` trim, toi da 200 ky tu.

## 5. Conversations

| Method | Route | Request | Thanh cong |
| --- | --- | --- | --- |
| `POST` | `/workspaces/:workspaceId/conversations` | `{ "name": "Conversation" }` | `201` |
| `GET` | `/workspaces/:workspaceId/conversations` | - | danh sach, updated desc |
| `GET` | `/workspaces/:workspaceId/conversations/:id` | - | chi tiet |
| `PATCH` | `/workspaces/:workspaceId/conversations/:id` | `{ "name": "Ten moi" }` | cap nhat |
| `DELETE` | `/workspaces/:workspaceId/conversations/:id` | - | `204` |

## 6. Messages

### Tao message

`POST /workspaces/:workspaceId/conversations/:conversationId/messages`

```json
{
  "content": "Hello",
  "role": "USER"
}
```

Role hop le: `USER`, `ASSISTANT`, `SYSTEM`. `USER` tu dong lay author tu access token. FE thuong chi can goi reply thay vi tao message thu cong.

### Liệt ke / xem / cap nhat / xoa

| Method | Route | Thanh cong |
| --- | --- | --- |
| `GET` | `/workspaces/:workspaceId/conversations/:conversationId/messages` | danh sach created asc |
| `GET` | `/.../messages/:id` | chi tiet |
| `PATCH` | `/.../messages/:id` | `{ "content": "..." }` |
| `DELETE` | `/.../messages/:id` | `204` |

### Reply JSON

`POST /workspaces/:workspaceId/conversations/:conversationId/messages/reply`

```json
{
  "content": "Giai thich nhanh",
  "provider": "groq"
}
```

`provider` optional: `openai`, `anthropic`, `gemini`, `groq`, `you`. Neu bo trong, server chon provider dau tien da cau hinh theo thu tu.

Content sau trim 1-100.000 ky tu. You.com gioi han request Research la 40.000 ky tu.

Response `201`:

```json
{
  "success": true,
  "data": {
    "user": {},
    "assistant": {},
    "provider": "groq"
  },
  "meta": {}
}
```

### Reply SSE

`POST /workspaces/:workspaceId/conversations/:conversationId/messages/reply/stream`

Request giong reply JSON. Header response:

```http
Content-Type: text/event-stream; charset=utf-8
Cache-Control: no-cache, no-transform
```

Khung:

```text
data: {"type":"start"}

data: {"type":"provider","provider":"groq"}

data: {"type":"delta","text":"Noi dung"}

data: {"type":"done","assistant":{},"provider":"groq"}

data: {"type":"error","message":"Language model request failed","statusCode":502}
```

FE nen xu ly:
- `provider`: hien provider/model dang dung.
- `delta`: noi tu.
- `done`: luu message va ket thuc state loading.
- `error`: hien loi, khong tin vao state gia tri.

You.com tra toan bo ket qua mot lan thay vi stream delta.

## 7. Usage

### `GET /usage`

Tra thong ke thang UTC hien tai:

```json
{
  "success": true,
  "data": {
    "period": {
      "start": "2026-12-01T00:00:00.000Z",
      "end": "2027-01-01T00:00:00.000Z"
    },
    "requests": {
      "used": 12,
      "limit": 100,
      "remaining": 88,
      "completed": 10,
      "failed": 2
    },
    "tokens": {
      "input": 1000,
      "output": 500,
      "total": 1500,
      "reportedRequests": 9
    },
    "estimatedCostUsd": 0.005
  },
  "meta": {}
}
```

Chi phi la uoc tinh theo bang gia cau hinh, khong thay the hoa don provider. You.com va provider khong tra usage co the khong co token/cost.

## 8. Knowledge / RAG

| Method | Route | Request | Thanh cong |
| --- | --- | --- | --- |
| `POST` | `/workspaces/:workspaceId/knowledge/documents` | `{ "title": "...", "content": "..." }` | `201` |
| `GET` | `/workspaces/:workspaceId/knowledge/documents` | - | danh sach |
| `DELETE` | `/workspaces/:workspaceId/knowledge/documents/:documentId` | - | `204` |
| `POST` | `/workspaces/:workspaceId/knowledge/search` | `{ "query": "...", "limit": 5 }` | ket qua vector |
| `POST` | `/workspaces/:workspaceId/knowledge/you-search` | `{ "query": "...", "limit": 5 }` | ket qua live web |

Content toi da 50.000 ky tu. Noi dung lap trong cung workspace tra `409`. Search mac dinh/toi da 5 ket qua. Knowledge chi lay tai lieu cua workspace dang dang nhap.

Embedding dung `text-embedding-3-small`, 1.536 chieu. Chunk 1.200 ky tu, overlap 200 ky tu.

## 9. Agents

### Tao/list/xem

| Method | Route | Request |
| --- | --- | --- |
| `POST` | `/agents` | `{ "name", "systemPrompt", "provider", "model?", "allowedTools?" }` |
| `GET` | `/agents` | - |
| `GET` | `/agents/:id` | - |

`provider`: `openai`, `anthropic`, `gemini`, `groq`. You.com khong ho tro agent/tool. `allowedTools`: toi da mot gia tri `["current_time"]`.

### Chay agent

| Method | Route | Request |
| --- | --- | --- |
| `POST` | `/agents/:id/run` | `{ "content": "..." }`, cho ket qua |
| `POST` | `/agents/:id/runs` | `{ "content": "..." }`, tra run ngay |
| `GET` | `/agents/:id/runs` | toi da 50 run gan nhat |
| `GET` | `/agents/:id/runs/:runId` | chi tiet va steps |
| `POST` | `/agents/:id/runs/:runId/cancel` | huy run |

Gioi han run: toi da 5 lan goi model, 20.000 token, 1.024 token output moi lan goi, timeout 120 giay va ngan sach uoc tinh $0.05.

## 10. Health

| Route | Y nghia |
| --- | --- |
| `GET /health` | liveness process |
| `GET /ready` | kiem tra PostgreSQL va Redis |

Ca hai public.

## 11. Ma loi thuong gap

| HTTP | Y nghia |
| --- | --- |
| `400` | body/query/path khong hop le |
| `401` | thieu/sai access token |
| `404` | resource khong thuoc workspace/user hoac khong ton tai |
| `409` | duplicate resource, vi du noi dung knowledge trung |
| `413` | vuot gioi han lich su hoac input |
| `429` | vuot chat monthly limit hoac throttle |
| `502` | provider loi hoac tra response rong |
| `503` | provider/key model chua cau hinh |
