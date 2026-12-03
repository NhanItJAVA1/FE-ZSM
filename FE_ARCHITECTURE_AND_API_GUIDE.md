# Tài liệu kiến trúc và API của FE-ZSM

> Tài liệu này mô tả source FE hiện tại trong `src/`. Các endpoint bên dưới là path mà frontend đang gọi, ghép với `API_BASE_URL`; cần đối chiếu backend nếu hợp đồng API thay đổi.

## 1. Công nghệ

| Công nghệ | Vai trò |
| --- | --- |
| React 19 + React DOM | Component UI và render ứng dụng |
| TypeScript | Kiểu dữ liệu cho props, DTO, request và response |
| Vite | Development server, proxy và production build |
| React Router DOM | Điều hướng và route guards |
| Redux Toolkit + React Redux | Client state, hiện chủ yếu quản lý phiên đăng nhập |
| TanStack Query | Server state: query, mutation, cache và invalidate |
| Axios | HTTP client, auth header, refresh token và chuẩn hóa lỗi |
| React Hook Form + Zod | Quản lý và validate form đăng nhập/đăng ký |
| Tailwind CSS + CSS thường | Utility styles và stylesheet theo feature |
| Lucide React | Icon |
| ESLint + pnpm | Kiểm tra source và quản lý package/script |

