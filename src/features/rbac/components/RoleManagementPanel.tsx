import { Eye, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS } from "../../../constants/queryKeys.js";
import { RBAC_ADMIN_PAGE_ACCESS_PERMISSIONS } from "../../../constants/rbacPermissions.js";
import { rbacService } from "../../../services/api/rbacService.js";
import { getApiErrorMessage } from "../apiErrors.js";
import type { PermissionDto, RoleDto, SaveRoleDto } from "../types.js";
import PermissionManagementPanel from "./PermissionManagementPanel.js";
import { RbacEmpty, RbacError, RbacLoading } from "./RbacStates.js";
import type { RbacToastType } from "./RbacStates.js";
import TodoPagination from "../../todo/components/TodoPagination.js";

const ASSIGNED_USERS_PAGE_SIZE = 20;

interface BulkRemoveConfirmation {
    roleId: number;
    roleName: string;
    userIds: number[];
}

function isProtectedRole(role: RoleDto) {
    return role.id === 1 || role.id === 2 || ["user", "admin"].includes(role.name.trim().toLowerCase());
}

interface RoleManagementPanelProps {
    canReadRoles: boolean;
    canCreateRole: boolean;
    canUpdateRole: boolean;
    canDeleteRole: boolean;
    canManagePermissions: boolean;
    canManageUserRoles: boolean;
    onToast: (message: string, type?: RbacToastType) => void;
}

