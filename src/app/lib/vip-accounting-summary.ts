import type { VipLedger } from './vip-accounting';
import type { Invoice, InvoiceItem } from './supabase';

type Row = Record<string, any>;
const amount = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const itemsOf = (items: unknown): Row[] => {
  if (Array.isArray(items)) return items;
  if (typeof items === 'string') {
    try { const parsed = JSON.parse(items); return Array.isArray(parsed) ? parsed : []; }
    catch { return []; }
  }
  return [];
};
const costOf = (items: unknown): number | null => {
  const rows = itemsOf(items);
  if (!rows.length || rows.some(item =>
    typeof item.costAtSale !== 'number' || !Number.isFinite(item.costAtSale) || item.costAtSale < 0
  )) return null;
  return rows.reduce((sum, item) => sum + item.costAtSale * amount(item.quantity), 0);
};
const netOf = (row: Row) => amount(row.total) - amount(row.tax);
const cashMethods = ['efectivo', 'cash'];
const transferMethods = ['transferencia', 'transfer', 'nequi', 'daviplata'];
const methodOf = (value: unknown) => String(value ?? '').trim().toLowerCase();

function paymentByMethod(method: string, value: unknown) {
  return {
    cash: cashMethods.includes(method) ? amount(value) : 0,
    transfer: transferMethods.includes(method) ? amount(value) : 0,
  };
}

export function vipInvoicePayment(invoice: Invoice) {
  if (invoice.is_credit) return { cash: 0, transfer: 0 };
  const method = methodOf(invoice.payment_method);
  const cash = amount(invoice.payment_cash);
  const transfer = amount(invoice.payment_transfer);
  const other = amount(invoice.payment_other);
  if (!cash && !transfer && !other) return paymentByMethod(method, invoice.total);
  return { cash, transfer: transfer + (['nequi', 'daviplata'].includes(method) ? other : 0) };
}

function refundedPayment(row: Row) {
  const method = methodOf(row.refund_method);
  if (!method.startsWith('mixto:')) return paymentByMethod(method, row.total);
  return method.slice(6).split(',').reduce((sum, part) => {
    const [name, value] = part.split('=');
    const payment = paymentByMethod(name.trim(), value);
    return { cash: sum.cash + payment.cash, transfer: sum.transfer + payment.transfer };
  }, { cash: 0, transfer: 0 });
}

const groupByInvoice = (rows: Row[]) => {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const group = groups.get(row.invoice_id);
    if (group) group.push(row);
    else groups.set(row.invoice_id, [row]);
  }
  return groups;
};

export type VipPeriod = 'today' | 'yesterday' | 'lastWeek' | 'all' | 'custom';
const colombia = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
});
export function vipDate(value: string | Date): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = typeof value === 'string' ? new Date(value) : value;
  if (!Number.isFinite(date.getTime())) return '';
  const parts = colombia.formatToParts(date);
  return ['year', 'month', 'day'].map(key => parts.find(part => part.type === key)?.value).join('-');
}

export function vipPeriodRange(period: VipPeriod, today: string, from: string, to: string) {
  const anchor = new Date(`${today}T00:00:00Z`);
  const dateAt = (days: number) => {
    const day = new Date(anchor);
    day.setUTCDate(day.getUTCDate() + days);
    return day.toISOString().slice(0, 10);
  };
  if (period === 'today') return { from: today, to: today };
  if (period === 'yesterday') return { from: dateAt(-1), to: dateAt(-1) };
  if (period === 'lastWeek') {
    const sinceMonday = (anchor.getUTCDay() + 6) % 7;
    return { from: dateAt(-sinceMonday - 7), to: dateAt(-sinceMonday - 1) };
  }
  return period === 'custom' ? { from, to } : { from: '', to: '' };
}

export const vipInvoiceItems = (invoice: Invoice): InvoiceItem[] => itemsOf(invoice.items) as InvoiceItem[];
const searchText = (value: unknown) =>
  methodOf(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function filterVipInvoices(invoices: Invoice[], filters: { from: string; to: string; customer: string; product: string }) {
  const customer = searchText(filters.customer);
  const document = customer.replace(/[\s.-]/g, '');
  const product = searchText(filters.product);
  return invoices.filter(invoice => {
    if (invoice.is_vip !== true) return false;
    const date = vipDate(invoice.date || invoice.created_at || '');
    if ((filters.from || filters.to) && !date) return false;
    if ((filters.from && date < filters.from) || (filters.to && date > filters.to)) return false;
    if (customer && !searchText(invoice.customer_name).includes(customer) &&
      !(document && searchText(invoice.customer_document).replace(/[\s.-]/g, '').includes(document))) return false;
    return !product || vipInvoiceItems(invoice).some(item => searchText(item.productName).includes(product));
  }).sort((a, b) => (b.date || b.created_at || '').localeCompare(a.date || a.created_at || ''));
}

export function summarizeVip(ledger: VipLedger) {
  let total = 0;
  let revenue = 0;
  let cost = 0;
  let missingCosts = 0;
  let cash = 0;
  let transfer = 0;
  const returnsByInvoice = groupByInvoice(ledger.returns);
  const notesByInvoice = groupByInvoice(ledger.credit_notes.filter(row => row.status === 'issued'));
  const exchangesByInvoice = groupByInvoice(ledger.exchanges.filter(row => row.status === 'completed'));
  const paymentsByInvoice = groupByInvoice(ledger.credit_payments);
  const realized = ledger.invoices.filter(inv =>
    inv.is_vip === true && (
      ['paid', 'partial_return', 'returned'].includes(inv.status) ||
      (inv.is_credit && inv.status === 'pending')
    ),
  );
  for (const invoice of realized) {
    const returns = returnsByInvoice.get(invoice.id) ?? [];
    const notes = notesByInvoice.get(invoice.id) ?? [];
    const exchanges = exchangesByInvoice.get(invoice.id) ?? [];
    total += amount(invoice.total);
    revenue += netOf(invoice);
    const invoiceCost = costOf(invoice.items);
    if (invoiceCost === null) missingCosts++;
    else cost += invoiceCost;
    const payment = vipInvoicePayment(invoice);
    cash += payment.cash;
    transfer += payment.transfer;

    for (const refund of [...returns, ...notes]) {
      total -= amount(refund.total);
      revenue -= netOf(refund);
      const refunded = refundedPayment(refund);
      cash -= refunded.cash;
      transfer -= refunded.transfer;
      const restoredCost = costOf(refund.items);
      if (restoredCost === null) missingCosts++;
      else cost -= restoredCost;
    }
    for (const exchange of exchanges) {
      const difference = amount(exchange.price_difference);
      total += difference;
      revenue += difference;
      const returnedCost = costOf(exchange.original_products);
      const deliveredCost = costOf(exchange.new_products);
      if (returnedCost === null || deliveredCost === null) missingCosts++;
      else cost += deliveredCost - returnedCost;
      cash += Math.sign(difference) * amount(exchange.payment_cash);
      transfer += Math.sign(difference) * amount(exchange.payment_transfer);
    }
    for (const row of paymentsByInvoice.get(invoice.id) ?? []) {
      const installment = paymentByMethod(methodOf(row.payment_method), row.amount);
      cash += installment.cash;
      transfer += installment.transfer;
    }
  }
  return {
    count: realized.length, total, revenue, cash, transfer, missingCosts,
    profit: missingCosts ? null : revenue - cost,
  };
}