TypeScript bật `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `isolatedModules` và `verbatimModuleSyntax`. Source dùng ES modules; import TypeScript thường ghi đuôi `.js` theo cấu hình `NodeNext`.

## 2. Cấu trúc source

```text
src/
├── App.tsx                    # Khởi tạo phiên và đồng bộ user giữa các tab
├── main.tsx                   # React root, Redux, QueryClient, Google OAuth
├── routes/                    # Khai báo route
├── pages/                     # Trang theo route: Auth, Todo, Admin, Recovery
├── layouts/                   # AppLayout, header, sidebar và page heading
├── components/
│   ├── auth/                   # ProtectedRoute, GuestRoute, SystemOwnerRoute
│   └── ui/                     # Component UI dùng chung
├── features/
│   ├── auth/                   # Form, schema, hook và type xác thực
│   ├── todo/                   # Todo, category, sharing, notes và custom hooks
│   ├── rbac/                   # Role, Permission, User Role assignment
│   └── adminRecovery/          # Types của chức năng khôi phục Admin
├── services/
│   ├── api/                    # Axios client và các API service
│   └── storage/                # Access token và user storage
├── stores/                    # Redux store, typed hooks và auth slice
├── hooks/                     # Hook dùng chung
├── constants/                 # Route, permission code và query key
├── styles/                    # CSS theme, layout và feature
└── utils/                      # Hàm tiện ích
```

### Route chính

| Route | Trang | Guard |
| --- | --- | --- |
| `/login` | Login | `GuestRoute` chuyển user đã đăng nhập về Todo |
| `/todo-list` | Todo management | `ProtectedRoute` |
| `/admin` | Role và User management | `ProtectedRoute`; quyền hiển thị được kiểm tra trong Admin UI |
| `/admin-recovery` | Khôi phục quyền Admin | `ProtectedRoute` + `SystemOwnerRoute` |

`ProtectedRoute` chờ auth bootstrap hoàn tất rồi mới cho vào route cần đăng nhập. `SystemOwnerRoute` kiểm tra `user.isSystemOwner` ở frontend để bảo vệ giao diện; backend vẫn phải kiểm tra quyền trên request.

## 3. Cách tổ chức và style code

- **Feature-oriented:** code nghiệp vụ được nhóm theo `features/auth`, `features/todo`, `features/rbac` thay vì gom mọi UI vào một thư mục.
- **Page lắp ráp UI:** page kết nối feature component, layout và route; logic Todo chính được điều phối bởi `useTodoListPageModel` cùng các hook nhỏ.
- **Component function:** UI được viết bằng function component; state cục bộ dùng React hooks.
- **Props và callback:** component cha giữ state/nghiệp vụ, component con nhận dữ liệu và callback qua props.
- **API tách khỏi UI:** component/hook gọi các object service như `todoService` hoặc `rbacService`; service gọi Axios và trả `response.data`.
- **Kiểu dữ liệu tách riêng:** request/response DTO nằm trong `features/*/types.ts`; import type dùng `import type`.
- **Server state:** dùng `useQuery` để đọc, `useMutation` để ghi; query key tập trung trong `constants/queryKeys.ts`, mutation invalidate query liên quan.
- **Client state:** Redux hiện quản lý auth user/status; filter, draft, panel state nằm trong feature hook/component.
- **Form:** login/register dùng React Hook Form và Zod; các form quản trị khác dùng state/component logic hiện có.
- **CSS:** stylesheet chia theo feature (`base.css`, `layout.css`, `todo.css`, `rbac.css`); token giao diện tập trung ở `theme.css`. Không dùng CSS module.
- **Format hiện hành:** 4 spaces, dấu `;`, chuỗi dùng double quotes trong TS/TSX; component đặt PascalCase, hook bắt đầu `use`, service dùng tên miền + `Service`.

### Luồng dữ liệu tiêu biểu

```text
Page / Feature component
  -> custom hook hoặc TanStack Query
  -> API service
  -> Axios client
  -> backend
  -> response DTO
  -> Query cache / component state
  -> render UI
```

Ví dụ Todo: `TodoListPage` gọi `useTodoListPageModel`; hook xây dựng query và mutation, còn `TodoPanel`, `TodoTable`, filter và pagination hiển thị dữ liệu, gọi callback khi có thao tác.

## 4. Cấu hình và xử lý HTTP chung

### Base URL

`src/services/api/apiConfig.ts` khai báo:

```ts
API_BASE_URL = import.meta.env.VITE_API_URL || "/api"
```

Các service bên dưới truyền path như `/todos` hoặc `/roles`; không ghép `/api/v1` riêng. Trong development, `vite.config.js` proxy path `/api` tới `VITE_BACKEND_URL`, mặc định `http://localhost:8080`. Vì vậy:

- `VITE_API_URL` là base URL mà Axios sử dụng.
- `VITE_BACKEND_URL` là đích proxy của Vite dev server.

### Axios client (`src/services/api/axios.ts`)

- Tạo Axios instance với `baseURL`, `withCredentials: true` và JSON content type.
- Request interceptor đọc access token từ `tokenStorage` và gắn `Authorization: Bearer ...`.
- Response interceptor khi nhận `401` từ request không phải auth request sẽ thử refresh một lần.
- Các request đồng thời trong lúc refresh được đưa vào queue, sau đó gửi lại bằng token mới.
- Nếu refresh thất bại, xóa session, cập nhật Redux thành unauthenticated và điều hướng về `/login` một lần.
- `parseAxiosErrorMessage` đọc lỗi validation (`errors`) và các trường `message`, `detail`, `title`; lỗi được chuyển thành `ApiError(message, status, code)`.

Refresh token gọi bằng Axios gốc trong `authSession.ts` để không kích hoạt interceptor refresh lồng nhau; request gửi cookie với `withCredentials`.

### Auth storage và bootstrap

- `tokenStorage` lưu access token trong `localStorage`, hỗ trợ key cũ và đọc `exp` để loại token hết hạn. FE dùng thông tin này cho session UX, không thay thế xác thực backend.
- `userStorage` lưu user hiện tại, bổ sung default cho dữ liệu cũ thiếu `roles`, `permissions` hoặc `isSystemOwner`.
- `App.tsx` gọi refresh session khi khởi động, giới hạn refresh bootstrap lặp lại trong 5 giây và đồng bộ user giữa các tab qua sự kiện `storage`.
- `main.tsx` tạo `QueryClient` với `staleTime` mặc định 30 giây và query retry mặc định 1 lần.

## 5. API services đang có

Mọi path trong bảng là tương đối với `API_BASE_URL`. Service thường trả DTO hoặc `response.data`; endpoint `204` trả `Promise<void>` và không đọc body.

### Authentication — `src/services/api/authService.ts`

| Hàm | HTTP path | Chức năng |
| --- | --- | --- |
| `login(data)` | `POST /auth/login` | Gửi username/password, chuẩn hóa user/token, lưu access token và trả `LoginResponse`. |
| `loginWithGoogle(data)` | `POST /auth/external-login` | Gửi Google token. Nếu response không kèm user nhưng có `userId`, gọi `fetchAuthUser`; lưu access token. |
| `refreshSession()` | `POST /auth/refresh-token` qua helper | Refresh access token bằng refresh cookie và trả user đã lưu. Ném lỗi nếu user chủ động logout hoặc không có user data. |
| `register(data)` | `POST /auth/register` | Trim dữ liệu, tạo avatar URL mặc định nếu trống và gửi request đăng ký. Hook đăng ký sau đó tự gọi login. |
| `logout()` | `POST /auth/logout` | Báo logout cho backend; trong `finally` luôn xóa token/user và đánh dấu logout chủ động. |

Helper trong `authSession.ts`:

| Hàm | Chức năng |
| --- | --- |
| `normalizeAuthUser(user)` | Chuẩn hóa role, roles, permissions và các trường user vào kiểu `User`. |
| `getAccessToken(response)` | Lấy token; ném lỗi nếu response thiếu `accessToken`. |
| `isUnrecoverableRefreshError(error)` | Xác định refresh lỗi `401` hoặc `403`. |
| `refreshAccessToken()` | Gọi refresh endpoint bằng Axios gốc, lưu access token và user nếu response có user. |
| `fetchAuthUser(userId, accessToken)` | Tải user qua `GET /Users/{userId}` khi external-login không trả user đầy đủ. |

### Todo — `src/services/api/todoService.ts`

`getMine`, `getShared`, `getAll`, `getForUser` và `getUsersSummary` nhận `AbortSignal` để TanStack Query hủy request cũ khi phù hợp. Các hàm danh sách trả `PagedResult<TodoDto>` hoặc `PagedResult<TodoUserSummaryDto>`.

| Hàm | HTTP path | Chức năng |
| --- | --- | --- |
| `getMine(query, signal)` | `GET /todos/me` | Lấy Todo của user đang đăng nhập, có query phân trang/filter/search. |
| `getShared(query, signal)` | `GET /todos/shared` | Lấy Todo được chia sẻ với user hiện tại. |
| `getAll(query, signal)` | `GET /todos` | Method có trong service nhưng hiện không tìm thấy call site; các view hiện dùng `getMine`, `getShared` hoặc `getForUser`. |
| `getForUser(userId, query, signal)` | `GET /todos/users/{userId}` | Lấy Todo của user được chọn. |
| `getUsersSummary(query, signal)` | `GET /todos/users/summary` | Search/phân trang danh sách user và số Todo của mỗi user. |
| `getShares(todoId)` | `GET /todos/{todoId}/shares` | Lấy danh sách user nhận share của Todo. |
| `replaceShares(todoId, userIds)` | `PUT /todos/{todoId}/shares` | Thay toàn bộ danh sách recipients bằng `{ userIds }`; danh sách rỗng dùng để thu hồi share. |
| `getNotes(todoId)` | `GET /todos/{todoId}/notes` | Lấy notes của Todo. |
| `createNote(todoId, content)` | `POST /todos/{todoId}/notes` | Tạo note với `{ content }`; trả note vừa tạo. |
| `updateStatus(id, status)` | `PATCH /todos/{id}/status` | Cập nhật status của một Todo. |
| `saveBatch(payloads)` | `PUT /todos/batch` | Lưu nhiều Todo/draft cùng lúc sau khi chuẩn hóa payload. |

`cleanTodoBatchPayload` trim title/description và chuẩn hóa `dueDate`, `categoryId` thành `null` khi trống; giữ `rowVersion` và `isDeleted` cho optimistic concurrency/batch contract.

### Todo categories — `src/services/api/todoCategoryService.ts`

| Hàm | HTTP path | Chức năng |
| --- | --- | --- |
| `getAll()` | `GET /todo-categories` | Lấy category. |
| `create(name)` | `POST /todo-categories` | Tạo category, trim tên. |
| `update(id, name)` | `PUT /todo-categories/{id}` | Đổi tên category, trim tên. |
| `delete(id, deleteTodos)` | `DELETE /todo-categories/{id}?deleteTodos=...` | Xóa category; query parameter quyết định xử lý Todo thuộc category theo backend contract. |

### RBAC — `src/services/api/rbacService.ts`

| Hàm | HTTP path | Chức năng |
| --- | --- | --- |
| `getRoles()` | `GET /roles` | Lấy danh sách Role. |
| `createRole(payload)` | `POST /roles` | Tạo Role với tên/mô tả. |
| `updateRole(id, payload)` | `PUT /roles/{id}` | Sửa tên/mô tả Role. |
| `deleteRole(id)` | `DELETE /roles/{id}` | Xóa Role; lỗi như Role đang được dùng được truyền lên UI. |
| `getRoleUsers(roleId, page, pageSize, signal)` | `GET /roles/{id}/users` | Lấy trang User được gán Role. |
| `bulkRemoveUsersFromRole(roleId, userIds)` | `POST /roles/{id}/users/bulk-remove` | Gỡ Role khỏi danh sách User; response `204` không có body. |
| `getPermissions()` | `GET /permissions` | Lấy danh sách Permission. |
| `getRolePermissions(roleId)` | `GET /roles/{id}/permissions` | Lấy các Permission của Role. |
| `replaceRolePermissions(roleId, payload)` | `PUT /roles/{id}/permissions` | Thay toàn bộ Permission list bằng `{ permissionIds }`. |
| `getUsers()` | `GET /users` | Lấy danh sách User cho màn gán Role và chọn recipient khi share Todo. |
| `getUserRoles(userId)` | `GET /users/{id}/roles` | Lấy Role của User. |
| `replaceUserRoles(userId, payload)` | `PUT /users/{id}/roles` | Thay toàn bộ Role list bằng `{ roleIds }`. |

Frontend dùng `RBAC_PERMISSIONS` trong `constants/rbacPermissions.ts` để ẩn/hiện chức năng theo user response. Đây là điều khiển UI; backend cần tiếp tục authorize từng request.

### Admin Recovery — `src/services/api/adminRecoveryService.ts`

| Hàm | HTTP path | Chức năng |
| --- | --- | --- |
| `searchRecoveryUsers(params)` | `GET /admin-recovery/users` | Tìm kiếm/phân trang user; `mapSearchResponse` kiểm tra cấu trúc phân trang và trường user cần thiết trước khi trả DTO. |
| `restoreAdminAccess(userId, reason)` | `POST /admin-recovery/restore` | Gửi `{ userId, reason }` để khôi phục quyền Admin; endpoint trả `204`, không parse body. |

## 6. Query key và cache

`QUERY_KEYS` trong `src/constants/queryKeys.ts` gom key cho Todo, shares, notes, Todo users summary, category, Role, Permission, User roles và recovery users. Key thường chứa các tham số ảnh hưởng dữ liệu như `userId`, `roleId`, search, page và page size để tránh trả cache sai context.

Sau khi mutation thành công, hook/component invalidate những query bị ảnh hưởng. Ví dụ Todo mutation invalidate Todo và category; gán Role invalidate user roles và users list; bulk remove Role invalidate Role users và users list.

## 7. Scripts và kiểm tra

Các scripts hiện có trong `package.json`:

```bash
pnpm dev       # chạy Vite development server
pnpm build     # production build
pnpm preview   # xem production build
pnpm lint      # ESLint
```

Hiện `package.json` không khai báo script `test`; kiểm tra tự động có sẵn là lint, TypeScript (`pnpm exec tsc --noEmit`) và build.

## 8. Ghi chú hợp đồng

- Path hiện tại không tự thêm `/api/v1`; prefix phụ thuộc `API_BASE_URL`.
- Path refresh là `/auth/refresh-token`; path fallback tải user được viết là `/Users/{id}`.
- DTO frontend cho biết các trường mà UI mong đợi, nhưng backend mới là nguồn xác nhận cuối cùng cho status code, quyền bắt buộc, nullable fields và ý nghĩa nghiệp vụ.
- Tài liệu này mô tả cấu trúc source đang có; khi thêm service hoặc endpoint nên cập nhật bảng API tương ứng.
