import { getCurrentCompany, getSession, scopeInvoices, supabase, type Invoice } from './supabase';
export { summarizeVip } from './vip-accounting-summary';

type Row = Record<string, any>;
export interface VipLedger {
  invoices: Invoice[];
  returns: Row[];
  credit_notes: Row[];
  exchanges: Row[];
  credit_payments: Row[];
}

export async function voidVipInvoice(id: string, password: string): Promise<void> {
  const session = getSession();
  const forbidden = 'Se requiere una sesión de administrador vigente. Vuelve a iniciar sesión.';
  if (!session || session.user.role !== 'admin') throw new Error(forbidden);
  const { data, error } = await supabase.rpc('app_void_vip_invoice', {
    p_token: session.token, p_invoice_id: id, p_password: password,
  });
  if (error) throw new Error('No se pudo confirmar la anulación en Supabase. Si el problema continúa, verifica la migración de acceso.');
  switch (data?.code) {
    case 'ok':
    case 'already_void':
      return;
    case 'forbidden':
      throw new Error(forbidden);
    case 'invalid_password':
      throw new Error('La contraseña de tu cuenta no es correcta.');
    case 'try_later':
      throw new Error('Demasiados intentos. Vuelve a intentarlo en 15 minutos.');
    case 'not_found':
      throw new Error('La factura VIP no está disponible para esta empresa.');
    default:
      throw new Error('No se pudo anular la factura.');
  }
}

// Paginate every collection: a database row limit must never silently cap totals.
export async function loadVipLedger(seller?: string): Promise<VipLedger> {
  const read = async (table: string): Promise<Row[]> => {
    const records: Row[] = [];
    for (let page = 0; ; page++) {
      const { data, error } = await supabase.from(`vip_${table}`).select('*')
        .eq('company', getCurrentCompany()).order('id')
        .range(page * 1000, page * 1000 + 999);
      if (error) throw new Error('No se pudo cargar la contabilidad VIP. Verifica la migración SQL.');
      records.push(...(data || []));
      if (!data || data.length < 1000) return records;
    }
  };
  const [rawInvoices, returns, credit_notes, exchanges, credit_payments] = await Promise.all(
    ['invoices', 'returns', 'credit_notes', 'exchanges', 'credit_payments'].map(read),
  );
  const invoices = await scopeInvoices(rawInvoices.filter(inv => !seller || inv.attended_by === seller) as Invoice[]);
  const ids = new Set(invoices.map(inv => inv.id));
  const related = (rows: Row[]) => rows.filter(row => ids.has(row.invoice_id));
  return {
    invoices, returns: related(returns), credit_notes: related(credit_notes),
    exchanges: related(exchanges), credit_payments: related(credit_payments),
  };
}
