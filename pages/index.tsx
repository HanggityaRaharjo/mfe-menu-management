import { useState, useEffect } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  useDroppable,
  type DragEndEvent,
} from "@dnd-kit/core";

import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";

import { CSS } from "@dnd-kit/utilities";

// ==========================================
// TYPES (SESUAI SKEMA DATABASE)
// ==========================================

export type RoleKey = string; // 'admin' | 'pengajar' | 'user' | dll

export interface RoleOption {
  key: RoleKey;
  label: string;
}

export interface MenuRecord {
  id: string;
  role: RoleKey;
  parentId: string | null;
  label: string;
  path: string;
  icon: string;
  sortOrder: number;
  isActive: boolean;
}

export interface MenuItem extends MenuRecord {
  children: MenuItem[];
}

// ==========================================
// INITIAL ROLES & MOCK DATABASE
// ==========================================

const INITIAL_ROLES: RoleOption[] = [
  { key: "admin", label: "Admin" },
  { key: "pengajar", label: "Pengajar" },
  { key: "user", label: "User" },
];

// Simulasi penyimpanan database di memori agar perubahan antar-tab tetap tersimpan saat berpindah tab
let MOCK_DB_STORAGE: MenuRecord[] = [
  // ================= ADMIN =================
  {
    id: "adm-1",
    role: "admin",
    parentId: null,
    label: "Dashboard Admin",
    path: "/admin/dashboard",
    icon: "⌂",
    sortOrder: 0,
    isActive: true,
  },
  {
    id: "adm-2",
    role: "admin",
    parentId: null,
    label: "User Management",
    path: "",
    icon: "♙",
    sortOrder: 1,
    isActive: true,
  },
  {
    id: "adm-3",
    role: "admin",
    parentId: "adm-2",
    label: "Users",
    path: "/admin/users",
    icon: "♙",
    sortOrder: 0,
    isActive: true,
  },
  {
    id: "adm-4",
    role: "admin",
    parentId: "adm-2",
    label: "Roles & Permissions",
    path: "/admin/roles",
    icon: "⚿",
    sortOrder: 1,
    isActive: true,
  },
  {
    id: "adm-5",
    role: "admin",
    parentId: null,
    label: "System Settings",
    path: "/admin/settings",
    icon: "⚙",
    sortOrder: 2,
    isActive: true,
  },

  // ================= PENGAJAR =================
  {
    id: "tch-1",
    role: "pengajar",
    parentId: null,
    label: "Beranda Pengajar",
    path: "/pengajar/dashboard",
    icon: "⌂",
    sortOrder: 0,
    isActive: true,
  },
  {
    id: "tch-2",
    role: "pengajar",
    parentId: null,
    label: "Akademik",
    path: "",
    icon: "◈",
    sortOrder: 1,
    isActive: true,
  },
  {
    id: "tch-3",
    role: "pengajar",
    parentId: "tch-2",
    label: "Kelas Saya",
    path: "/pengajar/kelas",
    icon: "♧",
    sortOrder: 0,
    isActive: true,
  },
  {
    id: "tch-4",
    role: "pengajar",
    parentId: "tch-2",
    label: "Input Nilai & Tugas",
    path: "/pengajar/penilaian",
    icon: "✎",
    sortOrder: 1,
    isActive: true,
  },

  // ================= USER =================
  {
    id: "usr-1",
    role: "user",
    parentId: null,
    label: "Home",
    path: "/home",
    icon: "⌂",
    sortOrder: 0,
    isActive: true,
  },
  {
    id: "usr-2",
    role: "user",
    parentId: null,
    label: "Kursus Saya",
    path: "/my-courses",
    icon: "◈",
    sortOrder: 1,
    isActive: true,
  },
  {
    id: "usr-3",
    role: "user",
    parentId: null,
    label: "Profil & Sertifikat",
    path: "/profile",
    icon: "♙",
    sortOrder: 2,
    isActive: true,
  },
];

// Simulasi GET /api/menus?role=admin
const fetchMenusFromDb = async (role: RoleKey): Promise<MenuRecord[]> => {
  return new Promise((resolve) => {
    setTimeout(() => {
      const filtered = MOCK_DB_STORAGE.filter((item) => item.role === role);
      resolve([...filtered]);
    }, 350);
  });
};

