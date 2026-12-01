/** D02: fail closed outside explicit local development. No private data. */
import { notFound } from 'next/navigation';
import AdminShell from '@/components/admin/admin-shell';
export const dynamic = 'force-dynamic';
export default function AdminPage() {
  if (process.env.NODE_ENV !== 'development' || process.env.VERCEL || process.env.VERCEL_ENV || process.env.MBY_ADMIN_LOCAL_DEMO !== '1') notFound();
  return <AdminShell />;
}
