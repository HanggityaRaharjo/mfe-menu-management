# Dynamic Multi-Role Menu Management

Modul manajemen navigasi (**Menu Management**) berbasis **React + TypeScript + Tailwind CSS + `@dnd-kit`** yang mendukung struktur hierarki bersarang (_unlimited nested tree_), pengurutan _drag-and-drop_, serta isolasi struktur menu untuk setiap _role_ pengguna (**Admin**, **Pengajar**, **User**, atau role dinamis lainnya).

---

## ✨ Fitur Utama

- **Multi-Role Tab Isolation:** Setiap _role_ memiliki struktur menu, urutan, dan konfigurasi yang terpisah, serta mendukung penambahan tab _role_ baru secara dinamis.
- **Unlimited Nested Tree:** Mendukung pembuatan submenu hingga kedalaman bertingkat (_recursive rendering_).
- **Drag & Drop Reordering & Nesting:**
  - Mengubah urutan menu dalam satu level yang sama (`sortOrder`).
  - Memindahkan menu menjadi submenu di bawah menu lain (`parentId`).
  - Memindahkan submenu kembali ke level utama melalui **Root Drop Zone**.
  - Pencegahan otomatis terhadap _circular hierarchy_ (induk tidak bisa dipindahkan ke dalam anaknya sendiri).
- **Database-Ready Synchronization:** Konversi otomatis antara struktur _flat_ (baris tabel SQL) dan struktur _tree_ (UI state).

---

## 🛠️ Tech Stack

- **Frontend:** React (Hooks), TypeScript
- **Styling:** Tailwind CSS
- **Drag & Drop:** `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`

---

## 🗄️ Desain Database & ERD

Sistem menggunakan pola **Adjacency List Model** dengan _self-referencing foreign key_ pada tabel `menus`.

### Entity-Relationship Diagram (ERD)

```text
+-----------------------+              +-----------------------------------+
|         roles         |              |               menus               |
+-----------------------+              +-----------------------------------+
| PK | id (VARCHAR/UUID)|----+    +--->| PK | id (VARCHAR/UUID)            |
| UK | role_key         |    |    |    | FK | role_id (VARCHAR/UUID)       |<---+
|    | label (VARCHAR)  |    |    |    | FK | parent_id (VARCHAR, NULL)    |----+ (Self-Reference)
|    | created_at       |    |    |    |    | label (VARCHAR)              |
+-----------------------+    |    |    |    | path (VARCHAR, NULL)         |
                             |    |    |    | icon (VARCHAR, NULL)         |
                             +--->|    |    | sort_order (INT)             |
                          (1 : N)      |    | is_active (BOOLEAN)          |
                                       |    | created_at (TIMESTAMP)       |
                                       |    | updated_at (TIMESTAMP)       |
                                       +-----------------------------------+
```

### Skema SQL (PostgreSQL / MySQL)

```sql
CREATE TABLE roles (
    id VARCHAR(36) PRIMARY KEY,
    role_key VARCHAR(50) NOT NULL UNIQUE,
    label VARCHAR(100) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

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
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_menus_role
        FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    CONSTRAINT fk_menus_parent
        FOREIGN KEY (parent_id) REFERENCES menus(id) ON DELETE CASCADE
);

CREATE INDEX idx_menus_role_parent_sort ON menus(role_id, parent_id, sort_order);
```

---

## 🔄 Alur Data & Fungsi Kunci

Karena database menyimpan data secara **flat (datar)** sementara UI membutuhkan struktur **nested tree**, terdapat 3 fungsi utama yang menjembatani keduanya:

| Fungsi                             | Arah Transformasi             | Kegunaan                                                                                                                                                 |
| :--------------------------------- | :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`buildMenuTree(records)`**       | `MenuRecord[]` → `MenuItem[]` | Mengubah array _flat_ dari database menjadi struktur _tree_ terurut berdasarkan `parentId` dan `sortOrder` saat halaman dimuat atau tab diganti.         |
| **`flattenMenuTree(menus, role)`** | `MenuItem[]` → `MenuRecord[]` | Meratakan kembali struktur _tree_ menjadi baris tabel datar dengan `parentId` dan `sortOrder` terbaru untuk dikirim ke API _backend_.                    |
| **`normalizeTree(menus, role)`**   | `MenuItem[]` → `MenuItem[]`   | Menghitung ulang nilai `sortOrder` (`0, 1, 2, ...`) dan `parentId` pada seluruh cabang setiap kali terjadi penghapusan atau perpindahan _drag-and-drop_. |

---

## 🔌 Panduan Integrasi Backend API (Mengganti Mock DB)

Saat ini, data masih menggunakan simulasi di memori (`MOCK_DB_STORAGE`). Untuk menghubungkannya ke _backend_ asli, perbarui dua fungsi _service_ di bagian atas file komponen:

### 1. Mengambil Data Menu per Role (`GET`)

````ts
const fetchMenusFromDb = async (role: RoleKey): Promise<MenuRecord[]> => {
  const response = await fetch(`/api/menus?role=${encodeURIComponent(role)}`); if (!response.ok) { throw new Error("Failed to fetch menus"); } return response.json(); }; ```  ### 2. Menyimpan & Sinkronisasi Struktur Menu (`PUT`)  ```ts const syncMenusToDb = async ( role: RoleKey, records: MenuRecord[], ): Promise<void> => { const response = await fetch(`/api/menus/sync?role=${encodeURIComponent(role)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ menus: records }),
  });

  if (!response.ok) {
    throw new Error("Failed to sync menus");
  }
};
````

> **Catatan Backend (Transaction):** Pada endpoint `PUT /api/menus/sync`, disarankan membungkus proses _upsert_ dan penghapusan menu yang terhapus di dalam **Database Transaction** agar integritas `parent_id` dan `sort_order` tetap terjaga.