// Simulasi PUT /api/menus/sync?role=admin
const syncMenusToDb = async (
  role: RoleKey,
  records: MenuRecord[],
): Promise<void> => {
  return new Promise((resolve) => {
    setTimeout(() => {
      // Hapus record lama milik role ini, lalu ganti dengan struktur terbaru
      const otherRolesData = MOCK_DB_STORAGE.filter(
        (item) => item.role !== role,
      );
      MOCK_DB_STORAGE = [...otherRolesData, ...records];
      console.log(`[MOCK API] Tersimpan untuk role "${role}":`, records);
      resolve();
    }, 250);
  });
};

// ==========================================
// DB <-> TREE CONVERTERS
// ==========================================

const buildMenuTree = (
  records: MenuRecord[],
  parentId: string | null = null,
): MenuItem[] => {
  return records
    .filter((item) => item.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item) => ({
      ...item,
      children: buildMenuTree(records, item.id),
    }));
};

const flattenMenuTree = (
  menus: MenuItem[],
  role: RoleKey,
  parentId: string | null = null,
): MenuRecord[] => {
  return menus.flatMap((menu, index) => {
    const { children, ...rest } = menu;
    const currentRecord: MenuRecord = {
      ...rest,
      role,
      parentId,
      sortOrder: index,
    };

    return [currentRecord, ...flattenMenuTree(children, role, menu.id)];
  });
};

const normalizeTree = (
  menus: MenuItem[],
  role: RoleKey,
  parentId: string | null = null,
): MenuItem[] => {
  return menus.map((menu, index) => ({
    ...menu,
    role,
    parentId,
    sortOrder: index,
    children: normalizeTree(menu.children, role, menu.id),
  }));
};

// ==========================================
// TREE HELPERS
// ==========================================

const createMenu = (
  role: RoleKey,
  parentId: string | null = null,
  sortOrder = 0,
): MenuItem => ({
  id: crypto.randomUUID(),
  role,
  parentId,
  label: "New Menu",
  path: "",
  icon: "◈",
  sortOrder,
  isActive: true,
  children: [],
});

const findMenu = (menus: MenuItem[], id: string): MenuItem | undefined => {
  for (const menu of menus) {
    if (menu.id === id) return menu;

    const found = findMenu(menu.children, id);
    if (found) return found;
  }

  return undefined;
};

const updateMenu = (
  menus: MenuItem[],
  id: string,
  updates: Partial<MenuItem>,
): MenuItem[] =>
  menus.map((menu) => {
    if (menu.id === id) {
      return { ...menu, ...updates };
    }

    return {
      ...menu,
      children: updateMenu(menu.children, id, updates),
    };
  });

const deleteMenu = (menus: MenuItem[], id: string): MenuItem[] =>
  menus
    .filter((menu) => menu.id !== id)
    .map((menu) => ({
      ...menu,
      children: deleteMenu(menu.children, id),
    }));

const isDescendant = (menu: MenuItem, targetId: string): boolean =>
  menu.children.some(
    (child) => child.id === targetId || isDescendant(child, targetId),
  );

const reorderMenus = (
  menus: MenuItem[],
  role: RoleKey,
  parentId: string | null,
  activeId: string,
  overId: string,
): MenuItem[] => {
  const siblings = parentId ? findMenu(menus, parentId)?.children : menus;

  if (!siblings) return menus;

  const activeIndex = siblings.findIndex((item) => item.id === activeId);
  const overIndex = siblings.findIndex((item) => item.id === overId);

  if (activeIndex === -1 || overIndex === -1) {
    return menus;
  }

  const reordered = arrayMove(siblings, activeIndex, overIndex);

  if (!parentId) return normalizeTree(reordered, role);

  return normalizeTree(
    updateMenu(menus, parentId, {
      children: reordered,
    }),
    role,
  );
};

