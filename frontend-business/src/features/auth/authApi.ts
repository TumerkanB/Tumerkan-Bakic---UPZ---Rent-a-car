import { apiRequest } from '../../lib/apiClient';

export interface UserProfile {
  userID: number;
  username: string;
  email: string;
  roleID: number;
  roleName: string;
  branchID: number | null;
  branchName: string | null;
  permissions: string[];
  mustChangePassword?: boolean;
}

export interface LoginResponse {
  token: string;
  user: UserProfile;
}

export function loginRequest(username: string, password: string): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: { username, password },
  });
}

export function changeStaffPasswordRequest(
  currentPassword: string,
  newPassword: string,
): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/change-password', {
    method: 'POST',
    body: { currentPassword, newPassword },
  });
}

export function fetchCurrentUser(): Promise<{ user: UserProfile }> {
  return apiRequest<{ user: UserProfile }>('/auth/me');
}

export function updateStaffProfileRequest(email: string): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/profile', {
    method: 'PATCH',
    body: { email },
  });
}

export function requestStaffPasswordReset(email: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/auth/forgot-password', {
    method: 'POST',
    body: { email },
  });
}

export function validateStaffResetToken(token: string): Promise<{ valid: boolean; reason?: string }> {
  return apiRequest<{ valid: boolean; reason?: string }>('/auth/reset-password/validate', {
    query: { token },
  });
}

export function resetStaffPassword(
  token: string,
  newPassword: string,
): Promise<{ ok: true; message: string }> {
  return apiRequest<{ ok: true; message: string }>('/auth/reset-password', {
    method: 'POST',
    body: { token, newPassword },
  });
}
