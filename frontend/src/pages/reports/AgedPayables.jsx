import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Download,
  DollarSign,
  Truck,
  Filter,
} from 'lucide-react';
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
 * Aged Payables — money owed to vendors, by age.
 * Mirrors AgedReceivables but reads AP: GET /reports/aged-payables.
 */
const AgedPayables = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    fetchAgedPayables();
  }, []);

  const fetchAgedPayables = async () => {
    setLoading(true);
    try {
      const response = await api.get('/reports/aged-payables');
      const raw = response.data.data || {};
      const buckets = raw.buckets || {};

      setData({
        asOfDate: raw.asOfDate,
        billCount: raw.billCount || 0,
        summary: {
          total: parseFloat(raw.total || 0),
          current: parseFloat(buckets.current || 0),
          days1_30: parseFloat(buckets['1-30'] || 0),
          days31_60: parseFloat(buckets['31-60'] || 0),
          days61_90: parseFloat(buckets['61-90'] || 0),
          over90: parseFloat(buckets['90+'] || 0),
        },
        vendors: (raw.vendors || []).map((v) => ({
          name: v.vendor,
          total: parseFloat(v.outstanding || 0),
          overdue: parseFloat(v.overdue || 0),
          current: parseFloat(v.aging?.current || 0),
          days1_30: parseFloat(v.aging?.['1-30'] || 0),
          days31_60: parseFloat(v.aging?.['31-60'] || 0),
          days61_90: parseFloat(v.aging?.['61-90'] || 0),
          over90: parseFloat(v.aging?.['90+'] || 0),
          bills: (v.bills || []).map((b) => ({
            number: b.invoiceNumber,
            billNumber: b.billNumber || '',
            amount: parseFloat(b.outstanding || 0),
            total: parseFloat(b.total || 0),
            dueDate: b.dueDate,
            daysOverdue: b.daysOverdue || 0,
            bucket: b.bucket,
            status: b.status,
          })),
        })),
      });
    } catch (error) {
      console.error('Failed to fetch aged payables:', error);
      toast.error('Failed to load Aged Payables');
      setData({
        summary: { total: 0, current: 0, days1_30: 0, days31_60: 0, days61_90: 0, over90: 0 },
        vendors: [],
        billCount: 0,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    if (!filteredVendors.length) {
      toast.error('No data to export');
      return;
    }
    try {
      const asOfDate = new Date().toISOString().split('T')[0];
      const header = ['Vendor', 'Total Outstanding', 'Overdue'];
      const rows = filteredVendors.map((v) => [v.name, v.total, v.overdue]);
      const csv = [header, ...rows]
        .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `aged-payables-${asOfDate}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
      toast.success('Report exported as CSV');
    } catch (error) {
      console.error('Export failed:', error);
      toast.error('Failed to export report. Please try again.');
    }
  };

  const agingBuckets = [
    { key: 'current', label: 'Current', color: '#10B981' },
    { key: 'days1_30', label: '1-30 Days', color: '#3B82F6' },
    { key: 'days31_60', label: '31-60 Days', color: '#F59E0B' },
    { key: 'days61_90', label: '61-90 Days', color: '#F97316' },
    { key: 'over90', label: '90+ Days', color: '#EF4444' },
  ];

  const chartData = agingBuckets.map((bucket) => ({
    name: bucket.label,
    value: data?.summary?.[bucket.key] || 0,
    color: bucket.color,
  }));

  const filterOptions = [
    { value: 'all', label: 'All Vendors' },
    { value: 'overdue', label: 'Overdue Only' },
  ];

  const filteredVendors = data?.vendors?.filter((vendor) => {
    if (filter === 'overdue') return vendor.overdue > 0;
    return true;
  }) || [];

  const getAgingBadge = (daysOverdue) => {
    if (daysOverdue === 0) return <Badge variant="success">Current</Badge>;
    if (daysOverdue <= 30) return <Badge variant="info">{daysOverdue} days</Badge>;
    if (daysOverdue <= 60) return <Badge variant="warning">{daysOverdue} days</Badge>;
    if (daysOverdue <= 90) return <Badge variant="purple">{daysOverdue} days</Badge>;
    return <Badge variant="danger">{daysOverdue} days</Badge>;
  };

  if (loading) {
    return <Loading.Page />;
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      <PageHeader
        title="Aged Payables"
        description="Track outstanding vendor bills by aging buckets"
        action={
          <Button variant="secondary" icon={Download} onClick={handleExport}>
            Export CSV
          </Button>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
        <Card className="p-4 md:col-span-1">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-muted rounded-lg flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total</p>
              <p className="text-lg font-bold text-foreground">
                {formatCurrency(data?.summary?.total || 0)}
              </p>
            </div>
          </div>
        </Card>

        {agingBuckets.map((bucket) => (
          <Card key={bucket.key} className="p-4">
            <div className="flex items-center gap-2">
              <div
                className="w-3 h-10 rounded"
                style={{ backgroundColor: bucket.color }}
              />
              <div>
                <p className="text-xs text-muted-foreground">{bucket.label}</p>
                <p className="text-lg font-bold text-foreground">
                  {formatCurrency(data?.summary?.[bucket.key] || 0)}
                </p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Chart */}
      <Card>
        <h2 className="text-lg font-semibold text-foreground mb-4">Aging Distribution</h2>
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={chartData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} />
              <XAxis
                type="number"
                tick={{ fill: '#6B7280', fontSize: 12 }}
                tickFormatter={(val) => `₹${(val / 1000).toFixed(0)}K`}
              />
              <YAxis
                type="category"
                dataKey="name"
                tick={{ fill: '#6B7280', fontSize: 12 }}
                width={80}
              />
              <Tooltip
                formatter={(value) => formatCurrency(value)}
                contentStyle={{
                  backgroundColor: 'white',
                  border: '1px solid #E5E7EB',
                  borderRadius: '8px',
                }}
              />
              <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                {chartData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Vendor Filter */}
      <Card className="p-4">
        <div className="flex items-center gap-4">
          <Filter className="w-5 h-5 text-muted-foreground" />
          <Select
            options={filterOptions}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-48"
          />
          <span className="text-sm text-muted-foreground">
            Showing {filteredVendors.length} vendors · {data?.billCount || 0} open bills
          </span>
        </div>
      </Card>

      {/* Vendor Details */}
      {filteredVendors.length === 0 ? (
        <Card>
          <EmptyState
            icon={Truck}
            title="No payables found"
            description="All vendor bills are paid or no vendors match the current filter."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredVendors.map((vendor) => (
            <Card key={vendor.name} padding={false}>
              <div className="p-4 border-b border-border flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-muted rounded-full flex items-center justify-center">
                    <Truck className="w-5 h-5 text-muted-foreground" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground">{vendor.name}</h3>
                    <p className="text-sm text-muted-foreground">
                      {vendor.bills.length} open bill{vendor.bills.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  {vendor.overdue > 0 && (
                    <Badge variant="danger" size="sm">
                      {formatCurrency(vendor.overdue)} overdue
                    </Badge>
                  )}
                  <div className="text-right">
                    <p className="text-sm text-muted-foreground">Total Payable</p>
                    <p className="text-xl font-bold text-foreground">
                      {formatCurrency(vendor.total)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Aging Breakdown */}
              <div className="p-4 bg-muted grid grid-cols-5 gap-2 text-center">
                {agingBuckets.map((bucket) => (
                  <div key={bucket.key}>
                    <p className="text-xs text-muted-foreground">{bucket.label}</p>
                    <p
                      className="font-semibold"
                      style={{ color: vendor[bucket.key] > 0 ? bucket.color : '#9CA3AF' }}
                    >
                      {formatCurrency(vendor[bucket.key] || 0)}
                    </p>
                  </div>
                ))}
              </div>

              {/* Bill List */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted border-b border-border">
                    <tr>
                      <th className="text-left py-2 px-4 font-medium text-muted-foreground">Bill #</th>
                      <th className="text-left py-2 px-4 font-medium text-muted-foreground">Supplier Ref</th>
                      <th className="text-left py-2 px-4 font-medium text-muted-foreground">Due Date</th>
                      <th className="text-right py-2 px-4 font-medium text-muted-foreground">Outstanding</th>
                      <th className="text-center py-2 px-4 font-medium text-muted-foreground">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {vendor.bills.map((bill, idx) => (
                      <tr key={idx} className="hover:bg-muted/50">
                        <td className="py-2.5 px-4">
                          <button
                            onClick={() => navigate(`/invoices/${bill.number}`)}
                            className="font-medium text-blue-600 hover:underline"
                          >
                            {bill.number}
                          </button>
                        </td>
                        <td className="py-2.5 px-4 text-muted-foreground">
                          {bill.billNumber || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-muted-foreground">
                          {formatDate(bill.dueDate)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono">
                          {formatCurrency(bill.amount)}
                        </td>
                        <td className="py-2.5 px-4 text-center">
                          {getAgingBadge(bill.daysOverdue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default AgedPayables;
