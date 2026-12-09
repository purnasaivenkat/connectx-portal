import type { ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { Permission } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { Card } from './Card';

/**
 * RBAC Guard Component.
 * For page-level protection pass `fallbackMode="page"`; for action buttons omit it (renders null).
 */
export function RequirePermission({
  permission,
  children,
  fallbackMode = 'hide',
}: {
  permission: Permission;
  children: ReactNode;
  fallbackMode?: 'hide' | 'page';
}) {
  const { can } = useAuth();

  if (can(permission)) {
    return <>{children}</>;
  }

  if (fallbackMode === 'page') {
    return (
      <Card className="mx-auto mt-10 max-w-md p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-slate-900">Access Restricted by RBAC</h2>
        <p className="mt-1.5 text-sm text-slate-500">
          Your current role does not have the <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{permission}</code> permission. Switch to an authorized role or contact the Super Admin.
        </p>
      </Card>
    );
  }

  return null;
}
