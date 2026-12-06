# Dynamic Multi-Role Navigation Menu Management

Modul manajemen navigasi sidebar (**Navigation Menu Management**) berbasis **React + TypeScript + Tailwind CSS + `@dnd-kit`** yang terintegrasi dengan REST API backend (**Go + Gin + GORM + PostgreSQL**). Mendukung struktur hierarki bersarang (_unlimited nested tree_), pengurutan _drag-and-drop_, serta isolasi struktur menu untuk setiap _role_ pengguna (**Admin**, **Pengajar**, **User**, atau role dinamis lainnya).

---

## ✨ Fitur Utama

- **Multi-Role Tab Isolation:** Setiap _role_ memiliki struktur menu, urutan, dan konfigurasi terpisah berdasarkan `role_id`, serta mendukung penambahan tab _role_ baru secara dinamis.
- **Unlimited Nested Tree:** Mendukung pembuatan submenu hingga kedalaman bertingkat (_recursive rendering_).
- **Drag & Drop Reordering & Nesting:**
  - Mengubah urutan menu dalam satu level yang sama (`sort_order`).
  - Memindahkan menu menjadi submenu di bawah menu lain (`parent_id`).
  - Memindahkan submenu kembali ke level utama melalui **Root Drop Zone**.
  - Pencegahan otomatis terhadap _circular hierarchy_ di sisi frontend maupun validasi backend.
- **Native Tree API Synchronization:** Backend langsung mengembalikan struktur _nested tree_ (`children`) sehingga frontend tidak perlu merakit ulang hierarki secara manual, serta menyediakan endpoint transaksi untuk _bulk reorder_.

---

## 🛠️ Tech Stack

- **Frontend:** React (Hooks), TypeScript, Tailwind CSS
- **Drag & Drop:** `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`
- **Backend API:** Go (`Gin` framework, `GORM` ORM)
- **Database:** PostgreSQL (`db_menu` — *Adjacency List Model*)

---

## 🗄️ Desain Database & Skema (Standalone `menu-service`)

Service menu berdiri secara independen (_decoupled_) sehingga `role_id` disimpan sebagai referensi string tanpa ketergantungan _foreign key_ lintas service, sementara hierarki submenu dijaga dengan _self-referencing foreign key_ (`ON DELETE CASCADE`).

### Entity-Relationship Diagram (ERD)

```text
+-----------------------------------+
|               menus               |
+-----------------------------------+
| PK | id (VARCHAR 36 / UUID)       |<---+
| IX | role_id (VARCHAR 36)         |    |
| FK | parent_id (VARCHAR 36, NULL) |----+ (Self-Reference: ON DELETE CASCADE)
|    | label (VARCHAR 100)          |
|    | path (VARCHAR 255, NULL)     |
|    | icon (VARCHAR 50, NULL)      |
|    | sort_order (INT)             |
|    | is_active (BOOLEAN)          |
|    | created_at (TIMESTAMP)       |
|    | updated_at (TIMESTAMP)       |
+-----------------------------------+
```

### Skema SQL (PostgreSQL)

```sql
CREATE TABLE menus (
    id VARCHAR(36) PRIMARY KEY,
    role_id VARCHAR(36) NOT NULL,
    parent_id VARCHAR(36) NULL,
    label VARCHAR(100) NOT NULL,
    path VARCHAR(255) NULL,
    icon VARCHAR(50) NULL,
    sort_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_menus_parent
        FOREIGN KEY (parent_id) REFERENCES menus(id) ON DELETE CASCADE
);

CREATE INDEX idx_menus_role_parent_sort ON menus(role_id, parent_id, sort_order);
```

---

## 📡 Spesifikasi Endpoint Backend API

Base URL default: `http://localhost:8080/api/v1`

| Method   | Endpoint                            | Deskripsi                                                                 |
| :------- | :---------------------------------- | :------------------------------------------------------------------------ |
| `GET`    | `/menus?role_id={roleId}`           | Mengambil struktur _nested tree_ menu berdasarkan `role_id` (opsional: `&active_only=true`). |
| `POST`   | `/menus`                            | Menambahkan menu utama baru (`parent_id: null`) atau submenu (`parent_id: "<uuid>"`). |
| `PUT`    | `/menus/:id`                        | Memperbarui detail item menu (`label`, `path`, `icon`, `parent_id`, `sort_order`, `is_active`). |
| `PUT`    | `/menus/reorder`                    | Memperbarui `parent_id` dan `sort_order` banyak item sekaligus dalam 1 transaksi database. |
| `DELETE` | `/menus/:id`                        | Menghapus menu beserta seluruh submenu di bawahnya (`ON DELETE CASCADE`). |

