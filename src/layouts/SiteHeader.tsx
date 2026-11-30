import { NavLink, useLocation } from "react-router-dom";
import NavIcon, { type NavIconName } from "../components/ui/NavIcon.js";
import { RBAC_ADMIN_PAGE_ACCESS_PERMISSIONS } from "../constants/rbacPermissions.js";
import { ROUTES } from "../constants/routes.js";
import { useAppSelector } from "../stores/hook.js";
import { useLogout } from "../hooks/useLogout.js";

const NAV_ITEMS: Array<{
    to: string;
    label: string;
    icon: NavIconName;
}> = [
    { to: ROUTES.todoList, label: "Todo list", icon: "todoList" },
    { to: ROUTES.admin, label: "Access Management", icon: "admin" },
    { to: ROUTES.adminRecovery, label: "Admin Recovery", icon: "search" },
];

export default function SiteHeader() {
    const location = useLocation();
    const { user } = useAppSelector((state) => state.auth);
    const handleLogout = useLogout();
    const isSystemOwner = user?.isSystemOwner ?? false;
    const permissionCodes = user?.permissions ?? [];

    const canSeeAdmin = RBAC_ADMIN_PAGE_ACCESS_PERMISSIONS.some((permission) => permissionCodes.includes(permission));
    const visibleNavItems = NAV_ITEMS.filter((item) => {
        if (isSystemOwner) return item.to === ROUTES.adminRecovery;
        if (item.to === ROUTES.admin) return canSeeAdmin;
        if (item.to === ROUTES.adminRecovery) return false;
        return true;
    });

    return (
        <header className="site-header">
            <div className="site-header-left site-header-rail">
                <nav
                    className="site-nav site-nav--icons"
                    aria-label="Điều hướng chính"
                >
                    {visibleNavItems.map((item) => (
                        <NavLink
                            key={item.to}
                            to={item.to}
                            className="site-nav-icon-btn"
                            aria-label={item.label}
                            data-tooltip={item.label}
                        >
                            <NavIcon name={item.icon} className="site-nav-icon" />
                        </NavLink>
                    ))}
                </nav>

                {user && (
                    <button
                        type="button"
                        className="site-nav-icon-btn site-nav-icon-btn--logout"
                        aria-label="Log out"
                        data-tooltip="Log out"
                        onClick={handleLogout}
                    >
                        <NavIcon name="logout" className="site-nav-icon" />
                    </button>
                )}
            </div>

            {user && location.pathname !== ROUTES.admin && (
                <span className="site-header-greeting" title={user.displayName || user.username}>
                    Hi, {user.displayName || user.username}
                </span>
            )}

        </header>
    );
}