export default function RoleManagementPanel({
    canReadRoles,
    canCreateRole,
    canUpdateRole,
    canDeleteRole,
    canManagePermissions,
    canManageUserRoles,
    onToast,
}: RoleManagementPanelProps) {
    const queryClient = useQueryClient();
    const rolesQuery = useQuery({
        queryKey: QUERY_KEYS.rbacRoles,
        queryFn: rbacService.getRoles,
        enabled: canReadRoles,
    });
    const permissionsQuery = useQuery({
        queryKey: QUERY_KEYS.rbacPermissions,
        queryFn: rbacService.getPermissions,
        enabled: canManagePermissions && canCreateRole,
    });
    const [editorOpen, setEditorOpen] = useState(false);
    const [creatingRole, setCreatingRole] = useState(false);
    const [editingRole, setEditingRole] = useState<RoleDto | null>(null);
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [selectedPermissionIds, setSelectedPermissionIds] = useState<number[]>([]);
    const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
    const [leftPaneWidthPercent, setLeftPaneWidthPercent] = useState(40);
    const [assignedUsersPage, setAssignedUsersPage] = useState(1);
    const [selectedUserIds, setSelectedUserIds] = useState<Set<number>>(() => new Set());
    const [bulkRemoveConfirmation, setBulkRemoveConfirmation] = useState<BulkRemoveConfirmation | null>(null);
    const [formError, setFormError] = useState<string | null>(null);
    const selectedRole = rolesQuery.data?.find((role) => role.id === selectedRoleId) ?? null;
    const assignedUsersQuery = useQuery({
        queryKey: selectedRoleId === null
            ? ["rbac", "roles", "none", "users", assignedUsersPage, ASSIGNED_USERS_PAGE_SIZE]
            : QUERY_KEYS.roleUsers(selectedRoleId, assignedUsersPage, ASSIGNED_USERS_PAGE_SIZE),
        queryFn: ({ signal }) => rbacService.getRoleUsers(selectedRoleId!, assignedUsersPage, ASSIGNED_USERS_PAGE_SIZE, signal),
        enabled: canReadRoles && !editorOpen && selectedRoleId !== null,
        retry: false,
    });
    const assignedUsersTotalPages = assignedUsersQuery.data
        ? Math.max(1, Math.ceil(assignedUsersQuery.data.totalItems / ASSIGNED_USERS_PAGE_SIZE))
        : assignedUsersPage;

    useEffect(() => {
        if (assignedUsersQuery.data && assignedUsersPage > assignedUsersTotalPages) {
            setAssignedUsersPage(assignedUsersTotalPages);
        }
    }, [assignedUsersPage, assignedUsersQuery.data, assignedUsersTotalPages]);
    const createPermissionGroups = useMemo(() => {
        const groups = new Map<string, PermissionDto[]>();
        for (const permission of permissionsQuery.data ?? []) {
            const [module] = permission.code.split(".");
            const normalizedModule = module === "todos" ? "todo" : module;
            const groupName = normalizedModule?.replaceAll("-", " ") || "other";
            groups.set(groupName, [...(groups.get(groupName) ?? []), permission]);
        }

        return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right));
    }, [permissionsQuery.data]);

    const refreshRoles = () => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.rbacRoles });
    const saveMutation = useMutation({
        mutationFn: async (payload: SaveRoleDto) => {
            if (editingRole) {
                return {
                    role: await rbacService.updateRole(editingRole.id, payload),
                    permissionError: null,
                    action: "updated" as const,
                    permissionCount: 0,
                };
            }

            const role = await rbacService.createRole(payload);
            if (!canManagePermissions || selectedPermissionIds.length === 0) {
                return { role, permissionError: null, action: "created" as const, permissionCount: 0 };
            }

            try {
                await rbacService.replaceRolePermissions(role.id, { permissionIds: selectedPermissionIds });
                return { role, permissionError: null, action: "created" as const, permissionCount: selectedPermissionIds.length };
            } catch (error) {
                return {
                    role,
                    permissionError: `Role was created, but Permissions could not be assigned: ${getApiErrorMessage(error, "update Permissions", "en")}`,
                    action: "created" as const,
                    permissionCount: 0,
                };
            }
        },
        onSuccess: async ({ role, permissionError, action, permissionCount }) => {
            setName(role.name);
            setDescription(role.description);
            setSelectedPermissionIds([]);
            setFormError(permissionError);
            await Promise.all([
                refreshRoles(),
                queryClient.invalidateQueries({ queryKey: QUERY_KEYS.rolePermissions(role.id) }),
            ]);
            setSelectedRoleId(role.id);
            setAssignedUsersPage(1);

            if (permissionError) {
                onToast(permissionError, "error");
                setEditingRole(role);
                setCreatingRole(false);
                setEditorOpen(true);
                return;
            }

            setEditingRole(null);
            setCreatingRole(false);
            setEditorOpen(false);
            setSelectedUserIds(new Set());
            onToast(action === "created"
                ? permissionCount > 0 ? "Role and Permissions created successfully." : "Role created successfully."
                : "Role updated successfully.");
        },
        onError: (error) => setFormError(getApiErrorMessage(error, "save the Role", "en")),
    });
    const deleteMutation = useMutation({
        mutationFn: async (id: number) => {
            const roleName = rolesQuery.data?.find((role) => role.id === id)?.name;
            await rbacService.deleteRole(id);
            return { roleName, roleId: id };
        },
        onSuccess: ({ roleName, roleId }) => {
            onToast(roleName ? `Role “${roleName}” deleted.` : "Role deleted successfully.");
            if (selectedRoleId === roleId) {
                setSelectedRoleId(null);
                setAssignedUsersPage(1);
                setSelectedUserIds(new Set());
                if (editingRole?.id === roleId) {
                    setEditorOpen(false);
                    setCreatingRole(false);
                    setEditingRole(null);
                }
            }
            void refreshRoles();
        },
        onError: (error) => onToast(getApiErrorMessage(error, "delete the Role", "en"), "error"),
    });
    const bulkRemoveUsersMutation = useMutation({
        mutationFn: ({ roleId, userIds }: BulkRemoveConfirmation) =>
            rbacService.bulkRemoveUsersFromRole(roleId, userIds),
        onSuccess: async (_result, { roleId, roleName, userIds }) => {
            const currentTotal = selectedRoleId === roleId ? assignedUsersQuery.data?.totalItems : undefined;
            setSelectedUserIds(new Set());
            if (currentTotal !== undefined) {
                const nextTotalPages = Math.max(1, Math.ceil(Math.max(0, currentTotal - userIds.length) / ASSIGNED_USERS_PAGE_SIZE));
                setAssignedUsersPage((page) => Math.min(page, nextTotalPages));
            }
            setBulkRemoveConfirmation(null);
            onToast(`Role “${roleName}” removed from ${userIds.length} User${userIds.length === 1 ? "" : "s"}.`);
            await queryClient.invalidateQueries({ queryKey: ["rbac", "roles", roleId, "users"] });
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.users });
        },
        onError: (error) => {
            setBulkRemoveConfirmation(null);
            onToast(getApiErrorMessage(error, "remove the Role from Users", "en"), "error");
        },
    });

    const roleDetailsChanged = Boolean(editingRole && (
        name.trim() !== editingRole.name || description.trim() !== editingRole.description
    ));

    async function saveRoleDetailsBeforePermissions() {
        if (!editingRole || !canUpdateRole || isProtectedRole(editingRole) || !roleDetailsChanged) {
            return false;
        }
        if (!name.trim()) {
            throw new Error("Role name is required.");
        }

        let updatedRole: RoleDto;
        try {
            updatedRole = await rbacService.updateRole(editingRole.id, {
                name: name.trim(),
                description: description.trim(),
            });
        } catch (error) {
            throw new Error(getApiErrorMessage(error, "update the Role name and description", "en"));
        }

        setEditingRole(updatedRole);
        setName(updatedRole.name);
        setDescription(updatedRole.description);
        await refreshRoles();
        return true;
    }

    function beginCreate() {
        setEditingRole(null);
        setCreatingRole(true);
        setEditorOpen(true);
        setSelectedRoleId(null);
        setSelectedUserIds(new Set());
        setName("");
        setDescription("");
        setSelectedPermissionIds([]);
        setFormError(null);
    }

    function beginEdit(role: RoleDto) {
        setEditingRole(role);
        setCreatingRole(false);
        setEditorOpen(true);
        setSelectedRoleId(role.id);
        setAssignedUsersPage(1);
        setSelectedUserIds(new Set());
        setName(role.name);
        setDescription(role.description);
        setFormError(null);
    }

    function closeEditor() {
        setEditorOpen(false);
        setCreatingRole(false);
        setEditingRole(null);
        setFormError(null);
    }

    function closeRolePanel() {
        closeEditor();
        setSelectedRoleId(null);
        setAssignedUsersPage(1);
        setSelectedUserIds(new Set());
        setSelectedPermissionIds([]);
        setName("");
        setDescription("");
    }

    function submit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (editingRole && canManagePermissions) return;
        setFormError(null);
        saveMutation.mutate({ name: name.trim(), description: description.trim() });
    }

    function toggleCreatePermission(permission: PermissionDto, checked: boolean) {
        setSelectedPermissionIds((current) => checked
            ? [...new Set([...current, permission.id])]
            : current.filter((id) => id !== permission.id));
    }

    function selectRoleForUsers(role: RoleDto) {
        if (selectedRoleId !== role.id) setSelectedUserIds(new Set());
        setEditorOpen(false);
        setCreatingRole(false);
        setEditingRole(null);
        setSelectedRoleId(role.id);
        setAssignedUsersPage(1);
    }

    const currentPageUserIds = assignedUsersQuery.data?.items.map((user) => user.userId) ?? [];
    const allCurrentPageUsersSelected = currentPageUserIds.length > 0 &&
        currentPageUserIds.every((userId) => selectedUserIds.has(userId));
    const someCurrentPageUsersSelected = currentPageUserIds.some((userId) => selectedUserIds.has(userId));

    function toggleUserSelection(userId: number) {
        setSelectedUserIds((current) => {
            const next = new Set(current);
            if (next.has(userId)) next.delete(userId);
            else next.add(userId);
            return next;
        });
    }

    function toggleCurrentPageUsers(checked: boolean) {
        setSelectedUserIds((current) => {
            const next = new Set(current);
            currentPageUserIds.forEach((userId) => {
                if (checked) next.add(userId);
                else next.delete(userId);
            });
            return next;
        });
    }

    function beginBulkRemove() {
        if (!selectedRole || selectedUserIds.size === 0 || !canManageUserRoles) return;
        setBulkRemoveConfirmation({
            roleId: selectedRole.id,
            roleName: selectedRole.name,
            userIds: [...selectedUserIds],
        });
    }

    function confirmBulkRemove() {
        if (!bulkRemoveConfirmation || bulkRemoveUsersMutation.isPending) return;
        bulkRemoveUsersMutation.mutate(bulkRemoveConfirmation);
    }

    function clampPaneWidth(percent: number, containerWidth: number) {
        const minPercent = (220 / containerWidth) * 100;
        const maxPercent = ((containerWidth - 14 - 280) / containerWidth) * 100;
        return Math.min(maxPercent, Math.max(minPercent, percent));
    }

    function resizeLeftPane(clientX: number, container: HTMLElement) {
        const bounds = container.getBoundingClientRect();
        const leftPaneWidth = clientX - bounds.left - 7;
        setLeftPaneWidthPercent(clampPaneWidth((leftPaneWidth / bounds.width) * 100, bounds.width));
    }

    function handleSplitterKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        const container = event.currentTarget.parentElement;
        if (!container) return;
        event.preventDefault();
        const direction = event.key === "ArrowLeft" ? -1 : 1;
        setLeftPaneWidthPercent((current) => clampPaneWidth(current + direction * 2, container.getBoundingClientRect().width));
    }

    return (
        <div
            className="rbac-panel-grid rbac-role-master-detail"
            style={{ "--role-pane-left": `${leftPaneWidthPercent}%` } as React.CSSProperties}
        >
            <section className="rbac-card rbac-admin-image-card">
                <div className="rbac-section-heading">
                    <div>
                        <h2>Roles</h2>
                        <p>Create Roles, manage their details, and assign Permissions.</p>
                    </div>
                    <div className="rbac-row-actions">
                        {canCreateRole && <button type="button" className="rbac-primary-button" onClick={beginCreate} aria-label="Create Role" title="Create Role">+</button>}
                    </div>
                </div>
                {canReadRoles && rolesQuery.isLoading && <RbacLoading language="en" />}
                {canReadRoles && rolesQuery.isError && <RbacError error={rolesQuery.error} action="load Roles" language="en" />}
                {!canReadRoles && <p role="status">You need the roles.read permission to view Roles.</p>}
                {canReadRoles && rolesQuery.data?.length === 0 && <RbacEmpty>No Roles yet.</RbacEmpty>}
                {canReadRoles && rolesQuery.data && rolesQuery.data.length > 0 && (
                    <div className="rbac-role-list">
                        {rolesQuery.data.map((role) => {
                            const protectedRole = isProtectedRole(role);
                            const canEditRole = canManagePermissions || (canUpdateRole && !protectedRole);
                            const roleCopy = (
                                <div className="rbac-role-copy">
                                    <div className="rbac-role-title">
                                        <strong>{role.name}</strong>
                                        {protectedRole && <span className="rbac-badge">Default · name locked</span>}
                                    </div>
                                    <p>{role.description || "No description"}</p>
                                </div>
                            );
                            return (
                                <article className={`rbac-role-row${selectedRoleId === role.id ? " rbac-role-row--selected" : ""}`} key={role.id}>
                                    {canEditRole ? <button
                                        type="button"
                                        className="rbac-role-row-main"
                                        onClick={() => beginEdit(role)}
                                        aria-label={`Edit Role ${role.name}`}
                                    >{roleCopy}</button> : roleCopy}
                                    <div className="rbac-row-actions rbac-role-row-actions">
                                        <button
                                            type="button"
                                            className={`rbac-icon-button${selectedRoleId === role.id ? " active" : ""}`}
                                            aria-label={`View Users with Role ${role.name}`}
                                            aria-pressed={selectedRoleId === role.id}
                                            title="View Users assigned to this Role"
                                            disabled={bulkRemoveUsersMutation.isPending}
                                            onClick={() => selectRoleForUsers(role)}
                                        ><Eye size={17} aria-hidden="true" /></button>
                                        {canDeleteRole && <button
                                            type="button"
                                            className="ghost-btn danger"
                                            disabled={protectedRole || deleteMutation.isPending || bulkRemoveUsersMutation.isPending}
                                            onClick={() => {
                                                if (window.confirm(`Delete Role “${role.name}”? This action cannot be undone.`)) {
                                                    setFormError(null);
                                                    deleteMutation.mutate(role.id);
                                                }
                                            }}
                                        >Delete</button>}
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>

            <div
                className="rbac-role-splitter"
                role="separator"
                aria-label="Resize Role list and details panels"
                aria-orientation="vertical"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(leftPaneWidthPercent)}
                tabIndex={0}
                onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    const container = event.currentTarget.parentElement;
                    if (container) resizeLeftPane(event.clientX, container);
                }}
                onPointerMove={(event) => {
                    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                    const container = event.currentTarget.parentElement;
                    if (container) resizeLeftPane(event.clientX, container);
                }}
                onPointerUp={(event) => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                        event.currentTarget.releasePointerCapture(event.pointerId);
                    }
                }}
                onPointerCancel={(event) => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                        event.currentTarget.releasePointerCapture(event.pointerId);
                    }
                }}
                onKeyDown={handleSplitterKeyDown}
            />

            {!editorOpen && <section className="rbac-card rbac-admin-image-card rbac-role-users-panel" aria-live="polite">
                <div className="rbac-section-heading">
                    <div>
                        <h2>{selectedRole ? `Users · ${selectedRole.name}` : "Role actions"}</h2>
                        {selectedRole && <p>
                            {assignedUsersQuery.isLoading
                                ? "Loading Users…"
                                : assignedUsersQuery.data
                                    ? `${assignedUsersQuery.data.totalItems} Users`
                                    : assignedUsersQuery.isError ? "Could not load the list" : ""}
                        </p>}
                    </div>
                    {selectedRole && <div className="rbac-row-actions rbac-role-detail-tabs">
                        <button type="button" className="rbac-link-button" aria-current="page">Users</button>
                        {(canManagePermissions || (canUpdateRole && !isProtectedRole(selectedRole))) && <button
                            type="button"
                            className="rbac-link-button"
                            onClick={() => beginEdit(selectedRole)}
                        >Permissions</button>}
                        <button
                            type="button"
                            className="rbac-icon-button rbac-role-panel-close"
                            aria-label="Close Role panel"
                            title="Close"
                            onClick={closeRolePanel}
                        ><X size={17} aria-hidden="true" /></button>
                    </div>}
                </div>

                {!canReadRoles && <RbacEmpty>You need the roles.read permission to view assigned Users.</RbacEmpty>}
                {canReadRoles && !selectedRole && <div className="rbac-role-empty-instructions">
                    <p>Click the eye to view assigned Users.</p>
                    <p>Click a Role name to edit its details and Permissions.</p>
                    <p>Click + to create a Role.</p>
                </div>}
                {canReadRoles && selectedRole && canManageUserRoles && <div className="rbac-role-users-selection">
                    <label className="rbac-role-users-select-all">
                        <input
                            type="checkbox"
                            checked={allCurrentPageUsersSelected}
                            ref={(input) => {
                                if (input) input.indeterminate = someCurrentPageUsersSelected && !allCurrentPageUsersSelected;
                            }}
                            disabled={currentPageUserIds.length === 0 || assignedUsersQuery.isFetching || bulkRemoveUsersMutation.isPending}
                            onChange={(event) => toggleCurrentPageUsers(event.target.checked)}
                        />
                        <span>Select all</span>
                    </label>
                    <span className="rbac-role-users-selected-count">{selectedUserIds.size} Users selected</span>
                    <div className="rbac-row-actions">
                        {selectedUserIds.size > 0 && <button
                            type="button"
                            className="rbac-link-button"
                            disabled={bulkRemoveUsersMutation.isPending}
                            onClick={() => setSelectedUserIds(new Set())}
                        >Clear selection</button>}
                        <button
                            type="button"
                            className="rbac-primary-button"
                            disabled={selectedUserIds.size === 0 || bulkRemoveUsersMutation.isPending}
                            onClick={beginBulkRemove}
                        >Remove Role ({selectedUserIds.size})</button>
                    </div>
                </div>}
                {canReadRoles && selectedRole && assignedUsersQuery.isLoading && <RbacLoading language="en" />}
                {canReadRoles && selectedRole && assignedUsersQuery.isError && <RbacError error={assignedUsersQuery.error} action="load Users assigned to the Role" language="en" />}
                {canReadRoles && selectedRole && assignedUsersQuery.data?.items.length === 0 && <RbacEmpty>This Role is not assigned to any Users.</RbacEmpty>}
                {canReadRoles && selectedRole && assignedUsersQuery.data && assignedUsersQuery.data.items.length > 0 && (
                    <div className="rbac-role-assigned-users">
                        {assignedUsersQuery.data.items.map((user) => (
                            <article className="rbac-role-assigned-user" key={user.userId}>
                                {canManageUserRoles && <input
                                    type="checkbox"
                                    checked={selectedUserIds.has(user.userId)}
                                    disabled={assignedUsersQuery.isFetching || bulkRemoveUsersMutation.isPending}
                                    aria-label={`Select ${user.displayName}`}
                                    onChange={() => toggleUserSelection(user.userId)}
                                />}
                                <span>{user.displayName}</span>
                            </article>
                        ))}
                        {assignedUsersTotalPages > 1 && <TodoPagination
                            onSetPage={setAssignedUsersPage}
                            pagination={{ page: assignedUsersPage, totalPages: assignedUsersTotalPages }}
                        />}
                    </div>
                )}
            </section>}

            {bulkRemoveConfirmation && <div
                className="modal-backdrop todo-dialog-backdrop"
                role="presentation"
                onClick={() => {
                    if (!bulkRemoveUsersMutation.isPending) setBulkRemoveConfirmation(null);
                }}
            >
                <section
                    className="modal-panel todo-dialog rbac-bulk-remove-dialog"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="rbac-bulk-remove-title"
                    aria-describedby="rbac-bulk-remove-message"
                    onClick={(event) => event.stopPropagation()}
                >
                    <div className="todo-dialog-copy">
                        <h2 id="rbac-bulk-remove-title">Confirm Role removal</h2>
                        <p id="rbac-bulk-remove-message">
                            Remove Role {bulkRemoveConfirmation.roleName} from {bulkRemoveConfirmation.userIds.length} selected User{bulkRemoveConfirmation.userIds.length === 1 ? "" : "s"}?
                        </p>
                    </div>
                    <div className="todo-dialog-actions">
                        <button
                            type="button"
                            className="ghost-btn"
                            disabled={bulkRemoveUsersMutation.isPending}
                            onClick={() => setBulkRemoveConfirmation(null)}
                        >Cancel</button>
                        <button
                            type="button"
                            className="todo-danger-btn"
                            disabled={bulkRemoveUsersMutation.isPending}
                            onClick={confirmBulkRemove}
                        >{bulkRemoveUsersMutation.isPending ? "Removing…" : "Remove Role"}</button>
                    </div>
                </section>
            </div>}

            {editorOpen && <section className="rbac-card rbac-admin-image-card rbac-form-card rbac-editor-card">
                <div className="rbac-section-heading">
                    <div>
                        <h2>{creatingRole ? "Create Role" : `Edit ${editingRole?.name ?? "Role"}`}</h2>
                        <p>{creatingRole ? "Assign Permissions while creating the Role." : "Update the Role details and Permissions."}</p>
                    </div>
                    {editingRole && <div className="rbac-row-actions rbac-role-detail-tabs">
                        <button type="button" className="rbac-link-button" onClick={closeEditor}>Users</button>
                        <button type="button" className="rbac-link-button" aria-current="page">Permissions</button>
                        <button
                            type="button"
                            className="rbac-icon-button rbac-role-panel-close"
                            aria-label="Close Role panel"
                            title="Close"
                            onClick={closeRolePanel}
                        ><X size={17} aria-hidden="true" /></button>
                    </div>}
                    {creatingRole && <button
                        type="button"
                        className="rbac-icon-button rbac-role-panel-close"
                        aria-label="Close Role panel"
                        title="Close"
                        onClick={closeRolePanel}
                    ><X size={17} aria-hidden="true" /></button>}
                </div>

                {(creatingRole || (editingRole && canUpdateRole && !isProtectedRole(editingRole))) && <form className="rbac-form" onSubmit={submit}>
                    <label>
                        Role name
                        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={50} required disabled={Boolean(editingRole && isProtectedRole(editingRole))} />
                    </label>
                    <label>
                        Description
                        <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} rows={3} />
                    </label>
                    {creatingRole && canManagePermissions && (
                        <fieldset className="rbac-create-permissions">
                            <legend>
                                Permissions for this Role
                            </legend>
                            {permissionsQuery.isLoading && <RbacLoading language="en" />}
                            {permissionsQuery.isError && <RbacError error={permissionsQuery.error} action="load Permissions" language="en" />}
                            {permissionsQuery.data?.length === 0 && <RbacEmpty>No Permissions are available.</RbacEmpty>}
                            {permissionsQuery.data && permissionsQuery.data.length > 0 && (
                                <div className="rbac-permission-groups">
                                    {createPermissionGroups.map(([groupName, permissions]) => (
                                        <section className="rbac-permission-group" key={groupName}>
                                            <div className="rbac-group-heading">
                                                <h3>{groupName}</h3>
                                                <button
                                                    type="button"
                                                    className="rbac-link-button"
                                                    onClick={() => setSelectedPermissionIds((current) => {
                                                        const groupIds = permissions.map((permission) => permission.id);
                                                        return permissions.every((permission) => current.includes(permission.id))
                                                            ? current.filter((id) => !groupIds.includes(id))
                                                            : [...new Set([...current, ...groupIds])];
                                                    })}
                                                >{permissions.every((permission) => selectedPermissionIds.includes(permission.id)) ? "Deselect group" : "Select group"}</button>
                                            </div>
                                            <div className="rbac-permission-list">
                                                {permissions.map((permission) => (
                                                    <label className="rbac-permission-item" key={permission.id}>
                                                        <input
                                                            type="checkbox"
                                                            checked={selectedPermissionIds.includes(permission.id)}
                                                            onChange={(event) => toggleCreatePermission(permission, event.target.checked)}
                                                        />
                                                        <span>
                                                            <span className="rbac-permission-title">
                                                                <strong>{permission.description || permission.code}</strong>
                                                                {RBAC_ADMIN_PAGE_ACCESS_PERMISSIONS.some((code) => code === permission.code) && (
                                                                    <small className="rbac-admin-access-badge">Admin access</small>
                                                                )}
                                                            </span>
                                                            <small>{permission.code}</small>
                                                        </span>
                                                    </label>
                                                ))}
                                            </div>
                                        </section>
                                    ))}
                                </div>
                            )}
                        </fieldset>
                    )}
                    {formError && <p className="rbac-inline-error" role="alert">{formError}</p>}
                    {(creatingRole || !canManagePermissions) && <div className="rbac-row-actions">
                        <button type="submit" className="rbac-primary-button" disabled={saveMutation.isPending || !name.trim()}>
                            {saveMutation.isPending ? "Saving…" : creatingRole ? "Create Role" : "Save"}
                        </button>
                    </div>}
                </form>}

                {editingRole && canManagePermissions && (
                    <PermissionManagementPanel
                        roleId={editingRole.id}
                        roleName={editingRole.name}
                        onToast={onToast}
                        onCancel={closeEditor}
                        onBeforeSave={saveRoleDetailsBeforePermissions}
                        hasAdditionalChanges={roleDetailsChanged && Boolean(name.trim())}
                    />
                )}
                {editingRole && isProtectedRole(editingRole) && !canUpdateRole && <p className="rbac-user-summary">Default Roles cannot be renamed or have their descriptions changed.</p>}
                {editingRole && isProtectedRole(editingRole) && canUpdateRole && <p className="rbac-user-summary">Default Role details are locked; only Permissions can be changed.</p>}
                {formError && !(creatingRole || (editingRole && canUpdateRole && !isProtectedRole(editingRole))) && <p className="rbac-inline-error" role="alert">{formError}</p>}
            </section>}
        </div>
    );
}
