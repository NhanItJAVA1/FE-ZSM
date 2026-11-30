import { ListTodo, LogOut, ShieldCheck, Users } from "lucide-react";
import { NavLink } from "react-router-dom";
import { ROUTES } from "../constants/routes.js";
import { useLogout } from "../hooks/useLogout.js";
import { useAppSelector } from "../stores/hook.js";

export type AdminSection = "roles" | "users";

interface AdminSidebarProps {
    activeSection: AdminSection | undefined;
    visibleSections: AdminSection[];
    onSelectSection: (section: AdminSection) => void;
}

export default function AdminSidebar({ activeSection, visibleSections, onSelectSection }: AdminSidebarProps) {
    const user = useAppSelector((state) => state.auth.user);
    const handleLogout = useLogout();

    return (
        <aside className="admin-sidebar" aria-label="Admin menu">
            <div className="admin-sidebar-user">
                <span>Admin</span>
                <p>Hello, <strong>{user?.displayName || user?.username || "Admin"}</strong></p>
            </div>

            <nav className="admin-sidebar-nav" aria-label="Access management sections">
                {visibleSections.includes("roles") && (
                    <button
                        type="button"
                        className={activeSection === "roles" ? "active" : ""}
                        aria-current={activeSection === "roles" ? "page" : undefined}
                        onClick={() => onSelectSection("roles")}
                    >
                        <ShieldCheck size={18} aria-hidden="true" />
                        <span>Roles</span>
                    </button>
                )}
                {visibleSections.includes("users") && (
                    <button
                        type="button"
                        className={activeSection === "users" ? "active" : ""}
                        aria-current={activeSection === "users" ? "page" : undefined}
                        onClick={() => onSelectSection("users")}
                    >
                        <Users size={18} aria-hidden="true" />
                        <span>Users</span>
                    </button>
                )}
            </nav>

            <div className="admin-sidebar-footer">
                <NavLink to={ROUTES.todoList}>
                    <ListTodo size={18} aria-hidden="true" />
                    <span>Todo</span>
                </NavLink>
                <button type="button" onClick={handleLogout}>
                    <LogOut size={18} aria-hidden="true" />
                    <span>Log out</span>
                </button>
            </div>
        </aside>
    );
}
