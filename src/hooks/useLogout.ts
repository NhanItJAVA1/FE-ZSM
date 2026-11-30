import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "../constants/routes.js";
import { authService } from "../services/api/authService.js";
import { useAppDispatch } from "../stores/hook.js";
import { logout } from "../stores/slices/authSlice.js";

export function useLogout() {
    const dispatch = useAppDispatch();
    const queryClient = useQueryClient();
    const navigate = useNavigate();

    return useCallback(async () => {
        try {
            await authService.logout();
        } finally {
            dispatch(logout());
            queryClient.clear();
            navigate(ROUTES.login);
        }
    }, [dispatch, navigate, queryClient]);
}
