import type { User } from '../../auth/entities/user.entity';

export interface UserResponse {
  id: string;
  name: string;
  email: string;
  roleIds: string[];
  roleNames: string[];
  isActive: boolean;
  /** P29: `invited` enquanto o convite não for aceito. */
  status: 'active' | 'inactive' | 'invited';
  inviteExpiresAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toUserResponse(user: User): UserResponse {
  const roleItems = user.userRoles.isInitialized() ? user.userRoles.getItems() : [];

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    roleIds: roleItems
      .filter((userRole) => userRole.role?.isActive !== false)
      .map((userRole) => userRole.role?.id)
      .filter((id): id is string => id != null),
    roleNames: roleItems
      .filter((userRole) => userRole.role?.isActive !== false)
      .map((userRole) => userRole.role?.name)
      .filter((name): name is string => name != null),
    isActive: user.isActive,
    status: !user.isActive ? 'inactive' : user.isInvitePending ? 'invited' : 'active',
    inviteExpiresAt: user.isInvitePending ? (user.inviteExpiresAt?.toISOString() ?? null) : null,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export function toUserResponseList(users: User[]): UserResponse[] {
  return users.map(toUserResponse);
}