---

## 🔄 Alur Data & Fungsi Kunci Frontend

| Fungsi                             | Arah Transformasi             | Kegunaan                                                                                                                                                 |
| :--------------------------------- | :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`mapApiTreeToUi(nodes)`**        | `ApiMenuNode[]` → `MenuItem[]`| Menyesuaikan properti `snake_case` dari API (`parent_id`, `sort_order`, `is_active`) menjadi tipe `camelCase` state React.                               |
| **`flattenMenuTree(menus)`**       | `MenuItem[]` → `ReorderPayload[]` | Meratakan struktur _tree_ menjadi daftar `{ id, parent_id, sort_order }` terbaru setelah proses _drag-and-drop_ untuk dikirim ke `PUT /menus/reorder`. |
| **`normalizeTree(menus)`**         | `MenuItem[]` → `MenuItem[]`   | Menghitung ulang nilai `sortOrder` (`1, 2, 3, ...`) dan `parentId` pada seluruh cabang setiap kali terjadi penghapusan atau perpindahan _drag-and-drop_. |

---

## 🔌 Panduan Integrasi Backend API (Mengganti Mock DB)

Ganti fungsi simulasi `MOCK_DB_STORAGE` dengan pemanggilan REST API ke `menu-service`:

### 1. Tipe Kontrak API (`types/menu.ts`)

```ts
export interface ApiMenuNode {
  id: string;
  role_id: string;
  parent_id: string | null;
  label: string;
  path: string | null;
  icon: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  children?: ApiMenuNode[];
}

export interface CreateMenuPayload {
  role_id: string;
  parent_id: string | null;
  label: string;
  path: string | null;
  icon: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface ReorderMenuItem {
  id: string;
  parent_id: string | null;
  sort_order: number;
}
```

### 2. Service Layer Frontend (`services/menuService.ts`)

```ts
const API_BASE_URL = process.env.NEXT_PUBLIC_MENU_API_URL || "http://localhost:8080/api/v1";

// 1. Ambil Tree Menu per Role
export const fetchMenusByRole = async (
  roleId: string,
  activeOnly = false
): Promise<ApiMenuNode[]> => {
  const query = new URLSearchParams({
    role_id: roleId,
    ...(activeOnly ? { active_only: "true" } : {}),
  });

  const response = await fetch(`${API_BASE_URL}/menus?${query.toString()}`);
  const result = await response.json();

  if (!response.ok || result.status !== "success") {
    throw new Error(result.message || "Gagal mengambil data menu");
  }

  return result.data ?? [];
};

// 2. Tambah Menu / Submenu Baru
export const createMenuInDb = async (
  payload: CreateMenuPayload
): Promise<ApiMenuNode> => {
  const response = await fetch(`${API_BASE_URL}/menus`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), }); const result = await response.json();  if (!response.ok \vert{}\vert{} result.status !== "success") { throw new Error(result.message \vert{}\vert{} "Gagal membuat menu"); }  return result.data; };  // 3. Update Detail Menu export const updateMenuInDb = async ( id: string, payload: Omit<CreateMenuPayload, "role_id"> ): Promise<ApiMenuNode> => { const response = await fetch(`${API_BASE_URL}/menus/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), }); const result = await response.json();  if (!response.ok \vert{}\vert{} result.status !== "success") { throw new Error(result.message \vert{}\vert{} "Gagal memperbarui menu"); }  return result.data; };  // 4. Sinkronisasi Urutan & Hierarki Drag-and-Drop export const reorderMenusInDb = async ( items: ReorderMenuItem[] ): Promise<void> => { const response = await fetch(`${API_BASE_URL}/menus/reorder`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(items),
  });
  const result = await response.json();

  if (!response.ok || result.status !== "success") {
    throw new Error(result.message || "Gagal menyimpan urutan menu");
  }
};

// 5. Hapus Menu (beserta seluruh submenu di bawahnya)
export const deleteMenuInDb = async (id: string): Promise<void> => {
  const response = await fetch(`${API_BASE_URL}/menus/${id}`, {
    method: "DELETE",
  });
  const result = await response.json();

  if (!response.ok || result.status !== "success") {
    throw new Error(result.message || "Gagal menghapus menu");
  }
};
```

> **Catatan Integrasi Browser (CORS):** Pastikan backend Gin sudah mengaktifkan middleware CORS (`Access-Control-Allow-Origin`) sebelum menghubungkan aplikasi frontend (`localhost:3000` / `localhost:5173`) ke server Go (`localhost:8080`).