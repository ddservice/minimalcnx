import { requirePage } from '../../../lib/session';
import AppShell from '../../../components/app-shell';
import PageHeader from '../../../components/page-header';
import BillsClient from './bills-client';

export default async function BillsPage() {
  const { role, name, isAdmin, allowed } = await requirePage('/analytics');
  return (
    <AppShell role={role} name={name} isAdmin={isAdmin} allowed={allowed}>
      <PageHeader title="วิเคราะห์บิล" />
      <BillsClient canOpenSales={allowed.includes('/sales')} />
    </AppShell>
  );
}