const moveMenu = (
  menus: MenuItem[],
  role: RoleKey,
  activeId: string,
  targetId: string | null,
): MenuItem[] => {
  const activeMenu = findMenu(menus, activeId);

  if (!activeMenu) return menus;

  if (
    targetId &&
    (activeId === targetId || isDescendant(activeMenu, targetId))
  ) {
    return menus;
  }

  const remainingMenus = deleteMenu(menus, activeId);

  if (!targetId) {
    return normalizeTree(
      [...remainingMenus, { ...activeMenu, parentId: null }],
      role,
    );
  }

  const targetMenu = findMenu(remainingMenus, targetId);

  if (!targetMenu) return menus;

  return normalizeTree(
    updateMenu(remainingMenus, targetId, {
      children: [...targetMenu.children, { ...activeMenu, parentId: targetId }],
    }),
    role,
  );
};

// ==========================================
// SORTABLE MENU ITEM
// ==========================================

interface SortableMenuItemProps {
  menu: MenuItem;
  selectedId: string;
  expanded: string[];

  onSelect: (menu: MenuItem) => void;
  onAddChild: (id: string) => void;
  onDelete: (id: string) => void;
  onToggle: (id: string) => void;
}

const SortableMenuItem = ({
  menu,
  selectedId,
  expanded,
  onSelect,
  onAddChild,
  onDelete,
  onToggle,
}: SortableMenuItemProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({ id: menu.id });

  const isSelected = selectedId === menu.id;
  const isExpanded = expanded.includes(menu.id);
  const hasChildren = menu.children.length > 0;

  return (
    <div className="relative">
      <div
        ref={setNodeRef}
        style={{
          transform: CSS.Transform.toString(transform),
          transition,
        }}
        className={`group flex items-center gap-2 rounded-lg border p-2 transition ${
          isDragging
            ? "z-10 border-blue-400 bg-blue-50 opacity-50 shadow-md"
            : isOver
              ? "border-blue-400 bg-blue-50"
              : isSelected
                ? "border-blue-300 bg-blue-50"
                : "border-transparent hover:border-gray-200 hover:bg-gray-50"
        }`}
      >
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Drag ${menu.label}`}
          className="cursor-grab touch-none px-1 text-gray-400 active:cursor-grabbing"
        >
          ⠿
        </button>

        <button
          type="button"
          onClick={() => onToggle(menu.id)}
          className="w-5 text-center text-gray-400"
          aria-label={isExpanded ? "Collapse menu" : "Expand menu"}
        >
          {hasChildren ? (isExpanded ? "⌄" : "›") : ""}
        </button>

        <button
          type="button"
          onClick={() => onSelect(menu)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-lg text-gray-700 shadow-sm">
            {menu.icon || "◈"}
          </span>

          <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-700">
            {menu.label}
          </span>

          {!menu.isActive && (
            <span className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-500">
              Inactive
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onAddChild(menu.id)}
          title="Add submenu"
          className="rounded-md px-2 py-1 text-sm text-gray-400 opacity-0 hover:bg-blue-100 hover:text-blue-600 group-hover:opacity-100"
        >
          +
        </button>

        <button
          type="button"
          onClick={() => onDelete(menu.id)}
          title="Delete menu"
          className="rounded-md px-2 py-1 text-sm text-gray-400 opacity-0 hover:bg-red-50 hover:text-red-500 group-hover:opacity-100"
        >
          ×
        </button>
      </div>

      {isExpanded && (
        <div className="ml-7 mt-1 border-l border-gray-200 pl-3">
          <SortableMenuList
            menus={menu.children}
            selectedId={selectedId}
            expanded={expanded}
            onSelect={onSelect}
            onAddChild={onAddChild}
            onDelete={onDelete}
            onToggle={onToggle}
          />

          <button
            type="button"
            onClick={() => onAddChild(menu.id)}
            className="ml-2 mt-2 rounded-md px-2 py-1 text-xs text-gray-400 transition hover:bg-blue-50 hover:text-blue-600"
          >
            + Add submenu
          </button>
        </div>
      )}
    </div>
  );
};

// ==========================================
// SORTABLE MENU LIST
// ==========================================

interface SortableMenuListProps {
  menus: MenuItem[];
  selectedId: string;
  expanded: string[];

  onSelect: (menu: MenuItem) => void;
  onAddChild: (id: string) => void;
  onDelete: (id: string) => void;
  onToggle: (id: string) => void;
}

const SortableMenuList = ({
  menus,
  selectedId,
  expanded,
  onSelect,
  onAddChild,
  onDelete,
  onToggle,
}: SortableMenuListProps) => (
  <SortableContext
    items={menus.map((menu) => menu.id)}
    strategy={verticalListSortingStrategy}
  >
    <div className="space-y-1">
      {menus.map((menu) => (
        <SortableMenuItem
          key={menu.id}
          menu={menu}
          selectedId={selectedId}
          expanded={expanded}
          onSelect={onSelect}
          onAddChild={onAddChild}
          onDelete={onDelete}
          onToggle={onToggle}
        />
      ))}
    </div>
  </SortableContext>
);

// ==========================================
// ROOT DROP ZONE
// ==========================================

const RootDropZone = () => {
  const { setNodeRef, isOver } = useDroppable({
    id: "root-dropzone",
  });

  return (
    <div
      ref={setNodeRef}
      className={`mt-4 rounded-lg border border-dashed p-3 text-center text-xs transition ${
        isOver
          ? "border-blue-500 bg-blue-50 text-blue-600"
          : "border-gray-300 text-gray-400"
      }`}
    >
      Drop here to move menu to root level
    </div>
  );
};

// ==========================================
// MAIN PAGE
// ==========================================

const MenuManagementPage = () => {
  const [roles, setRoles] = useState<RoleOption[]>(INITIAL_ROLES);
  const [activeRole, setActiveRole] = useState<RoleKey>("admin");

  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const [selectedId, setSelectedId] = useState<string>("");
  const [expanded, setExpanded] = useState<string[]>([]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
  );

  // ========================================
  // LOAD DATA BERDASARKAN TAB ROLE AKTIF
  // ========================================

  const loadMenusByRole = async (role: RoleKey) => {
    setIsLoading(true);
    setSelectedId("");
    try {
      const flatData = await fetchMenusFromDb(role);
      const treeData = buildMenuTree(flatData);

      setMenus(treeData);

      if (treeData.length > 0) {
        setSelectedId(treeData[0].id);
      }

      const parentIds = flatData
        .map((item) => item.parentId)
        .filter((id): id is string => id !== null);
      setExpanded(Array.from(new Set(parentIds)));
    } catch (error) {
      console.error(`Gagal mengambil menu untuk role ${role}:`, error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadMenusByRole(activeRole);
  }, [activeRole]);

  const selectedMenu = findMenu(menus, selectedId);

  // ========================================
  // ROLE TAB HANDLERS
  // ========================================

  const handleAddRoleTab = () => {
    const roleLabel = window.prompt(
      "Masukkan nama role baru (contoh: Supervisor, Keuangan):",
    );
    if (!roleLabel || !roleLabel.trim()) return;

    const cleanLabel = roleLabel.trim();
    const roleKey = cleanLabel.toLowerCase().replace(/\s+/g, "_");

    if (roles.some((r) => r.key === roleKey)) {
      alert("Role tersebut sudah ada!");
      setActiveRole(roleKey);
      return;
    }

    setRoles((prev) => [...prev, { key: roleKey, label: cleanLabel }]);
    setActiveRole(roleKey);
  };

  // ========================================
  // DRAG AND DROP
  // ========================================

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    if (activeId === overId) return;

    setMenus((prev) => {
      const activeMenu = findMenu(prev, activeId);
      if (!activeMenu) return prev;

      let nextTree = prev;

      if (overId === "root-dropzone") {
        nextTree = moveMenu(prev, activeRole, activeId, null);
      } else {
        const overMenu = findMenu(prev, overId);
        if (!overMenu) return prev;

        if (isDescendant(activeMenu, overId)) {
          return prev;
        }

        const activeParentId = activeMenu.parentId;
        const overParentId = overMenu.parentId;

        if (activeParentId === overParentId) {
          nextTree = reorderMenus(
            prev,
            activeRole,
            activeParentId,
            activeId,
            overId,
          );
        } else {
          nextTree = moveMenu(prev, activeRole, activeId, overId);
          setExpanded((current) =>
            current.includes(overId) ? current : [...current, overId],
          );
        }
      }

      syncMenusToDb(activeRole, flattenMenuTree(nextTree, activeRole));
      return nextTree;
    });
  };

  // ========================================
  // MENU ACTIONS
  // ========================================

  const handleAddMenu = (parentId?: string) => {
    const targetParentId = parentId ?? null;

    setMenus((prev) => {
      let nextTree: MenuItem[];

      if (!targetParentId) {
        const newMenu = createMenu(activeRole, null, prev.length);
        setSelectedId(newMenu.id);
        nextTree = [...prev, newMenu];
      } else {
        const parent = findMenu(prev, targetParentId);
        if (!parent) return prev;

        const newMenu = createMenu(
          activeRole,
          targetParentId,
          parent.children.length,
        );
        setSelectedId(newMenu.id);

        setExpanded((exp) =>
          exp.includes(targetParentId) ? exp : [...exp, targetParentId],
        );

        nextTree = updateMenu(prev, targetParentId, {
          children: [...parent.children, newMenu],
        });
      }

      syncMenusToDb(activeRole, flattenMenuTree(nextTree, activeRole));
      return nextTree;
    });
  };

  const handleDelete = (id: string) => {
    if (
      !window.confirm(
        "Are you sure you want to delete this menu and its submenus?",
      )
    ) {
      return;
    }

    setMenus((prev) => {
      const nextTree = normalizeTree(deleteMenu(prev, id), activeRole);
      syncMenusToDb(activeRole, flattenMenuTree(nextTree, activeRole));
      return nextTree;
    });

    if (
      selectedId === id ||
      (findMenu(menus, id) && isDescendant(findMenu(menus, id)!, selectedId))
    ) {
      setSelectedId("");
    }
  };

  const handleSelect = (menu: MenuItem) => {
    setSelectedId(menu.id);
  };

  const handleToggle = (id: string) => {
    setExpanded((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleUpdate = (updates: Partial<MenuItem>) => {
    if (!selectedId) return;

    setMenus((prev) => {
      const nextTree = updateMenu(prev, selectedId, updates);
      return nextTree;
    });
  };

  const handleSaveChanges = async () => {
    setIsSaving(true);
    try {
      const flatPayload = flattenMenuTree(menus, activeRole);
      await syncMenusToDb(activeRole, flatPayload);
      alert(
        `Menu structure for "${currentRoleLabel}" successfully saved to database!`,
      );
    } finally {
      setIsSaving(false);
    }
  };

  const currentRoleLabel =
    roles.find((r) => r.key === activeRole)?.label ?? activeRole;

  // ========================================
  // RENDER
  // ========================================

  return (
    <div className="min-h-screen bg-gray-50 p-6 lg:p-8">
      {/* Page Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Menu Management</h1>

          <p className="mt-1 text-sm text-gray-500">
            Configure navigation structure separately for each user role.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => loadMenusByRole(activeRole)}
            disabled={isLoading}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:opacity-50"
          >
            {isLoading ? "Syncing..." : "↻ Reload"}
          </button>

          <button
            type="button"
            onClick={handleSaveChanges}
            disabled={isSaving || isLoading}
            className="rounded-lg border border-blue-600 bg-white px-4 py-2.5 text-sm font-semibold text-blue-600 shadow-sm transition hover:bg-blue-50 disabled:opacity-50"
          >
            {isSaving ? "Saving..." : `Save ${currentRoleLabel} Menu`}
          </button>

          <button
            type="button"
            onClick={() => handleAddMenu()}
            disabled={isLoading}
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
          >
            + Add New Menu
          </button>
        </div>
      </div>

      {/* Role Tabs */}
      <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-gray-200 pb-px">
        {roles.map((role) => {
          const isActive = activeRole === role.key;
          return (
            <button
              key={role.key}
              type="button"
              onClick={() => setActiveRole(role.key)}
              className={`relative rounded-t-lg px-5 py-2.5 text-sm font-medium transition ${
                isActive
                  ? "border border-b-white border-gray-200 bg-white text-blue-600 shadow-sm"
                  : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
              }`}
            >
              {role.label}
              {isActive && (
                <span className="absolute inset-x-0 -bottom-px h-0.5 bg-blue-600" />
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={handleAddRoleTab}
          className="ml-1 rounded-lg px-3 py-2 text-xs font-medium text-gray-500 transition hover:bg-gray-200/70 hover:text-gray-800"
        >
          + Add Role
        </button>
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Menu Tree */}
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
            <div>
              <h2 className="font-semibold text-gray-900">
                Navigation Structure —{" "}
                <span className="text-blue-600">{currentRoleLabel}</span>
              </h2>

              <p className="mt-1 text-xs text-gray-500">
                Drag menu onto another menu to create a submenu.
              </p>
            </div>

            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-600">
              {menus.length} Main Menus
            </span>
          </div>

          <div className="p-5">
            {isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((skeleton) => (
                  <div
                    key={skeleton}
                    className="h-12 w-full animate-pulse rounded-lg bg-gray-100"
                  />
                ))}
              </div>
            ) : menus.length === 0 ? (
              <div className="rounded-lg border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">
                Belum ada menu untuk role <strong>{currentRoleLabel}</strong>.
                Klik "+ Add New Menu" untuk mulai menyusun.
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableMenuList
                  menus={menus}
                  selectedId={selectedId}
                  expanded={expanded}
                  onSelect={handleSelect}
                  onAddChild={handleAddMenu}
                  onDelete={handleDelete}
                  onToggle={handleToggle}
                />

                <RootDropZone />
              </DndContext>
            )}

            <button
              type="button"
              onClick={() => handleAddMenu()}
              disabled={isLoading}
              className="mt-4 w-full rounded-lg border border-dashed border-gray-300 py-3 text-sm font-medium text-gray-500 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-50"
            >
              + Add another menu for {currentRoleLabel}
            </button>
          </div>
        </div>

        {/* Menu Configuration */}
        <div className="h-fit rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="border-b border-gray-100 px-5 py-4">
            <h2 className="font-semibold text-gray-900">Menu Configuration</h2>

            <p className="mt-1 text-xs text-gray-500">
              Configure selected menu details.
            </p>
          </div>

          {selectedMenu ? (
            <div className="space-y-5 p-5">
              {/* Info Role, Parent & Order */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-500">
                <span>
                  Role:{" "}
                  <strong className="uppercase text-blue-600">
                    {selectedMenu.role}
                  </strong>
                </span>
                <span>
                  Parent:{" "}
                  <strong className="text-gray-700">
                    {selectedMenu.parentId ?? "ROOT"}
                  </strong>
                </span>
                <span>
                  Order:{" "}
                  <strong className="text-gray-700">
                    {selectedMenu.sortOrder}
                  </strong>
                </span>
              </div>

              {/* Label */}
              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Menu Label
                </label>

                <input
                  value={selectedMenu.label}
                  onChange={(e) => handleUpdate({ label: e.target.value })}
                  placeholder="Enter menu label"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              {/* URL */}
              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Menu URL
                </label>

                <input
                  value={selectedMenu.path}
                  onChange={(e) => handleUpdate({ path: e.target.value })}
                  placeholder="/example"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              {/* Icon */}
              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Menu Icon
                </label>

                <input
                  value={selectedMenu.icon}
                  onChange={(e) => handleUpdate({ icon: e.target.value })}
                  placeholder="Enter icon character"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              {/* Status */}
              <div className="flex items-center justify-between rounded-lg bg-gray-50 p-3">
                <div>
                  <p className="text-sm font-medium text-gray-800">
                    Menu Status
                  </p>

                  <p className="text-xs text-gray-500">
                    Enable or disable this menu.
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedMenu.isActive}
                  onClick={() =>
                    handleUpdate({
                      isActive: !selectedMenu.isActive,
                    })
                  }
                  className={`relative h-6 w-11 rounded-full transition ${
                    selectedMenu.isActive ? "bg-blue-600" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`absolute top-1 h-4 w-4 rounded-full bg-white transition ${
                      selectedMenu.isActive ? "left-6" : "left-1"
                    }`}
                  />
                </button>
              </div>

              {/* Actions */}
              <div className="border-t border-gray-100 pt-5">
                <button
                  type="button"
                  onClick={() => handleAddMenu(selectedId)}
                  className="w-full rounded-lg border border-blue-200 py-2.5 text-sm font-medium text-blue-600 transition hover:bg-blue-50"
                >
                  + Add Submenu
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(selectedId)}
                  className="mt-3 w-full rounded-lg border border-red-200 py-2.5 text-sm font-medium text-red-500 transition hover:bg-red-50"
                >
                  Delete Menu
                </button>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-gray-400">
              Select a menu to configure its details.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MenuManagementPage;
