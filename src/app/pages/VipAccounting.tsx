import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowRightLeft, Banknote, Receipt, Star, X } from 'lucide-react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { formatCOP } from '../lib/currency';
import { getCurrentUser, type Invoice } from '../lib/supabase';
import { loadVipLedger, voidVipInvoice, type VipLedger } from '../lib/vip-accounting';
import { filterVipInvoices, summarizeVip, vipDate, vipInvoiceItems, vipInvoicePayment, vipPeriodRange, type VipPeriod } from '../lib/vip-accounting-summary';

const periods: { value: VipPeriod; label: string }[] = [
  { value: 'today', label: 'Hoy' },
  { value: 'yesterday', label: 'Ayer' },
  { value: 'lastWeek', label: 'Semana pasada' },
  { value: 'all', label: 'Contabilidad general' },
  { value: 'custom', label: 'Rango de fechas' },
];
const metrics = [
  { key: 'total', title: 'Contabilidad total de Facturas', description: 'Valor facturado con impuestos, después de ajustes.', icon: Receipt, tone: 'bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100' },
  { key: 'cash', title: 'Contabilidad en Efectivo', description: 'Cobros y abonos en efectivo, después de ajustes.', icon: Banknote, tone: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100' },
  { key: 'transfer', title: 'Contabilidad en Transferencia', description: 'Cobros y abonos por transferencia, después de ajustes.', icon: ArrowRightLeft, tone: 'bg-sky-100 text-sky-900 dark:bg-sky-900 dark:text-sky-100' },
] as const;
const statuses: Record<Invoice['status'], string> = {
  paid: 'Pagada', pending: 'Pendiente', pending_confirmation: 'Por confirmar',
  partial_return: 'Devolución parcial', returned: 'Devuelta', cancelled: 'Anulada', anulada: 'Anulada',
};
const initialFilters = { period: 'all' as VipPeriod, from: '', to: '', customer: '', product: '' };
const pageSize = 20;
const dateLabel = (date: string) => date ? date.split('-').reverse().join('/') : 'Fecha no disponible';

function VipInvoiceRow({ invoice, onVoid }: { invoice: Invoice; onVoid?: (invoice: Invoice, trigger: HTMLButtonElement) => void }) {
  const products = vipInvoiceItems(invoice);
  const payment = vipInvoicePayment(invoice);
  const isVoid = invoice.status === 'anulada' || invoice.status === 'cancelled';
  return (
    <li className="grid min-w-0 gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] sm:px-6">
      <div className="min-w-0 break-words">
        <p className="flex items-center gap-2 font-semibold">
          <Star aria-label="Factura VIP" className="size-4 shrink-0 fill-amber-400 text-amber-800 dark:text-amber-300" />
          <span className="min-w-0 break-words">#{invoice.number}</span>
        </p>
        <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{invoice.customer_name || 'Sin cliente'}{invoice.customer_document ? ` · ${invoice.customer_document}` : ''}</p>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">{dateLabel(vipDate(invoice.date || invoice.created_at || ''))}</p>
      </div>
      <div className="min-w-0 break-words text-sm">
        <p className="font-medium">Productos</p>
        {products.length ? (
          <ul className="text-zinc-700 dark:text-zinc-300">
            {products.map((item, index) => <li key={`${item.productId}-${index}`}>{item.quantity} × {item.productName}</li>)}
          </ul>
        ) : <p className="text-zinc-700 dark:text-zinc-300">Sin detalle</p>}
      </div>
      <div className="min-w-0 break-words sm:text-right">
        <p className="font-semibold tabular-nums">{formatCOP(invoice.total)}</p>
        {!isVoid && (payment.cash !== 0 || payment.transfer !== 0) && (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            {[payment.cash ? `Efectivo ${formatCOP(payment.cash)}` : '', payment.transfer ? `Transferencia ${formatCOP(payment.transfer)}` : ''].filter(Boolean).join(' · ')}
          </p>
        )}
        <Badge variant="outline" className="mt-1 max-w-full whitespace-normal text-left">{invoice.is_credit ? 'Crédito · ' : ''}{statuses[invoice.status] || invoice.status}</Badge>
        {onVoid && !isVoid && (
          <div className="mt-2">
            <Button variant="outline" size="icon" className="size-11 border-red-300 text-red-800 hover:bg-red-50 hover:text-red-900 dark:border-red-800 dark:text-red-200 dark:hover:bg-red-950"
              type="button" aria-label={`Anular factura VIP ${invoice.number}`} title="Anular factura VIP"
              onClick={event => onVoid(invoice, event.currentTarget)}>
              <X aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}

export function VipAccounting() {
  const user = getCurrentUser();
  const seller = user?.role === 'seller' ? user.username : undefined;
  const [ledger, setLedger] = useState<VipLedger | null>(null);
  const [error, setError] = useState(false);
  const [request, setRequest] = useState(0);
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const [today, setToday] = useState(() => vipDate(new Date()));
  const [voidTarget, setVoidTarget] = useState<Invoice | null>(null);
  const [voidPassword, setVoidPassword] = useState('');
  const [voidError, setVoidError] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [voidNotice, setVoidNotice] = useState('');
  const voidTrigger = useRef<HTMLButtonElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const clock = window.setInterval(() => setToday(vipDate(new Date())), 30_000);
    return () => window.clearInterval(clock);
  }, []);
  useEffect(() => {
    let active = true;
    setLedger(null);
    setError(false);
    loadVipLedger(seller)
      .then(result => { if (active) setLedger(result); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [seller, request]);

  const changeFilters = (next: Partial<typeof initialFilters>) => {
    setFilters(previous => ({ ...previous, ...next }));
    setPage(1);
  };
  const range = vipPeriodRange(filters.period, today, filters.from, filters.to);
  const invalidRange = Boolean(range.from && range.to && range.from > range.to);
  const results = useMemo(() => {
    if (!ledger || invalidRange) return null;
    const invoices = filterVipInvoices(ledger.invoices, { ...range, customer: filters.customer, product: filters.product });
    return { invoices, summary: summarizeVip({ ...ledger, invoices }) };
  }, [ledger, invalidRange, range.from, range.to, filters.customer, filters.product]);
  const pages = Math.max(1, Math.ceil((results?.invoices.length ?? 0) / pageSize));
  const currentPage = Math.min(page, pages);

  const openVoid = (invoice: Invoice, trigger: HTMLButtonElement) => {
    voidTrigger.current = trigger;
    setVoidPassword('');
    setVoidError('');
    setVoidNotice('');
    setVoidTarget(invoice);
  };
  const closeVoid = () => {
    if (voiding) return;
    setVoidTarget(null);
    setVoidPassword('');
    setVoidError('');
  };
  const confirmVoid = async (event: FormEvent) => {
    event.preventDefault();
    if (voiding || !voidTarget || !voidPassword || user?.role !== 'admin') return;
    const target = voidTarget;
    const password = voidPassword;
    setVoiding(true);
    setVoidPassword('');
    setVoidError('');
    try {
      await voidVipInvoice(target.id, password);
      setLedger(previous => previous && {
        ...previous, invoices: previous.invoices.map(invoice =>
          invoice.id === target.id ? { ...invoice, status: 'anulada' as const } : invoice),
      });
      setVoidTarget(null);
      setVoidNotice(`Factura #${target.number} anulada. Sus importes ya no se incluyen en los totales VIP.`);
    } catch (failure) {
      setVoidError(failure instanceof Error ? failure.message : 'No se pudo anular la factura.');
      requestAnimationFrame(() => passwordInput.current?.focus());
    } finally {
      setVoiding(false);
    }
  };

  return (
    <div className="mx-auto min-w-0 max-w-7xl space-y-6 p-4 text-zinc-900 sm:p-6 dark:text-zinc-100">
      <header className="space-y-3">
        <Button variant="ghost" asChild className="min-h-11">
          <Link to="/sistema/facturacion"><ArrowLeft aria-hidden="true" /> Volver a facturación</Link>
        </Button>
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 sm:p-6 dark:border-amber-800 dark:bg-amber-950">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200"><Star className="size-4 fill-current" aria-hidden="true" /> Línea VIP</p>
          <h1 className="text-2xl font-bold sm:text-3xl">Contabilidad VIP</h1>
          <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-200">Consulta ventas, cobros y ganancias VIP sin mezclarlos con las cuentas de la línea General.</p>
        </div>
      </header>

      <Card className="gap-4">
        <CardHeader><h2 className="font-semibold">Filtrar facturas</h2></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Período de facturación">
            {periods.map(period => (
              <Button key={period.value} variant={filters.period === period.value ? 'default' : 'outline'} className="min-h-11"
                aria-pressed={filters.period === period.value} onClick={() => changeFilters({ period: period.value })}>
                {period.label}
              </Button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {filters.period === 'custom' && (
              <>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="vip-from">Desde</Label>
                  <Input id="vip-from" type="date" className="min-h-11 min-w-0" value={filters.from}
                    aria-invalid={invalidRange} aria-describedby={invalidRange ? 'vip-range-error' : undefined}
                    onChange={e => changeFilters({ from: e.target.value })} />
                </div>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="vip-to">Hasta</Label>
                  <Input id="vip-to" type="date" className="min-h-11 min-w-0" value={filters.to}
                    aria-invalid={invalidRange} aria-describedby={invalidRange ? 'vip-range-error' : undefined}
                    onChange={e => changeFilters({ to: e.target.value })} />
                </div>
              </>
            )}
            <div className="min-w-0 space-y-2">
              <Label htmlFor="vip-customer">Nombre o cédula del cliente</Label>
              <Input id="vip-customer" type="search" className="min-h-11" value={filters.customer} onChange={e => changeFilters({ customer: e.target.value })} />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="vip-product">Producto vendido</Label>
              <Input id="vip-product" type="search" className="min-h-11" value={filters.product} onChange={e => changeFilters({ product: e.target.value })} />
            </div>
          </div>
          {invalidRange && <p id="vip-range-error" role="alert" className="text-sm text-red-800 dark:text-red-300">La fecha inicial debe ser anterior o igual a la fecha final.</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-zinc-700 dark:text-zinc-300">
              {range.from && range.to && !invalidRange ? `${dateLabel(range.from)}${range.from === range.to ? '' : ` al ${dateLabel(range.to)}`} · ` : ''}
              Fecha de factura · hora de Colombia
            </p>
            <Button variant="ghost" className="min-h-11" onClick={() => changeFilters(initialFilters)}>Limpiar filtros</Button>
          </div>
        </CardContent>
      </Card>

      <section aria-label="Resumen contable" className="grid gap-4 lg:grid-cols-3">
        {metrics.map(({ key, title, description, icon: Icon, tone }) => (
          <Card key={key} className="min-w-0 gap-3">
            <CardHeader className="flex flex-row items-center gap-3">
              <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${tone}`}><Icon className="size-5" aria-hidden="true" /></span>
              <CardTitle className="text-sm font-semibold">{title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="break-words text-2xl font-bold tabular-nums" aria-live="polite">{results ? formatCOP(results.summary[key]) : '—'}</p>
              <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{description}</p>
            </CardContent>
          </Card>
        ))}
      </section>
      {results && (
        <div className="space-y-1 text-sm text-zinc-700 dark:text-zinc-300">
          <p><strong>Ganancia bruta sin impuestos:</strong> {results.summary.profit === null ? 'No disponible: falta costo histórico. No se usa el costo actual.' : formatCOP(results.summary.profit)}</p>
          <p>Los totales corresponden a las facturas filtradas completas e incluyen sus ajustes y abonos asociados. El total facturado incluye ventas a crédito y puede ser distinto de la suma de los cobros.</p>
        </div>
      )}

      <Card className="gap-0">
        <CardHeader className="pb-4">
          <h2 ref={listHeading} tabIndex={-1} className="font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">Facturas VIP</h2>
          {results && <p className="text-sm text-zinc-700 dark:text-zinc-300" role="status">{results.invoices.length} en el listado · {results.summary.count} contabilizadas</p>}
          {voidNotice && <p role="status" className="text-sm text-emerald-800 dark:text-emerald-200">{voidNotice}</p>}
        </CardHeader>
        {error ? (
          <CardContent className="space-y-3">
            <p role="alert" className="text-sm text-red-800 dark:text-red-300">No se pudo cargar la contabilidad VIP. Si el problema continúa, verifica que la migración VIP esté aplicada en Supabase.</p>
            <Button variant="outline" className="min-h-11" onClick={() => setRequest(value => value + 1)}>Reintentar</Button>
          </CardContent>
        ) : !ledger ? (
          <CardContent><p role="status" className="text-sm">Cargando contabilidad VIP…</p></CardContent>
        ) : invalidRange ? (
          <CardContent><p className="text-sm">Corrige el rango de fechas para consultar las facturas.</p></CardContent>
        ) : !results?.invoices.length ? (
          <CardContent><p className="text-sm">No hay facturas VIP que coincidan con los filtros.</p></CardContent>
        ) : (
          <>
            <ul className="divide-y border-t">
              {results.invoices.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(invoice => (
                <VipInvoiceRow key={invoice.id} invoice={invoice} onVoid={user?.role === 'admin' ? openVoid : undefined} />
              ))}
            </ul>
            {pages > 1 && (
              <nav aria-label="Páginas de facturas VIP" className="flex flex-wrap items-center justify-between gap-2 border-t px-4 pt-4 sm:px-6">
                <Button variant="outline" className="min-h-11" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Anterior</Button>
                <span className="text-sm" aria-live="polite">Página {currentPage} de {pages}</span>
                <Button variant="outline" className="min-h-11" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Siguiente</Button>
              </nav>
            )}
          </>
        )}
      </Card>
      <Dialog open={Boolean(voidTarget)} onOpenChange={open => { if (!open) closeVoid(); }}>
        <DialogContent
          onOpenAutoFocus={event => { event.preventDefault(); passwordInput.current?.focus(); }}
          onCloseAutoFocus={event => {
            event.preventDefault();
            const trigger = voidTrigger.current;
            if (trigger?.isConnected) trigger.focus();
            else listHeading.current?.focus();
          }}
          onInteractOutside={event => event.preventDefault()}
          onEscapeKeyDown={event => { if (voiding) event.preventDefault(); }}
        >
          <DialogHeader>
            <DialogTitle>Anular factura VIP #{voidTarget?.number}</DialogTitle>
            <DialogDescription>
              La factura quedará como anulada en el historial y dejará de contabilizarse. Esta acción no modifica el inventario ni emite un reembolso.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={confirmVoid} className="space-y-4" aria-busy={voiding}>
            <div className="space-y-2">
              <Label htmlFor="vip-void-password">Contraseña de tu cuenta ({user?.username})</Label>
              <Input ref={passwordInput} id="vip-void-password" className="min-h-11" type="password"
                autoComplete="current-password" maxLength={4096} required readOnly={voiding}
                value={voidPassword} onChange={event => setVoidPassword(event.target.value)} />
              {voidError && <p className="text-sm text-red-800 dark:text-red-300" role="alert">{voidError}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" className="min-h-11" disabled={voiding} onClick={closeVoid}>Volver</Button>
              <Button type="submit" variant="destructive" className="min-h-11 bg-red-700 text-white hover:bg-red-800 dark:bg-red-700 dark:hover:bg-red-800"
                disabled={voiding || !voidPassword}>{voiding ? 'Anulando…' : 'Confirmar anulación'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
