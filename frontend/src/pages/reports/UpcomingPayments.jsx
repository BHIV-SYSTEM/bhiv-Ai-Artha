import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, DollarSign, FileText, Download } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import {
  PageHeader,
  Card,
  Button,
  Badge,
  Select,
  Loading,
  EmptyState,
} from '../../components/common';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { formatCurrency, formatDate } from '../../utils/formatters';

/**
 * Upcoming Payments — forward view of vendor bills due in the next N days.
 * Reads the existing GET /invoices/payables/schedule endpoint (§2E:
 * "no forward UI view yet" — this is that view).
 */
const UpcomingPayments = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState('30');
  const [data, setData] = useState(null);

  useEffect(() => {
    fetchSchedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  const fetchSchedule = async () => {
    setLoading(true);
    try {
      const response = await api.get(`/invoices/payables/schedule?days=${days}`);
      const raw = response.data.data || {};
      setData({
        from: raw.from,
        to: raw.to,
        totalDue: parseFloat(raw.totalDue || 0),
        count: raw.count || 0,
        schedule: (raw.schedule || []).map((s) => ({
          number: s.invoiceNumber,
          vendor: s.vendor || '—',
          dueDate: s.dueDate,
          outstanding: parseFloat(s.outstanding || 0),
          status: s.status,
        })),
      });
    } catch (error) {
      console.error('Failed to fetch payment schedule:', error);
      toast.error('Failed to load upcoming payments');
      setData({ totalDue: 0, count: 0, schedule: [] });
    } finally {
      setLoading(false);
    }
  };

  const daysUntil = (dueDate) =>
    Math.ceil((new Date(dueDate).getTime() - Date.now()) / 86400000);

  // Weekly buckets across the selected horizon
  const chartData = useMemo(() => {
    if (!data) return [];
    const bucketCount = Math.max(1, Math.ceil(parseInt(days, 10) / 7));
    const buckets = Array.from({ length: bucketCount }, (_, i) => ({
      name: `W${i + 1}`,
      value: 0,
    }));
    for (const bill of data.schedule) {
      const idx = Math.min(bucketCount - 1, Math.max(0, Math.floor(daysUntil(bill.dueDate) / 7)));
      buckets[idx].value += bill.outstanding;
    }
    return buckets;
  }, [data, days]);

  const handleExport = () => {
    if (!data?.schedule?.length) {
      toast.error('No data to export');
      return;
    }
    try {
      const header = ['Bill #', 'Vendor', 'Due Date', 'Outstanding', 'Status'];
      const rows = data.schedule.map((b) => [
        b.number,
        b.vendor,
        new Date(b.dueDate).toISOString().split('T')[0],
        b.outstanding,
        b.status,
      ]);
      const csv = [header, ...rows]
        .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `upcoming-payments-${days}d.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
      toast.success('Schedule exported as CSV');
    } catch (error) {
      console.error('Export failed:', error);
      toast.error('Failed to export schedule. Please try again.');
    }
  };

  const dayOptions = [
    { value: '7', label: 'Next 7 days' },
    { value: '14', label: 'Next 14 days' },
    { value: '30', label: 'Next 30 days' },
    { value: '60', label: 'Next 60 days' },
    { value: '90', label: 'Next 90 days' },
  ];

  const dueThisWeek =
    data?.schedule?.filter((b) => daysUntil(b.dueDate) <= 7).reduce((s, b) => s + b.outstanding, 0) || 0;

  const getUrgencyBadge = (dueDate) => {
    const d = daysUntil(dueDate);
    if (d <= 3) return <Badge variant="danger">in {d} day{d === 1 ? '' : 's'}</Badge>;
    if (d <= 7) return <Badge variant="warning">in {d} days</Badge>;
    return <Badge variant="info">in {d} days</Badge>;
  };

  if (loading) {
    return <Loading.Page />;
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      <PageHeader
        title="Upcoming Payments"
        description="Vendor bills due in the selected window"
        action={
          <div className="flex items-center gap-3">
            <Select
              options={dayOptions}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="w-44"
            />
            <Button variant="secondary" icon={Download} onClick={handleExport}>
              Export CSV
            </Button>
          </div>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-muted rounded-lg flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total due ({days} days)</p>
              <p className="text-lg font-bold text-foreground">
                {formatCurrency(data?.totalDue || 0)}
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-muted rounded-lg flex items-center justify-center">
              <FileText className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Bills due</p>
              <p className="text-lg font-bold text-foreground">{data?.count || 0}</p>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-muted rounded-lg flex items-center justify-center">
              <CalendarClock className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Due within 7 days</p>
              <p className="text-lg font-bold text-foreground">{formatCurrency(dueThisWeek)}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Weekly distribution */}
      <Card>
        <h2 className="text-lg font-semibold text-foreground mb-4">Due by week</h2>
        <div className="h-56">
          <ResponsiveContainer>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fill: '#6B7280', fontSize: 12 }}
              />
              <YAxis
                tick={{ fill: '#6B7280', fontSize: 12 }}
                tickFormatter={(val) => `₹${(val / 1000).toFixed(0)}K`}
                width={60}
              />
              <Tooltip
                formatter={(value) => formatCurrency(value)}
                contentStyle={{
                  backgroundColor: 'white',
                  border: '1px solid #E5E7EB',
                  borderRadius: '8px',
                }}
              />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {chartData.map((entry, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={index === 0 ? '#EF4444' : index === 1 ? '#F97316' : '#3B82F6'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Schedule table */}
      {!data?.schedule?.length ? (
        <Card>
          <EmptyState
            icon={CalendarClock}
            title="No bills due in this window"
            description="All vendor bills are paid or none fall within the selected period."
          />
        </Card>
      ) : (
        <Card padding={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted border-b border-border">
                <tr>
                  <th className="text-left py-3 px-4 font-medium text-muted-foreground">Bill #</th>
                  <th className="text-left py-3 px-4 font-medium text-muted-foreground">Vendor</th>
                  <th className="text-left py-3 px-4 font-medium text-muted-foreground">Due Date</th>
                  <th className="text-center py-3 px-4 font-medium text-muted-foreground">Due In</th>
                  <th className="text-right py-3 px-4 font-medium text-muted-foreground">Outstanding</th>
                  <th className="text-center py-3 px-4 font-medium text-muted-foreground">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.schedule.map((bill) => (
                  <tr key={bill.number} className="hover:bg-muted/50">
                    <td className="py-2.5 px-4">
                      <button
                        onClick={() => navigate(`/invoices/${bill.number}`)}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        {bill.number}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-muted-foreground">{bill.vendor}</td>
                    <td className="py-2.5 px-4 text-muted-foreground">{formatDate(bill.dueDate)}</td>
                    <td className="py-2.5 px-4 text-center">{getUrgencyBadge(bill.dueDate)}</td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {formatCurrency(bill.outstanding)}
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <Badge variant={bill.status === 'overdue' ? 'danger' : 'info'}>
                        {bill.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
};

export default UpcomingPayments;
