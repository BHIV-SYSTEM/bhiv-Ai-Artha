import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Search,
  Filter,
  Download,
  MoreVertical,
  Eye,
  Edit,
  Trash2,
  Send,
  FileText,
  ExternalLink,
  CheckCircle2,
  Clock3,
  AlertTriangle,
} from 'lucide-react';
import {
  PageHeader,
  Card,
  Button,
  Table,
  Badge,
  Input,
  Select,
  Loading,
  EmptyState,
} from '../../components/common';
import api from '../../services/api';
import { downloadCsv } from '../../utils/csv';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { useCan } from '../../utils/permissions';

const InvoiceList = () => {
  const navigate = useNavigate();
  const can = useCan();
  const [invoices, setInvoices] = useState([]);
  const [sharedInvoices, setSharedInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'createdAt', direction: 'desc' });

  useEffect(() => {
    fetchInvoices();
  }, []);

  const fetchInvoices = async () => {
    try {
      const response = await api.get('/invoices');
      setInvoices(response.data.data || []);
      try {
        const shared = await api.get('/invoices/shared');
        setSharedInvoices(shared.data.data || []);
      } catch (sharedError) {
        console.error('Failed to fetch shared invoices:', sharedError);
        setSharedInvoices([]);
      }
    } catch (error) {
      console.error('Failed to fetch invoices:', error);
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status) => {
    const variants = {
      draft: 'default',
      sent: 'info',
      paid: 'success',
      partial: 'warning',
      overdue: 'danger',
      cancelled: 'default',
    };
    return <Badge variant={variants[status] || 'default'}>{status}</Badge>;
  };

  const filteredInvoices = invoices.filter((invoice) => {
    const matchesSearch =
      invoice.invoiceNumber?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      invoice.customerName?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = !statusFilter || invoice.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const statusOptions = [
    { value: 'draft', label: 'Draft' },
    { value: 'sent', label: 'Sent' },
    { value: 'paid', label: 'Paid' },
    { value: 'partial', label: 'Partial' },
    { value: 'overdue', label: 'Overdue' },
    { value: 'cancelled', label: 'Cancelled' },
  ];

  if (loading) {
    return <Loading.Page />;
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      <PageHeader
        title="Invoices"
        description="Manage your invoices and track payments"
        eyebrow="Operations · Receivables"
        icon={FileText}
        action={
          can(['admin', 'accountant']) && (
            <Button onClick={() => navigate('/invoices/new')} icon={Plus}>
              New Invoice
            </Button>
          )
        }
      />

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1">
            <Input
              placeholder="Search invoices..."
              icon={Search}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="w-full md:w-48">
            <Select
              placeholder="All Status"
              options={statusOptions}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            />
          </div>
          <Button
            variant="secondary"
            icon={Download}
            onClick={() => {
              if (!filteredInvoices.length) return;
              downloadCsv(
                `invoices-${new Date().toISOString().split('T')[0]}`,
                ['Invoice #', 'Customer', 'Amount', 'Status', 'Due Date', 'Created'],
                filteredInvoices.map((inv) => [
                  inv.invoiceNumber,
                  inv.customerName || '',
                  inv.totalAmount,
                  inv.status,
                  inv.dueDate || '',
                  inv.createdAt || '',
                ])
              );
            }}
          >
            Export CSV
          </Button>
        </div>
      </Card>

      {/* Invoice Table */}
      {filteredInvoices.length === 0 ? (
        <Card>
          <EmptyState
            icon={FileText}
            title="No invoices found"
            description="Create your first invoice to get started with billing."
            actionLabel={can(['admin', 'accountant']) ? 'Create Invoice' : undefined}
            onAction={can(['admin', 'accountant']) ? () => navigate('/invoices/new') : undefined}
          />
        </Card>
      ) : (
        <Card padding={false}>
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.Head>Invoice #</Table.Head>
                <Table.Head>Customer</Table.Head>
                <Table.Head>Amount</Table.Head>
                <Table.Head>Status</Table.Head>
                <Table.Head>Source</Table.Head>
                <Table.Head>Due Date</Table.Head>
                <Table.Head>Created</Table.Head>
                <Table.Head className="w-20">Actions</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {filteredInvoices.map((invoice) => (
                <Table.Row
                  key={invoice._id}
                  onClick={() => navigate(`/invoices/${invoice._id}`)}
                  className="cursor-pointer"
                >
                  <Table.Cell>
                    <span className="font-medium text-blue-600">{invoice.invoiceNumber}</span>
                  </Table.Cell>
                  <Table.Cell>{invoice.customerName || '-'}</Table.Cell>
                  <Table.Cell className="font-semibold">
                    {formatCurrency(invoice.totalAmount)}
                  </Table.Cell>
                  <Table.Cell>{getStatusBadge(invoice.status)}</Table.Cell>
                  <Table.Cell>
                    {invoice.source === 'tally-connector' ? (
                      <Badge variant="info" className="text-xs">
                        <ExternalLink className="w-3 h-3 mr-1" />
                        Tally
                      </Badge>
                    ) : (
                      <Badge variant="default" className="text-xs">{invoice.source || 'manual'}</Badge>
                    )}
                  </Table.Cell>
                  <Table.Cell>{formatDate(invoice.dueDate)}</Table.Cell>
                  <Table.Cell className="text-muted-foreground">
                    {formatDate(invoice.createdAt)}
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/invoices/${invoice._id}`);
                        }}
                        className="p-1.5 hover:bg-muted rounded-lg"
                      >
                        <Eye className="w-4 h-4 text-muted-foreground" />
                      </button>
                      {can(['admin', 'accountant']) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/invoices/${invoice._id}/edit`);
                          }}
                          className="p-1.5 hover:bg-muted rounded-lg"
                        >
                          <Edit className="w-4 h-4 text-muted-foreground" />
                        </button>
                      )}
                    </div>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </Card>
      )}

      {/* Invoices shared from other accounts */}
      {sharedInvoices.length > 0 && (
        <Card padding={false}>
          <div className="px-4 py-3 border-b border-border font-semibold text-foreground">
            Invoices shared with me
          </div>
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.Head>Invoice #</Table.Head>
                <Table.Head>Customer</Table.Head>
                <Table.Head>Amount</Table.Head>
                <Table.Head>Status</Table.Head>
                <Table.Head>Invoice Date</Table.Head>
                <Table.Head className="w-20">Actions</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {sharedInvoices.map((invoice) => (
                <Table.Row
                  key={invoice._id}
                  onClick={() => navigate(`/invoices/${invoice._id}?shared=1`)}
                  className="cursor-pointer"
                >
                  <Table.Cell>
                    <span className="font-medium text-blue-600">{invoice.invoiceNumber}</span>
                  </Table.Cell>
                  <Table.Cell>{invoice.customerName || '-'}</Table.Cell>
                  <Table.Cell className="font-semibold">
                    {formatCurrency(invoice.totalAmount)}
                  </Table.Cell>
                  <Table.Cell>{getStatusBadge(invoice.status)}</Table.Cell>
                  <Table.Cell>{formatDate(invoice.invoiceDate)}</Table.Cell>
                  <Table.Cell>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/invoices/${invoice._id}?shared=1`);
                      }}
                      className="p-1.5 hover:bg-muted rounded-lg"
                    >
                      <Eye className="w-4 h-4 text-muted-foreground" />
                    </button>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </Card>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Total invoices', value: invoices.length, icon: FileText, tone: 'var(--primary)', tile: 'icon-tile', color: 'text-foreground' },
          {
            label: 'Paid',
            value: formatCurrency(invoices.filter((i) => i.status === 'paid').reduce((sum, i) => sum + parseFloat(i.totalAmount || 0), 0)),
            icon: CheckCircle2,
            tone: 'var(--success)',
            tile: 'icon-tile--success',
            color: 'text-success',
          },
          {
            label: 'Pending',
            value: formatCurrency(invoices.filter((i) => ['sent', 'partial'].includes(i.status)).reduce((sum, i) => sum + parseFloat(i.totalAmount || 0), 0)),
            icon: Clock3,
            tone: 'var(--warning)',
            tile: 'icon-tile--accent',
            color: 'text-warning',
          },
          {
            label: 'Overdue',
            value: formatCurrency(invoices.filter((i) => i.status === 'overdue').reduce((sum, i) => sum + parseFloat(i.totalAmount || 0), 0)),
            icon: AlertTriangle,
            tone: 'var(--destructive)',
            tile: 'icon-tile--danger',
            color: 'text-destructive',
          },
        ].map((stat) => (
          <div key={stat.label} className="stat-card p-4" style={{ '--tone': stat.tone }}>
            <div className="relative flex items-center gap-3">
              <span className={`icon-tile h-9 w-9 rounded-xl ${stat.tile}`}>
                <stat.icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{stat.label}</p>
                <p className={`ledger-number font-display text-lg font-bold ${stat.color}`}>{stat.value}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default InvoiceList;
